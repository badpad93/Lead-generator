/**
 * Server-only: assemble a customer's guide for the dashboard or the CRM.
 * Everything is scoped to the subject account; the only shared input is
 * the public, cached marketplace preview (no personal data).
 */
import type { User } from "@supabase/supabase-js";
import { experienceFrom } from "../experience";
import type { ResolvedCapabilities } from "@/lib/capabilities/model";
import { getMarketplacePreviews } from "@/lib/discovery/previews";
import type { MarketplacePreviews } from "@/lib/discovery/previewShapes";
import { buildGuide, goalsFor, type CustomerGuide, type GuideInput } from "../guide";
import { latestTimestamp } from "../evidenceMappers";
import { orderedGoals } from "../inference";
import { categoriesFor, selectOpportunities } from "../opportunities";
import type { GuideView, OpportunitySection } from "../view";
import { loadCustomerEvidence } from "./evidenceLoader";
import { loadPreferences } from "./preferencesStore";

const OPPORTUNITY_ITEMS = 3;

type Subject = { id: string; email: string | null; meta: Record<string, unknown> };
type Resolved = Pick<ResolvedCapabilities, "kind" | "capabilities" | "locatorState">;

const str = (v: unknown) => (typeof v === "string" && v ? v : null);

async function guideInput(subject: Subject, r: Resolved) {
  const [stored, evidence] = await Promise.all([
    loadPreferences(subject.id),
    loadCustomerEvidence({ userId: subject.id, email: subject.email, locatorState: r.locatorState }),
  ]);
  const input: GuideInput = {
    prefs: stored.prefs,
    legacyInterests: subject.meta.interests,
    signupIntent: str(subject.meta.signup_intent),
    signupNext: str(subject.meta.signup_next),
    evidence,
    kind: r.kind,
    capabilities: new Set(r.capabilities),
  };
  return { input, stored };
}

function sections(groups: ReturnType<typeof selectOpportunities>, previews: MarketplacePreviews): OpportunitySection[] {
  return groups.map((g) => ({ ...g, items: previews[g.category].items.slice(0, OPPORTUNITY_ITEMS) }) as OpportunitySection);
}

/** The signed-in customer's own guide, with relevant live opportunities. */
export async function loadGuideView(user: User, r: Resolved): Promise<GuideView> {
  const subject = { id: user.id, email: user.email ?? null, meta: (user.user_metadata ?? {}) as Record<string, unknown> };
  const [{ input, stored }, previews] = await Promise.all([guideInput(subject, r), getMarketplacePreviews()]);
  const goals = goalsFor(input);
  const ordered = orderedGoals(goals.active, goals.primary);
  const groups = selectOpportunities(ordered, previews);
  return {
    guide: buildGuide({ ...input, opportunities: groups }),
    opportunities: sections(groups, previews),
    opportunitiesRelevant: categoriesFor(ordered).length > 0,
    canSave: stored.available,
  };
}

/** A customer's guide for an authorized CRM viewer (no opportunities, no answers). */
export async function loadGuideForSubject(subject: Subject, r: Resolved): Promise<{ guide: CustomerGuide; lastActivityAt: string | null }> {
  const { input, stored } = await guideInput(subject, r);
  const guide = buildGuide(input);
  return { guide, lastActivityAt: latestTimestamp([input.evidence.lastActivityAt, stored.updatedAt]) };
}

/** Goals only (for goal selection and management), without opportunities. */
export async function loadGoalState(user: User, r: Resolved) {
  const subject = { id: user.id, email: user.email ?? null, meta: (user.user_metadata ?? {}) as Record<string, unknown> };
  const { input, stored } = await guideInput(subject, r);
  return { goals: goalsFor(input), canSave: stored.available, experience: experienceFrom(stored.prefs?.acknowledged ?? {}) };
}

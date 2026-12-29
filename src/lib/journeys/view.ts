/**
 * What the dashboard receives for guided journeys. Client-safe types.
 */
import type { MarketplacePreviews } from "@/lib/discovery/previewShapes";
import type { CustomerGuide } from "./guide";
import type { OpportunityCategory, OpportunityGroup } from "./opportunities";

export type OpportunitySection = {
  [C in OpportunityCategory]: OpportunityGroup & { category: C; items: MarketplacePreviews[C]["items"] };
}[OpportunityCategory];

export interface GuideView {
  guide: CustomerGuide;
  /** Live inventory relevant to the customer's goals (never placeholders). */
  opportunities: OpportunitySection[];
  /** Whether any goal maps to a marketplace category (else the section is hidden). */
  opportunitiesRelevant: boolean;
  /** False when goals cannot be saved right now (storage unavailable). */
  canSave: boolean;
}

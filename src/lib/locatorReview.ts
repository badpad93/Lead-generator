import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { LOCATOR_STATUS_VALUES, locatorProfileComplete, type LocatorStatusValue } from "@/lib/locatorApproval";

/**
 * ONB-01: the locator approval workflow, server-side.
 *
 * Admin decisions (approve, request changes, reject, back to review) are
 * validated, audited and emailed here. The reviewer's note lives on the
 * auth user's app_metadata (only the service role can write it), so no
 * schema change is needed. When a locator with requested changes updates a
 * complete profile, the application returns to review and the team is told.
 */

export const MAX_REVIEW_NOTE = 1000;

export function isLocatorStatus(v: unknown): v is LocatorStatusValue {
  return typeof v === "string" && (LOCATOR_STATUS_VALUES as readonly string[]).includes(v);
}

/** Validate an admin's locator decision. Returns an error message or null. */
export function locatorDecisionError(status: unknown, note: unknown): string | null {
  if (!isLocatorStatus(status)) return `locator_status must be one of: ${LOCATOR_STATUS_VALUES.join(", ")}`;
  if (status !== "changes_requested") return null;
  if (typeof note !== "string" || !note.trim()) return "Tell the locator what to change (locator_review_note)";
  return note.trim().length > MAX_REVIEW_NOTE ? `Note is limited to ${MAX_REVIEW_NOTE} characters` : null;
}

async function setReviewNote(userId: string, note: string | null): Promise<void> {
  const { data } = await supabaseAdmin.auth.admin.getUserById(userId);
  const meta = { ...(data?.user?.app_metadata ?? {}) } as Record<string, unknown>;
  meta.locator_review_note = note; // null clears it (app_metadata updates merge keys)
  await supabaseAdmin.auth.admin.updateUserById(userId, { app_metadata: meta });
}

interface LocatorPerson { id: string; email: string; full_name: string | null }

async function emailDecision(person: LocatorPerson, status: LocatorStatusValue, note: string | null): Promise<void> {
  const mail = await import("@/lib/welcomeEmail");
  const firstName = (person.full_name ?? "").split(" ")[0] || "there";
  if (status === "approved") await mail.sendLocatorApprovedEmail({ to: person.email, firstName });
  else if (status === "rejected") await mail.sendLocatorRejectedEmail({ to: person.email, firstName });
  else if (status === "changes_requested" && note) await mail.sendLocatorChangesRequestedEmail({ to: person.email, firstName, note });
}

/** After an admin changed locator_status: note, email and audit (best-effort, never throws). */
export async function afterLocatorDecision(
  adminId: string,
  person: LocatorPerson,
  decision: { status: LocatorStatusValue; previous: string | null; note?: string | null },
): Promise<void> {
  const note = decision.status === "changes_requested" ? decision.note?.trim() || null : null;
  try {
    await setReviewNote(person.id, note);
    if (decision.status !== decision.previous) await emailDecision(person, decision.status, note);
    await supabaseAdmin.from("audit_logs").insert({
      actor_id: adminId,
      action: "locator_status_changed",
      entity_type: "profiles",
      entity_id: person.id,
      before: { locator_status: decision.previous },
      after: { locator_status: decision.status, note },
      metadata: { user_email: person.email },
    });
  } catch (e) {
    console.error("[locator-review] follow-up failed:", e instanceof Error ? e.message : e);
  }
}

async function alertResubmission(userId: string, name: string, email: string): Promise<void> {
  try {
    await setReviewNote(userId, null);
    const { sendLocatorSignupAdminNotification } = await import("@/lib/welcomeEmail");
    await sendLocatorSignupAdminNotification({ name: `${name} (resubmitted)`, email });
  } catch (e) {
    console.error("[locator-review] resubmit follow-up failed:", e instanceof Error ? e.message : e);
  }
}

/**
 * A locator with requested changes saved their profile: once it is
 * complete, send the application back to review and alert the team.
 * Returns the new status when it changed.
 */
export async function resubmitIfChangesRequested(profile: {
  id: string; email: string; full_name: string | null; role: string; locator_status: string | null;
  phone?: string | null; address?: string | null; city?: string | null; state?: string | null; zip?: string | null;
}): Promise<string | null> {
  if (profile.role !== "locator" || profile.locator_status !== "changes_requested") return null;
  if (!locatorProfileComplete(profile)) return null;
  const { data } = await supabaseAdmin
    .from("profiles")
    .update({ locator_status: "pending_approval" })
    .eq("id", profile.id)
    .eq("locator_status", "changes_requested")
    .select("id");
  if (!data?.length) return null;
  await alertResubmission(profile.id, profile.full_name || profile.email, profile.email);
  return "pending_approval";
}

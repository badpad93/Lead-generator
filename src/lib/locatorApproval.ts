/*
 * Locator onboarding status (Phase 0B B4, Phase 1 ONB-01).
 *
 * A locator is always in exactly one of five states, shown on the
 * dashboard with a plain next step:
 *   incomplete        - profile details missing, not reviewable yet
 *   pending           - submitted, waiting for the team
 *   changes_requested - the team asked for changes (with a note)
 *   approved          - locator tools are unlocked
 *   rejected          - not approved
 *
 * Only "approved" unlocks locator tools; every server check compares
 * locator_status to "approved" exactly. Pure module, safe for client pages.
 */

export type LocatorState = "incomplete" | "pending" | "changes_requested" | "approved" | "rejected";
export type LocatorNoticeKind = LocatorState;

/** Values an admin may set on profiles.locator_status (free text column). */
export const LOCATOR_STATUS_VALUES = ["pending_approval", "changes_requested", "approved", "rejected"] as const;
export type LocatorStatusValue = (typeof LOCATOR_STATUS_VALUES)[number];

export interface LocatorAction {
  label: string;
  href: string;
}

export interface LocatorNotice {
  kind: LocatorNoticeKind;
  /** Short status label, e.g. "Pending review". */
  label: string;
  title: string;
  body: string;
  actions: LocatorAction[];
}

export interface LocatorProfileFields {
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
}

export const LOCATOR_STATE_LABELS: Record<LocatorState, string> = {
  incomplete: "Application incomplete",
  pending: "Pending review",
  changes_requested: "Changes requested",
  approved: "Approved",
  rejected: "Rejected",
};

/** The details a locator application needs before the team can review it. */
export function locatorProfileComplete(p: LocatorProfileFields | null | undefined): boolean {
  return Boolean(p?.phone && p.address && p.city && p.state && p.zip);
}

/** Which of the five states a locator is in. Null for non-locators. */
export function locatorState(
  role: string | null | undefined,
  locatorStatus: string | null | undefined,
  profile?: LocatorProfileFields | null,
): LocatorState | null {
  if (role !== "locator") return null;
  if (locatorStatus === "approved") return "approved";
  if (locatorStatus === "rejected") return "rejected";
  if (locatorStatus === "changes_requested") return "changes_requested";
  // profile undefined = caller does not know the details; do not claim incomplete.
  if (profile !== undefined && !locatorProfileComplete(profile)) return "incomplete";
  return "pending";
}

const PROFILE_ACTION: LocatorAction = { label: "Complete your profile", href: "/complete-profile" };

function noticeFor(state: LocatorState, reviewNote?: string | null): LocatorNotice {
  const label = LOCATOR_STATE_LABELS[state];
  switch (state) {
    case "incomplete":
      return {
        kind: state, label, title: "Finish Your Locator Application",
        body: "Add your phone number and address so our team can review your application. Location listings and the free Lead Generator unlock once you're approved. There's nothing to pay.",
        actions: [PROFILE_ACTION],
      };
    case "changes_requested":
      return {
        kind: state, label, title: "Changes Requested",
        body: `Our team reviewed your locator application and asked for a few changes${reviewNote ? `: "${reviewNote}"` : ". Check the email we sent for details"}. Update your profile and we'll review it again right away.`,
        actions: [{ label: "Update your profile", href: "/complete-profile" }],
      };
    case "approved":
      return {
        kind: state, label, title: "You're Approved",
        body: "Your locator account is active. Browse what operators are asking for, list the locations you've secured, and build prospect lists with the free Lead Generator.",
        actions: [
          { label: "See operator requests", href: "/browse-requests" },
          { label: "List a location", href: "/my-listings" },
          { label: "Open Lead Generator", href: "/tools/lead-generator" },
        ],
      };
    case "rejected":
      return {
        kind: state, label, title: "Locator Application Not Approved",
        body: "Your locator application wasn't approved, so locator tools, including the free Lead Generator, aren't available on this account. If you believe this is a mistake, reply to the decision email you received and our team will take another look.",
        actions: [],
      };
    default:
      return {
        kind: "pending", label, title: "Account Under Review",
        body: "Your locator account is pending approval. Our team will review your account and email you once you're approved. Location listings and the free Lead Generator unlock as soon as you're approved. There's nothing to pay.",
        actions: [],
      };
  }
}

/** Status message and next steps for a locator; null for other roles. */
export function locatorStatusNotice(
  role: string | null | undefined,
  locatorStatus: string | null | undefined,
  profile?: LocatorProfileFields | null,
  reviewNote?: string | null,
): LocatorNotice | null {
  const state = locatorState(role, locatorStatus, profile);
  return state ? noticeFor(state, reviewNote) : null;
}

/** Guidance for a locator who is not yet approved; null when none applies. */
export function locatorApprovalNotice(
  role: string | null | undefined,
  locatorStatus: string | null | undefined,
  profile?: LocatorProfileFields | null,
  reviewNote?: string | null,
): LocatorNotice | null {
  const n = locatorStatusNotice(role, locatorStatus, profile, reviewNote);
  return n && n.kind !== "approved" ? n : null;
}

/** Text for the Lead Generator card when a locator can't use it yet. */
export function leadGeneratorLockedText(notice: LocatorNotice): string {
  return notice.kind === "rejected"
    ? "Not available on this account"
    : "Included free once your locator account is approved";
}

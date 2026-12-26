/*
 * Owner decision B4 (Phase 0B): the free Lead Generator is for APPROVED
 * locators. Pending and refused locators get clear guidance instead of a
 * dead-end link or a payment prompt. Pure module, safe for client pages.
 */

export type LocatorNoticeKind = "pending" | "rejected";

export interface LocatorNotice {
  kind: LocatorNoticeKind;
  title: string;
  body: string;
}

/** Guidance for a locator who is not yet approved; null when none applies. */
export function locatorApprovalNotice(
  role: string | null | undefined,
  locatorStatus: string | null | undefined,
): LocatorNotice | null {
  if (role !== "locator" || locatorStatus === "approved") return null;
  if (locatorStatus === "rejected") {
    return {
      kind: "rejected",
      title: "Locator Application Not Approved",
      body:
        "Your locator application wasn't approved, so locator tools, including the free Lead Generator, aren't available on this account. If you believe this is a mistake, reply to the decision email you received and our team will take another look.",
    };
  }
  return {
    kind: "pending",
    title: "Account Under Review",
    body:
      "Your locator account is pending approval. Our team will review your account and email you once you're approved. Location listings and the free Lead Generator unlock as soon as you're approved. There's nothing to pay.",
  };
}

/** Text for the Lead Generator card when a locator can't use it yet. */
export function leadGeneratorLockedText(notice: LocatorNotice): string {
  return notice.kind === "rejected"
    ? "Not available on this account"
    : "Included free once your locator account is approved";
}

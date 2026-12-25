import { createResend } from "@/lib/monitoring/resend";

const FROM_EMAIL = process.env.FROM_EMAIL || "onboarding@bytebitevending.com";
const ADMIN_EMAIL = "james@apexaivending.com";

function getResend() {
  return createResend(process.env.RESEND_API_KEY);
}

interface SaleParams {
  to: string;
  listingTitle: string;
  amount: number;
  buyerEmail: string;
}

export async function sendMarketplaceSaleEmail(params: SaleParams) {
  const { to, listingTitle, amount, buyerEmail } = params;
  const formattedAmount = `$${amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
  const platformFee = `$${(amount * 0.15).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
  const payout = `$${(amount * 0.85).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;

  await getResend().emails.send({
    from: FROM_EMAIL,
    to,
    subject: `Your listing sold! — ${listingTitle}`,
    html: `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;padding:32px 24px;">
        <h1 style="color:#16a34a;font-size:22px;margin:0 0 20px;">Your Listing Has Been Sold!</h1>
        <p style="color:#374151;font-size:14px;line-height:1.6;">
          Great news — <strong>${listingTitle}</strong> has been purchased by ${buyerEmail}.
        </p>
        <table style="width:100%;border-collapse:collapse;margin:20px 0;">
          <tr><td style="padding:8px 0;color:#6b7280;font-size:13px;">Sale Price</td><td style="padding:8px 0;text-align:right;font-weight:600;color:#111;">${formattedAmount}</td></tr>
          <tr><td style="padding:8px 0;color:#6b7280;font-size:13px;">Platform Fee (15%)</td><td style="padding:8px 0;text-align:right;color:#111;">-${platformFee}</td></tr>
          <tr style="border-top:1px solid #e5e7eb;"><td style="padding:8px 0;color:#111;font-weight:600;font-size:14px;">Your Payout</td><td style="padding:8px 0;text-align:right;font-weight:700;color:#16a34a;font-size:16px;">${payout}</td></tr>
        </table>
        <p style="color:#6b7280;font-size:13px;line-height:1.6;">
          Your payout will be sent to you via your preferred payout method on file. Please ensure your payout details are up to date in your profile settings.
        </p>
        <p style="color:#9ca3af;font-size:12px;margin-top:32px;">— VendingConnector Marketplace</p>
      </div>
    `,
  });
}

interface PurchaseParams {
  to: string;
  listingTitle: string;
  amount: number;
  listingType: string;
  location: string;
}

export async function sendMarketplacePurchaseEmail(params: PurchaseParams) {
  const { to, listingTitle, amount, listingType, location } = params;
  const formattedAmount = `$${amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
  const typeLabel = listingType === "lead" ? "Vending Lead" : listingType === "location" ? "Location" : "Route";

  await getResend().emails.send({
    from: FROM_EMAIL,
    to,
    subject: `Purchase Confirmed — ${listingTitle}`,
    html: `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;padding:32px 24px;">
        <h1 style="color:#16a34a;font-size:22px;margin:0 0 20px;">Purchase Confirmed!</h1>
        <p style="color:#374151;font-size:14px;line-height:1.6;">
          You've successfully purchased the following listing:
        </p>
        <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:16px;margin:20px 0;">
          <p style="margin:0 0 8px;font-weight:600;color:#111;">${listingTitle}</p>
          <p style="margin:0 0 4px;color:#6b7280;font-size:13px;">Type: ${typeLabel}</p>
          <p style="margin:0 0 4px;color:#6b7280;font-size:13px;">Location: ${location}</p>
          <p style="margin:0;font-weight:600;color:#111;font-size:16px;">${formattedAmount}</p>
        </div>
        <p style="color:#374151;font-size:14px;line-height:1.6;">
          The seller has been notified and will provide any additional details. If you have questions, please contact us.
        </p>
        <p style="color:#9ca3af;font-size:12px;margin-top:32px;">— VendingConnector Marketplace</p>
      </div>
    `,
  });
}

interface AdminPayoutNotificationParams {
  purchaseId: string;
  listingTitle: string;
  saleAmount: number;
  platformFee: number;
  sellerPayout: number;
  /** Seller's company name, falling back to their name. */
  recipientBusinessName: string;
  /** Masked destination from maskedPayoutIdentifier(); never full numbers. */
  maskedAccount: string | null;
  payoutStatus: string;
}

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://vendingconnector.com").replace(/\/$/, "");
}

/** Short, human-quotable payout reference derived from the purchase id. */
export function payoutReference(purchaseId: string): string {
  return `MP-${purchaseId.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

const HTML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

function escapeHtml(v: string): string {
  return v.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c] ?? c);
}

/**
 * Phase 0A (owner decision 1): the admin payout email carries only a
 * reference, the recipient business, amounts, status, a MASKED account
 * identifier and a link to the authenticated payout workflow. Full bank
 * account and routing numbers are viewable only there (admin-only, every
 * reveal audit-logged).
 */
export function renderMarketplacePayoutNotification(params: AdminPayoutNotificationParams): { subject: string; html: string } {
  const { purchaseId, listingTitle, saleAmount, platformFee, sellerPayout, recipientBusinessName, maskedAccount, payoutStatus } = params;
  const fmt = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
  const ref = payoutReference(purchaseId);
  const link = `${siteUrl()}/admin/marketplace/sale-payouts?purchase=${encodeURIComponent(purchaseId)}`;
  const destination = maskedAccount
    ? escapeHtml(maskedAccount)
    : `<span style="color:#92400e;font-weight:600;">No payout details on file. Contact the seller from the payout workflow.</span>`;
  const row = (label: string, value: string, strong = false) =>
    `<tr><td style="padding:4px 8px;color:#6b7280;">${label}</td><td style="padding:4px 8px;${strong ? "font-weight:700;" : ""}">${value}</td></tr>`;

  const html = `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;padding:32px 24px;">
        <div style="margin-bottom:20px;"><span style="font-size:18px;font-weight:700;color:#16a34a;">Vending Connector</span></div>
        <div style="background:#dbeafe;border:1px solid #93c5fd;border-radius:8px;padding:14px;margin-bottom:20px;">
          <p style="margin:0;color:#1e40af;font-size:15px;font-weight:700;">Marketplace sale: seller payout required</p>
        </div>
        <table style="width:100%;font-size:14px;color:#374151;border-collapse:collapse;">
          ${row("Payout reference", ref, true)}
          ${row("Recipient", escapeHtml(recipientBusinessName))}
          ${row("Payout amount", fmt(sellerPayout), true)}
          ${row("Payment status", escapeHtml(payoutStatus))}
          ${row("Pay to", destination)}
          ${row("Listing", escapeHtml(listingTitle))}
          ${row("Sale / platform fee", `${fmt(saleAmount)} / ${fmt(platformFee)}`)}
        </table>
        <p style="margin:24px 0;">
          <a href="${link}" style="background:#16a34a;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:600;font-size:14px;">Open payout workflow</a>
        </p>
        <p style="color:#6b7280;font-size:12px;line-height:1.6;">
          Full bank details are shown only in the payout workflow to signed-in admins. They are never sent by email.
        </p>
        <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0;">
        <p style="color:#9ca3af;font-size:11px;">Vending Connector — vendingconnector.com</p>
      </div>
    `;
  return { subject: `Marketplace payout required — ${ref} — ${listingTitle}`, html };
}

export async function sendMarketplacePayoutNotification(params: AdminPayoutNotificationParams) {
  const { subject, html } = renderMarketplacePayoutNotification(params);
  await getResend().emails.send({ from: FROM_EMAIL, to: ADMIN_EMAIL, subject, html });
}

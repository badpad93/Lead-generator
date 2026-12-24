import { createResend } from "@/lib/monitoring/resend";
import { Resend } from "resend";
import { renderCredentialsEmailHtml, type CredentialRow } from "./render";

export { isValidHttpUrl, renderCredentialsEmailHtml, type CredentialRow } from "./render";

/**
 * Send Credentials — transactional email builder + sender.
 *
 * Security notes
 *   * SEC-19: no password is ever placed in the email. The platform
 *     account gets a one-time Supabase password-setup (recovery) link;
 *     other systems' initial passwords are shared by the manager
 *     directly.
 *   * The renderer lives in ./render.ts (pure) so the admin preview
 *     uses the same code path.
 */

const FROM = process.env.FROM_EMAIL || "onboarding@bytebitevending.com";
const REPLY_TO = process.env.CREDENTIALS_REPLY_TO || "james@apexaivending.com";

let _resend: Resend | null = null;
function getResend(): Resend {
  if (!_resend) {
    const key = process.env.RESEND_API_KEY;
    if (!key) throw new Error("RESEND_API_KEY not configured");
    _resend = createResend(key);
  }
  return _resend;
}

/**
 * Send the credentials email via Resend. Throws on failure so the
 * calling route can surface an actionable error to the admin.
 * NEVER logs the body (it may carry a one-time password-setup link).
 */
export async function sendCredentialsEmail(args: {
  toEmail: string;
  recipient_name: string | null;
  credentials: CredentialRow[];
  password_setup_url?: string | null;
}): Promise<{ id: string | null }> {
  const html = renderCredentialsEmailHtml({
    recipient_name: args.recipient_name,
    // Re-map so nothing beyond the three display fields can reach the body.
    credentials: args.credentials.map((c) => ({
      system_name: c.system_name,
      login_url: c.login_url ?? null,
      username: c.username,
    })),
    password_setup_url: args.password_setup_url ?? null,
    reply_to: REPLY_TO,
  });

  const result = await getResend().emails.send({
    from: FROM,
    to: [args.toEmail],
    replyTo: REPLY_TO,
    subject: "Welcome to Vending Connector / Apex AI Vending — Your Account Access",
    html,
  });

  if (result.error) {
    // Do NOT include the request body in the error — it carries a
    // one-time password-setup link.
    throw new Error(`Resend rejected credentials email: ${result.error.message}`);
  }
  return { id: result.data?.id ?? null };
}

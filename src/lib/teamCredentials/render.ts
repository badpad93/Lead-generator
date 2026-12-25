/**
 * Send Credentials — pure email renderer (no SDK imports), shared by the
 * server sender (./emails.ts) and the admin preview in
 * src/app/sales/team/SendCredentialsModal.tsx.
 *
 * SEC-19: the rendered email never contains a password. Every string that
 * ends up in HTML is HTML-escaped.
 */

/**
 * SEC-19: a credential row carries NO password. Passwords are never sent
 * by email: the platform account gets a one-time password-setup link, and
 * any other system's initial password is shared by the manager directly.
 */
export interface CredentialRow {
  system_name: string;
  login_url?: string | null;
  username: string;
}

export function isValidHttpUrl(u: string | null | undefined): boolean {
  if (!u) return true; // empty/null is allowed
  try {
    const parsed = new URL(u);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

// Minimal HTML escape — values may contain <, >, &, ", ' and we must not
// break the markup or leak markup into the rendered value.
function esc(s: string | null | undefined): string {
  if (s == null) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderPasswordSection(setupUrl: string | null): string {
  const link = setupUrl && isValidHttpUrl(setupUrl)
    ? `<p style="line-height:1.6;color:#374151;margin:0 0 12px">
      <a href="${esc(setupUrl)}" style="display:inline-block;background:#16A34A;color:#fff;text-decoration:none;font-weight:600;padding:10px 18px;border-radius:8px">Set your Vending Connector password</a>
    </p>
    <p style="line-height:1.6;color:#6b7280;font-size:13px;margin:0 0 12px">
      This secure link can be used once and expires soon. If it has expired, use “Forgot password” on the Vending Connector login page.
    </p>`
    : "";
  return `<div style="margin:20px 0 12px">
    ${link}
    <p style="line-height:1.6;color:#374151;margin:0 0 12px">
      For your security, passwords are never sent by email. For any other system listed above, your manager will share your initial password with you directly — please change it when you first sign in.
    </p>
  </div>`;
}

function firstNameFromFull(full: string | null | undefined): string {
  if (!full) return "there";
  const cut = full.trim().split(/\s+/)[0];
  return cut || "there";
}

/**
 * Renders the full HTML body an admin will see in Preview and the
 * team member will receive. Pure, so the server send and the
 * client-side preview share one implementation.
 */
export function renderCredentialsEmailHtml(args: {
  recipient_name: string | null;
  credentials: CredentialRow[];
  /** One-time Supabase recovery link for the platform account, if any. */
  password_setup_url?: string | null;
  reply_to?: string | null;
}): string {
  const first = firstNameFromFull(args.recipient_name);
  const passwordSection = renderPasswordSection(args.password_setup_url ?? null);
  const footer = args.reply_to
    ? `<p style="color:#888;font-size:11px;margin-top:32px;border-top:1px solid #eee;padding-top:12px;line-height:1.6">
      This message is from Vending Connector / Apex AI Vending LLP.<br>
      Questions? Reply to this email or contact <a href="mailto:${esc(args.reply_to)}" style="color:#16A34A">${esc(args.reply_to)}</a>.
    </p>`
    : "";

  const credentialSections = args.credentials
    .map((c) => {
      const url = c.login_url && c.login_url.trim()
        ? `<div style="margin:6px 0"><span style="color:#6b7280;font-size:12px;text-transform:uppercase;letter-spacing:.06em;font-weight:600">Login</span><br><a href="${esc(c.login_url)}" style="color:#16A34A;word-break:break-all">${esc(c.login_url)}</a></div>`
        : "";
      return `
        <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;padding:16px;margin:12px 0">
          <div style="font-size:15px;font-weight:700;color:#111827;margin-bottom:6px">${esc(c.system_name)}</div>
          ${url}
          <div style="margin:6px 0"><span style="color:#6b7280;font-size:12px;text-transform:uppercase;letter-spacing:.06em;font-weight:600">Username</span><br><span style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#111827">${esc(c.username)}</span></div>
        </div>`;
    })
    .join("");

  return `<div style="font-family:-apple-system,'Segoe UI',Inter,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#111">
    <div style="margin-bottom:20px">
      <div style="font-size:11px;font-weight:700;letter-spacing:0.15em;color:#16A34A;text-transform:uppercase">
        Vending Connector · Apex AI Vending
      </div>
    </div>
    <h1 style="font-size:22px;font-weight:700;color:#0A0A0A;margin:0 0 12px">Welcome to the team, ${esc(first)} 👋</h1>
    <p style="line-height:1.6;color:#374151;margin:0 0 12px">
      Congratulations again on your new journey with Vending Connector / Apex AI Vending — we're excited to have you on board.
    </p>
    <p style="line-height:1.6;color:#374151;margin:0 0 16px">
      To get started, please use the links and usernames below to access the systems you'll need for your role.
    </p>

    ${credentialSections}
    ${passwordSection}

    <p style="line-height:1.6;color:#374151;margin:20px 0 12px">
      You will also need to check your email for information regarding your <strong>training session</strong>.
    </p>
    <p style="line-height:1.6;color:#374151;margin:0 0 12px">
      Please make sure you can successfully access each of the systems above before your training session. If you experience any issues logging in, let your manager know.
    </p>
    <p style="line-height:1.6;color:#374151;margin:20px 0 0">
      Looking forward to working with you and helping you get started.<br><br>
      — The Vending Connector / Apex AI Vending Team
    </p>

    ${footer}
  </div>`;
}

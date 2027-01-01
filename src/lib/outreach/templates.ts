import { escapeHtml } from "@/lib/commerce/quoteEmail";
import { APPROVED_BOOKING_URL } from "./config";

/**
 * Apex founder outreach: the three founder-approved emails.
 *
 * The copy below is the approved wording, kept exactly (including its mix of
 * straight and curly apostrophes). Only personalization, accessible HTML,
 * the signature and the legal footer are added. Changing any sentence means
 * a new version number and a new approval.
 */

export type TemplateKey = "welcome" | "meeting_confirmed" | "post_intro";
export type AssetKey = "signature" | "program_booklet" | "vendera_spec" | "umwsb_application";

/** Content id of the branded signature image attached inline to every email. */
export const SIGNATURE_CONTENT_ID = "apex-signature";

type Inline = string | { href: "booking"; text: string };
type Block = { p: Inline[] } | { ul: string[] } | { ol: Inline[][] };

interface TemplateDef {
  version: number;
  subject: string;
  /** Files the email must carry; sending is held if any fails validation. */
  assets: AssetKey[];
  /** Why the reader got this email, shown in the footer. */
  reason: string;
  body: (v: { meetingDay: string; meetingTime: string }) => Block[];
}

const TEMPLATES: Record<TemplateKey, TemplateDef> = {
  welcome: {
    version: 1,
    subject: "Welcome to Apex AI Vending — Let's connect",
    assets: ["signature"],
    reason: "You’re receiving this email because you created an account on Vending Connector.",
    body: () => [
      { p: ["Thanks for signing up! My name is James Padden, and I’m the founder of Apex AI Vending. I wanted to personally reach out, introduce myself, and offer you the opportunity to meet with me one-on-one."] },
      { p: ["Whether you're exploring vending for the first time or looking to expand an existing business, I'd love to learn more about your goals and how we can help you achieve them."] },
      { p: ["One of the programs I’d love to share with you is our 0 Down 10/10/10 Program, which includes:"] },
      { ul: ["10 AI-powered vending machines", "Location placement assistance for 10 locations", "Up to 10 years of financing for qualified applicants"] },
      { p: ["We can also walk through startup costs, potential revenue, machine technology, location strategy, and what the day-to-day operations of owning a vending business look like."] },
      { p: ["There’s no obligation whatsoever. My goal is to answer your questions and help you determine whether this is the right opportunity for you."] },
      { p: [{ href: "booking", text: "Schedule a One-on-One Meeting With Me" }] },
      { p: ["You’re also welcome to reply directly to this email with any questions."] },
      { p: ["I look forward to getting to know you!"] },
    ],
  },
  meeting_confirmed: {
    version: 1,
    subject: "Confirming Our Upcoming Call | Apex AI Vending",
    assets: ["signature", "program_booklet", "vendera_spec"],
    reason: "You’re receiving this email because you scheduled a call with Apex AI Vending.",
    body: ({ meetingDay, meetingTime }) => [
      { p: [`Thanks for scheduling a time to connect! I’m looking forward to speaking with you on ${meetingDay} at ${meetingTime}.`] },
      { p: ["During our call, we’ll discuss:"] },
      {
        ul: [
          "Your goals and experience in the vending industry",
          "Our AI-powered machines and location placement services",
          "The 10/10/10 Program, financing options and potential startup costs",
          "What owning and operating a vending business looks like",
        ],
      },
      { p: ["I’ve included our program booklet and VendEra machine specifications so you can get familiar with the opportunity before we talk. No preparation is necessary. Bring any questions you have, and we’ll walk through everything together."] },
      { p: ["Looking forward to it!"] },
    ],
  },
  post_intro: {
    version: 1,
    subject: "Your Next Steps | Apex AI Vending",
    assets: ["signature", "umwsb_application", "program_booklet", "vendera_spec"],
    reason: "You’re receiving this email because you spoke with Apex AI Vending about financing.",
    body: () => [
      { p: ["It was great connecting with you! I’m excited to help you take the next steps toward building your vending business."] },
      { p: ["To keep things moving, I’ve attached the United Midwest Savings Bank financing application, our program booklet and VendEra specifications."] },
      { p: ["Here’s what I recommend next:"] },
      {
        ol: [
          ["Complete the financing application and submit it directly through the bank’s secure upload option inside the form. Please don’t email completed banking forms, personal identification or account details."],
          [{ href: "booking", text: "Schedule a strategy call" }, " so we can review your business plan, equipment selection, location strategy, estimated operating costs and financing needs."],
          ["Start gathering your business registration information, any applicable permits or licenses, and insurance quotes. We can review what applies to your specific business together."],
        ],
      },
      { p: ["We’ll use the strategy call to work through your projected income and expenses and prepare the information the lender needs. All financing is subject to lender review and approval."] },
      { p: ["I look forward to helping you move forward!"] },
    ],
  },
};

export interface SignatureText {
  name: string;
  title: string;
  email: string;
  /** Left out until the owner confirms the number on the branded signature. */
  phone: string | null;
}

export const SIGNATURE_TEXT: SignatureText = {
  name: "James Padden",
  title: "Founder, Apex AI Vending",
  email: "james@apexaivending.com",
  phone: null,
};

export interface RenderInput {
  firstName: string | null | undefined;
  /** Required for meeting_confirmed: the call start and the invitee's time zone. */
  meeting?: { startUtc: string; timeZone: string | null | undefined };
  postalAddress: string;
  unsubscribeUrl: string;
}

export interface RenderedEmail {
  template: TemplateKey;
  /** Stable id stored with every send, e.g. `apex.welcome.v1`. */
  templateVersion: string;
  subject: string;
  html: string;
  text: string;
  assets: AssetKey[];
}

const FALLBACK_TIME_ZONE = "America/New_York";

/**
 * Letters, spaces, apostrophes, periods and hyphens only; anything else is
 * dropped, and a dot between letters becomes a space so a "name" such as
 * `evil.com` cannot turn into a link in the reader's mail app.
 */
export function cleanFirstName(raw: string | null | undefined): string {
  // Markup, a URL or an email address is not a name: greet without one.
  if (/[<>/\\:@{}[\]=]/.test(raw ?? "")) return "there";
  const s = (raw ?? "")
    .normalize("NFC")
    .replace(/[^\p{L}\p{M}' .-]/gu, "")
    .replace(/(?<=\p{L})\.(?=\p{L})/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40)
    .trim();
  return s || "there";
}

function validTimeZone(tz: string | null | undefined): string {
  if (!tz) return FALLBACK_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return FALLBACK_TIME_ZONE;
  }
}

/** `Tuesday, March 9, 2027` and `2:30 PM EST` in the invitee's zone (Eastern if unknown). */
export function formatMeeting(startUtc: string, timeZone: string | null | undefined): { day: string; time: string } {
  const at = new Date(startUtc);
  if (Number.isNaN(at.getTime())) throw new Error("invalid meeting start time");
  const tz = validTimeZone(timeZone);
  const day = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(at);
  const time = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(at);
  return { day, time };
}

function httpsUrl(value: string): string {
  const u = new URL(value);
  if (u.protocol !== "https:" && !(u.protocol === "http:" && (u.hostname === "127.0.0.1" || u.hostname === "localhost"))) {
    throw new Error("links must use https");
  }
  return u.toString();
}

const P = 'style="margin:0 0 16px;color:#1f2937;font-size:15px;line-height:1.6;"';
const LINK = 'style="color:#15803d;font-weight:600;text-decoration:underline;"';

function inlineHtml(parts: Inline[]): string {
  return parts.map((x) => (typeof x === "string" ? escapeHtml(x) : `<a href="${escapeHtml(APPROVED_BOOKING_URL)}" ${LINK}>${escapeHtml(x.text)}</a>`)).join("");
}

function inlineText(parts: Inline[]): string {
  return parts.map((x) => (typeof x === "string" ? x : `${x.text} (${APPROVED_BOOKING_URL})`)).join("");
}

function blockHtml(b: Block): string {
  if ("p" in b) return `<p ${P}>${inlineHtml(b.p)}</p>`;
  const tag = "ul" in b ? "ul" : "ol";
  const items = "ul" in b ? b.ul.map((s) => [s] as Inline[]) : b.ol;
  return `<${tag} style="margin:0 0 16px;padding-left:22px;color:#1f2937;font-size:15px;line-height:1.6;">${items.map((i) => `<li style="margin:0 0 6px;">${inlineHtml(i)}</li>`).join("")}</${tag}>`;
}

function blockText(b: Block): string {
  if ("p" in b) return inlineText(b.p);
  if ("ul" in b) return b.ul.map((s) => `• ${s}`).join("\n");
  return b.ol.map((i, n) => `${n + 1}. ${inlineText(i)}`).join("\n");
}

function signatureLines(): string[] {
  return [SIGNATURE_TEXT.name, SIGNATURE_TEXT.title, SIGNATURE_TEXT.phone, SIGNATURE_TEXT.email].filter((x): x is string => !!x);
}

export function renderOutreachEmail(template: TemplateKey, input: RenderInput): RenderedEmail {
  const def = TEMPLATES[template];
  const name = cleanFirstName(input.firstName);
  let meetingDay = "";
  let meetingTime = "";
  if (template === "meeting_confirmed") {
    if (!input.meeting) throw new Error("meeting time required");
    ({ day: meetingDay, time: meetingTime } = formatMeeting(input.meeting.startUtc, input.meeting.timeZone));
  }
  const postal = input.postalAddress.replace(/\s+/g, " ").trim();
  if (!postal) throw new Error("postal address required");
  const unsubscribe = httpsUrl(input.unsubscribeUrl);
  const blocks = def.body({ meetingDay, meetingTime });

  const html = [
    '<div style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;">',
    `<p ${P}>Hey ${escapeHtml(name)},</p>`,
    ...blocks.map(blockHtml),
    `<p ${P}>Warm regards,<br>${escapeHtml(SIGNATURE_TEXT.name)}</p>`,
    `<p style="margin:0 0 24px;"><img src="cid:${SIGNATURE_CONTENT_ID}" alt="${escapeHtml(signatureLines().join(", "))}" style="display:block;max-width:360px;width:100%;height:auto;border:0;"></p>`,
    '<hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0 12px;">',
    `<p style="margin:0 0 6px;color:#6b7280;font-size:12px;line-height:1.5;">${escapeHtml(def.reason)} Apex AI Vending, ${escapeHtml(postal)}.</p>`,
    `<p style="margin:0;color:#6b7280;font-size:12px;line-height:1.5;"><a href="${escapeHtml(unsubscribe)}" style="color:#6b7280;text-decoration:underline;">Unsubscribe from these emails</a></p>`,
    "</div>",
  ].join("\n");

  const text = [
    `Hey ${name},`,
    ...blocks.map(blockText),
    `Warm regards,\n${SIGNATURE_TEXT.name}`,
    signatureLines().join("\n"),
    "--",
    `${def.reason} Apex AI Vending, ${postal}.`,
    `Unsubscribe from these emails: ${unsubscribe}`,
  ].join("\n\n");

  return { template, templateVersion: templateVersionId(template), subject: def.subject, html, text, assets: [...def.assets] };
}

/** The stored id of the current approved copy, e.g. `apex.welcome.v1`. */
export function templateVersionId(template: TemplateKey): string {
  return `apex.${template}.v${TEMPLATES[template].version}`;
}

export function templateAssets(template: TemplateKey): AssetKey[] {
  return [...TEMPLATES[template].assets];
}

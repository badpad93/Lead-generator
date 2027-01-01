import { describe, it, expect } from "vitest";
import { renderOutreachEmail, cleanFirstName, formatMeeting, templateAssets, SIGNATURE_CONTENT_ID, type TemplateKey } from "./templates";
import { APPROVED_BOOKING_URL } from "./config";

/** Synthetic values only: no real customer, address or meeting. */
const BASE = { firstName: "Taylor", postalAddress: "100 Example Way, Suite 1, Testville, OH 00000", unsubscribeUrl: "https://vendingconnector.com/unsubscribe/synthetic-token" };
const MEETING = { startUtc: "2027-03-15T18:00:00Z", timeZone: "America/New_York" };

function render(t: TemplateKey, over: Partial<Parameters<typeof renderOutreachEmail>[1]> = {}) {
  return renderOutreachEmail(t, { ...BASE, meeting: MEETING, ...over });
}

function hrefs(html: string): string[] {
  return [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
}

/** Approved sentences, verbatim, that each email must contain. */
const APPROVED: Record<TemplateKey, string[]> = {
  welcome: [
    "Thanks for signing up! My name is James Padden, and I’m the founder of Apex AI Vending. I wanted to personally reach out, introduce myself, and offer you the opportunity to meet with me one-on-one.",
    "Whether you're exploring vending for the first time or looking to expand an existing business, I'd love to learn more about your goals and how we can help you achieve them.",
    "One of the programs I’d love to share with you is our 0 Down 10/10/10 Program, which includes:",
    "10 AI-powered vending machines",
    "Location placement assistance for 10 locations",
    "Up to 10 years of financing for qualified applicants",
    "We can also walk through startup costs, potential revenue, machine technology, location strategy, and what the day-to-day operations of owning a vending business look like.",
    "There’s no obligation whatsoever. My goal is to answer your questions and help you determine whether this is the right opportunity for you.",
    "Schedule a One-on-One Meeting With Me",
    "You’re also welcome to reply directly to this email with any questions.",
    "I look forward to getting to know you!",
  ],
  meeting_confirmed: [
    "Thanks for scheduling a time to connect! I’m looking forward to speaking with you on Monday, March 15, 2027 at 2:00 PM EDT.",
    "During our call, we’ll discuss:",
    "Your goals and experience in the vending industry",
    "Our AI-powered machines and location placement services",
    "The 10/10/10 Program, financing options and potential startup costs",
    "What owning and operating a vending business looks like",
    "I’ve included our program booklet and VendEra machine specifications so you can get familiar with the opportunity before we talk. No preparation is necessary. Bring any questions you have, and we’ll walk through everything together.",
    "Looking forward to it!",
  ],
  post_intro: [
    "It was great connecting with you! I’m excited to help you take the next steps toward building your vending business.",
    "To keep things moving, I’ve attached the United Midwest Savings Bank financing application, our program booklet and VendEra specifications.",
    "Here’s what I recommend next:",
    "Complete the financing application and submit it directly through the bank’s secure upload option inside the form. Please don’t email completed banking forms, personal identification or account details.",
    "Schedule a strategy call",
    " so we can review your business plan, equipment selection, location strategy, estimated operating costs and financing needs.",
    "Start gathering your business registration information, any applicable permits or licenses, and insurance quotes. We can review what applies to your specific business together.",
    "We’ll use the strategy call to work through your projected income and expenses and prepare the information the lender needs. All financing is subject to lender review and approval.",
    "I look forward to helping you move forward!",
  ],
};

const SUBJECTS: Record<TemplateKey, string> = {
  welcome: "Welcome to Apex AI Vending — Let's connect",
  meeting_confirmed: "Confirming Our Upcoming Call | Apex AI Vending",
  post_intro: "Your Next Steps | Apex AI Vending",
};

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

describe.each(Object.keys(APPROVED) as TemplateKey[])("%s email", (t) => {
  const email = render(t);
  it("keeps the approved subject and every approved sentence, in text and HTML", () => {
    expect(email.subject).toBe(SUBJECTS[t]);
    for (const s of APPROVED[t]) {
      expect(email.text, s).toContain(s);
      expect(email.html, s).toContain(escape(s));
    }
    expect(email.text.startsWith("Hey Taylor,")).toBe(true);
    expect(email.text).toContain("Warm regards,\nJames Padden");
  });
  it("links only to the approved booking page and the unsubscribe page", () => {
    const links = hrefs(email.html);
    expect(links.filter((h) => h !== BASE.unsubscribeUrl).every((h) => h === APPROVED_BOOKING_URL)).toBe(true);
    expect(links).toContain(BASE.unsubscribeUrl);
    if (t !== "meeting_confirmed") expect(links).toContain(APPROVED_BOOKING_URL);
  });
  it("shows the inline signature image with a plain-text signature and the legal footer", () => {
    expect(email.html).toContain(`src="cid:${SIGNATURE_CONTENT_ID}"`);
    expect(email.html).toMatch(/<img [^>]*alt="James Padden, Founder, Apex AI Vending, james@apexaivending.com"/);
    expect(email.text).toContain("James Padden\nFounder, Apex AI Vending\njames@apexaivending.com");
    expect(email.text).toContain(`Apex AI Vending, ${BASE.postalAddress}.`);
    expect(email.text).toContain(`Unsubscribe from these emails: ${BASE.unsubscribeUrl}`);
  });
  it("carries a versioned template id and its required files", () => {
    expect(email.templateVersion).toBe(`apex.${t}.v1`);
    expect(email.assets).toEqual(templateAssets(t));
    expect(email.assets[0]).toBe("signature");
  });
});

describe("approved attachments per email", () => {
  it("matches the founder's approval", () => {
    expect(templateAssets("welcome")).toEqual(["signature"]);
    expect(templateAssets("meeting_confirmed")).toEqual(["signature", "program_booklet", "vendera_spec"]);
    expect(templateAssets("post_intro")).toEqual(["signature", "umwsb_application", "program_booklet", "vendera_spec"]);
  });
});

describe("personalization is safe", () => {
  it("strips markup, links and control characters from the first name", () => {
    for (const bad of ['<script>alert(1)</script>', '"><img src=x onerror=alert(1)>', "javascript:alert(1)", "evil.com", "https://evil.example/x", "Ann\r\nBcc: x@y.z"]) {
      const e = render("welcome", { firstName: bad });
      expect(e.html).not.toMatch(/<script|<img src=x|onerror|javascript:|https?:\/\/evil|evil\.com/i);
      expect(e.text).not.toMatch(/<|>|javascript:|evil\.com|https?:\/\/evil|\r|Bcc:/);
    }
    expect(cleanFirstName('"><img src=x onerror=alert(1)>')).toBe("there");
    expect(cleanFirstName("https://evil.example/x")).toBe("there");
    expect(cleanFirstName("evil.com")).toBe("evil com");
  });
  it("keeps real names and falls back to a greeting without one", () => {
    expect(cleanFirstName("  Mary-Jane  ")).toBe("Mary-Jane");
    expect(cleanFirstName("José")).toBe("José");
    expect(cleanFirstName("O'Neil")).toBe("O'Neil");
    expect(cleanFirstName("")).toBe("there");
    expect(cleanFirstName(null)).toBe("there");
    expect(cleanFirstName("<>")).toBe("there");
    expect(render("welcome", { firstName: "" }).text.startsWith("Hey there,")).toBe(true);
    expect(render("welcome", { firstName: "O'Neil" }).html).toContain("Hey O&#39;Neil,");
  });
  it("escapes the postal address and refuses unsafe unsubscribe links", () => {
    expect(render("welcome", { postalAddress: "1 <b>Main</b> St" }).html).toContain("1 &lt;b&gt;Main&lt;/b&gt; St");
    expect(() => render("welcome", { unsubscribeUrl: "javascript:alert(1)" })).toThrow();
    expect(() => render("welcome", { unsubscribeUrl: "http://vendingconnector.com/u/x" })).toThrow();
    expect(() => render("welcome", { postalAddress: "  " })).toThrow();
  });
});

describe("meeting time", () => {
  it("uses the invitee's zone across daylight saving changes", () => {
    expect(formatMeeting("2027-03-13T19:00:00Z", "America/New_York")).toEqual({ day: "Saturday, March 13, 2027", time: "2:00 PM EST" });
    expect(formatMeeting("2027-03-15T18:00:00Z", "America/New_York")).toEqual({ day: "Monday, March 15, 2027", time: "2:00 PM EDT" });
    expect(formatMeeting("2027-11-08T19:00:00Z", "America/Chicago")).toEqual({ day: "Monday, November 8, 2027", time: "1:00 PM CST" });
  });
  it("uses the local date, not the UTC date", () => {
    expect(formatMeeting("2027-01-01T03:00:00Z", "America/Los_Angeles")).toEqual({ day: "Thursday, December 31, 2026", time: "7:00 PM PST" });
  });
  it("falls back to Eastern time for a missing or unknown zone", () => {
    expect(formatMeeting("2027-03-15T18:00:00Z", null).time).toBe("2:00 PM EDT");
    expect(formatMeeting("2027-03-15T18:00:00Z", "Mars/Olympus").time).toBe("2:00 PM EDT");
  });
  it("refuses a confirmation without a valid time", () => {
    expect(() => renderOutreachEmail("meeting_confirmed", { ...BASE })).toThrow();
    expect(() => render("meeting_confirmed", { meeting: { startUtc: "not a date", timeZone: null } })).toThrow();
  });
});

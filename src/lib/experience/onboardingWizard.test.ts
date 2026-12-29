import { describe, expect, it, vi } from "vitest";
import { destinationPathname, signupIntentNote, wizardBenefits, wizardCopy, wizardTopic } from "./wizardCopy";
import { accountIssues, clearIssue, issueFor } from "./wizardSteps";
import { isAuthFlowPath, readIntent, safeDestination } from "./returnPath";
import { afterSignIn, hasSpecificDestination } from "./onboardingGate";
import { joinContextFor, joinNext, usesJoinPage } from "./joinContexts";
import { cleanRep } from "./signupHandoff";
import { contactIssue, contactIssues, contactProblem } from "@/lib/signupContact";
import { accountAddressFields, accountAddressLine, fillBlanks, hasAccountAddress } from "@/lib/accountPrefill";
import { captureFromLanding } from "@/lib/attribution";

/** S4-01B: the "Let's Get Started" wizard's pure rules. Synthetic values only. */

// signupLead.ts pulls in the admin client; nothing here touches it.
vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: {} }));

describe("wizard copy follows what the visitor was doing", () => {
  const copy = (next: string | null, intent: string | null = null) => wizardCopy(readIntent({ next, intent }));

  it("uses the destination first", () => {
    expect(copy("/machines-for-sale/81000000-0000-4000-8000-000000000009").lead).toBe(
      "Create your free account to browse vending machines, compare equipment and explore purchasing options.",
    );
    expect(copy("/financing?machine=abc&quote=q").lead).toBe("Create your free account to explore financing options and begin your application.");
    expect(copy("/browse-requests?state=TX").lead).toBe("Create your free account to explore vending opportunities and find your next location.");
    expect(copy("/request-location").topic).toBe("locations");
    expect(copy("/post-request").lead).toBe("Create your free account to request vending services for your business.");
    expect(copy("/routes-for-sale").lead).toBe("Create your free account to explore available vending routes and business opportunities.");
    expect(copy("/placement").lead).toBe("Create your free account to get started as a Vending Connector locator.");
    expect(copy("/coffee/apply").lead).toBe("Create your free account to explore coffee solutions and manage your orders.");
    expect(copy("/website-services").lead).toBe("Create your free account to get started with website services for your business.");
  });

  it("falls back to the service the visitor came from, then to the general welcome", () => {
    expect(wizardTopic({ intent: "workplace-coffee", next: null })).toBe("coffee");
    expect(wizardTopic({ intent: "locators", next: null })).toBe("locator");
    expect(copy(null).lead).toBe("Create your free Vending Connector account to explore equipment, financing, vending locations and more.");
    expect(copy("/dashboard").topic).toBe("general");
  });

  it("step 3 lines match the destination", () => {
    expect(copy("/machines-for-sale").done).toBe("Let's find your next vending machine.");
    expect(copy("/financing").done).toBe("Let's continue your financing application.");
    expect(copy("/browse-requests").done).toBe("Let's explore available locations.");
    expect(copy("/post-request").done).toBe("Let's find the right vending solution for your business.");
    expect(copy("/routes-for-sale/1").done).toBe("Let's continue exploring routes.");
  });

  it("promises nothing it cannot keep", () => {
    const all = ["/machines-for-sale", "/financing", "/browse-requests", "/post-request", "/routes-for-sale", "/placement", "/coffee", "/website-services", null]
      .map((n) => copy(n));
    expect(JSON.stringify(all)).not.toMatch(/\$|%|guarantee|approved|instant|limited time|only \d/i);
  });

  it("lists the destination's own benefits, and none without one", () => {
    expect(wizardBenefits(readIntent({ next: "/financing" }))).toEqual(joinContextFor("/financing").benefits);
    expect(wizardBenefits({ intent: "coffee", next: null })).toEqual([]);
    expect(wizardBenefits(readIntent({ next: "/dashboard" }))).toEqual([]);
  });
});

describe("CRM intent notes", () => {
  it("record the topic and the page, never the query (quote, plan or listing references)", () => {
    expect(destinationPathname("/financing?quote=secret-ref&plan=p")).toBe("/financing");
    expect(signupIntentNote(readIntent({ next: "/financing?quote=secret-ref" }))).toBe("Financing (/financing)");
    expect(signupIntentNote({ intent: "coffee", next: null })).toBe("Coffee");
    expect(signupIntentNote({ intent: null, next: null })).toBeNull();
    expect(signupIntentNote(readIntent({ next: "/dashboard" }))).toBe("General (/dashboard)");
  });

  it("keep a rep credit short and drop an empty one", () => {
    expect(cleanRep("  Jane Rep ")).toBe("Jane Rep");
    expect(cleanRep("   ")).toBeNull();
    expect(cleanRep(42)).toBeNull();
    expect(cleanRep("x".repeat(300))).toHaveLength(100);
  });
});

describe("step 1 checks", () => {
  const ok = { firstName: "Sam", lastName: "Operator", email: "sam@example.test", phone: "512-555-0142", password: "synthetic-pass" };

  it("accept a complete account and report every problem at once", () => {
    expect(accountIssues(ok)).toEqual([]);
    const issues = accountIssues({ firstName: " ", lastName: "", email: "not-an-email", phone: "", password: "short" });
    expect(issues.map((i) => i.field)).toEqual(["firstName", "lastName", "email", "phone", "password"]);
    expect(issueFor(issues, "password")).toBe("Password must be at least 8 characters");
  });

  it("S4-01D: ask for the phone on step 1 with the same rule the server applies", () => {
    for (const phone of ["512-555-0142", "+1 (512) 555-0142", " 5125550142 "]) {
      expect(accountIssues({ ...ok, phone }), phone).toEqual([]);
      expect(contactIssues({ phone, address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701" }), phone).toEqual([]);
    }
    for (const phone of ["", "555-0142", "512-555-014a", "+44 20 7946 0958"]) {
      expect(issueFor(accountIssues({ ...ok, phone }), "phone"), phone).toBe(contactProblem({ phone, address: "x", city: "x", state: "x", zip: "78701" }));
    }
  });

  it("clear a field's message once it is edited", () => {
    const issues = accountIssues({ ...ok, email: "x" });
    expect(clearIssue(issues, "email")).toEqual([]);
    expect(clearIssue(issues, "firstName")).toBe(issues);
  });
});

describe("step 2 keeps the existing contact rules", () => {
  it("reports each missing field in form order, with the same first message as before", () => {
    const empty = { phone: "", address: "", city: "", state: "", zip: "" };
    expect(contactIssues(empty).map((i) => i.field)).toEqual(["phone", "address", "city", "state", "zip"]);
    expect(contactProblem(empty)).toBe("Enter a 10-digit phone number, optionally starting with +1.");
    expect(contactIssue({ phone: "+1 (512) 555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "7870" })).toEqual({
      field: "zip",
      message: "Enter a ZIP code like 01234 or 01234-5678.",
    });
    expect(contactIssues({ phone: "512-555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701-1234" })).toEqual([]);
  });
});

describe("destinations are safe and never loop", () => {
  it("rejects off-site and sign-in destinations", () => {
    for (const bad of ["https://evil.test/x", "//evil.test", "/\\evil.test", "javascript:alert(1)", "/login?redirect=/x", "/signup", "/join?next=/x", "/auth/callback", "/check-email", "/verify-email?token=t"]) {
      expect(safeDestination(bad), bad).toBeNull();
      expect(joinNext(bad), bad).toBeNull();
    }
    expect(safeDestination("/financing?machine=abc")).toBe("/financing?machine=abc");
    expect(isAuthFlowPath("/signup/")).toBe(true);
    expect(isAuthFlowPath("/signups-report")).toBe(false);
    expect(readIntent({ intent: "financing", next: "/login" })).toEqual({ intent: "financing", next: "/financing" });
  });

  it("gates the financing application and location requests with their own wording", () => {
    expect(usesJoinPage("/financing")).toBe(true);
    expect(usesJoinPage("/request-location")).toBe(true);
    expect(joinContextFor("/financing?quote=q").intent).toBe("financing");
    expect(joinContextFor("/request-location").intent).toBe("location-services");
  });
});

describe("after sign-in", () => {
  const recent = new Date(Date.now() - 60_000).toISOString();
  const fresh = { created_at: recent, user_metadata: {} };

  it("goes straight to a specific destination; only a home landing gets the optional welcome", () => {
    expect(hasSpecificDestination("/financing?machine=abc")).toBe(true);
    expect(hasSpecificDestination("/dashboard")).toBe(false);
    expect(hasSpecificDestination("/")).toBe(false);
    expect(afterSignIn(fresh, { role: "operator" }, "/financing?machine=abc")).toBe("/financing?machine=abc");
    expect(afterSignIn(fresh, { role: "operator" }, "/dashboard")).toBe("/welcome");
    expect(afterSignIn(fresh, { role: "operator" }, "/dashboard", "coffee")).toBe("/welcome?intent=coffee");
  });
});

describe("prefill from the account", () => {
  const profile = { full_name: "Sam Operator", email: "sam@example.test", phone: "512-555-0142", address: "1 Synthetic Way", city: "Austin", state: "tx", zip: "78701" };

  it("fills only blank fields, so typed answers win", () => {
    const form = { contact_name: "", email: "typed@example.test", phone: " ", other: 3 };
    expect(fillBlanks(form, { contact_name: profile.full_name, email: profile.email, phone: profile.phone })).toEqual({
      contact_name: "Sam Operator",
      email: "typed@example.test",
      phone: "512-555-0142",
      other: 3,
    });
  });

  it("offers the account address only when it is complete", () => {
    expect(hasAccountAddress(profile)).toBe(true);
    expect(accountAddressLine(profile)).toBe("1 Synthetic Way, Austin, tx 78701");
    expect(accountAddressFields(profile)).toEqual({ address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701" });
    expect(accountAddressLine({ ...profile, zip: "" })).toBe("");
    expect(accountAddressFields(null)).toBeNull();
  });
});

describe("first-touch attribution through the signup bounce", () => {
  it("records the gated page, not /signup, as the landing page", () => {
    const a = captureFromLanding("https://vendingconnector.com/signup?intent=financing&next=%2Ffinancing%3Fquote%3Dq&utm_source=newsletter", "", new Date("2026-12-29T00:00:00Z"));
    expect(a).toMatchObject({ utm_source: "newsletter", landing: "/financing" });
  });
});

describe("signup lead notes", () => {
  const base = { email: "sam@example.test", fullName: "Sam Operator", role: "operator", channel: "email" as const };

  it("record source, intent page and rep credit without the destination's query", async () => {
    const { signupLeadNotes } = await import("@/lib/signupLead");
    const notes = signupLeadNotes({ ...base, intent: { intent: "financing", next: "/financing?quote=secret-ref" }, salesRep: " Jane Rep ", attribution: { utm_source: "newsletter", at: "t" } });
    expect(notes.split("\n")).toEqual([
      "Registered via email as operator. Source: utm_source=newsletter",
      "Signed up for: Financing (/financing)",
      "Sales rep credit: Jane Rep",
    ]);
    expect(notes).not.toContain("secret-ref");
  });

  it("stay a single line when there is nothing to add", async () => {
    const { signupLeadNotes } = await import("@/lib/signupLead");
    expect(signupLeadNotes(base)).toBe("Registered via email as operator. Source: unknown");
  });
});

describe("sign-in gate bounce", () => {
  it("goes to the worded wizard with rep credit and campaign tags kept, nothing else copied", async () => {
    const { signupBounceHref } = await import("./joinContexts");
    const params = new URLSearchParams("state=TX&utm_source=newsletter&gclid=g1&rep=Jane%20Rep&token=secret");
    const href = new URL(signupBounceHref("/browse-requests?state=TX", params), "http://x");
    expect(href.pathname).toBe("/signup");
    expect(Object.fromEntries(href.searchParams)).toEqual({
      intent: "location-marketplace",
      next: "/browse-requests?state=TX",
      rep: "Jane Rep",
      utm_source: "newsletter",
      gclid: "g1",
    });
  });

  it("drops a destination that would loop through sign-in", async () => {
    const { signupBounceHref } = await import("./joinContexts");
    expect(signupBounceHref("/signup?next=/financing", new URLSearchParams())).toBe("/signup");
  });
});

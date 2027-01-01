import { describe, it, expect } from "vitest";
import { readOutreachConfig, outreachBlockers, recipientAllowedHere, senderAddress, APPROVED_REPLY_TO } from "./config";

const READY = {
  APEX_OUTREACH_ENABLED: "true",
  APEX_OUTREACH_FROM: "James Padden <james@apexaivending.com>",
  APEX_OUTREACH_POSTAL_ADDRESS: "100 Example Way, Testville, OH 00000",
  NEXT_PUBLIC_APP_URL: "https://vendingconnector.com/",
  VERCEL_ENV: "production",
};

describe("outreach settings", () => {
  it("is off by default and lists every missing setting", () => {
    expect(outreachBlockers(readOutreachConfig({}))).toEqual(["disabled", "sender_missing", "postal_address_missing", "app_url_missing"]);
    expect(outreachBlockers(readOutreachConfig({ ...READY, APEX_OUTREACH_ENABLED: "1" }))).toEqual(["disabled"]);
  });
  it("is ready only with an explicit Apex sender, postal address and app address", () => {
    const cfg = readOutreachConfig(READY);
    expect(outreachBlockers(cfg)).toEqual([]);
    expect(cfg.replyTo).toBe(APPROVED_REPLY_TO);
    expect(cfg.appUrl).toBe("https://vendingconnector.com");
  });
  it("never falls back to the platform's global sender", () => {
    const cfg = readOutreachConfig({ ...READY, APEX_OUTREACH_FROM: "", FROM_EMAIL: "sales@bytebitevending.com" });
    expect(cfg.from).toBeNull();
    expect(outreachBlockers(cfg)).toContain("sender_missing");
    expect(outreachBlockers(readOutreachConfig({ ...READY, APEX_OUTREACH_FROM: "Sales <sales@bytebitevending.com>" }))).toEqual(["sender_not_apex_domain"]);
    expect(outreachBlockers(readOutreachConfig({ ...READY, APEX_OUTREACH_FROM: "james@apexaivending.com.evil.test" }))).toEqual(["sender_not_apex_domain"]);
  });
  it("reads the sender address from either form", () => {
    expect(senderAddress("James Padden <James@ApexAIVending.com>")).toBe("james@apexaivending.com");
    expect(senderAddress("james@apexaivending.com")).toBe("james@apexaivending.com");
    expect(senderAddress("not an address")).toBeNull();
  });
});

describe("outside production", () => {
  it("reaches only the local mock provider or an approved test inbox", () => {
    const staging = readOutreachConfig({ ...READY, VERCEL_ENV: "preview", APEX_OUTREACH_TEST_RECIPIENTS: " QA@Example.test , " });
    expect(recipientAllowedHere(staging, "qa@example.test")).toBe(true);
    expect(recipientAllowedHere(staging, "customer@example.test")).toBe(false);
    const local = readOutreachConfig({ ...READY, VERCEL_ENV: undefined, RESEND_BASE_URL: "http://127.0.0.1:54399/resend" });
    expect(recipientAllowedHere(local, "anyone@example.test")).toBe(true);
    const remoteMock = readOutreachConfig({ ...READY, VERCEL_ENV: "preview", RESEND_BASE_URL: "https://mock.example.test" });
    expect(recipientAllowedHere(remoteMock, "anyone@example.test")).toBe(false);
  });
  it("leaves production recipients to the eligibility checks", () => {
    expect(recipientAllowedHere(readOutreachConfig(READY), "prospect@example.test")).toBe(true);
  });
});

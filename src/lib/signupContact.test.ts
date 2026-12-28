import { describe, expect, it } from "vitest";
import { isNativeContactRecoveryUser, needsNativeSignupContact } from "./signupContact";

const verified = { email: "synthetic@example.test", email_confirmed_at: "2026-12-01T00:00:00Z" };
const complete = { phone: "512-555-0142", address: "1 Test Way", city: "Austin", state: "TX", zip: "78701" };

describe("native login recovery eligibility", () => {
  it.each(["google", "azure", "microsoft"])("accepts verified native %s metadata", (provider) => {
    expect(isNativeContactRecoveryUser({ ...verified, app_metadata: { provider } })).toBe(true);
  });
  it("does not infer social signup from email/Yahoo primary identity, unverified email or editable metadata", () => {
    const editable = { ...verified, user_metadata: { provider: "google" }, app_metadata: { provider: "email" } };
    expect(isNativeContactRecoveryUser(editable)).toBe(false);
    expect(isNativeContactRecoveryUser({ ...verified, app_metadata: { provider: "yahoo", providers: ["google"] } })).toBe(false);
    expect(isNativeContactRecoveryUser({ ...verified, email_confirmed_at: null, app_metadata: { provider: "google" } })).toBe(false);
  });
  it("accepts native-only providers when the primary metadata is absent", () => {
    expect(isNativeContactRecoveryUser({ ...verified, app_metadata: { providers: ["azure"] } })).toBe(true);
    expect(isNativeContactRecoveryUser({ ...verified, app_metadata: { providers: ["email", "google"] } })).toBe(false);
  });
  it("requires missing contact from public signup roles only, not complete, enrolled, staff, or partner profiles", () => {
    expect(needsNativeSignupContact({ role: "operator" })).toBe(true);
    expect(needsNativeSignupContact({ role: "operator", ...complete })).toBe(false);
    expect(needsNativeSignupContact({ role: "customer", storefront_tenant_id: "synthetic" })).toBe(false);
    for (const role of ["admin", "sales", "placement_partner", "manufacturer_partner"]) {
      expect(needsNativeSignupContact({ role })).toBe(false);
    }
  });
});

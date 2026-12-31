import { describe, expect, it } from "vitest";
import {
  contactFieldIssues, contactFromProfile, fullNameOf, isProfileContactComplete, MESSAGES, normalizeContact, normalizePhone,
  normalizeState, normalizeZip, profileContactIssues, splitFullName, toE164,
} from "./contactRules";

const VALID = { firstName: "Sam", lastName: "Synthetic", phone: "512-555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701" };

describe("phone (S4-01E §13)", () => {
  it.each(["5125550142", "512-555-0142", "(512) 555-0142", "512.555.0142", "+1 512 555 0142", "1 (512) 555-0142", " 512 555 0142 "])("normalizes %j", (raw) => {
    expect(normalizePhone(raw)).toBe("(512) 555-0142");
    expect(toE164(raw)).toBe("+15125550142");
  });

  it.each(["", "   ", "512555014", "512-555-01420", "25125550142", "(112) 555-0142", "(512) 155-0142", "512-555-O142", "call me", "+44 20 7946 0958", "512-555-0142 ext 4"])("rejects %j", (raw) => {
    expect(normalizePhone(raw)).toBeNull();
  });

  it("distinguishes a missing phone from a malformed one", () => {
    const msg = (phone: string) => contactFieldIssues({ ...VALID, phone }).find((i) => i.field === "phone")?.message;
    expect(msg("")).toBe(MESSAGES.phoneMissing);
    expect(msg("   ")).toBe(MESSAGES.phoneMissing);
    expect(msg("555-0142")).toBe(MESSAGES.phoneInvalid);
  });
});

describe("names, state and ZIP (§14)", () => {
  it("accepts international names and rejects symbols", () => {
    expect(contactFieldIssues({ ...VALID, firstName: "Zoë", lastName: "Nguyễn-O'Brien" })).toEqual([]);
    expect(contactFieldIssues({ ...VALID, firstName: "José María", lastName: "St. Clair" })).toEqual([]);
    expect(contactFieldIssues({ ...VALID, firstName: "<script>" }).map((i) => i.field)).toEqual(["firstName"]);
    expect(contactFieldIssues({ ...VALID, lastName: "x".repeat(61) }).map((i) => i.field)).toEqual(["lastName"]);
  });

  it("normalizes states by code or name, including DC", () => {
    expect(normalizeState("tx")).toBe("TX");
    expect(normalizeState("Texas")).toBe("TX");
    expect(normalizeState("DC")).toBe("DC");
    expect(normalizeState("ZZ")).toBeNull();
  });

  it("accepts 5 and 9 digit ZIP codes", () => {
    expect(normalizeZip("78701")).toBe("78701");
    expect(normalizeZip("78701-1234")).toBe("78701-1234");
    expect(normalizeZip("787011234")).toBe("78701-1234");
    expect(normalizeZip("7870")).toBeNull();
    expect(normalizeZip("ABCDE")).toBeNull();
  });

  it("reports every missing field at once", () => {
    const fields = contactFieldIssues({}).map((i) => i.field);
    expect(fields).toEqual(["firstName", "lastName", "phone", "address", "city", "state", "zip"]);
  });

  it("normalizes a complete set and refuses an incomplete one", () => {
    expect(normalizeContact({ ...VALID, state: "texas", city: "  Austin " })).toEqual({ ...VALID, phone: "(512) 555-0142", city: "Austin" });
    expect(normalizeContact({ ...VALID, address: "" })).toBeNull();
  });
});

describe("profile completeness (§15)", () => {
  const profile = { full_name: "Sam Synthetic", email: "sam@example.test", phone: "(512) 555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701" };

  it("needs first and last name, email, phone and full address", () => {
    expect(isProfileContactComplete(profile)).toBe(true);
    for (const missing of ["full_name", "email", "phone", "address", "city", "state", "zip"] as const) {
      expect(isProfileContactComplete({ ...profile, [missing]: null }), missing).toBe(false);
    }
    expect(isProfileContactComplete({ ...profile, full_name: "Cher" })).toBe(false);
    expect(isProfileContactComplete({ ...profile, phone: "555" })).toBe(false);
    expect(isProfileContactComplete(null)).toBe(false);
    expect(profileContactIssues({ ...profile, zip: "" }).map((i) => i.field)).toEqual(["zip"]);
  });

  it("splits and joins names for prefill", () => {
    // The last word is the last name (the form lets the person correct a compound name).
    expect(splitFullName("Mary Ann Berg")).toEqual({ firstName: "Mary Ann", lastName: "Berg" });
    expect(splitFullName("Cher")).toEqual({ firstName: "Cher", lastName: "" });
    expect(fullNameOf({ firstName: " Sam ", lastName: "Synthetic" })).toBe("Sam Synthetic");
    expect(contactFromProfile({ ...profile, phone: "5125550142" }).phone).toBe("(512) 555-0142");
    expect(contactFromProfile(null)).toMatchObject({ firstName: "", phone: "" });
  });
});

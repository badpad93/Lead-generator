import { describe, it, expect } from "vitest";
import { signupRoleFor, intentFromParams, validateSignup } from "./signupHelpers";

describe("signup helpers", () => {
  it("derives the account type from the entry point, never from a staff value", () => {
    expect(signupRoleFor({ storefrontMode: true, roleParam: "operator", intent: null })).toBe("customer");
    expect(signupRoleFor({ storefrontMode: false, roleParam: "admin", intent: null })).toBe("operator");
    expect(signupRoleFor({ storefrontMode: false, roleParam: "locator", intent: null })).toBe("locator");
    expect(signupRoleFor({ storefrontMode: false, roleParam: null, intent: "locators" })).toBe("locator");
    expect(signupRoleFor({ storefrontMode: false, roleParam: null, intent: "workplace-coffee" })).toBe("location_manager");
    expect(signupRoleFor({ storefrontMode: false, roleParam: null, intent: "coffee" })).toBe("operator");
  });
  it("accepts the older redirect parameter as the return destination", () => {
    const p = new URLSearchParams("redirect=/requests/abc");
    expect(intentFromParams(p)).toEqual({ intent: null, next: "/requests/abc" });
  });
  it("asks only for name, email and password", () => {
    expect(validateSignup({ firstName: "A", lastName: "B", email: "a@example.test", password: "12345678" })).toBeNull();
    expect(validateSignup({ firstName: "", lastName: "B", email: "a@example.test", password: "12345678" })).toMatch(/first name/);
    expect(validateSignup({ firstName: "A", lastName: "B", email: "nope", password: "12345678" })).toMatch(/email/);
    expect(validateSignup({ firstName: "A", lastName: "B", email: "a@example.test", password: "short" })).toMatch(/8 characters/);
  });
});

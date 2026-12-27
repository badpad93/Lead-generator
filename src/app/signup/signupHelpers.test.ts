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
  const valid = {
    firstName: "A", lastName: "B", email: "a@example.test", password: "12345678",
    phone: "+1 (512) 555-0123", address: "4 Test Way", city: "Austin", state: "TX", zip: "01234-5678",
  };
  it("accepts a complete signup", () => expect(validateSignup(valid)).toBeNull());
  it.each(Object.keys(valid))("requires %s", (key) => {
    expect(validateSignup({ ...valid, [key]: "  " })).toBeTruthy();
  });
  it.each([{ phone: "abc" }, { phone: "123" }, { zip: "1234" }, { email: "nope" }, { password: "short" }])(
    "rejects malformed input %o", (bad) => expect(validateSignup({ ...valid, ...bad })).toBeTruthy(),
  );
});

import { describe, it, expect } from "vitest";
import {
  resolveSignupRole,
  canSelfChangeRole,
  isSelfServiceRole,
} from "./selfServiceRoles";

const PRIVILEGED = [
  "admin",
  "sales",
  "sales_manager",
  "director_of_sales",
  "market_leader",
  "placement_partner",
  "manufacturer_partner",
];

describe("resolveSignupRole (SEC-01)", () => {
  it.each(PRIVILEGED)("never grants %s at signup", (role) => {
    expect(resolveSignupRole(role)).toBe("operator");
  });

  it("keeps self-service roles", () => {
    expect(resolveSignupRole("operator")).toBe("operator");
    expect(resolveSignupRole("locator")).toBe("locator");
    expect(resolveSignupRole("location_manager")).toBe("location_manager");
  });

  it("keeps the restricted storefront customer role", () => {
    expect(resolveSignupRole("customer")).toBe("customer");
  });

  it("defaults junk and non-strings to operator", () => {
    expect(resolveSignupRole(undefined)).toBe("operator");
    expect(resolveSignupRole(" ADMIN ")).toBe("operator");
    expect(resolveSignupRole({ role: "admin" })).toBe("operator");
    expect(resolveSignupRole("employee")).toBe("operator");
  });
});

describe("canSelfChangeRole (SEC-09)", () => {
  it.each(PRIVILEGED)("never allows switching to %s", (role) => {
    expect(canSelfChangeRole("operator", role)).toBe(false);
    expect(canSelfChangeRole(null, role)).toBe(false);
  });

  it("allows switching between self-service roles", () => {
    expect(canSelfChangeRole("operator", "locator")).toBe(true);
    expect(canSelfChangeRole("location_manager", "operator")).toBe(true);
    expect(canSelfChangeRole("requestor", "operator")).toBe(true);
    expect(canSelfChangeRole(null, "operator")).toBe(true);
  });

  it.each([...PRIVILEGED, "customer"])("does not let a %s change their own role", (role) => {
    expect(canSelfChangeRole(role, "operator")).toBe(false);
  });

  it("rejects customer as a self-change target", () => {
    expect(canSelfChangeRole("operator", "customer")).toBe(false);
    expect(isSelfServiceRole("customer")).toBe(false);
  });
});

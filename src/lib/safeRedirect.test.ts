import { describe, it, expect } from "vitest";
import { safeRedirectPath } from "./safeRedirect";

describe("safeRedirectPath (SEC-08)", () => {
  it.each([
    "/dashboard",
    "/coffee/o/acme?tab=orders",
    "/browse-requests#map",
    "/sales/leads/123",
  ])("keeps same-origin path %s", (p) => {
    expect(safeRedirectPath(p)).toBe(p);
  });

  it.each([
    "https://evil.example/phish",
    "http://evil.example",
    "//evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "%2F%2Fevil.example",
    "/%2F%2Fevil.example".replace("/%2F", "%2F%2F"),
    "/%5Cevil.example",
    "/\tjavascript:alert(1)",
    "dashboard",
    "",
    null,
    undefined,
  ])("rejects %s", (p) => {
    expect(safeRedirectPath(p as string | null | undefined)).toBe("/dashboard");
  });

  it("uses the provided fallback", () => {
    expect(safeRedirectPath("https://evil.example", "/sales")).toBe("/sales");
  });
});

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

describe("auth pages route every redirect through safeRedirectPath (SEC-08)", () => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  it("src/app/login/LoginClient.tsx", () => {
    const src = readFileSync(root + "src/app/login/LoginClient.tsx", "utf8");
    expect(src).not.toMatch(/searchParams\.get\("redirect"\)\s*\|\|/);
    expect(src).toContain("safeRedirectPath(searchParams.get(\"redirect\"))");
  });
  // Sprint 2: signup reads ?next= / ?redirect= only through intentFromParams,
  // which sanitizes with safeRedirectPath (readIntent). Checked by source and
  // by behaviour so a refactor cannot quietly drop the sanitizer.
  it("src/app/signup/SignupClient.tsx", () => {
    const page = readFileSync(root + "src/app/signup/SignupClient.tsx", "utf8");
    expect(page).not.toMatch(/searchParams\.get\("redirect"\)|params\.get\("redirect"\)|params\.get\("next"\)/);
    expect(page).toContain("intentFromParams(params)");
    const helpers = readFileSync(root + "src/app/signup/signupHelpers.ts", "utf8");
    expect(helpers).toContain("readIntent({ intent: params.get(\"intent\"), next: params.get(\"next\") ?? params.get(\"redirect\") })");
    const returnPath = readFileSync(root + "src/lib/experience/returnPath.ts", "utf8");
    expect(returnPath).toContain("safeRedirectPath(v, \"\")");
  });
  it("signup drops hostile next/redirect values", async () => {
    const { intentFromParams } = await import("@/app/signup/signupHelpers");
    for (const bad of ["https://evil.example", "//evil.example", "javascript:alert(1)", "/\\evil.example"]) {
      expect(intentFromParams(new URLSearchParams({ redirect: bad })).next).toBeNull();
      expect(intentFromParams(new URLSearchParams({ next: bad })).next).toBeNull();
    }
  });
  it("src/lib/auth.ts sanitises stored redirects on write and read", () => {
    const src = readFileSync(root + "src/lib/auth.ts", "utf8");
    expect(src).toContain("localStorage.setItem(REDIRECT_KEY, safeRedirectPath(path))");
    expect(src).toContain("return path ? safeRedirectPath(path) : null");
  });
});

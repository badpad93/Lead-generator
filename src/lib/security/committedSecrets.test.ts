import { describe, it, expect } from "vitest";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/*
 * Phase 0A — SEC-07. Guards against credential files being committed
 * again. Checks tracked file NAMES only (never prints file contents).
 * Note: removing a file does not revoke it — the owner must revoke the
 * exposed key at the provider and purge it from git history.
 */
const root = fileURLToPath(new URL("../../../", import.meta.url));
const tracked = execSync("git ls-files", { cwd: root, encoding: "utf8" }).split("\n");

describe("no credential files are tracked (SEC-07)", () => {
  it("the legacy Yelp key file is gone", () => {
    expect(tracked).not.toContain("legacy/lead gen yelp api key");
  });

  it("no tracked file is named like a key/secret/credential or a real .env", () => {
    const suspicious = tracked.filter((f) =>
      /(^|\/)\.env(\.(local|production|development))?$/.test(f) ||
      /api[ _-]?key/i.test(f) ||
      /(^|\/)(credentials|secrets?)\.(json|txt|ya?ml)$/i.test(f) ||
      /\.(pem|p12|pfx|key)$/i.test(f),
    );
    expect(suspicious).toEqual([]);
  });
});

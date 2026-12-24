import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/*
 * Phase 0A — SEC-02 / SEC-06 / SEC-03 (DB layer) posture tests.
 *
 * Replays the migration directory in order and fails if any policy that
 * grants PUBLIC (no `TO` clause) unconditional access (`USING (true)`
 * for ALL/UPDATE/INSERT/DELETE, or SELECT on profiles) is still in force
 * at the end. Also checks the Phase 0A hardening migration keeps its
 * guard trigger and RLS sweep. Static analysis only: no database.
 */

const DIR = fileURLToPath(new URL("../../../supabase/migrations/", import.meta.url));
const files = readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();

type Policy = { name: string; table: string; file: string; unsafe: boolean };

function norm(table: string) {
  return table.replace(/^public\./i, "").replace(/"/g, "").toLowerCase();
}

/** PUBLIC (no TO clause) + USING (true), for writes — or for any read of profiles. */
function isUnsafe(table: string, rawBody: string): boolean {
  const body = rawBody.toLowerCase().replace(/\s+/g, " ");
  if (/\bto\s/.test(body)) return false;
  if (!/using\s*\(\s*true\s*\)/.test(body)) return false;
  return !/\bfor\s+select\b/.test(body) || table === "profiles";
}

function replay(): Map<string, Policy> {
  const live = new Map<string, Policy>();
  const createRe =
    /create\s+policy\s+"([^"]+)"\s+on\s+([\w."]+)\s*([\s\S]*?);/gi;
  const dropRe = /drop\s+policy\s+(?:if\s+exists\s+)?"([^"]+)"\s+on\s+([\w."]+)/gi;
  for (const file of files) {
    const sql = readFileSync(DIR + file, "utf8").replace(/--[^\n]*/g, "");
    const events: Array<{ at: number; fn: () => void }> = [];
    for (const m of sql.matchAll(dropRe)) {
      const key = `${norm(m[2])}::${m[1]}`;
      events.push({ at: m.index ?? 0, fn: () => live.delete(key) });
    }
    for (const m of sql.matchAll(createRe)) {
      const table = norm(m[2]);
      const unsafe = isUnsafe(table, m[3]);
      const key = `${table}::${m[1]}`;
      events.push({ at: m.index ?? 0, fn: () => live.set(key, { name: m[1], table, file, unsafe }) });
    }
    events.sort((a, b) => a.at - b.at).forEach((e) => e.fn());
  }
  return live;
}

describe("RLS posture across migrations", () => {
  const live = replay();

  it("leaves no PUBLIC unconditional-write policy, and no public read of profiles", () => {
    const unsafe = [...live.values()].filter((p) => p.unsafe);
    expect(unsafe.map((p) => `${p.table}: "${p.name}" (${p.file})`)).toEqual([]);
  });

  it("drops the specific policies named in the audit (SEC-02)", () => {
    expect(live.has("profiles::service_role_full_access_profiles")).toBe(false);
    expect(live.has("location_agreements::Service role full access")).toBe(false);
    expect(live.has("non_circumvention_agreements::Service role full access")).toBe(false);
    expect(live.has("time_entries::service_role_full_access_time_entries")).toBe(false);
  });
});

describe("Phase 0A hardening migration", () => {
  const sql = readFileSync(DIR + "20261101000000_phase0a_rls_hardening.sql", "utf8");

  it("installs the privileged-column guard on profiles (SEC-01/SEC-09 DB layer)", () => {
    expect(sql).toMatch(/CREATE TRIGGER phase0a_profiles_guard\s+BEFORE INSERT OR UPDATE ON public\.profiles/);
    expect(sql).toContain("session_user = 'supabase_auth_admin'");
  });

  it("replaces public profile reads with owner-only reads (SEC-03 DB layer)", () => {
    expect(sql).toContain('DROP POLICY IF EXISTS "Public profiles are viewable by everyone" ON public.profiles');
    expect(sql).toMatch(/FOR SELECT TO authenticated USING \(auth\.uid\(\) = id\)/);
  });

  it("sweeps every public table without RLS and revokes service-only tables (SEC-06)", () => {
    expect(sql).toMatch(/NOT c\.relrowsecurity/);
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    for (const t of ["employees", "candidates", "agreement_tokens", "pipeline_payments", "coffee_orders", "esign_documents"]) {
      expect(sql).toContain(`'${t}'`);
    }
    expect(sql).toContain("REVOKE ALL ON public.%I FROM anon, authenticated");
  });

  it("is non-destructive (no DELETE/TRUNCATE/DROP TABLE/DROP COLUMN)", () => {
    const code = sql.replace(/--[^\n]*/g, "");
    expect(code).not.toMatch(/\bdelete\s+from\b|\btruncate\b|\bdrop\s+table\b|\bdrop\s+column\b/i);
  });

  it("does not revoke tables the browser reads directly", () => {
    const code = sql.replace(/--[^\n]*/g, "");
    expect(code).not.toContain("'coffee_pricing_tiers'");
    expect(code).not.toContain("'vending_requests'");
  });
});

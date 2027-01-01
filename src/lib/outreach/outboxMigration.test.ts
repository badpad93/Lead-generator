import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderOutreachEmail, type TemplateKey } from "./templates";

// Static checks run in CI; claims, leases, retries and parallel workers are
// exercised on a local Postgres by scripts/outreach/verify-outbox-migration.sh.
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const sql = readFileSync(`${ROOT}supabase/migrations/20270101200000_outreach_outbox.sql`, "utf8");
const code = sql.replace(/--[^\n]*/g, "");
const TABLES = ["outreach_settings", "outreach_suppressions", "outreach_messages"];
const FUNCTIONS = ["claim_outreach_messages", "begin_outreach_attempt", "finish_outreach_message"];

describe("outbox migration posture", () => {
  it("keeps every table service-role only, with no policies and no delete", () => {
    for (const t of TABLES) expect(code).toContain(`'${t}'`);
    expect(code).toContain("ENABLE ROW LEVEL SECURITY");
    expect(code).toContain("ARRAY['anon', 'authenticated', 'service_role']");
    expect(code).toContain("REVOKE ALL ON TABLE public.%I FROM %I");
    expect(code).toContain("GRANT SELECT, INSERT, UPDATE ON TABLE public.%I TO service_role");
    expect(code).not.toMatch(/create\s+policy/i);
    expect(code).not.toMatch(/\bto\s+(anon|authenticated|public)\b/i);
  });

  it("makes each function invoker-rights with an empty search path, executable by the service role only", () => {
    const defs = [...code.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)\(([\s\S]*?)\$\$;/g)];
    expect(defs.map((d) => d[1])).toEqual(FUNCTIONS);
    for (const d of defs) {
      expect(d[0]).toContain("SECURITY INVOKER");
      expect(d[0]).toContain("SET search_path = ''");
      expect(d[0]).not.toMatch(/security\s+definer/i);
    }
    for (const f of FUNCTIONS) expect(code).toMatch(new RegExp(`'public\\.${f}\\(`));
    expect(code).toContain("REVOKE ALL ON FUNCTION %s FROM PUBLIC");
    expect(code).toContain("GRANT EXECUTE ON FUNCTION %s TO service_role");
  });

  it("seeds the kill switch off and checks it before claiming or sending", () => {
    expect(code).toMatch(/VALUES \('outreach\.apex_enabled', false,/);
    expect(code).toContain("ON CONFLICT (key) DO NOTHING");
    expect(code.match(/key = 'outreach\.apex_enabled'\), false\)/g)).toHaveLength(2);
  });

  it("only adds objects: nothing dropped, deleted or altered on existing tables", () => {
    expect(code).not.toMatch(/\b(delete\s+from|truncate|drop\s+(table|column|index|function|policy))\b/i);
    expect([...code.matchAll(/ALTER TABLE\s+([\w.%]+)/gi)].map((m) => m[1])).toEqual(["public.%I"]);
  });

  it("accepts exactly the templates and version ids the renderer produces", () => {
    const templates = ["welcome", "meeting_confirmed", "post_intro"] as TemplateKey[];
    expect(code).toContain(`template IN (${templates.map((t) => `'${t}'`).join(", ")})`);
    const versionRule = new RegExp(code.match(/template_version ~ '([^']+)'/)?.[1] ?? "^$");
    for (const t of templates) {
      const meeting = t === "meeting_confirmed" ? { startUtc: "2027-03-15T18:00:00Z", timeZone: "America/Chicago" } : undefined;
      const { templateVersion } = renderOutreachEmail(t, { firstName: "Sam", meeting, postalAddress: "1 Test St", unsubscribeUrl: "https://example.test/u/x" });
      expect(templateVersion).toMatch(versionRule);
    }
  });

  it("is verified by a local harness that applies it twice", () => {
    const harness = readFileSync(`${ROOT}supabase/tests/outreach_outbox_harness.sql`, "utf8");
    expect(harness.match(/\\ir \.\.\/migrations\/20270101200000_outreach_outbox\.sql/g)).toHaveLength(2);
  });
});

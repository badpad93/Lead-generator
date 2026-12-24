import { describe, it, expect, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { createSupabaseStub, type StubStore } from "@/lib/assistant/__testutils__/supabaseStub";
import type { SalesUser } from "@/lib/salesAuth";

/*
 * SEC-16 regression: /api/intake/upload is staff-only and record-scoped.
 * Synthetic data; storage and auth are mocked, nothing leaves the process.
 */
const store: StubStore = {};
const stub = createSupabaseStub(store, []);
const uploads: string[] = [];
vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    from: (t: string) => stub.from(t),
    storage: {
      from: () => ({
        upload: async (path: string) => {
          uploads.push(path);
          return { error: null };
        },
        createSignedUrl: async (path: string) => ({ data: { signedUrl: `signed://${path}` } }),
      }),
    },
  },
}));
const acting: { user: SalesUser | null } = { user: null };
vi.mock("@/lib/salesAuth", async () => {
  const roles = await import("@/lib/salesRoles");
  return { getSalesUser: async () => acting.user, isElevatedRole: roles.isElevatedRole };
});

import { POST } from "./route";

const REP_A: SalesUser = { id: "rep-a", email: "a@example.test", role: "sales" };
const REP_B: SalesUser = { id: "rep-b", email: "b@example.test", role: "sales" };

function upload(fields: Record<string, string>) {
  const fd = new FormData();
  fd.append("file", new File([new Uint8Array([37, 80, 68, 70])], "synthetic.pdf", { type: "application/pdf" }));
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return POST(new NextRequest("http://localhost/api/intake/upload", { method: "POST", body: fd }));
}

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  uploads.length = 0;
  store.sales_accounts = [{ id: "acct-1" }];
  store.sales_orders = [{ id: "order-a", created_by: "rep-a", assigned_rep_id: null }];
  store.sales_documents = [];
  acting.user = null;
});

describe("SEC-16 intake upload", () => {
  it("anonymous upload is rejected with 401 and stores nothing", async () => {
    const res = await upload({ file_type: "contract", account_id: "acct-1" });
    expect(res.status).toBe(401);
    expect(uploads).toHaveLength(0);
    expect(store.sales_documents).toHaveLength(0);
  });

  it("a rep cannot attach a document to another rep's order", async () => {
    acting.user = REP_B;
    const res = await upload({ file_type: "contract", deal_id: "order-a" });
    expect(res.status).toBe(403);
    expect(uploads).toHaveLength(0);
  });

  it("unknown account is 404", async () => {
    acting.user = REP_A;
    const res = await upload({ file_type: "contract", account_id: "missing" });
    expect(res.status).toBe(404);
    expect(uploads).toHaveLength(0);
  });

  it("rejects path-like file_type values", async () => {
    acting.user = REP_A;
    const res = await upload({ file_type: "../../x" });
    expect(res.status).toBe(400);
    expect(uploads).toHaveLength(0);
  });

  it("the owning rep can upload to their order", async () => {
    acting.user = REP_A;
    const res = await upload({ file_type: "contract", deal_id: "order-a", account_id: "acct-1" });
    expect(res.status).toBe(200);
    expect(uploads).toHaveLength(1);
    expect(store.sales_documents).toHaveLength(1);
  });
});

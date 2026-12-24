import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { NextRequest } from "next/server";
import { createFakeSupabase, hasCall, type FakeResolver } from "@/lib/testing/fakeSupabase";

/*
 * SEC-05 regression: identity must come from the verified session
 * (getUserIdFromRequest), never from the client-controlled `x-user-id`
 * header. Synthetic IDs only.
 */

const OWNER = "00000000-0000-4000-8000-0000000000a1";
const ATTACKER = "00000000-0000-4000-8000-0000000000b2";
const REQUEST_ID = "00000000-0000-4000-8000-0000000000c3";

const auth = { userId: null as string | null };
vi.mock("@/lib/apiAuth", () => ({ getUserIdFromRequest: async () => auth.userId }));

let resolver: FakeResolver = () => ({ data: null });
const fake = createFakeSupabase((t, c) => resolver(t, c));
vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: { from: (t: string) => fake.client.from(t) } }));

import { PATCH, DELETE } from "./[id]/route";
import { POST as postReview } from "../reviews/route";

const ctx = { params: Promise.resolve({ id: REQUEST_ID }) };

function req(method: string, body?: unknown, headers: Record<string, string> = {}) {
  return new NextRequest(`http://localhost/api/requests/${REQUEST_ID}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function mutations() {
  return fake.queries.filter((q) => hasCall(q.calls, "update") || hasCall(q.calls, "delete") || hasCall(q.calls, "insert"));
}

beforeEach(() => {
  fake.queries.length = 0;
  auth.userId = null;
  resolver = (table, calls) => {
    if (table === "vending_requests" && hasCall(calls, "maybeSingle")) {
      return { data: { id: REQUEST_ID, created_by: OWNER } };
    }
    if (table === "vending_requests" && hasCall(calls, "update")) {
      return { data: { id: REQUEST_ID, status: "closed" } };
    }
    if (table === "reviews") return { data: { id: "rev-1" } };
    return { data: null };
  };
});

describe("PATCH /api/requests/[id]", () => {
  it("rejects an unauthenticated caller even with a forged x-user-id header (401)", async () => {
    const res = await PATCH(req("PATCH", { status: "closed" }, { "x-user-id": OWNER }), ctx);
    expect(res.status).toBe(401);
    expect(mutations()).toHaveLength(0);
  });

  it("rejects an authenticated non-owner (403) and performs no update", async () => {
    auth.userId = ATTACKER;
    const res = await PATCH(req("PATCH", { status: "closed" }, { "x-user-id": OWNER }), ctx);
    expect(res.status).toBe(403);
    expect(mutations()).toHaveLength(0);
  });

  it("allows the owner and scopes the update to created_by = session user", async () => {
    auth.userId = OWNER;
    const res = await PATCH(req("PATCH", { status: "closed" }), ctx);
    expect(res.status).toBe(200);
    const [update] = mutations();
    expect(update.calls).toContainEqual({ method: "eq", args: ["created_by", OWNER] });
  });

  it("returns 404 for a missing request", async () => {
    auth.userId = OWNER;
    resolver = () => ({ data: null });
    const res = await PATCH(req("PATCH", { status: "closed" }), ctx);
    expect(res.status).toBe(404);
  });
});

describe("DELETE /api/requests/[id]", () => {
  it("rejects a forged x-user-id header without a session (401)", async () => {
    const res = await DELETE(req("DELETE", undefined, { "x-user-id": OWNER }), ctx);
    expect(res.status).toBe(401);
    expect(mutations()).toHaveLength(0);
  });

  it("rejects a non-owner (403) and deletes nothing", async () => {
    auth.userId = ATTACKER;
    const res = await DELETE(req("DELETE", undefined, { "x-user-id": OWNER }), ctx);
    expect(res.status).toBe(403);
    expect(mutations()).toHaveLength(0);
  });

  it("allows the owner", async () => {
    auth.userId = OWNER;
    const res = await DELETE(req("DELETE"), ctx);
    expect(res.status).toBe(200);
    const [del] = mutations();
    expect(del.calls).toContainEqual({ method: "eq", args: ["created_by", OWNER] });
  });
});

describe("POST /api/reviews", () => {
  const reviewReq = (body: unknown, headers: Record<string, string> = {}) =>
    new NextRequest("http://localhost/api/reviews", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });

  it("ignores x-user-id and returns 401 without a session", async () => {
    const res = await postReview(reviewReq({ reviewee_id: OWNER, rating: 5 }, { "x-user-id": ATTACKER }));
    expect(res.status).toBe(401);
    expect(mutations()).toHaveLength(0);
  });

  it("records the session user as reviewer, not the header value", async () => {
    auth.userId = ATTACKER;
    const res = await postReview(reviewReq({ reviewee_id: OWNER, rating: 4 }, { "x-user-id": "spoofed" }));
    expect(res.status).toBe(201);
    const [insert] = mutations();
    const row = insert.calls.find((c) => c.method === "insert")!.args[0] as Record<string, unknown>;
    expect(row.reviewer_id).toBe(ATTACKER);
  });

  it("rejects self-review", async () => {
    auth.userId = OWNER;
    const res = await postReview(reviewReq({ reviewee_id: OWNER, rating: 5 }));
    expect(res.status).toBe(400);
  });
});

describe("no API route trusts the x-user-id header", () => {
  const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
  it.each(["src/app/api/reviews/route.ts", "src/app/api/requests/[id]/route.ts"])("%s", (rel) => {
    const src = readFileSync(ROOT + rel, "utf8");
    expect(src).not.toMatch(/headers\.get\(\s*["']x-user-id["']\s*\)/i);
    expect(src).toContain("getUserIdFromRequest");
  });
});

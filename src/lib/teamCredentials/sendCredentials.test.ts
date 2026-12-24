import { describe, it, expect, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { createSupabaseStub, type StubStore } from "@/lib/assistant/__testutils__/supabaseStub";
import type { SalesUser } from "@/lib/salesAuth";

/*
 * SEC-19 regression: no password appears in any staff onboarding email.
 * Resend is mocked (no email leaves the process); synthetic data only.
 */
const sent: Array<{ to: string[]; subject: string; html: string }> = [];
vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (p: { to: string[]; subject: string; html: string }) => {
        sent.push(p);
        return { data: { id: "synthetic-id" }, error: null };
      },
    };
  },
}));

const store: StubStore = {};
const stub = createSupabaseStub(store, []);
const generateLink = vi.fn(async (args: { type: string; email: string }) => ({
  data: { properties: { action_link: `https://auth.example.test/verify?type=${args.type}&t=synthetic` } },
  error: null,
}));
vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: { from: (t: string) => stub.from(t), auth: { admin: { generateLink: (a: { type: string; email: string }) => generateLink(a) } } },
}));
const acting: { user: SalesUser | null } = { user: null };
vi.mock("@/lib/salesAuth", () => ({ getSalesUser: async () => acting.user }));

import { POST } from "@/app/api/admin/team/[id]/send-credentials/route";
import { renderCredentialsEmailHtml, type CredentialRow } from "./render";

const SECRET = "Synthetic-Pa55word!";
const ADMIN: SalesUser = { id: "adm", email: "adm@example.test", role: "admin" };

const send = (body: unknown) =>
  POST(
    new NextRequest("http://localhost/api/admin/team/member-1/send-credentials", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: "member-1" }) },
  );

beforeEach(() => {
  process.env.RESEND_API_KEY = "placeholder";
  sent.length = 0;
  generateLink.mockClear();
  for (const k of Object.keys(store)) delete store[k];
  store.profiles = [{ id: "member-1", full_name: "Test Member", email: "member@example.test" }];
  store.team_credential_email_sends = [];
  acting.user = ADMIN;
});

describe("SEC-19 renderer", () => {
  it("never renders a password, even if a caller smuggles one in", () => {
    const row = { system_name: "CRM", username: "member", password: SECRET } as unknown as CredentialRow;
    const html = renderCredentialsEmailHtml({ recipient_name: "Test", credentials: [row] });
    expect(html).not.toContain(SECRET);
    expect(html).not.toMatch(/>Password</);
    expect(html).toContain("passwords are never sent by email");
  });
});

describe("SEC-19 send-credentials route", () => {
  it("emails a one-time setup link and no password", async () => {
    const res = await send({
      credentials: [{ system_name: "Vending Connector", login_url: "https://example.test/login", username: "member@example.test", password: SECRET }],
    });
    expect(res.status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(JSON.stringify(sent[0])).not.toContain(SECRET);
    expect(sent[0].html).toContain("https://auth.example.test/verify?type=recovery");
    expect(generateLink).toHaveBeenCalledWith(expect.objectContaining({ type: "recovery", email: "member@example.test" }));
    expect(JSON.stringify(store.team_credential_email_sends)).not.toContain(SECRET);
  });

  it("works without any password field (new client)", async () => {
    const res = await send({ credentials: [{ system_name: "CRM", username: "member" }] });
    expect(res.status).toBe(200);
    expect(sent).toHaveLength(1);
  });

  it("does not put an account-recovery link in mail to an override address", async () => {
    const res = await send({
      recipient_email: "someone-else@example.test",
      credentials: [{ system_name: "CRM", username: "member", password: SECRET }],
    });
    expect(res.status).toBe(200);
    expect(generateLink).not.toHaveBeenCalled();
    expect(sent[0].html).not.toContain("auth.example.test");
    expect(JSON.stringify(sent[0])).not.toContain(SECRET);
  });

  it("non-admins are refused and nothing is sent", async () => {
    acting.user = { id: "rep", email: "rep@example.test", role: "sales" };
    const res = await send({ credentials: [{ system_name: "CRM", username: "x" }] });
    expect(res.status).toBe(403);
    expect(sent).toHaveLength(0);
  });
});

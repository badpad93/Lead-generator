import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({ update: vi.fn(), capture: vi.fn(), save: vi.fn(), updateUser: vi.fn(), meta: {} as Record<string, unknown>, profile: { role: "operator" } as Record<string, unknown> }));
vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    auth: {
      getUser: async () => ({ data: { user: { id: "u", email: "owner@example.test", user_metadata: mocks.meta } } }),
      admin: { updateUserById: mocks.updateUser },
    },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mocks.profile }) }) }),
      update: mocks.update,
    }),
  },
}));
vi.mock("@/lib/signupLead", () => ({
  captureSignupLead: mocks.capture, sendWelcomeOnce: async () => true, notifyLocatorApplication: vi.fn(),
}));

const contact = { phone: "512-555-0123", address: "4 Test Way", city: "Austin", state: "TX", zip: "78701" };
function submit(body: unknown) {
  return POST(new NextRequest("https://example.test/api/auth/signup-lead", {
    method: "POST", headers: { authorization: "Bearer synthetic" }, body: JSON.stringify(body),
  }));
}

describe("OAuth contact capture", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.update.mockReturnValue({ eq: () => ({ select: () => ({ single: mocks.save }) }) });
    mocks.save.mockResolvedValue({ error: null });
    mocks.capture.mockResolvedValue({ created: true, leadId: "lead" });
    mocks.profile = { role: "operator" };
    mocks.meta = {};
  });

  it("keeps the signup intent on the account for guided journeys, without overwriting", async () => {
    expect((await submit({ ...contact, intent: "financing", next: "/financing" })).status).toBe(201);
    expect(mocks.updateUser).toHaveBeenCalledWith("u", { user_metadata: { signup_intent: "financing", signup_next: "/financing" } });
    vi.clearAllMocks();
    mocks.meta = { signup_intent: "coffee" };
    await submit({ ...contact, intent: "financing" });
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it.each(Object.keys(contact))("rejects missing %s before writing", async (key) => {
    expect((await submit({ ...contact, [key]: " " })).status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.capture).not.toHaveBeenCalled();
  });

  it("stops on a failed profile write", async () => {
    mocks.save.mockResolvedValueOnce({ error: { message: "unavailable" } });
    expect((await submit(contact)).status).toBe(503);
    expect(mocks.capture).not.toHaveBeenCalled();
  });

  it("saves contact fields and uses the verified account email for the lead", async () => {
    expect((await submit({ ...contact, email: "other@example.test" })).status).toBe(201);
    expect(mocks.update).toHaveBeenCalledWith(contact);
    expect(mocks.capture).toHaveBeenCalledWith(expect.objectContaining({ ...contact, email: "owner@example.test" }));
  });

  // S4-01B: the wizard sends what the visitor was doing and any rep credit.
  it("passes the sanitized signup intent and rep credit to the CRM lead", async () => {
    await submit({ ...contact, intent: "financing", next: "/financing?quote=q1", sales_rep_name: "  Jane Rep  " });
    expect(mocks.capture).toHaveBeenCalledWith(expect.objectContaining({
      intent: { intent: "financing", next: "/financing?quote=q1" },
      salesRep: "Jane Rep",
    }));
    expect(mocks.update).toHaveBeenCalledWith({ ...contact, referring_sales_rep_name: "Jane Rep" });
  });

  it("drops off-site or sign-in destinations and unknown intents", async () => {
    await submit({ ...contact, intent: "free-money", next: "https://evil.test/x" });
    expect(mocks.capture).toHaveBeenCalledWith(expect.objectContaining({ intent: { intent: null, next: null }, salesRep: null }));
    await submit({ ...contact, next: "/login?redirect=/financing" });
    expect(mocks.capture).toHaveBeenLastCalledWith(expect.objectContaining({ intent: { intent: null, next: null } }));
  });

  it("never replaces a rep credit the profile already has", async () => {
    mocks.profile = { role: "operator", referring_sales_rep_name: "First Rep" };
    await submit({ ...contact, sales_rep_name: "Second Rep" });
    expect(mocks.update).toHaveBeenCalledWith(contact);
  });
});

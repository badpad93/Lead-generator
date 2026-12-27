import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({ update: vi.fn(), capture: vi.fn(), save: vi.fn() }));
vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    auth: { getUser: async () => ({ data: { user: { id: "u", email: "owner@example.test" } } }) },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: "operator" } }) }) }),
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
});

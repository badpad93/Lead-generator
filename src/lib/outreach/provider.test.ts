import { describe, it, expect, afterEach } from "vitest";
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import type { Resend } from "resend";
import { createResend } from "@/lib/monitoring/resend";
import { readOutreachConfig } from "./config";
import { renderOutreachEmail, SIGNATURE_CONTENT_ID } from "./templates";
import { classifyProviderError, sendOutreachMessage, type OutreachMessage } from "./provider";

/** Synthetic recipient and content only; no request leaves this machine. */
const CFG = readOutreachConfig({
  APEX_OUTREACH_ENABLED: "true",
  APEX_OUTREACH_FROM: "James Padden <james@apexaivending.com>",
  APEX_OUTREACH_POSTAL_ADDRESS: "100 Example Way, Testville, OH 00000",
  NEXT_PUBLIC_APP_URL: "https://vendingconnector.com",
  VERCEL_ENV: "production",
});
const UNSUB = "https://vendingconnector.com/unsubscribe/synthetic-token";
const SIG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 1)]);

function message(over: Partial<OutreachMessage> = {}): OutreachMessage {
  return {
    to: "prospect@example.test",
    email: renderOutreachEmail("welcome", { firstName: "Taylor", postalAddress: "100 Example Way, Testville, OH 00000", unsubscribeUrl: UNSUB }),
    attachments: [{ filename: "James Padden Signature.png", content: SIG, contentType: "image/png", contentId: SIGNATURE_CONTENT_ID }],
    idempotencyKey: "apex:welcome:v1:00000000-0000-4000-8000-000000000001",
    unsubscribeUrl: UNSUB,
    ...over,
  };
}

function fakeClient(result: unknown | (() => never)): { client: Resend; calls: unknown[][] } {
  const calls: unknown[][] = [];
  const client = {
    emails: {
      send: async (...args: unknown[]) => {
        calls.push(args);
        if (typeof result === "function") return (result as () => never)();
        return result;
      },
    },
  } as unknown as Resend;
  return { client, calls };
}

describe("send outcome", () => {
  it("reports the provider's message id as accepted, not delivered", async () => {
    const { client } = fakeClient({ data: { id: "msg_synthetic_1" }, error: null });
    expect(await sendOutreachMessage(message(), CFG, client)).toEqual({ kind: "accepted", messageId: "msg_synthetic_1" });
  });
  it("treats a provider rejection as a failure, never as success", async () => {
    const { client } = fakeClient({ data: null, error: { name: "validation_error", statusCode: 422, message: "x" } });
    expect(await sendOutreachMessage(message(), CFG, client)).toEqual({ kind: "failed", code: "validation_error", statusCode: 422 });
  });
  it("retries temporary provider trouble with the same key", async () => {
    expect(classifyProviderError({ name: "rate_limit_exceeded", statusCode: 429 })).toEqual({ kind: "retry", code: "rate_limit_exceeded", statusCode: 429 });
    expect(classifyProviderError({ name: "application_error", statusCode: 503 }).kind).toBe("retry");
    expect(classifyProviderError({ name: "concurrent_idempotent_requests", statusCode: 409 }).kind).toBe("retry");
  });
  it("never resends under a new key when the same key was reused with a different payload", () => {
    expect(classifyProviderError({ name: "invalid_idempotent_request", statusCode: 409 }).kind).toBe("failed");
  });
  it("marks a network failure or timeout as uncertain", async () => {
    expect(classifyProviderError({ name: "application_error", statusCode: null })).toEqual({ kind: "uncertain", code: "application_error" });
    const aborted = fakeClient(() => {
      const e = new Error("aborted");
      e.name = "AbortError";
      throw e;
    });
    expect(await sendOutreachMessage(message(), CFG, aborted.client)).toEqual({ kind: "uncertain", code: "AbortError" });
    const noId = fakeClient({ data: {}, error: null });
    expect(await sendOutreachMessage(message(), CFG, noId.client)).toEqual({ kind: "uncertain", code: "no_message_id" });
  });
});

describe("refused before contacting the provider", () => {
  it("holds while the campaign is off or the sender is not Apex", async () => {
    const { client, calls } = fakeClient({ data: { id: "x" }, error: null });
    expect(await sendOutreachMessage(message(), { ...CFG, enabled: false }, client)).toEqual({ kind: "blocked", code: "disabled" });
    expect(await sendOutreachMessage(message(), { ...CFG, from: "Sales <sales@bytebitevending.com>" }, client)).toEqual({ kind: "blocked", code: "sender_not_apex_domain" });
    expect(calls).toHaveLength(0);
  });
  it("sends to exactly one recipient, with a valid key", async () => {
    const { client, calls } = fakeClient({ data: { id: "x" }, error: null });
    for (const to of ["a@example.test,b@example.test", "a@example.test; b@example.test", "Name <a@example.test>", "not-an-address"]) {
      expect(await sendOutreachMessage(message({ to }), CFG, client)).toEqual({ kind: "blocked", code: "invalid_recipient" });
    }
    expect(await sendOutreachMessage(message({ idempotencyKey: "short" }), CFG, client)).toEqual({ kind: "blocked", code: "invalid_idempotency_key" });
    expect(calls).toHaveLength(0);
  });
  it("outside production reaches only the approved test inbox", async () => {
    const { client, calls } = fakeClient({ data: { id: "x" }, error: null });
    const staging = { ...CFG, production: false, mockProvider: false, testRecipients: ["qa@example.test"] };
    expect(await sendOutreachMessage(message(), staging, client)).toEqual({ kind: "blocked", code: "recipient_not_allowed_outside_production" });
    expect(await sendOutreachMessage(message({ to: "qa@example.test" }), staging, client)).toEqual({ kind: "accepted", messageId: "x" });
    expect(calls).toHaveLength(1);
  });
});

type Captured = { headers: IncomingHttpHeaders; body: Record<string, unknown> };

/** A local stand-in for the provider that records each request and accepts it. */
function captureServer() {
  const seen: Captured[] = [];
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      seen.push({ headers: req.headers, body: JSON.parse(raw) });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ id: "msg_local_1" }));
    });
  });
  return { server, seen };
}

describe("the request the real SDK sends", () => {
  const saved = process.env.RESEND_BASE_URL;
  afterEach(() => {
    process.env.RESEND_BASE_URL = saved;
  });

  it("carries one recipient, Apex sender, reply-to, inline signature, unsubscribe headers and the idempotency key", async () => {
    const { server, seen } = captureServer();
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    process.env.RESEND_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const outcome = await sendOutreachMessage(message(), CFG, createResend("re_synthetic_local_only"));
      expect(outcome).toEqual({ kind: "accepted", messageId: "msg_local_1" });
    } finally {
      server.close();
    }
    expect(seen).toHaveLength(1);
    const { headers, body } = seen[0];
    expect(headers["idempotency-key"]).toBe("apex:welcome:v1:00000000-0000-4000-8000-000000000001");
    expect(body.from).toBe("James Padden <james@apexaivending.com>");
    expect(body.to).toEqual(["prospect@example.test"]);
    expect(body.reply_to).toBe("james@apexaivending.com");
    expect(body.cc).toBeUndefined();
    expect(body.bcc).toBeUndefined();
    expect(body.subject).toBe("Welcome to Apex AI Vending — Let's connect");
    expect(body.headers).toEqual({ "List-Unsubscribe": `<${UNSUB}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
    const [att] = body.attachments as { filename: string; content: string; content_type: string; content_id: string }[];
    expect(att.filename).toBe("James Padden Signature.png");
    expect(att.content_type).toBe("image/png");
    expect(att.content_id).toBe(SIGNATURE_CONTENT_ID);
    expect(Buffer.from(att.content, "base64").equals(SIG)).toBe(true);
    expect(String(body.html)).toContain(`cid:${SIGNATURE_CONTENT_ID}`);
  });
});

import { createHmac } from "node:crypto";
import { safeEqual } from "@/lib/safeCompare";

const PANDADOC_API_URL = "https://api.pandadoc.com/public/v1";

function getApiKey(): string {
  const key = process.env.PANDADOC_API_KEY;
  if (!key) throw new Error("PANDADOC_API_KEY not configured");
  return key;
}

async function pandadocFetch(
  path: string,
  options: RequestInit = {}
): Promise<Response> {
  return fetch(`${PANDADOC_API_URL}${path}`, {
    ...options,
    headers: {
      Authorization: `API-Key ${getApiKey()}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });
}

interface PricingTableRow {
  options?: {
    optional?: boolean;
    optional_selected?: boolean;
    qty_editable?: boolean;
  };
  data: {
    name: string;
    description?: string;
    price: number;
    qty: number;
  };
}

interface PricingTable {
  name: string;
  data_merge?: boolean;
  options?: {
    currency?: string;
    discount?: { type: string; value: number };
  };
  sections: {
    title?: string;
    default: boolean;
    rows: PricingTableRow[];
  }[];
}

interface CreateDocumentParams {
  templateId: string;
  documentName: string;
  recipientEmail: string;
  recipientName: string;
  fields?: Record<string, string>;
  tokens?: { name: string; value: string }[];
  pricing_tables?: PricingTable[];
}

export async function createDocumentFromTemplate(
  params: CreateDocumentParams
): Promise<{ id: string; status: string }> {
  const fieldsMapped: Record<string, { value: string }> = {};
  if (params.fields) {
    for (const [k, v] of Object.entries(params.fields)) {
      fieldsMapped[k] = { value: v };
    }
  }

  const body: Record<string, unknown> = {
    name: params.documentName,
    template_uuid: params.templateId,
    recipients: [
      {
        email: params.recipientEmail,
        first_name: params.recipientName.split(" ")[0],
        last_name: params.recipientName.split(" ").slice(1).join(" ") || "",
        role: "Client",
      },
    ],
    fields: fieldsMapped,
    tokens: params.tokens || [],
    parse_form_fields: false,
  };

  if (params.pricing_tables?.length) {
    body.pricing_tables = params.pricing_tables;
  }

  const res = await pandadocFetch("/documents", {
    method: "POST",
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`PandaDoc create failed: ${err}`);
  }

  return res.json();
}

export async function waitForDocumentStatus(
  documentId: string,
  targetStatus: string = "document.draft",
  maxAttempts: number = 10,
  intervalMs: number = 2000
): Promise<void> {
  for (let i = 0; i < maxAttempts; i++) {
    const doc = await getDocumentStatus(documentId);
    if (doc.status === targetStatus) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`Document did not reach '${targetStatus}' status in time`);
}

export async function sendDocument(
  documentId: string,
  message?: string,
  recipient?: { email: string; first_name: string; last_name: string }
): Promise<{ id: string; status: string }> {
  const body: Record<string, unknown> = {
    message: message || "Please review and sign this document.",
    silent: false,
  };

  if (recipient) {
    body.recipients = [recipient];
  }

  const res = await pandadocFetch(`/documents/${documentId}/send`, {
    method: "POST",
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`PandaDoc send failed: ${err}`);
  }

  return res.json();
}

export async function getDocumentStatus(
  documentId: string
): Promise<{ id: string; status: string; name: string }> {
  const res = await pandadocFetch(`/documents/${documentId}`);
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`PandaDoc status check failed: ${err}`);
  }
  return res.json();
}

export async function downloadSignedPdf(
  documentId: string
): Promise<Buffer> {
  const res = await fetch(
    `${PANDADOC_API_URL}/documents/${documentId}/download`,
    {
      headers: { Authorization: `API-Key ${getApiKey()}` },
    }
  );

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`PandaDoc download failed: ${err}`);
  }

  const arrayBuffer = await res.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export type PandaDocSignatureResult = "valid" | "invalid" | "misconfigured";

/**
 * Verify a PandaDoc webhook (SEC-13). Fails closed.
 *
 * PandaDoc's documented scheme: each webhook request carries a `signature`
 * query parameter that is the hex HMAC-SHA256 of the raw request body, keyed
 * with the webhook's shared key (PANDADOC_WEBHOOK_SECRET). The previous code
 * read an `x-pandadoc-signature` header and compared it to the raw secret;
 * the route therefore accepts the signature from either place, but in both
 * cases it must be the HMAC of the body, compared in constant time.
 *
 *  - PANDADOC_WEBHOOK_SECRET unset → "misconfigured" (route answers 500).
 *  - Missing / wrong signature     → "invalid"       (route answers 401).
 */
export function checkWebhookSignature(payload: string, signature: string | null | undefined): PandaDocSignatureResult {
  const secret = process.env.PANDADOC_WEBHOOK_SECRET;
  if (!secret) return "misconfigured";
  const provided = (signature || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(provided)) return "invalid";
  const expected = createHmac("sha256", secret).update(payload, "utf8").digest("hex");
  return safeEqual(provided, expected) ? "valid" : "invalid";
}

/** Boolean form: true only for a correctly signed payload with a configured secret. */
export function verifyWebhookSignature(payload: string, signature: string): boolean {
  return checkWebhookSignature(payload, signature) === "valid";
}

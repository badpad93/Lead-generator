import { createResend } from "@/lib/monitoring/resend";
import { Resend } from "resend";

let client: Resend | undefined;

export function getResendClient(): Resend {
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    throw new Error("RESEND_API_KEY is not configured");
  }

  client ??= createResend(apiKey);
  return client;
}

/** What a buyer can send about a machine. Shared by the form and the API. Pure module. */
import { z } from "zod";

export const MAX_INQUIRY = 1500;
/** Open messages one buyer can have on one machine. */
export const MAX_OPEN_INQUIRIES = 5;

export type InquiryKind = "interest" | "question";

export const inquirySchema = z
  .object({ kind: z.enum(["interest", "question"]), message: z.string().trim().max(MAX_INQUIRY).default("") })
  .strict()
  .refine((v) => v.kind === "interest" || v.message.length > 0, { message: "Please write your question first." });

export type InquiryInput = z.infer<typeof inquirySchema>;

const PREFIX: Record<InquiryKind, string> = { interest: "Vending Trader: interested in this machine.", question: "Vending Trader question:" };

/** As stored: says where it came from and which kind it is. */
export function inquiryText({ kind, message }: InquiryInput): string {
  return [PREFIX[kind], message].filter(Boolean).join(" ");
}

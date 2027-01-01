"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, HelpCircle, MessageSquare } from "lucide-react";
import { FIELD_LABEL, NAVY, OUTLINE, PRIMARY } from "@/app/components/trader/styles";
import { MAX_INQUIRY, type InquiryKind } from "@/lib/vendingTrader/inquiry";

/**
 * Contacting us about a machine: registering interest or asking a question.
 * Saved against the listing for the Vending Connector team. Not an order.
 */
type State = { step: "idle" } | { step: "open"; kind: InquiryKind; error?: string } | { step: "sending"; kind: InquiryKind } | { step: "sent" };

const FAILED = "We couldn't send that. Please try again, or call (888) 851-1462.";

async function send(listingId: string, kind: InquiryKind, message: string): Promise<string | null> {
  try {
    const res = await fetch(`/api/machine-listings/${listingId}/inquiry`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, message }),
    });
    if (res.ok) return null;
    const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
    return typeof body?.error === "string" ? body.error : FAILED;
  } catch {
    return FAILED;
  }
}

function Sent() {
  return (
    <div className="flex gap-3 rounded-xl bg-green-50 p-4" role="status" data-testid="inquiry-sent">
      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-green-dark" aria-hidden="true" />
      <div>
        <p className="font-semibold text-navy">Your message was sent.</p>
        <p className="mt-1 text-sm text-gray-700">Our team has it with this listing attached and will follow up with you. This is not an order.</p>
      </div>
    </div>
  );
}

export default function InquiryForm({ listingId }: { listingId: string }) {
  const [state, setState] = useState<State>({ step: "idle" });
  if (state.step === "sent") return <Sent />;
  if (state.step === "idle") {
    return (
      <div className="grid gap-3">
        <button type="button" className={`${PRIMARY} w-full`} onClick={() => setState({ step: "open", kind: "interest" })}>
          <MessageSquare className="h-4 w-4" aria-hidden="true" />Inquire About This Machine
        </button>
        <button type="button" className={`${OUTLINE} w-full`} onClick={() => setState({ step: "open", kind: "question" })}>
          <HelpCircle className="h-4 w-4" aria-hidden="true" />Ask a Question
        </button>
      </div>
    );
  }
  const { kind } = state;
  const question = kind === "question";
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const message = String(new FormData(e.currentTarget).get("message") ?? "");
    setState({ step: "sending", kind });
    const error = await send(listingId, kind, message);
    setState(error ? { step: "open", kind, error } : { step: "sent" });
  };
  return (
    <form onSubmit={submit} className="space-y-3" data-testid="inquiry-form">
      <div>
        <label htmlFor="inquiry-message" className={FIELD_LABEL}>{question ? "Your question" : "Your message (optional)"}</label>
        <textarea id="inquiry-message" name="message" rows={4} maxLength={MAX_INQUIRY} required={question} autoFocus placeholder={question ? "What would you like to know?" : "When you'd like the machine, pickup or delivery, anything else"} className="text-base! sm:text-sm!" />
        <p className="mt-1 text-xs text-gray-500">We&apos;ll use the contact details on your account.</p>
      </div>
      {state.step === "open" && state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className={OUTLINE} onClick={() => setState({ step: "idle" })}>Cancel</button>
        <button type="submit" className={NAVY} disabled={state.step === "sending"}>{state.step === "sending" ? "Sending…" : "Send"}</button>
      </div>
    </form>
  );
}

"use client";

import { useState } from "react";
import { getAccessToken } from "@/lib/auth";

/* REV-03: admins put a location request on the placement marketplace. */
export default function PublishToMarketplaceButton({ workflowId, onDone }: { workflowId: string; onDone: () => void }) {
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);

  async function publish() {
    if (!confirm("Publish this location request to the placement marketplace?")) return;
    setState("busy");
    const token = await getAccessToken();
    const res = await fetch(`/api/workflows/${workflowId}/publish-marketplace`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setState("idle");
      onDone();
      return;
    }
    setState("error");
    setMessage(res.status === 403 ? "Only admins can publish to the marketplace." : data.error || "Could not publish.");
  }

  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm">
      <span className="text-gray-700">Not on the placement marketplace yet.</span>
      <button type="button" onClick={publish} disabled={state === "busy"}
        className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
        {state === "busy" ? "Publishing…" : "Publish to marketplace"}
      </button>
      {message && <span className="text-red-600">{message}</span>}
    </div>
  );
}

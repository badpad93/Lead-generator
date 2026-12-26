"use client";

import { useState } from "react";
import type { Profile } from "@/lib/types";
import { LOCATOR_STATE_LABELS, locatorState, type LocatorState } from "@/lib/locatorApproval";

/* ONB-01: locator status and review actions in the admin users table. */

const BADGE: Record<LocatorState, string> = {
  incomplete: "bg-gray-50 text-gray-700 ring-gray-200",
  pending: "bg-amber-50 text-amber-700 ring-amber-200",
  changes_requested: "bg-orange-50 text-orange-700 ring-orange-200",
  approved: "bg-green-50 text-green-700 ring-green-200",
  rejected: "bg-red-50 text-red-700 ring-red-200",
};

type Decision = "approved" | "changes_requested" | "rejected" | "pending_approval";

const ACTIONS: Array<{ status: Decision; label: string; className: string; done: string }> = [
  { status: "approved", label: "Approve", className: "text-green-700 bg-green-50 hover:bg-green-100", done: "approved" },
  { status: "changes_requested", label: "Request changes", className: "text-orange-700 bg-orange-50 hover:bg-orange-100", done: "asked for changes" },
  { status: "rejected", label: "Reject", className: "text-red-700 bg-red-50 hover:bg-red-100", done: "rejected" },
];

function actionsFor(state: LocatorState) {
  if (state === "approved" || state === "rejected") {
    return [{ status: "pending_approval" as const, label: "Reopen review", className: "text-gray-700 bg-gray-50 hover:bg-gray-100", done: "moved back to review" }];
  }
  return ACTIONS;
}

export default function LocatorReviewCell({ user, token, onDone }: { user: Profile; token: string; onDone: (msg: string) => void }) {
  const [busy, setBusy] = useState(false);
  const state = locatorState(user.role, user.locator_status, user) ?? "pending";

  async function decide(a: (typeof ACTIONS)[number] | ReturnType<typeof actionsFor>[number]) {
    let note: string | null = null;
    if (a.status === "changes_requested") {
      note = window.prompt("What should the locator change? They will see this note and get it by email.");
      if (!note?.trim()) return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ locator_status: a.status, locator_review_note: note }),
      });
      if (res.ok) onDone(`${user.full_name || "Locator"} ${a.done}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <span className={`inline-flex w-fit items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${BADGE[state]}`}>
        {LOCATOR_STATE_LABELS[state]}
      </span>
      <div className="flex flex-wrap items-center gap-1">
        {actionsFor(state).map((a) => (
          <button
            key={a.status}
            type="button"
            disabled={busy}
            onClick={() => decide(a)}
            className={`rounded-lg px-2 py-1 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${a.className}`}
          >
            {a.label}
          </button>
        ))}
      </div>
    </div>
  );
}

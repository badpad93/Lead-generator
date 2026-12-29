import { RotateCcw, X } from "lucide-react";

/** S4-01D: shown after the sign-up page reloads with blank fields. */
export default function RestartNotice({ hasDestination, onDismiss }: { hasDestination: boolean; onDismiss: () => void }) {
  return (
    <div role="status" className="mb-5 flex items-start gap-3 rounded-xl border border-navy-100 bg-navy-50 p-4 text-sm text-navy" data-testid="signup-restart-notice">
      <RotateCcw className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="flex-1">
        <p className="font-semibold">The page reloaded, so the form starts over.</p>
        <p className="mt-1 text-gray-700">
          For your security we don&apos;t keep your password or contact details in the browser.
          {hasDestination ? " We'll still take you where you were headed once your account is ready." : ""}
        </p>
      </div>
      <button type="button" onClick={onDismiss} className="rounded-md p-1 text-gray-500 hover:bg-white hover:text-navy" aria-label="Dismiss">
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

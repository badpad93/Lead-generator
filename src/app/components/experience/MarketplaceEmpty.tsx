import Link from "next/link";
import { ArrowRight, SearchX } from "lucide-react";

/**
 * S4-01D empty marketplace state: says plainly that nothing matches and
 * offers real next steps on existing pages (other listings, assistance).
 * It never invents inventory or a waitlist.
 */
export interface EmptyAction {
  label: string;
  href?: string;
  onClick?: () => void;
}

const PRIMARY = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-green-primary px-5 py-2.5 text-sm font-semibold text-navy shadow-sm transition-colors hover:bg-green-hover";
const SECONDARY = "inline-flex min-h-11 items-center justify-center rounded-lg border border-gray-200 bg-white px-5 py-2.5 text-sm font-medium text-navy transition-colors hover:bg-gray-50";

function Action({ a, primary }: { a: EmptyAction; primary: boolean }) {
  const cls = primary ? PRIMARY : SECONDARY;
  if (a.href) {
    return (
      <Link href={a.href} className={cls}>
        {a.label}
        {primary && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
      </Link>
    );
  }
  return (
    <button type="button" onClick={a.onClick} className={cls}>
      {a.label}
    </button>
  );
}

export default function MarketplaceEmpty({ title, body, actions, testId }: { title: string; body: string; actions: EmptyAction[]; testId: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-gray-200 bg-white px-4 py-10 text-center sm:px-6 sm:py-16" data-testid={testId}>
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-50">
        <SearchX className="h-7 w-7 text-green-primary" aria-hidden="true" />
      </div>
      <h2 className="text-lg font-semibold text-navy">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-gray-600">{body}</p>
      <div className="mt-6 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-center">
        {actions.map((a, i) => (
          <Action key={a.label} a={a} primary={i === 0} />
        ))}
      </div>
    </div>
  );
}

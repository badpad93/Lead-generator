import { QUICK_PATHS } from "@/lib/experience/quickPaths";
import TrackedLink from "@/app/components/experience/TrackedLink";
import ServiceIcon from "@/app/components/experience/ServiceIcon";

/**
 * S4-01D "I want to…" bar under the header: every customer journey in one
 * row, visible before any scrolling on phones and desktops. It sits above
 * the approved 10/10/10 hero without changing it.
 */
export default function QuickPaths() {
  return (
    <nav aria-label="What would you like to do?" className="border-b border-gray-100 bg-white" data-testid="home-quick-paths">
      <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-2.5 sm:px-6 sm:py-3 lg:flex-row lg:items-center lg:gap-4 lg:px-8">
        <p className="shrink-0 text-sm font-semibold text-navy">I want to…</p>
        {/* Two columns on phones keep all eight above the hero; one wrapped row from sm up. */}
        <ul className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {QUICK_PATHS.map((p) => (
            <li key={p.id}>
              <TrackedLink
                href={p.href}
                event="homepage_quick_path_click"
                eventProps={{ path: p.id }}
                data-path={p.id}
                className="flex h-full min-h-10 items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-2.5 py-1.5 text-[13px] font-medium leading-tight text-navy transition-colors hover:border-green-primary hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary sm:min-h-9 sm:rounded-full sm:px-3 sm:text-sm"
              >
                <ServiceIcon slug={p.icon} className="h-4 w-4 shrink-0 text-green-dark" />
                {p.label}
              </TrackedLink>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}

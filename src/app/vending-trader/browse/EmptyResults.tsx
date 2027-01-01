import MarketplaceEmpty from "@/app/components/experience/MarketplaceEmpty";
import { TRADER_CATEGORIES } from "@/lib/vendingTrader/categories";
import { BROWSE_PATH, NO_FILTERS, browseHref } from "@/lib/vendingTrader/filters";
import Link from "next/link";
import { TraderEmpty } from "../sections";

/** Nothing listed at all, or nothing that matches this search. */
export default function TraderEmptyResults({ filtered }: { filtered: boolean }) {
  if (!filtered) return <TraderEmpty />;
  return (
    <>
      <MarketplaceEmpty
        testId="trader-no-matches"
        title="No machines match your search."
        body="Try changing your filters or exploring another equipment category."
        actions={[
          { label: "Clear Filters", href: BROWSE_PATH },
          { label: "Browse All Equipment", href: BROWSE_PATH },
          { label: "Explore New Machines", href: "/explore#machines" },
        ]}
      />
      <nav aria-label="Equipment categories" className="mt-5 flex flex-wrap justify-center gap-2">
        {TRADER_CATEGORIES.map((c) => (
          <Link key={c.id} href={browseHref({ ...NO_FILTERS, category: c.id })} className="inline-flex min-h-11 items-center rounded-full border border-gray-200 bg-white px-4 text-sm font-medium text-navy hover:bg-navy-50">
            {c.title}
          </Link>
        ))}
      </nav>
    </>
  );
}

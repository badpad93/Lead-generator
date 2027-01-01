import type { Metadata } from "next";
import { privatePageMetadata } from "@/lib/seo/pageMetadata";
import { browseHref, filterChips, parseFilters } from "@/lib/vendingTrader/filters";
import { searchTrader, traderMakes } from "@/lib/vendingTrader/server/inventory";
import { requireTraderViewer } from "@/lib/vendingTrader/server/viewer";
import TraderEmptyResults from "./EmptyResults";
import { BrowseHeader, Pagination, ResultsBar, Results, Sidebar } from "./parts";

/** S4-02A: search the approved pre-owned inventory (account required). */
export const metadata: Metadata = privatePageMetadata("Browse Used Vending Machines");
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function BrowsePage({ searchParams }: Props) {
  const asked = parseFilters(await searchParams);
  await requireTraderViewer(browseHref(asked));
  const [result, makes] = await Promise.all([searchTrader(asked), traderMakes()]);
  // A page past the end shows page 1; the controls below must agree with it.
  const filters = { ...asked, page: result.page };
  const chips = filterChips(filters);
  return (
    <div className="bg-light">
      <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
        <BrowseHeader filters={filters} />
        <div className="mt-6 lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start lg:gap-8">
          <Sidebar filters={filters} makes={makes} />
          <div className="min-w-0">
            <ResultsBar filters={filters} chips={chips} makes={makes} result={result} />
            {result.total === 0 ? <TraderEmptyResults filtered={chips.length > 0} /> : <Results items={result.items} filters={filters} />}
            <Pagination filters={filters} pages={result.pages} />
          </div>
        </div>
      </div>
    </div>
  );
}

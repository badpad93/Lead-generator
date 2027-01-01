import Link from "next/link";
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import FilterDrawer from "@/app/components/trader/FilterDrawer";
import { AllFilters, Carried } from "@/app/components/trader/FilterFields";
import ListingCard from "@/app/components/trader/ListingCard";
import SearchForm from "@/app/components/trader/SearchForm";
import SortSelect from "@/app/components/trader/SortSelect";
import TraderWordmark from "@/app/components/trader/TraderWordmark";
import { CARD, FIELD, NAVY, OUTLINE } from "@/app/components/trader/styles";
import { traderCategory } from "@/lib/vendingTrader/categories";
import { BROWSE_PATH, browseHref, filtersQuery, type FilterChip, type TraderFilters } from "@/lib/vendingTrader/filters";
import type { TraderCard } from "@/lib/vendingTrader/listing";
import { PAGE_SIZE, type SearchResult } from "@/lib/vendingTrader/server/inventory";

/** The results page, piece by piece. All of it is rendered on the server. */

export function BrowseHeader({ filters }: { filters: TraderFilters }) {
  const { q, page: _page, delivery, reader, ...rest } = filters;
  const carried = { ...rest, delivery: delivery ? 1 : null, reader: reader ? 1 : null };
  return (
    <header>
      <Link href="/vending-trader" className="inline-flex min-h-11 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy" aria-label="Vending Trader home">
        <TraderWordmark className="text-lg" />
      </Link>
      <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl">{traderCategory(filters.category)?.title ?? "Used Vending Machines"}</h1>
          <p className="mt-1 text-gray-600">Pre-owned equipment from sellers on Vending Connector.</p>
        </div>
        <SearchForm key={filtersQuery(filters)} label="Search used machines" className="flex w-full gap-2 lg:max-w-md">
          <Carried values={carried} />
          <label htmlFor="browse-q" className="sr-only">Keyword</label>
          <input id="browse-q" name="q" type="search" maxLength={80} defaultValue={q} placeholder="Make, model or machine type" className={FIELD} />
          <button type="submit" className={`${NAVY} shrink-0`}>
            <Search className="h-4 w-4" aria-hidden="true" />
            <span className="max-sm:sr-only">Search</span>
          </button>
        </SearchForm>
      </div>
    </header>
  );
}

interface FilterProps {
  filters: TraderFilters;
  makes: string[];
}

function FilterSet({ filters, makes, scope }: FilterProps & { scope: string }) {
  // Re-created for each search so the fields always show the one in the URL.
  return (
    <div key={filtersQuery(filters)}>
      <Carried values={{ q: filters.q, sort: filters.sort }} />
      <AllFilters scope={scope} filters={filters} makes={makes} />
    </div>
  );
}

export function Sidebar({ filters, makes }: FilterProps) {
  return (
    <aside className={`${CARD} sticky top-20 hidden p-5 lg:block`} aria-label="Filters">
      <SearchForm label="Filter used machines" testId="filter-sidebar">
        <FilterSet filters={filters} makes={makes} scope="side" />
        <button type="submit" className={`${NAVY} mt-4 w-full`}>Apply Filters</button>
      </SearchForm>
    </aside>
  );
}

function countLine(r: SearchResult): string {
  if (r.total === 0) return "0 machines";
  const noun = r.total === 1 ? "machine" : "machines";
  if (r.pages === 1) return `${r.total} ${noun}`;
  const from = (r.page - 1) * PAGE_SIZE + 1;
  return `Showing ${from} to ${from + r.items.length - 1} of ${r.total} ${noun}`;
}

function Chips({ chips }: { chips: FilterChip[] }) {
  if (chips.length === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="active-filters">
      {chips.map((c) => (
        <Link key={c.key} href={c.href} className="inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full bg-navy-50 py-1 pl-3.5 pr-2.5 text-sm font-medium text-navy hover:bg-navy-100" aria-label={`Remove filter: ${c.label}`}>
          <span className="truncate">{c.label}</span>
          <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </Link>
      ))}
      <Link href={BROWSE_PATH} className="inline-flex min-h-9 items-center px-2 text-sm font-semibold text-green-dark hover:underline">Clear All</Link>
    </div>
  );
}

export function ResultsBar({ filters, makes, chips, result }: FilterProps & { chips: FilterChip[]; result: SearchResult }) {
  return (
    <div className="mb-5">
      <div className="mb-3 grid grid-cols-2 gap-3 lg:hidden">
        <FilterDrawer active={chips.length}>
          <FilterSet filters={filters} makes={makes} scope="drawer" />
        </FilterDrawer>
        <SortSelect filters={filters} />
      </div>
      <div className="flex items-center justify-between gap-4 lg:min-h-11">
        <p role="status" className="font-semibold text-navy" data-testid="result-count">{countLine(result)}</p>
        <div className="hidden lg:block"><SortSelect filters={filters} scope="bar" /></div>
      </div>
      <Chips chips={chips} />
    </div>
  );
}

/** Cards above the fold on a wide screen load their photo first. */
const EAGER = 3;

export function Results({ items, filters }: { items: TraderCard[]; filters: TraderFilters }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 sm:gap-5 xl:grid-cols-3" data-testid="trader-results">
      {items.map((item, i) => <li key={item.id} className="min-w-0"><ListingCard item={item} filters={filters} priority={i < EAGER} /></li>)}
    </ul>
  );
}

function PageLink({ filters, page, label }: { filters: TraderFilters; page: number | null; label: "Previous" | "Next" }) {
  const Icon = label === "Previous" ? ChevronLeft : ChevronRight;
  const content = label === "Previous" ? <><Icon className="h-4 w-4" aria-hidden="true" />{label}</> : <>{label}<Icon className="h-4 w-4" aria-hidden="true" /></>;
  if (page === null) return <span className={`${OUTLINE} opacity-40`} aria-hidden="true">{content}</span>;
  return <Link href={browseHref({ ...filters, page })} rel={label === "Next" ? "next" : "prev"} className={OUTLINE}>{content}</Link>;
}

export function Pagination({ filters, pages }: { filters: TraderFilters; pages: number }) {
  if (pages <= 1) return null;
  const { page } = filters;
  return (
    <nav aria-label="Results pages" className="mt-8 flex items-center justify-between gap-3" data-testid="pagination">
      <PageLink filters={filters} page={page > 1 ? page - 1 : null} label="Previous" />
      <span className="text-sm text-gray-600">Page {page} of {pages}</span>
      <PageLink filters={filters} page={page < pages ? page + 1 : null} label="Next" />
    </nav>
  );
}

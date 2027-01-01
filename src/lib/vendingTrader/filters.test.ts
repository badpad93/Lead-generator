import { describe, expect, it } from "vitest";
import { NO_FILTERS, backToResults, browseHref, filterChips, filtersQuery, listingHref, parseFilters, withFilters } from "./filters";

const ID = "90000000-0000-4000-8000-000000000001";

describe("search state in the URL", () => {
  it("round-trips every filter", () => {
    const query = "q=royal+vendor&category=beverage&make=Royal+Vendors&condition=good&min=500&max=4000&state=TX&delivery=1&reader=1&sort=price-low&page=3";
    const f = parseFilters(Object.fromEntries(new URLSearchParams(query)));
    expect(f).toEqual({
      q: "royal vendor", category: "beverage", make: "Royal Vendors", condition: "good", min: 500, max: 4000,
      state: "TX", delivery: true, reader: true, sort: "price-low", page: 3,
    });
    expect(filtersQuery(f)).toBe(query);
  });

  it("drops anything it does not know", () => {
    expect(parseFilters({ category: "parts", condition: "new", state: "ZZ", sort: "distance", min: "abc", max: "-5", page: "0", delivery: "yes", status: "pending" })).toEqual(NO_FILTERS);
    expect(parseFilters({ sort: "constructor", page: "1e99" })).toEqual(NO_FILTERS);
    expect(browseHref(NO_FILTERS)).toBe("/vending-trader/browse");
  });

  it("cleans typed values", () => {
    expect(parseFilters({ q: "  snack,(machine)%  *", min: "$1,500", state: "tx" })).toMatchObject({ q: "snackmachine", min: 1500, state: "TX" });
    expect(parseFilters({ min: "5000", max: "1000" })).toMatchObject({ min: 1000, max: 5000 });
    expect(parseFilters({ min: "0" }).min).toBe(0);
    expect(parseFilters({ category: ["snack", "coffee"] }).category).toBe("snack");
    expect(parseFilters({ state: "US" }).state).toBe("US");
  });

  it("starts a changed search on page 1", () => {
    expect(withFilters({ ...NO_FILTERS, page: 4 }, { state: "TX" }).page).toBe(1);
  });

  it("removes one filter at a time and keeps the rest", () => {
    const f = parseFilters({ q: "combo", state: "TX", min: "500", delivery: "1", sort: "price-high", page: "2" });
    const chips = filterChips(f);
    expect(chips.map((c) => c.label)).toEqual(["“combo”", "From $500", "Texas", "Seller offers delivery"]);
    expect(chips.find((c) => c.key === "state")?.href).toBe("/vending-trader/browse?q=combo&min=500&delivery=1&sort=price-high");
    expect(filterChips(NO_FILTERS)).toEqual([]);
  });
});

describe("the way back to results", () => {
  it("carries the results page through a detail link", () => {
    const f = parseFilters({ category: "snack", state: "TX", page: "2" });
    const href = listingHref(ID, f);
    const from = new URL(href, "http://x").searchParams.get("from") ?? undefined;
    expect(backToResults(from)).toBe(browseHref(f));
    expect(listingHref(ID, NO_FILTERS)).toBe(`/vending-trader/${ID}`);
  });

  it("cannot be pointed anywhere else", () => {
    for (const from of ["https://evil.example/", "//evil.example", "next=/admin", "javascript:alert(1)", undefined]) {
      expect(backToResults(from)).toBe("/vending-trader/browse");
    }
  });
});

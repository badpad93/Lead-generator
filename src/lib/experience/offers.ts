/**
 * The lead offer on the public homepage. Program definition matches the
 * existing 10/10/10 marketing (10 machines, 10 locations, 10-year
 * financing). The two terms below were stated by the owner on 2026-12-26
 * and are not defined anywhere else in the product: confirm any change with
 * the lending partner before editing them. Pure module.
 */
export const TEN_TEN_TEN = {
  name: "The 10/10/10 Program",
  pillars: [
    { value: "10", label: "Vending machines" },
    { value: "10", label: "Qualified locations" },
    { value: "10", label: "Year financing" },
  ],
  terms: ["$0 down", "No credit check to apply"],
  /** The SBA pre-qualification form is the default tab on /financing. */
  applyHref: "/financing",
  applyLabel: "Start Your SBA Application",
  disclaimer: "SBA financing through our lending partner. Subject to lender approval.",
} as const;

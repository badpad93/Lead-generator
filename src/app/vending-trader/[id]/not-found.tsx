import MarketplaceEmpty from "@/app/components/experience/MarketplaceEmpty";
import { BROWSE_PATH } from "@/lib/vendingTrader/filters";

/** Sold, withdrawn, still in review or never a Vending Trader machine: all read the same. */
export default function TraderListingNotFound() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16">
      <MarketplaceEmpty
        testId="trader-unavailable"
        title="This machine isn't available."
        body="It may have sold or been taken down. Have a look at what else is listed."
        actions={[{ label: "Browse Used Machines", href: BROWSE_PATH }, { label: "Return to Vending Trader", href: "/vending-trader" }]}
      />
    </div>
  );
}

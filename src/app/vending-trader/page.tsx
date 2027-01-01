import type { Metadata } from "next";
import { PUBLIC_PAGE_METADATA } from "@/lib/seo/pageMetadata";
import { getMarketplacePreviews } from "@/lib/discovery/previews";
import { categoryCounts } from "@/lib/vendingTrader/server/inventory";
import { Available, Categories, FaqSection, Hero, HowItWorks, LandingSearch, NewEquipment, SellBand } from "./sections";

/**
 * S4-02A: Vending Trader, the pre-owned equipment marketplace. Public: it
 * shows the allowlisted preview fields only (no price, seller or text the
 * seller wrote). Searching, details, inquiries and selling need an account.
 */
export const metadata: Metadata = PUBLIC_PAGE_METADATA["/vending-trader"];
export const dynamic = "force-dynamic";

export default async function VendingTraderPage() {
  const [previews, counts] = await Promise.all([getMarketplacePreviews(), categoryCounts()]);
  return (
    <div className="bg-light">
      <Hero />
      <LandingSearch />
      <Categories counts={counts} />
      <Available used={previews.usedMachines} />
      <HowItWorks />
      <SellBand />
      <NewEquipment />
      <FaqSection />
    </div>
  );
}

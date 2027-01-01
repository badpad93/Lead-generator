import Link from "next/link";
import { Crown } from "lucide-react";
import { launchSteps, isEstablishedOperator, statusLabel, type HomeSummary, type OperatorHome as Op } from "@/lib/experience/home";
import { Empty, Items, NextSteps, QuickLinks, Section, Stats } from "./ui";
import { OperatorCoffee } from "./CoffeeSection";

function FinancingStatus({ op }: { op: Op }) {
  return (
    <Section title="Financing" action={{ label: op.financing ? "Details" : "Apply", href: "/financing" }}>
      {op.financing ? (
        <p className="text-sm text-gray-700">
          Your application is <strong className="text-navy">{statusLabel(op.financing.status).toLowerCase()}</strong>.
        </p>
      ) : (
        <Empty text="No financing application yet. Pre-qualifying takes one short form." cta={{ label: "Start a financing application", href: "/financing" }} />
      )}
    </Section>
  );
}

/** S4-01D: "You've saved 0." read like an error; say what saving is for instead. */
function SavedLine({ count }: { count: number }) {
  if (count === 0) return <p className="mt-2 text-sm text-gray-600">Save the ones you like to come back to them later.</p>;
  return (
    <p className="mt-2 text-sm text-gray-600">
      You&apos;ve saved {count}.{" "}
      <Link href="/saved-requests" className="font-semibold text-green-dark hover:underline">
        View saved
      </Link>
    </p>
  );
}

function OpportunitiesCard({ op }: { op: Op }) {
  return (
    <Section title="Location opportunities" action={{ label: "Browse", href: "/browse-requests" }}>
      <p className="text-sm text-gray-700">
        <strong className="text-2xl text-navy">{op.openLocationRequests}</strong> open location request{op.openLocationRequests === 1 ? "" : "s"} on the marketplace.
      </p>
      <SavedLine count={op.savedLocations} />
    </Section>
  );
}

/** S4-01C: with guided journeys, the goal checklists replace the Sprint 2 launch plan. */
function NewOperator({ h, op, guided }: { h: HomeSummary; op: Op; guided: boolean }) {
  return (
    <div className="grid gap-4 lg:grid-cols-3" data-testid="home-new-operator">
      {!guided && (
        <div className="lg:col-span-2">
          <NextSteps steps={launchSteps(h)} />
        </div>
      )}
      {/* S4-01D: with the guide above, the two cards share the row instead of leaving two-thirds empty. */}
      <div className={guided ? "grid gap-4 sm:grid-cols-2 lg:col-span-3" : "space-y-4"}>
        <FinancingStatus op={op} />
        <OpportunitiesCard op={op} />
      </div>
      <div className="lg:col-span-3">
        <Section title="Learn the business">
          <QuickLinks
            links={[
              { label: "How Vending Connector works", href: "/how-it-works" },
              { label: "AI smart coolers", href: "/smart-coolers" },
              { label: "Shop new machines", href: "/explore#machines" },
              { label: "Vending Trader: used machines", href: "/vending-trader" },
              { label: "Find businesses to pitch", href: "/tools/lead-generator" },
            ]}
          />
        </Section>
      </div>
    </div>
  );
}

/**
 * S4-01D: a row of zeros says nothing, so only counts above zero are shown.
 * The equipment card stays either way: it is the home's link to the catalog.
 */
function operatorStats(op: Op) {
  return [
    { label: "Equipment purchased", value: op.equipmentPurchases, href: "/smart-coolers", action: "Browse equipment" },
    { label: "Placement contracts", value: op.placementContracts, href: "/operator/contracts" },
    { label: "Active listings", value: op.listings, href: "/my-listings" },
    { label: "Saved locations", value: op.savedLocations, href: "/saved-requests" },
  ].filter((s) => s.value > 0 || s.action);
}

function EstablishedOperator({ op }: { op: Op }) {
  const stats = operatorStats(op);
  return (
    <div className="space-y-4" data-testid="home-established-operator">
      {stats.length > 0 && <Stats stats={stats} />}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Section title="Orders in progress" action={{ label: "Order status", href: "/account/workflows" }}>
            <Items items={op.activeOrders} empty={<Empty text="Nothing in progress right now." />} />
          </Section>
        </div>
        <div className="space-y-4">
          <FinancingStatus op={op} />
          <OpportunitiesCard op={op} />
        </div>
      </div>
      <Section title="Equipment">
        <QuickLinks
          links={[
            { label: "Explore pre-owned equipment", href: "/vending-trader/browse" },
            { label: "Sell a machine", href: "/vending-trader/sell" },
            { label: "My machine listings", href: "/my-listings#machines" },
            { label: "Shop new machines", href: "/explore#machines" },
          ]}
        />
      </Section>
    </div>
  );
}

/** REV-02: status only; featured placement is arranged by the team. */
function FeaturedStatus() {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-green-200 bg-green-50 p-5" data-testid="featured-status">
      <Crown className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" aria-hidden="true" />
      <div>
        <p className="font-bold text-navy">Featured Operator</p>
        <p className="mt-1 text-sm text-gray-700">Your full profile is visible to all visitors in the operator directory.</p>
      </div>
    </div>
  );
}

export default function OperatorHomeView({ h, guided }: { h: HomeSummary; guided?: boolean }) {
  const op = h.operator;
  if (!op) return null;
  const established = isEstablishedOperator(h);
  const showCoffee = !!h.coffee && (h.capabilities.includes("coffee_program") || h.capabilities.includes("storefront_owner"));
  return (
    <div className="space-y-6">
      {h.featured && <FeaturedStatus />}
      {established ? <EstablishedOperator op={op} /> : <NewOperator h={h} op={op} guided={guided === true} />}
      {showCoffee && h.coffee && <OperatorCoffee coffee={h.coffee} hasProgram={h.capabilities.includes("coffee_program")} />}
    </div>
  );
}

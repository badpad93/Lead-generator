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

function OpportunitiesCard({ op }: { op: Op }) {
  return (
    <Section title="Location opportunities" action={{ label: "Browse", href: "/browse-requests" }}>
      <p className="text-sm text-gray-700">
        <strong className="text-2xl text-navy">{op.openLocationRequests}</strong> open location request{op.openLocationRequests === 1 ? "" : "s"} on the marketplace.
      </p>
      <p className="mt-2 text-sm text-gray-600">You&apos;ve saved {op.savedLocations}.</p>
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
      <div className="space-y-4">
        <FinancingStatus op={op} />
        <OpportunitiesCard op={op} />
      </div>
      <div className="lg:col-span-3">
        <Section title="Learn the business">
          <QuickLinks
            links={[
              { label: "How Vending Connector works", href: "/how-it-works" },
              { label: "Smart coolers", href: "/smart-coolers" },
              { label: "Machines for sale", href: "/machines-for-sale" },
              { label: "Find businesses to pitch", href: "/tools/lead-generator" },
            ]}
          />
        </Section>
      </div>
    </div>
  );
}

function EstablishedOperator({ op }: { op: Op }) {
  return (
    <div className="space-y-4" data-testid="home-established-operator">
      <Stats
        stats={[
          { label: "Equipment purchased", value: op.equipmentPurchases, href: "/smart-coolers", action: "Browse equipment" },
          { label: "Placement contracts", value: op.placementContracts, href: "/operator/contracts" },
          { label: "Active listings", value: op.listings, href: "/my-listings" },
          { label: "Saved locations", value: op.savedLocations, href: "/saved-requests" },
        ]}
      />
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

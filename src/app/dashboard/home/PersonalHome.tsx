"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { createBrowserClient } from "@/lib/supabase";
import { attentionItems, recommendations, type HomeSummary } from "@/lib/experience/home";
import { Attention, Recommendations } from "./ui";
import OperatorHomeView from "./OperatorHome";
import LocatorHomeView from "./LocatorHome";
import { CoffeeCustomer } from "./CoffeeSection";
import { BusinessHome, StaffHome, SupplierHome } from "./OtherHomes";

/**
 * Sprint 2 personalized home. Answers: what's happening, what needs my
 * attention, and what should I do next, from the account's own verified
 * records (GET /api/account/home). No ads; recommendations appear only
 * when they follow from what the person told us they want.
 */

type Load = { state: "loading" } | { state: "error" } | { state: "ready"; home: HomeSummary };

function useHome(): Load {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  useEffect(() => {
    createBrowserClient()
      .auth.getSession()
      .then(({ data }) => fetch("/api/account/home", { headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` } }))
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((home: HomeSummary) => setLoad({ state: "ready", home }))
      .catch(() => setLoad({ state: "error" }));
  }, []);
  return load;
}

const SUBTITLE: Record<HomeSummary["kind"], string> = {
  operator: "Here's your vending business at a glance.",
  locator: "Here's where your locating work stands.",
  coffee_customer: "Everything for your coffee in one place.",
  business: "Vending and coffee for your location.",
  supplier: "Your supplier account.",
  staff: "Your Vending Connector workspaces.",
  admin: "Your Vending Connector workspaces.",
};

function Body({ h }: { h: HomeSummary }) {
  switch (h.kind) {
    case "operator":
      return <OperatorHomeView h={h} />;
    case "locator":
      return <LocatorHomeView h={h} />;
    case "coffee_customer":
      return <CoffeeCustomer coffee={h.coffee} storefrontSlug={h.storefrontSlug} />;
    case "business":
      return <BusinessHome h={h} />;
    case "supplier":
      return <SupplierHome h={h} />;
    default:
      return (
        <div className="space-y-6">
          <StaffHome h={h} />
          {h.operator && <OperatorHomeView h={h} />}
        </div>
      );
  }
}

function OnboardingPrompt() {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-gray-100 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-gray-700">
        <strong className="text-navy">Tell us what brings you here</strong> and we&apos;ll tailor your home to it.
      </p>
      <Link href="/welcome" className="shrink-0 rounded-xl border border-navy-100 px-4 py-2 text-center text-sm font-semibold text-navy hover:bg-navy-50">
        Choose my goals
      </Link>
    </div>
  );
}

export default function PersonalHome() {
  const load = useHome();
  if (load.state === "loading") {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-green-primary" aria-label="Loading your home" />
      </div>
    );
  }
  if (load.state === "error") {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="text-xl font-bold text-navy">We couldn&apos;t load your home</h1>
        <p className="mt-2 text-gray-600">Please refresh the page. If this keeps happening, call support at (888) 851-1462.</p>
      </div>
    );
  }
  const h = load.home;
  const isStaff = h.kind === "staff" || h.kind === "admin";
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8" data-testid="personal-home" data-kind={h.kind}>
      <header>
        <h1 className="text-2xl font-bold text-navy sm:text-3xl">Welcome back, {h.firstName}</h1>
        <p className="mt-1 text-gray-600">{SUBTITLE[h.kind]}</p>
      </header>
      {!h.onboarded && !isStaff && <OnboardingPrompt />}
      <Attention items={attentionItems(h)} />
      <Body h={h} />
      <Recommendations recs={recommendations(h)} />
    </div>
  );
}

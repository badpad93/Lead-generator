import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import TrackedLink from "@/app/components/experience/TrackedLink";
import TraderWordmark from "@/app/components/trader/TraderWordmark";
import { CARD, ON_DARK, OUTLINE, PRIMARY } from "@/app/components/trader/styles";
import { privatePageMetadata } from "@/lib/seo/pageMetadata";
import { CHECKLIST, LISTING_STEPS } from "@/lib/vendingTrader/copy";
import { Steps } from "../sections";

/**
 * S4-02A: what selling involves, then the existing listing form
 * (/post-machine). The form, ownership and admin approval are unchanged.
 */
export const metadata: Metadata = privatePageMetadata("Sell Your Vending Machine");

function Start({ place }: { place: string }) {
  return (
    <TrackedLink href="/post-machine" event="vending_trader_click" eventProps={{ action: "start_listing", place }} className={PRIMARY}>
      Start My Listing <ArrowRight className="h-4 w-4" aria-hidden="true" />
    </TrackedLink>
  );
}

export default function SellPage() {
  return (
    <div className="bg-light" data-testid="trader-sell">
      <section className="bg-navy text-white">
        <div className="mx-auto max-w-5xl px-4 pb-12 pt-6 sm:px-6 sm:pb-16 lg:px-8">
          <Link href="/vending-trader" aria-label="Vending Trader home" className="inline-flex min-h-11 items-center"><TraderWordmark tone="dark" className="text-lg" /></Link>
          <h1 className="mt-6 text-3xl font-bold tracking-tight sm:text-4xl">Sell Your Vending Machine</h1>
          <p className="mt-3 max-w-2xl text-lg text-navy-100">List your equipment and connect with buyers looking for pre-owned vending machines.</p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <Start place="hero" />
            <Link href="/my-listings#machines" className={ON_DARK}>View My Listings</Link>
          </div>
        </div>
      </section>
      <div className="mx-auto grid max-w-5xl gap-6 px-4 py-10 sm:px-6 sm:py-12 lg:grid-cols-2 lg:px-8">
        <section className={`${CARD} p-5 sm:p-7`} aria-labelledby="process-title">
          <h2 id="process-title" className="mb-5 text-xl font-bold text-navy">How it works</h2>
          <Steps steps={LISTING_STEPS} />
        </section>
        <section className={`${CARD} p-5 sm:p-7`} aria-labelledby="checklist-title">
          <h2 id="checklist-title" className="text-xl font-bold text-navy">What to have ready</h2>
          <ul className="mt-5 space-y-3">
            {CHECKLIST.map((item) => (
              <li key={item} className="flex gap-3 text-gray-700"><Check className="mt-0.5 h-5 w-5 shrink-0 text-green-dark" aria-hidden="true" />{item}</li>
            ))}
          </ul>
          <p className="mt-5 text-sm text-gray-600">You won&apos;t be asked for bank or payment details.</p>
        </section>
        <section className={`${CARD} flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7 lg:col-span-2`}>
          <p className="max-w-xl text-gray-700">Vending Trader is for pre-owned equipment. If you choose New as the condition, an approved machine is listed with new equipment instead.</p>
          <div className="flex shrink-0 flex-col gap-3 sm:flex-row">
            <Link href="/vending-trader" className={OUTLINE}>Back to Vending Trader</Link>
            <Start place="footer" />
          </div>
        </section>
      </div>
    </div>
  );
}

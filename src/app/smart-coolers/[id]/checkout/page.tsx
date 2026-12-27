import type { Metadata } from "next";
import { privatePageMetadata } from "@/lib/seo/pageMetadata";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getSellableMachine } from "@/lib/smartCoolerMachines";
import MachinePurchaseBanner from "@/app/components/MachinePurchaseBanner";
import CheckoutForm from "./CheckoutForm";

export const metadata: Metadata = privatePageMetadata("Checkout");

function formatPrice(cents: number): string {
  return `$${Math.round(cents / 100).toLocaleString()}`;
}

export default async function SmartCoolerCheckoutPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ checkout?: string | string[] }>;
}) {
  const { id } = await params;
  const machine = await getSellableMachine(id);
  if (!machine) notFound();
  // Unpublished: needs both the server switch and the explicit ?checkout=guided selection.
  const guided = process.env.SMART_COOLER_GUIDED_CHECKOUT === "true" && (await searchParams).checkout === "guided";

  return (
    <main className="bg-light">
      <div className="mx-auto max-w-2xl px-4 py-12 sm:py-16">
        <Link href="/smart-coolers" className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-green-primary">
          <ArrowLeft className="h-4 w-4" /> Back to machines
        </Link>

        {!guided && <MachinePurchaseBanner className="mb-6" />}

        <div className="mb-6 flex items-center gap-4 rounded-2xl border border-gray-200 bg-white p-5">
          {machine.imageUrl ? (
            <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-gray-100">
              <Image src={machine.imageUrl} alt={machine.name} fill unoptimized className="object-contain" />
            </div>
          ) : (
            <div className="h-20 w-20 shrink-0 rounded-xl bg-gray-200" />
          )}
          <div>
            <h1 className="text-lg font-bold text-black-primary">{machine.name}</h1>
            <p className="text-sm text-gray-500">Price</p>
            <p className="text-2xl font-bold text-green-primary">{formatPrice(machine.priceCents)}</p>
          </div>
        </div>

        <CheckoutForm machineId={machine.id} machineName={machine.name} priceCents={machine.priceCents} initialStep={guided ? "contact" : null} />
      </div>
    </main>
  );
}

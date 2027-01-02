import type { Metadata } from "next";
import HomePage from "./HomePage";
import { consultationHref } from "@/lib/experience/consultation";
import { socialMetadata } from "@/lib/experience/socialMetadata";

export const metadata: Metadata = {
  title: "Vending Connector | Equipment, Financing, Locations & Coffee for Vending",
  description:
    "One free account for your vending business: smart coolers and vending equipment, equipment financing, location acquisition, a location marketplace and commercial coffee programs.",
  alternates: { canonical: "/" },
  ...socialMetadata({
    title: "Vending Connector | Everything your vending business needs",
    description: "Equipment, financing, locations and coffee programs for operators, plus vending and coffee service for businesses.",
    path: "/",
  }),
};

// The marketplace preview section reads live (cached) listings per request.
export const dynamic = "force-dynamic";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <HomePage consultationUrl={consultationHref(await searchParams)} />;
}

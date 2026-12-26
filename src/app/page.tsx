import type { Metadata } from "next";
import HomePage from "./HomePage";

export const metadata: Metadata = {
  title: "Vending Connector | Equipment, Financing, Locations & Coffee for Vending",
  description:
    "One free account for your vending business: smart coolers and vending equipment, equipment financing, location acquisition, a location marketplace and commercial coffee programs.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "Vending Connector | Everything your vending business needs",
    description:
      "Equipment, financing, locations and coffee programs for operators, plus vending and coffee service for businesses.",
    url: "/",
    type: "website",
  },
};

export default function Page() {
  return <HomePage />;
}

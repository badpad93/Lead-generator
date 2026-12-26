import type { Metadata } from "next";
import { socialMetadata } from "@/lib/experience/socialMetadata";

const description = "Every way to use Vending Connector, step by step: financing and the 10/10/10 program, equipment, locations, coffee, vending for your business, and partner programs.";

export const metadata: Metadata = {
  title: "How It Works",
  description,
  alternates: { canonical: "/how-it-works" },
  ...socialMetadata({ title: "How Vending Connector Works", description, path: "/how-it-works" }),
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

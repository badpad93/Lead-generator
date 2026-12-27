import type { Metadata } from "next";
import { privatePageMetadata } from "@/lib/seo/pageMetadata";

export const metadata: Metadata = privatePageMetadata("Guest Checkout");

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

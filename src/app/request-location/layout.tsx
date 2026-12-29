import type { Metadata } from "next";
import { privatePageMetadata } from "@/lib/seo/pageMetadata";

// S4-01B: location requests need an account, so the form is not indexed.
// The public story lives at /services/location-services and /locators.
export const metadata: Metadata = privatePageMetadata("Request Location Assistance");

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

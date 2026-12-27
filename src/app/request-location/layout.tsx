import type { Metadata } from "next";
import { PUBLIC_PAGE_METADATA } from "@/lib/seo/pageMetadata";

export const metadata: Metadata = PUBLIC_PAGE_METADATA["/request-location"];

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

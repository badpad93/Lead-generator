import type { Metadata } from "next";
import { privatePageMetadata } from "@/lib/seo/pageMetadata";

// S4-01B: the financing application needs an account, so it is not indexed.
// Public financing information lives at /services/financing and on the homepage.
export const metadata: Metadata = privatePageMetadata("Financing Application");

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

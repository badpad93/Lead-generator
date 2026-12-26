/**
 * Page-level link-preview metadata. Next.js replaces (does not merge) the
 * root layout's openGraph and twitter objects when a page sets its own, so
 * every page that customises them must carry the site image and name too.
 * Pure module.
 */
import type { Metadata } from "next";

export const SITE_NAME = "Vending Connector";
export const SITE_OG_IMAGE = { url: "/og-image.png", width: 1200, height: 630, alt: "Vending Connector" } as const;

export interface SocialInput {
  /** Full share title, brand included (the tab-title template doesn't apply here). */
  title: string;
  description: string;
  /** Site-relative path, resolved against metadataBase. */
  path: string;
}

export function socialMetadata({ title, description, path }: SocialInput): Pick<Metadata, "openGraph" | "twitter"> {
  return {
    openGraph: { type: "website", siteName: SITE_NAME, title, description, url: path, images: [SITE_OG_IMAGE] },
    twitter: { card: "summary_large_image", title, description, images: [SITE_OG_IMAGE.url] },
  };
}

/** Service page: the layout template adds the brand to the tab title. */
export function serviceMetadata(s: { slug: string; title: string; summary: string }): Metadata {
  const path = `/services/${s.slug}`;
  return {
    title: s.title,
    description: s.summary,
    alternates: { canonical: path },
    ...socialMetadata({ title: `${s.title} | ${SITE_NAME}`, description: s.summary, path }),
  };
}

import type { MetadataRoute } from "next";
import { SERVICES } from "@/lib/experience/services";
import { getPublicBrands } from "@/lib/vendingBrands";

const BASE_URL = "https://vendingconnector.com";

/**
 * Public pages only: every URL here opens for a signed-out visitor
 * (sitemap.test.ts checks each one against the proxy). Pages behind
 * sign-in, sign-in screens and checkout or token pages stay out.
 */
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const brands = await getPublicBrands();
  return [
    { url: `${BASE_URL}/explore`, lastModified: new Date(), changeFrequency: "daily", priority: 0.9 },
    { url: BASE_URL, lastModified: new Date(), changeFrequency: "weekly", priority: 1 },
    { url: `${BASE_URL}/how-it-works`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE_URL}/financing`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.9 },
    { url: `${BASE_URL}/smart-coolers`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.9 },
    { url: `${BASE_URL}/locators`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.8 },
    { url: `${BASE_URL}/request-location`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE_URL}/careers`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.4 },
    { url: `${BASE_URL}/privacy-policy`, lastModified: new Date(), changeFrequency: "yearly", priority: 0.2 },
    { url: `${BASE_URL}/eula`, lastModified: new Date(), changeFrequency: "yearly", priority: 0.2 },
    ...brands.filter((b) => b.slug).map((b) => ({ url: `${BASE_URL}/brands/${b.slug}`, lastModified: new Date(), changeFrequency: "weekly" as const, priority: 0.6 })),
    ...SERVICES.map((s) => ({ url: `${BASE_URL}/services/${s.slug}`, lastModified: new Date(), changeFrequency: "monthly" as const, priority: 0.8 })),
    ...["get-locations", "get-vending", "become-a-locator"].map((slug) => ({ url: `${BASE_URL}/${slug}`, lastModified: new Date(), changeFrequency: "monthly" as const, priority: 0.8 })),
  ];
}

import { APPROVED_BOOKING_URL } from "@/lib/outreach/config";

export const CONSULTATION_LABEL = "Book a Free Consultation";
export const PILOT_CAMPAIGN = "apex_101010_pilot";

type LandingParams = Record<string, string | string[] | undefined>;

/**
 * A fixed, public Calendly URL. Carry only the known paid pilot attribution,
 * never arbitrary query values, click IDs, identity or financing answers.
 * Duplicate/ambiguous parameters are not accepted as a campaign signal.
 */
export function consultationHref(params: LandingParams = {}): string {
  const source = params.utm_source;
  const content = params.utm_content;
  if (
    (source !== "linkedin" && source !== "meta") ||
    params.utm_medium !== "paid_social" ||
    params.utm_campaign !== PILOT_CAMPAIGN
  ) return APPROVED_BOOKING_URL;

  const url = new URL(APPROVED_BOOKING_URL);
  url.searchParams.set("utm_source", source);
  url.searchParams.set("utm_medium", "paid_social");
  url.searchParams.set("utm_campaign", PILOT_CAMPAIGN);
  if (content === "apex_dark" || content === "vc_green") {
    url.searchParams.set("utm_content", content);
  }
  return url.toString();
}

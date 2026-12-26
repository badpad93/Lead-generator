"use client";

import { useEffect } from "react";
import { ATTRIBUTION_COOKIE, ATTRIBUTION_MAX_AGE, captureFromLanding, serializeAttribution } from "@/lib/attribution";

/**
 * Records the visitor's first touch (UTM tags, ad click id, external
 * referrer, landing page) in a first-party cookie, once. Lead-creating
 * server routes read it so every lead carries its source (ANA-01).
 * Invisible; renders nothing.
 */
export default function AttributionCapture() {
  useEffect(() => {
    if (document.cookie.split(/;\s*/).some((c) => c.startsWith(`${ATTRIBUTION_COOKIE}=`))) return;
    const a = captureFromLanding(window.location.href, document.referrer);
    if (!a) return;
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${ATTRIBUTION_COOKIE}=${serializeAttribution(a)}; Path=/; Max-Age=${ATTRIBUTION_MAX_AGE}; SameSite=Lax${secure}`;
  }, []);
  return null;
}

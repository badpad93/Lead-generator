/**
 * Phase 1 Sprint 2 customer experience (new homepage navigation,
 * personalized navigation and dashboards). On by default; setting
 * NEXT_PUBLIC_EXPERIENCE_V2=off at build time restores the previous
 * navbar and dashboard without a code change.
 */
export const EXPERIENCE_V2 = process.env.NEXT_PUBLIC_EXPERIENCE_V2 !== "off";

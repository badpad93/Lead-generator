/**
 * Site chrome rules. Sprint 2: no promotions on operational screens.
 * Financing is offered in context instead (navigation, the operator
 * home's launch plan), so the floating financing button stays on public,
 * marketing and marketplace pages only. Pure module.
 */
import { isAppShellPath } from "@/lib/storefrontCtxCookie";

const HIDDEN_PREFIXES = [
  "/financing", "/sales", "/admin", "/dashboard", "/welcome", "/account", "/coffee", "/placement",
  "/operator", "/manufacturer", "/my-listings", "/your-leads", "/saved-requests", "/tools",
  "/signup", "/login", "/join", "/complete-profile", "/check-email", "/verify-email",
];

/** The homepage and service journeys keep one call to action: the free account. */
const SINGLE_CTA_PAGES = ["/", "/services"];

export function hideFinancingFab(pathname: string): boolean {
  if (isAppShellPath(pathname) || SINGLE_CTA_PAGES.includes(pathname) || pathname.startsWith("/services/")) return true;
  return HIDDEN_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

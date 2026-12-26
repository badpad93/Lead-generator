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
  "/signup", "/login", "/complete-profile", "/check-email", "/verify-email",
];

export function hideFinancingFab(pathname: string): boolean {
  return isAppShellPath(pathname) || HIDDEN_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

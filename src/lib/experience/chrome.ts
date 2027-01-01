/**
 * Site chrome rules. Sprint 2: no promotions on operational screens.
 * Financing is offered in context instead (navigation, the operator
 * home's launch plan), so the floating financing button stays on public,
 * marketing and marketplace pages only. Pure module.
 */
import { isAppShellPath } from "@/lib/storefrontCtxCookie";

const HIDDEN_PREFIXES = [
  "/financing", "/vending-trader", "/sales", "/admin", "/dashboard", "/welcome", "/account", "/coffee", "/placement",
  "/operator", "/manufacturer", "/my-listings", "/your-leads", "/saved-requests", "/tools",
  "/signup", "/login", "/join", "/complete-profile", "/check-email", "/verify-email",
  "/complete-account", "/auth",
];

/** The homepage and service journeys keep one call to action: the free account. */
const SINGLE_CTA_PAGES = ["/", "/services"];

export function hideFinancingFab(pathname: string): boolean {
  if (isAppShellPath(pathname) || SINGLE_CTA_PAGES.includes(pathname) || pathname.startsWith("/services/")) return true;
  return HIDDEN_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Scrolled less than this from the top, the button always shows. */
const FAB_TOP_ZONE = 120;
/** Smaller scroll movements (momentum jitter) keep the current state. */
const FAB_SCROLL_JITTER = 8;

/**
 * The floating financing button steps aside while the visitor scrolls down
 * through content and comes back when they scroll up or return to the top,
 * so on a phone it never sits over the text being read.
 */
export function fabVisibleAfterScroll(prevY: number, y: number, visible: boolean): boolean {
  if (y < FAB_TOP_ZONE) return true;
  const delta = y - prevY;
  if (Math.abs(delta) < FAB_SCROLL_JITTER) return visible;
  return delta < 0;
}

/** Typing in a form field hides the button (it would cover inputs above an on-screen keyboard). */
export function isTextEntry(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag !== "INPUT") return (el as HTMLElement).isContentEditable === true;
  const type = ((el as HTMLInputElement).type || "text").toLowerCase();
  return !["button", "submit", "reset", "checkbox", "radio", "range", "color", "file", "image", "hidden"].includes(type);
}

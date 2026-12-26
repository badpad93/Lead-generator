/**
 * Pages whose URL carries an emailed, single-recipient token (agreements,
 * proposals, order tracking, invites). The token IS the credential: the
 * recipient often has no account, so these pages must load signed out
 * (REG-06). They are never indexed by search engines.
 *
 * Every page directory named `[token]` under src/app must be covered here;
 * tokenPages.test.ts fails when a new one is added without updating this list.
 */
export const TOKEN_PAGE_PREFIXES = [
  "/agreements/",              // purchase/placement agreement signing + checkout
  "/coffee/claim/",            // coffee brewer claim
  "/coffee/invite/",           // storefront enrollment invite
  "/coffee/proposals/",        // coffee pricing proposal
  "/coffee/quote/",            // branded storefront quote
  "/coffee/track/",            // guest order tracking
  "/location-agreement/",      // location agreement signing
  "/non-circumvention/",       // non-circumvention agreement signing
  "/onboarding/",              // contractor onboarding
  "/payroll/",                 // payroll onboarding
  "/placement/team/invite/",   // placement company team invite
  "/sign/",                    // generic agreement signing
] as const;

/** True for a token page itself (a prefix followed by a non-empty token). */
export function isTokenPage(pathname: string): boolean {
  return TOKEN_PAGE_PREFIXES.some((p) => pathname.startsWith(p) && pathname.length > p.length);
}

/** Response header that keeps token pages out of search indexes. */
export const TOKEN_PAGE_ROBOTS = "noindex, nofollow";

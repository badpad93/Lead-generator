import { NextRequest, NextResponse } from "next/server";
import { exchangeCodeForTokens, getAccountingApiBase } from "@/lib/quickbooks";
import { parseQuickBooksRealmId } from "@/lib/quickbooksRealmId";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getUserIdFromRequest } from "@/lib/apiAuth";
import { safeEqual } from "@/lib/safeCompare";
import {
  QB_OAUTH_COOKIE,
  clearQbOAuthCookie,
  isAdminUserId,
  readQbOAuthCookie,
  stateMatches,
  type QbOAuthStatePayload,
} from "@/lib/quickbooksOAuthCookie";

/**
 * Company name is nice-to-have: any failure yields "". The realm id has
 * already been validated as ASCII digits, so it cannot alter the host or
 * path of the request; it is still encoded as a path segment.
 */
async function fetchCompanyName(realmId: string, accessToken: string): Promise<string> {
  const realm = encodeURIComponent(realmId);
  try {
    const infoRes = await fetch(`${getAccountingApiBase()}/v3/company/${realm}/companyinfo/${realm}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
    });
    if (!infoRes.ok) return "";
    const infoData = await infoRes.json();
    return infoData.CompanyInfo?.CompanyName || "";
  } catch {
    return "";
  }
}

function siteUrl(): string {
  return process.env.NEXT_PUBLIC_SITE_URL || "https://vendingconnector.com";
}

/** Redirect to the admin page and always clear the one-time state cookie. */
function finish(query: string): NextResponse {
  const res = NextResponse.redirect(`${siteUrl()}/admin?${query}`);
  clearQbOAuthCookie(res);
  return res;
}

const fail = (message: string) => finish(new URLSearchParams({ qb: "error", message }).toString());

/**
 * SEC-04: the OAuth result is accepted only when the `state` matches the
 * httpOnly cookie minted by the admin start route, and the browser still
 * carries that same admin's session.
 */
async function verifyStateAndSession(req: NextRequest): Promise<QbOAuthStatePayload | null> {
  const cookie = readQbOAuthCookie(req.cookies.get(QB_OAUTH_COOKIE)?.value);
  if (!cookie || !stateMatches(cookie, req.nextUrl.searchParams.get("state"))) return null;
  const sessionUserId = await getUserIdFromRequest(req);
  if (!sessionUserId || !safeEqual(sessionUserId, cookie.userId)) return null;
  if (!(await isAdminUserId(sessionUserId))) return null;
  return cookie;
}

interface Tokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

function connectionRow(realmId: string, tokens: Tokens, companyName: string) {
  return {
    realm_id: realmId,
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
    company_name: companyName,
  };
}

/** Update the same-company row in place, or insert a new row. Returns the kept row id. */
async function saveRow(row: Record<string, unknown>, sameId: string | null): Promise<string | null> {
  if (sameId) {
    const { error } = await supabaseAdmin
      .from("quickbooks_connection")
      .update({ ...row, updated_at: new Date().toISOString() })
      .eq("id", sameId);
    return error ? null : sameId;
  }
  const { data: inserted, error } = await supabaseAdmin.from("quickbooks_connection").insert(row).select("id").single();
  return error || !inserted ? null : (inserted as { id: string }).id;
}

/**
 * Store the new tokens without ever deleting the current connection first.
 * Same company → update in place. Different company → refused unless the
 * admin explicitly started with confirm_replace=1; then the new row is
 * inserted and only after that succeeds are the old rows removed.
 */
async function storeConnection(realmId: string, tokens: Tokens, companyName: string, allowReplace: boolean): Promise<string | null> {
  const row = connectionRow(realmId, tokens, companyName);
  const { data: existing, error: readErr } = await supabaseAdmin.from("quickbooks_connection").select("id, realm_id");
  if (readErr) return "Could not read the current QuickBooks connection";
  const rows = (existing || []) as { id: string; realm_id: string }[];
  const same = rows.find((r) => r.realm_id === realmId);
  if (rows.some((r) => r.realm_id !== realmId) && !allowReplace) {
    return "A different QuickBooks company is already connected. Disconnect it first, or start the connection again with confirm_replace=1.";
  }

  const keepId = await saveRow(row, same ? same.id : null);
  if (!keepId) return "Could not save the QuickBooks connection";
  // Only one connection at a time: remove superseded rows now that the new one is stored.
  if (rows.some((r) => r.id !== keepId)) {
    await supabaseAdmin.from("quickbooks_connection").delete().neq("id", keepId);
  }
  return null;
}

/** Provider error / missing params / realm validation. Returns the realm id or an error message. */
function readCallbackParams(req: NextRequest): { code: string; realmId: string } | { error: string } {
  const sp = req.nextUrl.searchParams;
  const providerError = sp.get("error");
  if (providerError) return { error: providerError };
  const code = sp.get("code");
  const rawRealmId = sp.get("realmId");
  if (!code || !rawRealmId) return { error: "Missing code or realmId" };
  // Validate before the token exchange and before any URL is built from it.
  const realmId = parseQuickBooksRealmId(rawRealmId);
  return realmId ? { code, realmId } : { error: "Invalid realmId" };
}

export async function GET(req: NextRequest) {
  const cookie = await verifyStateAndSession(req);
  if (!cookie) {
    return fail("QuickBooks connection could not be verified. Start again from the admin page while signed in as an admin.");
  }

  const params = readCallbackParams(req);
  if ("error" in params) return fail(params.error);
  const { code, realmId } = params;

  try {
    const redirectUri = `${siteUrl()}/api/quickbooks/oauth/callback`;
    const tokens = await exchangeCodeForTokens(code, redirectUri);
    const companyName = await fetchCompanyName(realmId, tokens.access_token);
    const storeError = await storeConnection(realmId, tokens, companyName, cookie.replace);
    if (storeError) return fail(storeError);
    return finish(`qb=connected&company=${encodeURIComponent(companyName)}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Connection failed";
    console.error("[qb-oauth] Failed:", message);
    return fail(message);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { getOAuthUrl } from "@/lib/quickbooks";
import { getAdminUserId } from "@/lib/adminAuth";
import { mintQbOAuthState, setQbOAuthCookie } from "@/lib/quickbooksOAuthCookie";

/**
 * Start QuickBooks OAuth (admin only). The `state` is bound to this admin in
 * an httpOnly cookie that the callback verifies (SEC-04). Replacing a
 * connection to a different QuickBooks company requires ?confirm_replace=1.
 */
export async function GET(req: NextRequest) {
  const adminId = await getAdminUserId(req);
  if (!adminId) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const replace = req.nextUrl.searchParams.get("confirm_replace") === "1";
  const minted = mintQbOAuthState(adminId, replace);
  if (!minted) {
    return NextResponse.json({ error: "QuickBooks is not configured" }, { status: 500 });
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://vendingconnector.com";
  const redirectUri = `${siteUrl}/api/quickbooks/oauth/callback`;

  const url = getOAuthUrl(redirectUri, minted.state);
  const res = NextResponse.json({ url });
  setQbOAuthCookie(res, minted.cookieValue);
  return res;
}

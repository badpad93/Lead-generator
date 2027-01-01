import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { NextRequest } from "next/server";
import { getUserIdFromRequest } from "@/lib/apiAuth";
import { signupBounceHref } from "@/lib/experience/joinContexts";

/**
 * Gated Vending Trader pages are protected by the proxy (session, verified
 * email, complete contact details). This repeats the session check next to
 * the data, so a listing is never read for a signed-out request.
 */
export async function requireTraderViewer(destination: string): Promise<string> {
  const userId = await getUserIdFromRequest(new NextRequest("http://internal/", { headers: new Headers(await headers()) }));
  if (!userId) redirect(signupBounceHref(destination, new URLSearchParams()));
  return userId;
}

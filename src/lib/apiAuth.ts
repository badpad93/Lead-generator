import { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";

/**
 * Extract and validate the user ID from the request.
 * Tries Bearer token first (for programmatic API calls),
 * then falls back to cookie-based session auth (for browser fetch).
 */
export async function getUserIdFromRequest(req: NextRequest): Promise<string | null> {
  return (await getAuthUserFromRequest(req))?.id ?? null;
}

/**
 * The validated auth user for the request (Bearer token first, then the
 * cookie session), or null. Same checks as getUserIdFromRequest, for
 * callers that also need verified fields such as email_confirmed_at.
 */
export async function getAuthUserFromRequest(req: NextRequest): Promise<User | null> {
  // 1. Try Bearer token (programmatic / mobile clients)
  const authHeader = req.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.replace("Bearer ", "");
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );
    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (!error && user) return user;
  }

  // 2. Fall back to cookie-based session (browser fetch)
  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll() {},
        },
      }
    );
    const { data: { user } } = await supabase.auth.getUser();
    return user ?? null;
  } catch {
    return null;
  }
}

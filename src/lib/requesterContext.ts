import { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getUserIdFromRequest } from "@/lib/apiAuth";

export interface RequesterContext {
  id: string;
  role: string | null;
  isAdmin: boolean;
}

/**
 * Resolve the verified caller (session cookie or Bearer token) and their
 * profile role. Returns null for anonymous callers. Role is read
 * server-side from `profiles`, never from client input.
 */
export async function getRequesterContext(req: NextRequest): Promise<RequesterContext | null> {
  const id = await getUserIdFromRequest(req);
  if (!id) return null;
  const { data } = await supabaseAdmin.from("profiles").select("role").eq("id", id).maybeSingle();
  const role = (data?.role as string | undefined) ?? null;
  return { id, role, isAdmin: role === "admin" };
}

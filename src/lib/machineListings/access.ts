/**
 * Server-only: who may read one machine listing through the API. Approved
 * new equipment keeps its existing public read. Pre-owned resale machines
 * need an account (as their pages do). Anything not published is for its
 * seller and administrators.
 */
import type { NextRequest } from "next/server";
import { getAuthUserFromRequest } from "@/lib/apiAuth";
import { isConfirmedAllowlistedAdmin } from "@/lib/adminAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { classifyEquipment } from "@/lib/vendingTrader/classification";

type Row = Record<string, unknown>;

/** Sold listings stay readable so an order or an old link still resolves. */
const PUBLISHED = new Set<unknown>(["active", "sold"]);

async function isAdmin(user: { id: string; email?: string | null; email_confirmed_at?: string | null }): Promise<boolean> {
  if (isConfirmedAllowlistedAdmin(user)) return true;
  const { data } = await supabaseAdmin.from("profiles").select("role").eq("id", user.id).maybeSingle();
  return data?.role === "admin";
}

export async function canReadListing(req: NextRequest, row: Row): Promise<boolean> {
  const published = PUBLISHED.has(row.status);
  if (published && classifyEquipment(row) !== "resale") return true;
  const user = await getAuthUserFromRequest(req);
  if (!user) return false;
  return published || row.created_by === user.id || isAdmin(user);
}

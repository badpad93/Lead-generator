/**
 * Server-side capability loader: gathers verified facts for one account
 * and resolves them. Uses the service-role client, so it must only run on
 * the server (route handlers, server components). Never pass interests or
 * any other user-supplied value into the facts.
 */
import type { User } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isConfirmedAllowlistedAdmin } from "@/lib/adminAuth";
import { getLeadGeneratorAccess } from "@/lib/leadGeneratorAccess";
import { resolveCapabilities, type CapabilityFacts, type ResolvedCapabilities } from "./model";

export interface CapabilityProfile {
  id: string;
  role: string | null;
  full_name: string | null;
  email: string | null;
  locator_status: string | null;
  coffee_access_enabled: boolean | null;
  storefront_tenant_id: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  featured: boolean | null;
  created_at: string | null;
}

const PROFILE_COLUMNS =
  "id, role, full_name, email, locator_status, coffee_access_enabled, storefront_tenant_id, phone, address, city, state, zip, featured, created_at";

async function maybe<T>(q: PromiseLike<{ data: T | null }>): Promise<T | null> {
  try {
    return (await q).data ?? null;
  } catch {
    return null;
  }
}

async function enrolledSlug(tenantId: string | null): Promise<string | null> {
  if (!tenantId) return null;
  const t = await maybe<{ slug: string; status: string }>(
    supabaseAdmin.from("storefront_tenants").select("slug, status").eq("id", tenantId).maybeSingle(),
  );
  return t?.status === "approved" ? t.slug : null;
}

async function leadGenerator(userId: string): Promise<boolean> {
  try {
    return (await getLeadGeneratorAccess(userId)).canAccessLeadGenerator;
  } catch {
    return false;
  }
}

interface Related {
  owned: { status: string } | null;
  partner: { active: boolean | null } | null;
  manufacturer: { status: string } | null;
  slug: string | null;
  lg: boolean;
}

async function loadRelated(userId: string, tenantId: string | null): Promise<Related> {
  const [owned, partner, manufacturer, slug, lg] = await Promise.all([
    maybe<{ status: string }>(supabaseAdmin.from("storefront_tenants").select("status").eq("owner_profile_id", userId).maybeSingle()),
    maybe<{ active: boolean | null }>(supabaseAdmin.from("placement_partners").select("active").eq("id", userId).maybeSingle()),
    maybe<{ status: string }>(supabaseAdmin.from("manufacturer_partners").select("status").eq("id", userId).maybeSingle()),
    enrolledSlug(tenantId),
    leadGenerator(userId),
  ]);
  return { owned, partner, manufacturer, slug, lg };
}

function relatedFacts(rel: Related): Pick<CapabilityFacts, "storefrontOwnerStatus" | "storefrontEnrolledSlug" | "placementPartnerActive" | "manufacturerStatus" | "leadGeneratorAccess"> {
  return {
    storefrontOwnerStatus: rel.owned?.status ?? null,
    storefrontEnrolledSlug: rel.slug,
    placementPartnerActive: !!rel.partner && rel.partner.active !== false,
    manufacturerStatus: rel.manufacturer?.status ?? null,
    leadGeneratorAccess: rel.lg,
  };
}

function toFacts(user: Pick<User, "email" | "email_confirmed_at">, profile: CapabilityProfile | null, rel: Related): CapabilityFacts {
  const p: Partial<CapabilityProfile> = profile ?? {};
  return {
    role: p.role ?? null,
    isAdmin: p.role === "admin" || isConfirmedAllowlistedAdmin(user),
    locatorStatus: p.locator_status ?? null,
    profile,
    coffeeAccessEnabled: p.coffee_access_enabled === true,
    ...relatedFacts(rel),
  };
}

export async function loadCapabilityFacts(user: Pick<User, "id" | "email" | "email_confirmed_at">): Promise<{ facts: CapabilityFacts; profile: CapabilityProfile | null }> {
  const profile = await maybe<CapabilityProfile>(supabaseAdmin.from("profiles").select(PROFILE_COLUMNS).eq("id", user.id).maybeSingle());
  const rel = await loadRelated(user.id, profile?.storefront_tenant_id ?? null);
  return { facts: toFacts(user, profile, rel), profile };
}

export async function getCapabilities(user: Pick<User, "id" | "email" | "email_confirmed_at">): Promise<ResolvedCapabilities & { profile: CapabilityProfile | null }> {
  const { facts, profile } = await loadCapabilityFacts(user);
  return { ...resolveCapabilities(facts), profile };
}

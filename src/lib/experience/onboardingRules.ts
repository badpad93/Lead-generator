/**
 * Pure rules for the first onboarding answer (see ./onboarding for the
 * server side). Only a brand-new account still on the default operator role
 * may be moved, and only to a SEC-09 self-service role.
 */
import { canSelfChangeRole } from "@/lib/auth/selfServiceRoles";
import { primaryRoleForInterests, type InterestKey } from "./interests";

/** How long after signup the first onboarding may still pick the account type. */
export const NEW_ACCOUNT_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

export interface ProfileRow { role: string | null; full_name: string | null; created_at: string | null }

function isNewAccount(createdAt: string | null, now: number): boolean {
  const created = createdAt ? Date.parse(createdAt) : NaN;
  return Number.isFinite(created) && now - created <= NEW_ACCOUNT_WINDOW_MS;
}

function eligibleForRoleChoice(p: ProfileRow | null, firstTime: boolean, now: number): p is ProfileRow {
  return !!p && firstTime && p.role === "operator" && isNewAccount(p.created_at, now);
}

export function roleChangeFor(p: ProfileRow | null, firstTime: boolean, interests: InterestKey[], now = Date.now()): string | null {
  if (!eligibleForRoleChoice(p, firstTime, now)) return null;
  const target = primaryRoleForInterests(interests);
  if (!target || target === "operator") return null;
  return canSelfChangeRole(p.role, target) ? target : null;
}

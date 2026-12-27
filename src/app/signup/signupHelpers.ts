import { contactProblem, type SignupContact } from "@/lib/signupContact";
/**
 * Pure helpers for the signup page. Role is never chosen on the form: it
 * comes from the entry point (storefront invite, ?role=, or the service
 * the visitor came from) and the server still applies its own allowlist.
 */
import { serviceBySlug } from "@/lib/experience/services";
import { primaryRoleForInterests } from "@/lib/experience/interests";
import { readIntent, type SignupIntent } from "@/lib/experience/returnPath";

export type SignupRole = "operator" | "locator" | "location_manager" | "customer";

export function signupRoleFor(opts: { storefrontMode: boolean; roleParam: string | null; intent: string | null }): SignupRole {
  if (opts.storefrontMode) return "customer";
  if (opts.roleParam === "locator" || opts.roleParam === "location_manager") return opts.roleParam;
  const service = serviceBySlug(opts.intent);
  return (service && primaryRoleForInterests(service.interests)) || "operator";
}

/** intent + next from the URL (`redirect` is the older name for `next`). */
export function intentFromParams(params: { get(name: string): string | null }): SignupIntent {
  return readIntent({ intent: params.get("intent"), next: params.get("next") ?? params.get("redirect") });
}

export function validateSignup(f: SignupContact & { firstName: string; lastName: string; email: string; password: string }): string | null {
  if (!f.firstName.trim()) return "Please enter your first name";
  if (!f.lastName.trim()) return "Please enter your last name";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return "Please enter a valid email address";
  if (f.password.length < 8) return "Password must be at least 8 characters";
  return contactProblem(f);
}

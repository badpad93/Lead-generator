import crypto from "node:crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { captureSignupLead, notifyLocatorApplication, sendWelcomeOnce, type SignupLeadInput } from "@/lib/signupLead";
import { contactFromProfile, contactFieldIssues, fullNameOf, type ContactField, type ProfileContact } from "./contactRules";
import { withCreationGrant } from "./creationGrant";
import { completePending, type PendingRegistration } from "./pendingRegistration";

/**
 * S4-01E account engine. Accounts are created only here, only from a
 * validated pending registration, and the contact details are written to
 * the profile before success is reported (a profile failure removes the
 * half-created account). user_metadata (editable by the user and copied
 * into every access token) carries names and routing only, never the
 * phone number or address.
 */

export type RegistrationChannel = "email" | "google" | "microsoft" | "yahoo";

export interface NewAccount {
  pending: PendingRegistration;
  email: string;
  /** Email signups choose one; social accounts get a random one nobody knows. */
  password: string | null;
  channel: RegistrationChannel;
  /** True when the provider verified the address (social), false for email signups. */
  emailConfirmed: boolean;
}

export type CreateResult =
  | { ok: true; userId: string }
  | { ok: false; code: "ACCOUNT_EXISTS" | "CREATE_FAILED" | "PROFILE_FAILED" };

const randomPassword = () => crypto.randomBytes(32).toString("base64url");

function metadataFor(a: NewAccount) {
  const p = a.pending;
  return {
    full_name: fullNameOf(p),
    first_name: p.firstName,
    last_name: p.lastName,
    role: p.role,
    provider: a.channel,
    ...(p.intent ? { signup_intent: p.intent } : {}),
    ...(p.next ? { signup_next: p.next } : {}),
  };
}

function profileFor(userId: string, a: NewAccount) {
  const p = a.pending;
  return {
    id: userId,
    full_name: fullNameOf(p),
    email: a.email,
    phone: p.phone,
    address: p.address,
    city: p.city,
    state: p.state,
    zip: p.zip,
    role: p.role,
    referring_sales_rep_name: p.salesRep,
    email_verified: a.emailConfirmed,
  };
}

const isDuplicate = (message: string | undefined) => /already (been )?registered|already exists/i.test(message ?? "");

async function createAuthUser(a: NewAccount): Promise<{ id: string } | { code: "ACCOUNT_EXISTS" | "CREATE_FAILED" }> {
  const { data, error } = await withCreationGrant(a.email, "registration", a.pending.id, () =>
    supabaseAdmin.auth.admin.createUser({
      email: a.email,
      password: a.password ?? randomPassword(),
      email_confirm: a.emailConfirmed,
      user_metadata: metadataFor(a),
    }),
  );
  if (!error && data.user) return { id: data.user.id };
  if (isDuplicate(error?.message)) return { code: "ACCOUNT_EXISTS" };
  console.error("[registration] account creation failed:", error?.status ?? "unknown");
  return { code: "CREATE_FAILED" };
}

/** Create the account, then the profile with the contact details, then complete the reference. */
export async function createAccountFromPending(a: NewAccount): Promise<CreateResult> {
  const created = await createAuthUser(a);
  if ("code" in created) return { ok: false, code: created.code };
  const { error } = await supabaseAdmin.from("profiles").upsert(profileFor(created.id, a), { onConflict: "id" });
  if (error) {
    console.error("[registration] profile write failed:", error.code ?? "unknown");
    await supabaseAdmin.auth.admin.deleteUser(created.id).catch(() => undefined);
    return { ok: false, code: "PROFILE_FAILED" };
  }
  await completePending(a.pending, created.id);
  await recordRegistrationLead(a, created.id);
  return { ok: true, userId: created.id };
}

/** Storefront customers are the operator's customers, not sales leads. */
const isStorefrontRegistration = (p: PendingRegistration) => !!p.storefrontSlug || p.role === "customer";
const errorName = (e: unknown) => (e instanceof Error ? e.name : "unknown");

async function leadAndWelcome(a: NewAccount, userId: string): Promise<void> {
  const lead = await captureSignupLead(leadInput(a.email, a.pending, a.channel));
  if (lead.created && a.pending.role === "locator") await notifyLocatorApplication(fullNameOf(a.pending) || a.email, a.email);
  if (a.emailConfirmed) await sendWelcomeOnce(userId);
}

/** CRM lead (missing contact filled on an existing lead) and, for social accounts, the welcome. Never throws. */
async function recordRegistrationLead(a: NewAccount, userId: string): Promise<void> {
  if (isStorefrontRegistration(a.pending)) return;
  await leadAndWelcome(a, userId).catch((e) => console.error("[registration] CRM capture failed:", errorName(e)));
}

export function leadInput(email: string, p: PendingRegistration, channel: RegistrationChannel): SignupLeadInput {
  return {
    email,
    fullName: fullNameOf(p),
    phone: p.phone,
    address: p.address,
    city: p.city,
    state: p.state,
    zip: p.zip,
    role: p.role,
    channel,
    attribution: p.attribution,
    intent: { intent: p.intent, next: p.next },
    salesRep: p.salesRep,
  };
}

const PROFILE_COLUMNS: Record<Exclude<ContactField, "firstName" | "lastName">, keyof ProfileContact> = {
  phone: "phone", address: "address", city: "city", state: "state", zip: "zip",
};

/** Only fields that are missing or invalid on the profile, taken from the pending registration. */
export function missingProfileFields(profile: ProfileContact | null, p: PendingRegistration): Record<string, string> {
  const bad = new Set(contactFieldIssues(contactFromProfile(profile)).map((i) => i.field));
  const fill: Record<string, string> = {};
  if (bad.has("firstName") || bad.has("lastName")) fill.full_name = fullNameOf(p);
  for (const [field, column] of Object.entries(PROFILE_COLUMNS)) {
    if (bad.has(field as ContactField)) fill[column] = p[field as ContactField];
  }
  return fill;
}

/**
 * An existing account registered again (same verified email): never a
 * second account. Missing or invalid contact fields are filled from what
 * the person just entered; valid stored details are kept.
 */
export async function applyPendingToExistingAccount(userId: string, email: string, a: Omit<NewAccount, "email" | "password" | "emailConfirmed">): Promise<void> {
  const { data: profile } = await supabaseAdmin.from("profiles").select("full_name, email, phone, address, city, state, zip").eq("id", userId).maybeSingle();
  const fill = missingProfileFields((profile as ProfileContact | null) ?? null, a.pending);
  if (Object.keys(fill).length) {
    const { error } = await supabaseAdmin.from("profiles").update(fill).eq("id", userId);
    if (error) throw new Error(`profile fill failed: ${error.code ?? "unknown"}`);
  }
  await completePending(a.pending, userId);
  if (isStorefrontRegistration(a.pending)) return;
  await captureSignupLead(leadInput(email, a.pending, a.channel)).catch((e) => console.error("[registration] CRM fill failed:", errorName(e)));
}

/**
 * Before signing someone in through a verified provider identity: an
 * unconfirmed account with this email may have been created by someone
 * else, so confirm it and replace its password (the same protection
 * Supabase Auth applies when it links a verified identity).
 */
export async function secureUnconfirmedAccount(userId: string): Promise<void> {
  const { data } = await supabaseAdmin.auth.admin.getUserById(userId);
  if (!data?.user || data.user.email_confirmed_at) return;
  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, { email_confirm: true, password: randomPassword() });
  if (error) throw new Error(`could not secure account: ${error.status ?? "unknown"}`);
  await supabaseAdmin.from("profiles").update({ email_verified: true }).eq("id", userId);
}

/**
 * A one-time sign-in link for an existing account, returned as the Supabase
 * verify URL that lands on /auth/callback with a session (the same path the
 * Yahoo sign-in has used in production). Never creates an account.
 */
export async function sessionRedirect(email: string, callback: URL): Promise<string | null> {
  const { data, error } = await supabaseAdmin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data?.properties?.hashed_token) return null;
  const verify = new URL(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/verify`);
  verify.searchParams.set("token", data.properties.hashed_token);
  verify.searchParams.set("type", "magiclink");
  verify.searchParams.set("redirect_to", callback.toString());
  return verify.toString();
}

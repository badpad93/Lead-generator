"use client";

import OAuthContact, { type ContactStep } from "@/app/signup/OAuthContact";
import { contactProblem } from "@/lib/signupContact";
import { ONBOARDING_WINDOW_MS } from "@/lib/experience/onboardingGate";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { createBrowserClient } from "@/lib/supabase";
import { consumeSignupRole, consumeRedirectAfterLogin, consumeAuthFlow, consumeSignupLead, consumeInviteToken } from "@/lib/auth";
import AuthBrandHeader from "@/app/components/AuthBrandHeader";
import { consumeStoredIntent, peekStoredIntent } from "@/lib/experience/returnPath";
import { afterSignIn } from "@/lib/experience/onboardingGate";
import { consumeSignupRep } from "@/lib/experience/signupHandoff";
import { wizardCopy } from "@/lib/experience/wizardCopy";
import type { AuthBrand } from "@/lib/storefrontAuthContext";

function CallbackContent({ initialBrand }: { initialBrand: AuthBrand | null }) {
  const searchParams = useSearchParams();
  const [step, setStep] = useState<ContactStep | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function handleCallback() {
      // Determine the flow from URL param (primary) or localStorage fallback.
      const flowParam = searchParams.get("flow");
      const storedFlow = consumeAuthFlow();
      const flow = flowParam || storedFlow || "login";
      const isSignup = flow === "signup";

      const urlError = searchParams.get("error_description") || searchParams.get("error");
      if (urlError) {
        setError(urlError);
        setTimeout(() => {
          window.location.href = "/login?error=" + encodeURIComponent(urlError);
        }, 2000);
        return;
      }

      // Password recovery tokens MUST land on /reset-password — never
      // auto-establish a session here or redirect to /complete-profile.
      // The /reset-password page handles setSession and the password update.
      if (typeof window !== "undefined" && window.location.hash) {
        const recoveryParams = new URLSearchParams(window.location.hash.substring(1));
        if (recoveryParams.get("type") === "recovery") {
          window.location.replace(`/reset-password${window.location.hash}`);
          return;
        }
      }

      const supabase = createBrowserClient();
      const code = searchParams.get("code");

      // Three paths can land here, depending on how the session was issued:
      // 1. PKCE OAuth (Google/Microsoft): ?code=... -> exchangeCodeForSession
      // 2. Magic-link with PKCE config: ?code=... -> exchangeCodeForSession
      // 3. Magic-link with implicit config (Yahoo flow): #access_token=...
      //    The browser client uses PKCE by default and IGNORES hash
      //    fragments, so we have to parse them ourselves and call setSession.
      let session = null;

      if (code) {
        const { data, error: exchangeErr } = await supabase.auth.exchangeCodeForSession(code);
        if (cancelled) return;
        if (!exchangeErr && data.session) {
          session = data.session;
        }
      }

      // Implicit-flow hash path: parse tokens from window.location.hash
      // and set the session manually.
      if (!session && typeof window !== "undefined" && window.location.hash) {
        const hashParams = new URLSearchParams(window.location.hash.substring(1));
        const accessToken = hashParams.get("access_token");
        const refreshToken = hashParams.get("refresh_token");
        const hashError = hashParams.get("error_description") || hashParams.get("error");

        if (hashError) {
          setError(hashError);
          setTimeout(() => {
            window.location.href = "/login?error=" + encodeURIComponent(hashError);
          }, 2000);
          return;
        }

        if (accessToken && refreshToken) {
          const { data, error: setErr } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (cancelled) return;
          if (!setErr && data.session) {
            session = data.session;
            // Clear the hash so the tokens don't linger in the URL
            window.history.replaceState(null, "", window.location.pathname + window.location.search);
          } else if (setErr) {
            const msg = setErr.message || "Failed to complete sign-in.";
            setError(msg);
            setTimeout(() => {
              window.location.href = "/login?error=" + encodeURIComponent(msg);
            }, 2000);
            return;
          }
        }
      }

      // Cookie fallback: maybe the session was already established server-side.
      if (!session) {
        for (let i = 0; i < 5; i++) {
          const { data } = await supabase.auth.getSession();
          if (cancelled) return;
          if (data.session) {
            session = data.session;
            break;
          }
          await new Promise((r) => setTimeout(r, 200));
        }
      }

      if (!session) {
        const msg = "Failed to complete sign-in. Please try again.";
        setError(msg);
        setTimeout(() => {
          window.location.href = "/login?error=" + encodeURIComponent(msg);
        }, 2000);
        return;
      }

      let isEmployeeSignup = false;

      if (isSignup) {
        const urlRole = searchParams.get("role");
        const storedRole = consumeSignupRole();
        const metaRole = session.user.user_metadata?.role;
        const signupRole = urlRole || storedRole || metaRole || null;
        const leadData = consumeSignupLead();

        isEmployeeSignup = signupRole === "employee";
        const profileRole = isEmployeeSignup ? "sales" : signupRole;

        // Ensure the profile exists first (auto-creates for new OAuth users via GET)
        try {
          await fetch("/api/auth/me", {
            headers: { Authorization: `Bearer ${session.access_token}` },
          });
        } catch {
          // Best-effort — profile will be created on next page load
        }

        // Now patch the profile with the correct role and signup data
        if (profileRole) {
          try {
            const profileUpdate: Record<string, string> = { role: profileRole };
            if (leadData?.city) profileUpdate.city = leadData.city;
            if (leadData?.state) profileUpdate.state = leadData.state;
            if (leadData?.zip) profileUpdate.zip = leadData.zip;
            if (leadData?.address) profileUpdate.address = leadData.address;
            if (leadData?.business_name) profileUpdate.company_name = leadData.business_name;
            if (leadData?.contact_name) profileUpdate.full_name = leadData.contact_name;
            if (leadData?.phone) profileUpdate.phone = leadData.phone;

            const patchRes = await fetch("/api/auth/me", {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${session.access_token}`,
              },
              body: JSON.stringify(profileUpdate),
            });

            // If the full update failed, retry with just the role
            if (!patchRes.ok) {
              await fetch("/api/auth/me", {
                method: "PATCH",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${session.access_token}`,
                },
                body: JSON.stringify({ role: profileRole }),
              });
            }
          } catch {
            // Profile update is best-effort
          }
        }
      }

      // Providers can also create an account through the sign-in button.
      let profileForInvite: { storefront_tenant_id?: string | null; role?: string | null } | null = null;
      const recent = Date.now() - Date.parse(session.user.created_at) < ONBOARDING_WINDOW_MS;
      const headers = { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" };
      try {
        const res = await fetch("/api/auth/me", { headers });
        if (!res.ok && (recent || isSignup)) throw new Error("Profile unavailable");
        const profile = res.ok ? await res.json() : {};
        profileForInvite = profile;
        if (cancelled) return;
        // S4-01B: the signup intent and any rep credit go with the contact
        // details so the CRM lead records where this person came from.
        const intent = peekStoredIntent();
        const rep = consumeSignupRep() ?? "";
        const leadBody = (contact: object) => JSON.stringify({ ...contact, intent: intent.intent, next: intent.next, sales_rep_name: rep });
        const incomplete = !!contactProblem(profile);
        if (isSignup && recent && !incomplete) {
          // Complete accounts go straight through; the lead call is idempotent.
          await fetch("/api/auth/signup-lead", { method: "POST", headers, body: leadBody(profile) }).catch(() => {});
        } else if (incomplete && (isSignup || (recent && ["operator", "locator", "location_manager", "customer"].includes(profile.role)))) {
          const email = session.user.email;
          if (!email) throw new Error("Missing email");
          await new Promise<void>((resolve) => {
            setStep({
              email,
              initial: profile,
              done: { line: wizardCopy(intent).done, href: intent.next ?? "/dashboard" },
              async save(contact) {
                const saved = await fetch("/api/auth/signup-lead", {
                  method: "POST", headers, body: leadBody(contact),
                });
                if (!saved.ok) throw new Error("Save failed");
                resolve();
              },
            });
          });
        }
      } catch {
        if (cancelled) return;
        setError("Unable to load your account. Sign in again with an email address.");
        setTimeout(() => window.location.replace("/login"), 2500);
        return;
      }
      if (cancelled) return;
      const inviteToken = consumeInviteToken();

      // Claim an invitation by authenticated email when the token was lost.
      if (!inviteToken) {
        try {
          const claimRes = await fetch("/api/storefront/enrollment/claim-by-email", {
            method: "POST",
            headers: { Authorization: `Bearer ${session.access_token}` },
          });
          if (claimRes.ok) {
            const claimed = (await claimRes.json().catch(() => ({}))) as {
              tenant_slug?: string | null;
            };
            if (claimed.tenant_slug) {
              window.location.href = `/coffee/o/${claimed.tenant_slug}`;
              return;
            }
          }
        } catch {}
      }

      // Storefront invite Option B: if a token was stashed via
      // /coffee/invite/{token} → /signup?invite_token=… flow,
      // consume it now that the session is live. Server-validates
      // and applies the same different-tenant guardrail; on any
      // failure we fall back to the invite page's error state
      // rather than blocking the login/signup flow.
      if (inviteToken) {
        try {
          // Guardrail: if the account is already linked to a
          // different tenant, don't attempt the auto-consume —
          // send them to the invite page which renders the
          // explicit-confirm warning.
          const existingTenantId = profileForInvite?.storefront_tenant_id ?? null;
          if (existingTenantId) {
            // Might be same or different tenant — the invite page
            // will resolve which and render appropriately.
            window.location.href = `/coffee/invite/${inviteToken}`;
            return;
          }
          const consumeRes = await fetch("/api/storefront/enrollment/consume", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${session.access_token}`,
            },
            body: JSON.stringify({ token: inviteToken }),
          });
          if (consumeRes.ok) {
            // Consume succeeded — the profile now has
            // storefront_tenant_id set. The consume response carries
            // the tenant slug, so land the new customer DIRECTLY on
            // their operator's storefront — no dashboard hop. Fall
            // back to /dashboard (whose enrolled-customer auto-route
            // still resolves the slug) only if the slug is missing.
            const consumed = (await consumeRes.json().catch(() => ({}))) as {
              tenant_slug?: string | null;
            };
            window.location.href = consumed.tenant_slug
              ? `/coffee/o/${consumed.tenant_slug}`
              : "/dashboard";
            return;
          }
          // Token invalid / expired / revoked. Don't block the
          // account creation — send them to the invite page which
          // will show its normal error state.
          window.location.href = `/coffee/invite/${inviteToken}`;
          return;
        } catch {
          // Network or other failure — fall back to invite page
          // which will show a clear error rather than silently
          // dropping them on a random dashboard tile.
          window.location.href = `/coffee/invite/${inviteToken}`;
          return;
        }
      }

      const savedRedirect = consumeRedirectAfterLogin();
      // Sprint 2: a new account answers "What brings you here?" first, with
      // the entry point's intent and return destination carried through.
      const stored = consumeStoredIntent();
      const destination = savedRedirect || stored.next || (isEmployeeSignup ? "/sales" : "/dashboard");
      window.location.href = afterSignIn(session.user, profileForInvite, destination, stored.intent);
    }

    handleCallback();
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  if (step) return <OAuthContact {...step} />;

  if (error) {
    return (
      <div className="min-h-[calc(100vh-160px)] flex flex-col items-center justify-center px-4">
        <AuthBrandHeader brand={initialBrand} />
        <div className="text-center">
          <p className="text-red-600 mb-2">{error}</p>
          <p className="text-black-primary/50 text-sm">Redirecting to login...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-160px)] flex flex-col items-center justify-center px-4">
      <AuthBrandHeader brand={initialBrand} />
      <div className="text-center">
        <Loader2 className="w-8 h-8 animate-spin text-green-primary mx-auto mb-4" />
        <p className="text-black-primary font-medium">Signing you in...</p>
        <p className="text-black-primary/50 text-sm mt-1">Please wait while we complete authentication.</p>
      </div>
    </div>
  );
}

export default function CallbackClient({ initialBrand }: { initialBrand: AuthBrand | null }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-[calc(100vh-160px)] flex flex-col items-center justify-center px-4">
          <AuthBrandHeader brand={initialBrand} />
          <div className="text-center">
            <Loader2 className="w-8 h-8 animate-spin text-green-primary mx-auto mb-4" />
            <p className="text-black-primary font-medium">Signing you in...</p>
          </div>
        </div>
      }
    >
      <CallbackContent initialBrand={initialBrand} />
    </Suspense>
  );
}

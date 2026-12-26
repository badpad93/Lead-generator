"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { createBrowserClient } from "@/lib/supabase";
import { consumeSignupRole, consumeRedirectAfterLogin, consumeAuthFlow, consumeSignupLead, consumeInviteToken } from "@/lib/auth";
import AuthBrandHeader from "@/app/components/AuthBrandHeader";
import { consumeStoredIntent } from "@/lib/experience/returnPath";
import { shouldOnboard, welcomeHref } from "@/lib/experience/onboardingGate";
import type { AuthBrand } from "@/lib/storefrontAuthContext";

function CallbackContent({ initialBrand }: { initialBrand: AuthBrand | null }) {
  const searchParams = useSearchParams();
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
        if (leadData) {
          try {
            await fetch("/api/auth/signup-lead", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${session.access_token}`,
              },
              body: JSON.stringify({
                ...leadData,
                email: leadData.email || session.user.email,
              }),
            });
          } catch {
            // Lead creation is best-effort during signup
          }
        }
      } else {
        consumeSignupRole();
        // Ensure the profile exists for login flow
        try {
          await fetch("/api/auth/me", {
            headers: { Authorization: `Bearer ${session.access_token}` },
          });
        } catch {
          // Best-effort
        }
      }

      // Capture the invite token BEFORE the completeness gate. The
      // old order checked completeness first and bounced to
      // /complete-profile without consuming the invite — an invited
      // tenant with any blank profile field got stranded there and
      // never enrolled, so their next login also had no storefront
      // to land on. Storefront customers are exempt from the gate
      // entirely: profile completeness is an operator concept, and
      // customers' shipping/billing info is collected at checkout.
      const inviteToken = consumeInviteToken();

      // No stashed token (lost across the OAuth/verify redirects,
      // different browser, privacy mode)? Server-side fallback
      // BEFORE the completeness gate below can bounce anyone:
      // claim any pending invitation addressed to this account's
      // email — authenticating as the email is proof of ownership.
      // 404 NO_INVITATION = not a storefront customer; continue.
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

      // Verify profile completeness — for BOTH signup and login.
      // localStorage data can be lost during OAuth redirect (domain
      // mismatch, browser clearing storage, etc.), so the signup
      // PATCH may silently fail. Skipped for invite-carrying
      // visitors and already-enrolled customers per above.
      let profileForInvite: {
        storefront_tenant_id?: string | null;
        role?: string | null;
      } | null = null;
      try {
        const profileRes = await fetch("/api/auth/me", {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        if (profileRes.ok) {
          // Sprint 2: no profile-completeness gate here any more; details
          // are collected where a step needs them.
          profileForInvite = await profileRes.json();
        }
      } catch {}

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
      window.location.href = shouldOnboard(session.user, profileForInvite)
        ? welcomeHref(destination, stored.intent)
        : destination;
    }

    handleCallback();
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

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

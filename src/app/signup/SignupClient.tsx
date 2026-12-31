"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2, LogOut } from "lucide-react";
import { storeInviteToken, ensureSignedOut } from "@/lib/auth";
import { createBrowserClient } from "@/lib/supabase";
import type { AuthBrand } from "@/lib/storefrontAuthContext";
import type { ProviderId } from "@/lib/registration/oidcProviders";
import { cleanRep } from "@/lib/experience/signupHandoff";
import { intentFromParams, signupRoleFor, type SignupRole } from "./signupHelpers";
import OnboardingWizard, { wizardLoginHref } from "./wizard/OnboardingWizard";

interface Brand {
  slug: string;
  display_name: string;
  logo_url: string | null;
  primary_color: string;
  accent_color: string;
}

type Available = Record<ProviderId, boolean>;

export default function SignupClient({ initialBrand, available }: { initialBrand: AuthBrand | null; available: Available }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[calc(100vh-160px)] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-green-primary" />
        </div>
      }
    >
      <SignupContent initialBrand={initialBrand} available={available} />
    </Suspense>
  );
}

function useInviteBrand(inviteToken: string | null, initial: Brand | null): Brand | null {
  const [brand, setBrand] = useState<Brand | null>(initial);
  useEffect(() => {
    if (!inviteToken) return;
    let cancelled = false;
    fetch(`/api/storefront/enrollment/preview?token=${encodeURIComponent(inviteToken)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { tenant?: { slug: string; display_name: string; brand?: Record<string, unknown> } } | null) => {
        if (cancelled || !data?.tenant) return;
        const b = data.tenant.brand ?? {};
        setBrand({
          slug: data.tenant.slug,
          display_name: data.tenant.display_name,
          logo_url: (b.logo_url as string) || null,
          primary_color: (b.primary_color as string) || "#1a1a1a",
          accent_color: (b.accent_color as string) || "#c4a877",
        });
      })
      .catch(() => {
        // Non-fatal: the page still works as a customer signup, unbranded.
      });
    return () => {
      cancelled = true;
    };
  }, [inviteToken]);
  // Durable branding context so later bare screens (/login, check-email)
  // stay operator-branded. Branding only.
  useEffect(() => {
    if (brand?.slug) document.cookie = `vc_sf_ctx=${encodeURIComponent(brand.slug)};path=/;max-age=${60 * 60 * 24 * 30};SameSite=Lax`;
  }, [brand?.slug]);
  return brand;
}

function useExistingSession(): [string | null, (v: string | null) => void] {
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => {
    createBrowserClient()
      .auth.getSession()
      .then(({ data }) => setEmail(data.session?.user?.email ?? null))
      .catch(() => {});
  }, []);
  return [email, setEmail];
}

/** Storefront invites keep their operator-branded heading above the wizard. */
function BrandHeader({ brand }: { brand: Brand }) {
  return (
    <div className="mb-6 text-center" data-testid="signup-brand">
      {brand.logo_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={brand.logo_url} alt={`${brand.display_name} logo`} className="mx-auto mb-3 h-14 w-auto" />
      ) : null}
      <p className="text-lg font-semibold text-navy">Create your {brand.display_name} account</p>
      <p className="mt-1 text-sm text-gray-600">Your account for ordering from {brand.display_name}</p>
    </div>
  );
}

function ExistingSession({ email, onSignOut, busy }: { email: string; onSignOut: () => void; busy: boolean }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4">
      <p className="text-sm text-amber-900">
        You&apos;re signed in as <strong>{email}</strong>.
      </p>
      <button type="button" onClick={onSignOut} disabled={busy} className="flex items-center gap-1.5 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50">
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LogOut className="h-3.5 w-3.5" />}
        Sign out
      </button>
    </div>
  );
}

/** Signs out a different account first, keeping the banner in sync. */
function useSessionClearing(onError: (message: string) => void) {
  const [existingEmail, setExistingEmail] = useExistingSession();
  const [signingOut, setSigningOut] = useState(false);

  async function clearSession(): Promise<boolean> {
    const cleared = await ensureSignedOut();
    if (!cleared) onError("We couldn't sign you out of the other account. Please refresh and try again.");
    else setExistingEmail(null);
    return cleared;
  }

  async function handleSignOut() {
    setSigningOut(true);
    await clearSession().catch(() => onError("Failed to sign out. Please try again."));
    setSigningOut(false);
  }

  return { existingEmail, signingOut, clearSession, handleSignOut };
}

/**
 * S4-01E: every standard signup, Vending Connector or an operator's
 * storefront invite, goes through the same two steps (contact details,
 * then sign-in method). Storefront invites keep their branding, their
 * restricted customer role and the invite token for enrollment.
 */
function SignupContent({ initialBrand, available }: { initialBrand: AuthBrand | null; available: Available }) {
  const params = useSearchParams();
  const inviteToken = params.get("invite_token");
  const brand = useInviteBrand(inviteToken, initialBrand);
  const intent = intentFromParams(params);
  const role: SignupRole = signupRoleFor({ storefrontMode: !!inviteToken, roleParam: params.get("role"), intent: intent.intent });
  const [bannerError, setBannerError] = useState<string | null>(null);
  const { existingEmail, signingOut, clearSession, handleSignOut } = useSessionClearing(setBannerError);

  useEffect(() => {
    if (inviteToken) storeInviteToken(inviteToken);
  }, [inviteToken]);

  const storefront = role === "customer" ? (brand?.slug ?? null) : null;
  const loginHref = brand ? `/login?storefront=${encodeURIComponent(brand.slug)}` : wizardLoginHref(intent.next);
  return (
    <div className="flex min-h-[calc(100vh-160px)] items-start justify-center px-4 py-8 sm:items-center sm:py-14">
      <div className="w-full max-w-lg">
        {brand && <BrandHeader brand={brand} />}
        {existingEmail && <ExistingSession email={existingEmail} onSignOut={handleSignOut} busy={signingOut} />}
        {bannerError && (
          <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {bannerError}
          </p>
        )}
        <OnboardingWizard
          intent={intent}
          rep={cleanRep(params.get("rep"))}
          role={role}
          storefront={storefront}
          available={available}
          notice={params.get("notice")}
          providerError={params.get("error")}
          resumeStep2={params.get("step") === "2"}
          loginHref={loginHref}
          clearSession={() => clearSession().catch(() => false)}
        />
      </div>
    </div>
  );
}

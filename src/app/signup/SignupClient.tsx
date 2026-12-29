"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Loader2, LogOut } from "lucide-react";
import {
  signUpWithGoogle,
  signUpWithMicrosoft,
  signUpWithYahoo,
  storeSignupRole,
  storeRedirectAfterLogin,
  storeInviteToken,
  ensureSignedOut,
} from "@/lib/auth";
import { createBrowserClient } from "@/lib/supabase";
import type { AuthBrand } from "@/lib/storefrontAuthContext";
import SignupForm, { type SignupFields } from "./SignupForm";
import OAuthButtons, { type OAuthProvider } from "./OAuthButtons";
import { storeIntent } from "@/lib/experience/returnPath";
import { cleanRep } from "@/lib/experience/signupHandoff";
import { intentFromParams, signupRoleFor, validateSignup, type SignupRole } from "./signupHelpers";
import OnboardingWizard from "./wizard/OnboardingWizard";


interface Brand {
  slug: string;
  display_name: string;
  logo_url: string | null;
  primary_color: string;
  accent_color: string;
}

const OAUTH: Record<OAuthProvider, (role: string) => Promise<void> | void> = {
  google: signUpWithGoogle,
  microsoft: signUpWithMicrosoft,
  yahoo: signUpWithYahoo,
};

export default function SignupClient({ initialBrand }: { initialBrand: AuthBrand | null }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[calc(100vh-160px)] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-green-primary" />
        </div>
      }
    >
      <SignupContent initialBrand={initialBrand} />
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

/** Storefront invites keep their operator-branded heading. */
function Header({ brand }: { brand: Brand | null }) {
  return (
    <div className="mb-8 text-center">
      {brand?.logo_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={brand.logo_url} alt={`${brand.display_name} logo`} className="mx-auto mb-4 h-14 w-auto" />
      ) : null}
      <h1 className="text-2xl font-bold text-navy sm:text-3xl">{brand ? `Create your ${brand.display_name} account` : "Create your account"}</h1>
      <p className="mt-2 text-gray-600">{brand ? `Your account for ordering from ${brand.display_name}` : "Set up your account to start ordering"}</p>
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

function Divider() {
  return (
    <div className="relative my-6">
      <div className="absolute inset-0 flex items-center">
        <div className="w-full border-t border-gray-200" />
      </div>
      <div className="relative flex justify-center">
        <span className="bg-white px-3 text-xs text-gray-500">or use your email</span>
      </div>
    </div>
  );
}

function Consent() {
  return (
    <p className="mt-6 text-center text-xs leading-relaxed text-gray-500">
      By creating an account you agree to our{" "}
      <Link href="/eula" className="underline hover:text-navy">Terms of Service</Link> and{" "}
      <Link href="/privacy-policy" className="underline hover:text-navy">Privacy Policy</Link>. We&apos;ll email you a link to verify your address.
    </p>
  );
}

function checkEmailHref(email: string, brand: Brand | null): string {
  const q = new URLSearchParams({ email });
  if (brand) q.set("storefront", brand.slug);
  return `/check-email?${q.toString()}`;
}

function SignupContent({ initialBrand }: { initialBrand: AuthBrand | null }) {
  const params = useSearchParams();
  const inviteToken = params.get("invite_token");
  const brand = useInviteBrand(inviteToken, initialBrand);
  // S4-01B: Vending Connector signups use the "Let's Get Started" wizard;
  // storefront invites and branded contexts keep their own form.
  if (!inviteToken && !brand) return <WizardSignup params={params} />;
  return <BrandedSignup params={params} inviteToken={inviteToken} brand={brand} />;
}

type Params = ReturnType<typeof useSearchParams>;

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

function WizardSignup({ params }: { params: Params }) {
  const intent = intentFromParams(params);
  const role: SignupRole = signupRoleFor({ storefrontMode: false, roleParam: params.get("role"), intent: intent.intent });
  const [bannerError, setBannerError] = useState<string | null>(null);
  const { existingEmail, signingOut, clearSession, handleSignOut } = useSessionClearing(setBannerError);
  return (
    <div className="flex min-h-[calc(100vh-160px)] items-start justify-center px-4 py-8 sm:items-center sm:py-14">
      <div className="w-full max-w-md">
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
          initialError={params.get("error")}
          clearSession={() => clearSession().catch(() => false)}
          oauth={OAUTH}
        />
      </div>
    </div>
  );
}

function BrandedSignup({ params, inviteToken, brand }: { params: Params; inviteToken: string | null; brand: Brand | null }) {
  const storefrontMode = !!inviteToken;
  const intent = intentFromParams(params);
  const role: SignupRole = signupRoleFor({ storefrontMode, roleParam: params.get("role"), intent: intent.intent });
  const [busy, setBusy] = useState<OAuthProvider | "email" | null>(null);
  const [error, setError] = useState<string | null>(() => params.get("error"));
  const { existingEmail, signingOut, clearSession, handleSignOut } = useSessionClearing(setError);

  useEffect(() => {
    if (inviteToken) storeInviteToken(inviteToken);
  }, [inviteToken]);

  async function handleEmail(f: SignupFields) {
    const problem = validateSignup(f);
    if (problem) return setError(problem);
    setError(null);
    setBusy("email");
    try {
      if (!(await clearSession())) return setBusy(null);
      const email = f.email.trim().toLowerCase();
      const res = await fetch("/api/auth/signup-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          first_name: f.firstName.trim(),
          last_name: f.lastName.trim(),
          email,
          phone: f.phone.trim(),
          address: f.address.trim(),
          city: f.city.trim(),
          state: f.state.trim(),
          zip: f.zip.trim(),
          password: f.password,
          role,
          intent: intent.intent,
          next: intent.next,
          sales_rep_name: params.get("rep") ?? "",
          storefront_slug: brand?.slug ?? null,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "We couldn't create your account. Please try again.");
        return setBusy(null);
      }
      storeSignupRole(role);
      window.location.assign(checkEmailHref(email, brand));
    } catch {
      setError("We couldn't create your account. Please try again.");
      setBusy(null);
    }
  }

  async function handleOAuth(provider: OAuthProvider) {
    setError(null);
    setBusy(provider);
    try {
      if (!(await clearSession())) return setBusy(null);
      storeSignupRole(role);
      storeIntent(intent);
      if (intent.next) storeRedirectAfterLogin(intent.next);
      await OAUTH[provider](role);
    } catch {
      setError(`We couldn't connect to ${provider[0].toUpperCase()}${provider.slice(1)}. Please try again.`);
      setBusy(null);
    }
  }

  const loginHref = brand ? `/login?storefront=${encodeURIComponent(brand.slug)}` : `/login${intent.next ? `?redirect=${encodeURIComponent(intent.next)}` : ""}`;
  const submitStyle = brand ? { background: brand.primary_color, color: brand.accent_color } : undefined;

  return (
    <div className="flex min-h-[calc(100vh-160px)] items-center justify-center px-4 py-10 sm:py-14">
      <div className="w-full max-w-md">
        <Header brand={brand} />
        {existingEmail && <ExistingSession email={existingEmail} onSignOut={handleSignOut} busy={signingOut} />}
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-8">
          {error && (
            <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {error}
            </div>
          )}
          <OAuthButtons busy={busy} onSelect={handleOAuth} />
          <Divider />
          <SignupForm busy={!!busy} submitStyle={submitStyle} onSubmit={handleEmail} />
          <p className="mt-5 text-center text-sm text-gray-600">
            Already have an account?{" "}
            <Link href={loginHref} className="font-semibold text-green-dark hover:underline">
              Sign in
            </Link>
          </p>
          <Consent />
        </div>
      </div>
    </div>
  );
}

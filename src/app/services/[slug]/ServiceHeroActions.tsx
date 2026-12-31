"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import TrackedLink from "@/app/components/experience/TrackedLink";
import { createBrowserClient } from "@/lib/supabase";

/**
 * The service page's main buttons. The page is pre-built, so it starts with
 * the signed-out buttons (what search engines and new visitors see). A
 * signed-in customer gets one button straight to the service instead: never
 * "Create Your Free Account" or "Sign in", which would ask them to register
 * or sign in again.
 */
export interface ServiceHeroLinks {
  slug: string;
  next: string;
  memberCta: string;
  signupHref: string;
}

const PRIMARY =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-green-primary px-6 py-3.5 font-semibold text-navy transition-colors hover:bg-green-hover";

function useSignedIn(): boolean {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    let cancelled = false;
    createBrowserClient()
      .auth.getSession()
      .then(({ data }) => {
        if (!cancelled) setSignedIn(!!data.session?.user);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return signedIn;
}

export function MemberAction({ slug, next, memberCta }: Omit<ServiceHeroLinks, "signupHref">) {
  return (
    <TrackedLink href={next} event="service_member_continue" eventProps={{ service: slug }} data-testid="service-continue" className={PRIMARY}>
      {memberCta} <ArrowRight className="h-4 w-4" aria-hidden="true" />
    </TrackedLink>
  );
}

export function GuestActions({ slug, next, signupHref }: Omit<ServiceHeroLinks, "memberCta">) {
  return (
    <>
      <TrackedLink href={signupHref} event="service_signup_click" eventProps={{ service: slug }} data-testid="service-signup" className={PRIMARY}>
        Create Your Free Account <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </TrackedLink>
      <Link
        href={`/login?redirect=${encodeURIComponent(next)}`}
        data-testid="service-signin"
        className="inline-flex items-center justify-center rounded-xl border border-white/30 px-6 py-3.5 font-semibold text-white hover:bg-white/10"
      >
        Sign in
      </Link>
    </>
  );
}

export default function ServiceHeroActions(props: ServiceHeroLinks) {
  const signedIn = useSignedIn();
  return (
    <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center" data-testid="service-actions" data-signed-in={signedIn}>
      {signedIn ? <MemberAction {...props} /> : <GuestActions {...props} />}
    </div>
  );
}

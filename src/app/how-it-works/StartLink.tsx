"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createBrowserClient } from "@/lib/supabase";
import { signupHref } from "@/lib/experience/returnPath";
import TrackedLink from "@/app/components/experience/TrackedLink";

/**
 * A use case's "start" link. Public destinations are linked directly.
 * Anything behind sign-in goes through signup and back for signed-out
 * visitors (the server render), and straight there once a session is seen.
 */
export default function StartLink({ id, href, isPublic, service, className, children }: {
  id: string;
  href: string;
  isPublic: boolean;
  service?: string;
  className?: string;
  children: ReactNode;
}) {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    if (isPublic) return;
    createBrowserClient()
      .auth.getSession()
      .then(({ data }) => setSignedIn(Boolean(data.session)))
      .catch(() => {});
  }, [isPublic]);
  const target = isPublic || signedIn ? href : signupHref(service ?? null, href);
  return (
    <TrackedLink href={target} event="how_it_works_start_click" eventProps={{ use_case: id }} data-testid={`start-${id}`} className={className}>
      {children}
    </TrackedLink>
  );
}

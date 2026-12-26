"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@/lib/supabase";

/** Signed-in visitors skip the marketing page and land on their home. */
export default function SignedInRedirect({ to = "/dashboard" }: { to?: string }) {
  const router = useRouter();
  useEffect(() => {
    createBrowserClient()
      .auth.getSession()
      .then(({ data }) => {
        if (data.session) router.replace(to);
      })
      .catch(() => {});
  }, [router, to]);
  return null;
}

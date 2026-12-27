"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createBrowserClient } from "@/lib/supabase";

/**
 * Renders its children for signed-out visitors (the server render) and
 * hides them once a session is seen. Presentation only: it never grants or
 * hides anything that matters for access.
 */
export default function GuestOnly({ children }: { children: ReactNode }) {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    createBrowserClient()
      .auth.getSession()
      .then(({ data }) => setSignedIn(Boolean(data.session)))
      .catch(() => {});
  }, []);
  return signedIn ? null : <>{children}</>;
}

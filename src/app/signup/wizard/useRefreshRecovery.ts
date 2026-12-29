"use client";

import { useEffect, useRef, useState } from "react";

/**
 * S4-01D: reloading the sign-up page used to drop the visitor back on step 1
 * with blank fields and no explanation. Typed details are deliberately not
 * kept (no password or contact details in browser storage), so instead:
 *  - while anything is typed, the browser asks before leaving the page;
 *  - after a reload, a notice explains why the form is blank.
 * The only thing stored is a flag that the form was started; it holds no
 * personal information and lives for the tab session only.
 */
const KEY = "vc_signup_started";

function read(): boolean {
  try {
    const v = window.sessionStorage.getItem(KEY) === "1";
    window.sessionStorage.removeItem(KEY);
    return v;
  } catch {
    return false;
  }
}

function write(on: boolean) {
  try {
    if (on) window.sessionStorage.setItem(KEY, "1");
    else window.sessionStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: nothing to recover from */
  }
}

export function useRefreshRecovery(dirty: boolean) {
  const [restarted, setRestarted] = useState(false);
  const leaving = useRef(false);

  const found = useRef<boolean | null>(null);

  // Read once after hydration (the server can't see session storage), before
  // the effect below rewrites the flag for this visit.
  useEffect(() => {
    if (found.current === null) found.current = read();
    const seen = found.current;
    const frame = window.requestAnimationFrame(() => setRestarted(seen));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    write(dirty);
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      if (leaving.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  return {
    restarted,
    dismiss: () => setRestarted(false),
    /** Call before navigating away on purpose (account created, OAuth). */
    leave: () => {
      leaving.current = true;
      write(false);
    },
  };
}

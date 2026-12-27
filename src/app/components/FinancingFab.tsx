"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { DollarSign } from "lucide-react";
import { fabVisibleAfterScroll, hideFinancingFab, isTextEntry } from "@/lib/experience/chrome";

/** Shows on scroll up and near the top; steps aside while scrolling down or typing. */
function useFabVisible(): boolean {
  const [scrollVisible, setScrollVisible] = useState(true);
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    let lastY = window.scrollY;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const y = window.scrollY;
        setScrollVisible((v) => fabVisibleAfterScroll(lastY, y, v));
        lastY = y;
      });
    };
    const onFocus = () => setTyping(isTextEntry(document.activeElement));
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onFocus);
    return () => {
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onFocus);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return scrollVisible && !typing;
}

export default function FinancingFab() {
  const pathname = usePathname();
  const visible = useFabVisible();
  if (hideFinancingFab(pathname)) return null;

  return (
    <Link
      href="/financing"
      data-testid="financing-fab"
      data-visible={visible ? "true" : "false"}
      tabIndex={visible ? undefined : -1}
      aria-hidden={visible ? undefined : true}
      className={`fixed right-4 z-50 flex min-h-12 items-center gap-2 rounded-full bg-green-600 px-4 py-3 text-sm font-semibold text-white shadow-lg transition-[translate,scale,opacity] duration-200 motion-reduce:transition-none hover:bg-green-700 active:scale-95 cursor-pointer financing-fab-glow bottom-[max(1rem,env(safe-area-inset-bottom))] sm:right-6 sm:bottom-6 sm:px-5 ${
        visible ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-24 opacity-0"
      }`}
      aria-label="Get Financing"
    >
      <DollarSign className="h-5 w-5" aria-hidden="true" />
      <span className="hidden sm:inline">Get Financing</span>
    </Link>
  );
}

"use client";

import { useEffect } from "react";
import Link from "next/link";
import { LogOut, X } from "lucide-react";
import type { NavGroup, NavItem } from "@/lib/capabilities/navigation";
import { useSignOut } from "./useNavState";

function Section({ g, onNavigate }: { g: NavGroup; onNavigate: () => void }) {
  if (g.href) {
    return (
      <Link href={g.href} onClick={onNavigate} className="block rounded-lg px-3 py-3 text-base font-semibold text-navy hover:bg-navy-50">
        {g.label}
      </Link>
    );
  }
  return (
    <div className="py-2">
      <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-gray-500">{g.label}</p>
      {(g.items ?? []).map((i) => (
        <Link key={i.href} href={i.href} onClick={onNavigate} className="block rounded-lg px-3 py-2.5 text-[15px] text-gray-800 hover:bg-navy-50">
          {i.label}
        </Link>
      ))}
    </div>
  );
}

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  groups: NavGroup[];
  secondary: NavItem[];
  signedIn: boolean;
  name?: string;
}

/** Full-height mobile menu with the same groups as the desktop bar. */
export default function MobileDrawer({ open, onClose, groups, secondary, signedIn, name }: DrawerProps) {
  const signOut = useSignOut();
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[9990] xl:hidden" role="dialog" aria-modal="true" aria-label="Menu">
      <div className="absolute inset-0 bg-navy/60" onClick={onClose} aria-hidden="true" />
      <nav className="absolute right-0 top-0 flex h-full w-[86vw] max-w-sm flex-col bg-white shadow-2xl" data-testid="mobile-nav">
        <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
          <span className="text-base font-bold text-navy">{signedIn && name ? name : "Vending Connector"}</span>
          <button type="button" onClick={onClose} className="-mr-2 inline-flex h-11 w-11 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100" aria-label="Close menu">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-2 py-2">
          {groups.map((g) => (
            <Section key={g.label} g={g} onNavigate={onClose} />
          ))}
          {secondary.length > 0 && <Section g={{ label: "Account", items: secondary }} onNavigate={onClose} />}
        </div>
        <div className="border-t border-gray-100 p-4">
          {signedIn ? (
            <button type="button" onClick={signOut} className="flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 py-3 text-sm font-semibold text-red-700">
              <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
            </button>
          ) : (
            <div className="grid gap-2">
              <Link href="/signup" onClick={onClose} className="rounded-xl bg-green-primary py-3 text-center font-semibold text-navy">
                Create Your Free Account
              </Link>
              <Link href="/login" onClick={onClose} className="rounded-xl border border-gray-200 py-3 text-center font-semibold text-navy">
                Sign in
              </Link>
            </div>
          )}
        </div>
      </nav>
    </div>
  );
}

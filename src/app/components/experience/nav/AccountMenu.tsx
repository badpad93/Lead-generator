"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LogOut } from "lucide-react";
import type { NavItem } from "@/lib/capabilities/navigation";
import { useSignOut } from "./useNavState";

export function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?"
  );
}

/** Secondary menu: profile, agreements, interests, support, sign out. */
export default function AccountMenu({ name, email, items }: { name: string; email: string; items: NavItem[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const signOut = useSignOut();
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("click", onDoc);
    return () => document.removeEventListener("click", onDoc);
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Account menu" className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-navy-50">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-navy text-xs font-bold text-white">{initials(name)}</span>
        <span className="hidden text-sm font-medium text-navy 2xl:inline">{name.split(" ")[0]}</span>
      </button>
      {open && (
        <div className="absolute right-0 top-full z-40 mt-1 w-60 rounded-xl border border-gray-100 bg-white py-1 shadow-xl" data-testid="account-menu">
          <div className="border-b border-gray-100 px-4 py-2.5">
            <p className="truncate text-sm font-semibold text-navy">{name}</p>
            <p className="truncate text-xs text-gray-500">{email}</p>
          </div>
          {items.map((i) => (
            <Link key={i.href} href={i.href} prefetch={false} className="block px-4 py-2.5 text-sm text-gray-800 hover:bg-navy-50">
              {i.label}
            </Link>
          ))}
          <hr className="my-1 border-gray-100" />
          <button type="button" onClick={signOut} className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-red-700 hover:bg-red-50">
            <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

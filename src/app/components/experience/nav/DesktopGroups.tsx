"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import type { NavGroup } from "@/lib/capabilities/navigation";
import { groupIsActive } from "@/lib/experience/guestNav";

const TRIGGER = "inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors hover:bg-navy-50 hover:text-navy";

function Dropdown({ g, open, onToggle, active }: { g: NavGroup; open: boolean; onToggle: () => void; active: boolean }) {
  return (
    <li className="relative">
      <button type="button" onClick={onToggle} aria-expanded={open} aria-haspopup="true" className={`${TRIGGER} ${active || open ? "text-navy" : "text-gray-700"}`}>
        {g.label}
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        {active && <span className="sr-only">(current section)</span>}
      </button>
      {open && (
        <div className="absolute left-0 top-full z-40 mt-1 w-80 rounded-2xl border border-gray-100 bg-white p-2 shadow-xl">
          {(g.items ?? []).map((item) => (
            <Link key={item.href} href={item.href} prefetch={false} className="block rounded-lg px-3 py-2 hover:bg-navy-50">
              <span className="block text-sm font-semibold text-navy">{item.label}</span>
              {item.description && <span className="mt-0.5 block text-xs leading-snug text-gray-500">{item.description}</span>}
            </Link>
          ))}
        </div>
      )}
    </li>
  );
}

/** Desktop primary navigation: direct links and click/keyboard dropdowns. */
export default function DesktopGroups({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname() ?? "/";
  // A dropdown belongs to the page it was opened on, so navigating closes it.
  const [pinned, setPinned] = useState<{ label: string; path: string } | null>(null);
  const open = pinned?.path === pathname ? pinned.label : null;
  const setOpen = (label: string | null) => setPinned(label ? { label, path: pathname } : null);
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setPinned(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPinned(null);
    document.addEventListener("click", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <ul ref={ref} className="hidden items-center gap-0.5 xl:flex" data-testid="primary-nav">
      {groups.map((g) => {
        const active = groupIsActive(g, pathname);
        if (g.href) {
          return (
            <li key={g.label}>
              <Link href={g.href} prefetch={false} aria-current={active ? "page" : undefined} className={`${TRIGGER} ${active ? "text-navy underline decoration-green-primary decoration-2 underline-offset-8" : "text-gray-700"}`}>
                {g.label}
              </Link>
            </li>
          );
        }
        return <Dropdown key={g.label} g={g} active={active} open={open === g.label} onToggle={() => setOpen(open === g.label ? null : g.label)} />;
      })}
    </ul>
  );
}

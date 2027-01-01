"use client";

import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { SlidersHorizontal, X } from "lucide-react";
import { BROWSE_PATH } from "@/lib/vendingTrader/filters";
import SearchForm from "./SearchForm";
import { OUTLINE, PRIMARY } from "./styles";

/**
 * The filters on phones and tablets: a native modal dialog, so focus stays
 * inside, Escape closes it and focus returns to the button. The fields are
 * rendered by the server and passed in.
 */
function lockScroll(locked: boolean) {
  document.documentElement.style.overflow = locked ? "hidden" : "";
}

export default function FilterDrawer({ children, active, clearHref = BROWSE_PATH }: { children: ReactNode; active: number; clearHref?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => () => lockScroll(false), []);
  const open = () => {
    ref.current?.showModal();
    lockScroll(true);
  };
  const close = () => ref.current?.close();
  const onBackdrop = (e: MouseEvent) => e.target === ref.current && close();
  return (
    <>
      <button type="button" onClick={open} className={`${OUTLINE} w-full lg:hidden`} aria-haspopup="dialog" data-testid="open-filters">
        <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
        Filters{active > 0 ? ` (${active})` : ""}
      </button>
      <dialog
        ref={ref}
        onClose={() => lockScroll(false)}
        onClick={onBackdrop}
        aria-labelledby="filters-title"
        className="ml-auto mr-0 h-dvh max-h-none w-[min(24rem,100vw)] max-w-none bg-white p-0 backdrop:bg-navy/60"
        data-testid="filter-drawer"
      >
        <SearchForm label="Filter used machines" onSubmitted={close} className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-2">
            <h2 id="filters-title" className="text-lg font-bold text-navy">Filters</h2>
            <button type="button" onClick={close} className="-mr-2 inline-flex h-11 w-11 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100" aria-label="Close filters">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-4 py-4">{children}</div>
          <div className="grid grid-cols-2 gap-3 border-t border-gray-100 p-4">
            <Link href={clearHref} onClick={close} className={OUTLINE}>Reset</Link>
            <button type="submit" className={PRIMARY}>Show results</button>
          </div>
        </SearchForm>
      </dialog>
    </>
  );
}

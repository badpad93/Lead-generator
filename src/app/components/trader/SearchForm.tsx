"use client";

import { useRouter } from "next/navigation";
import { useTransition, type FormEvent, type ReactNode } from "react";
import { BROWSE_PATH, browseHref, parseFilters } from "@/lib/vendingTrader/filters";

/**
 * A Vending Trader search form. It is a plain GET form to the results page,
 * so it works before the script loads; with the script it goes to a clean
 * URL holding only the filters that are set. Filtering itself is on the
 * server. Signed-out visitors are sent to sign up and come back with the
 * same search.
 */
interface Props {
  children: ReactNode;
  label: string;
  className?: string;
  testId?: string;
  onSubmitted?: () => void;
}

export default function SearchForm({ children, label, className, testId, onSubmitted }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const values = Object.fromEntries([...new FormData(e.currentTarget)].map(([k, v]) => [k, String(v)]));
    start(() => router.push(browseHref(parseFilters(values))));
    onSubmitted?.();
  };
  return (
    <form action={BROWSE_PATH} method="get" role="search" aria-label={label} aria-busy={pending} onSubmit={submit} className={className} data-testid={testId}>
      {children}
    </form>
  );
}

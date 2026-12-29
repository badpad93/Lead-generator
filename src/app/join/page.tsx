import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { joinContextFor, joinNext, joinSignupHref } from "@/lib/experience/joinContexts";

/**
 * Contextual registration. Since S4-01B the "Let's Get Started" signup
 * wizard carries the destination's own wording and benefits, so /join is
 * kept only for links issued before then: it forwards to the wizard with
 * the same destination, intent and ?rep= credit. Signed-in visitors never
 * reach this page (the proxy sends them on to the destination). Grants
 * nothing by itself: the destination page still applies its own rules.
 */

export const metadata: Metadata = {
  title: "Create Your Free Account",
  description: "Create a free Vending Connector account to continue.",
  robots: { index: false, follow: false },
};

function first(v: string | string[] | undefined): string | null {
  return (Array.isArray(v) ? v[0] : v) ?? null;
}

export default async function JoinPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const next = joinNext(first(params.next));
  redirect(joinSignupHref(joinContextFor(next), next, first(params.rep)));
}

"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { trackEvent } from "@/lib/analytics";

/** A Link that records a funnel event on click (no-op without a provider). */
export default function TrackedLink({ event, eventProps, onClick, ...rest }: ComponentProps<typeof Link> & { event: string; eventProps?: Record<string, unknown> }) {
  return (
    <Link
      {...rest}
      onClick={(e) => {
        trackEvent(event, eventProps);
        onClick?.(e);
      }}
    />
  );
}

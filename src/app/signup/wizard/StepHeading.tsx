"use client";

import { useEffect, useRef } from "react";

/**
 * The step title. When the person moves between steps it takes focus, so
 * keyboard and screen-reader users start at the top of the new step.
 */
export default function StepHeading({ title, lead, focus }: { title: string; lead: string; focus: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [focus]);
  return (
    <div className="mb-6">
      <h1 ref={ref} tabIndex={-1} className="text-2xl font-bold tracking-tight text-navy outline-none sm:text-3xl">
        {title}
      </h1>
      <p className="mt-2 text-gray-600">{lead}</p>
    </div>
  );
}

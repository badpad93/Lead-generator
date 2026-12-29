"use client";

import { EXPERIENCE_COPY, EXPERIENCE_DISCLOSURE, EXPERIENCE_FACTS, type ExperienceFact, type ExperienceSelection } from "@/lib/journeys/experience";

/**
 * S4-01D "Where are you today?" Four optional, self-reported statements
 * that tailor guidance. Native checkboxes in a fieldset, so keyboard and
 * screen-reader use come for free.
 */
export default function ExperienceFacts({
  value,
  onChange,
  disabled = false,
  legend = "Where are you today?",
  hint = "Optional. Tell us what you already have and we'll skip what you don't need.",
}: {
  value: ExperienceSelection;
  onChange: (next: ExperienceSelection) => void;
  disabled?: boolean;
  legend?: string;
  hint?: string;
}) {
  const toggle = (f: ExperienceFact) => onChange({ ...value, [f]: !value[f] });
  return (
    <fieldset className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5" data-testid="experience-facts" disabled={disabled}>
      <legend className="px-1 text-sm font-semibold text-navy">{legend}</legend>
      <p className="text-sm text-gray-600" id="experience-hint">{hint}</p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {EXPERIENCE_FACTS.map((f) => (
          <li key={f}>
            <label className={`flex h-full cursor-pointer items-start gap-3 rounded-xl border px-3 py-3 text-sm transition-colors ${value[f] ? "border-green-300 bg-green-50" : "border-gray-200 hover:border-navy-100"}`}>
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 accent-green-600"
                checked={value[f]}
                onChange={() => toggle(f)}
                data-fact={f}
                aria-describedby={`fact-${f}-effect`}
              />
              <span>
                <span className="block font-medium text-navy">{EXPERIENCE_COPY[f].label}</span>
                <span id={`fact-${f}-effect`} className="mt-0.5 block text-xs text-gray-600">{EXPERIENCE_COPY[f].effect}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-gray-500" data-testid="experience-disclosure">{EXPERIENCE_DISCLOSURE}</p>
    </fieldset>
  );
}

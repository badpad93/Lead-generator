/**
 * Synthetic fixtures for journey unit tests. No real customer data.
 */
import type { AccountKind, Capability } from "@/lib/capabilities/model";
import { emptyEvidence } from "./evidence";
import type { GoalKey } from "./goals";
import type { CustomerEvidence, StepContext } from "./types";

type DeepPartial<T> = { [K in keyof T]?: T[K] extends Array<unknown> ? T[K] : T[K] extends object ? DeepPartial<T[K]> : T[K] };

export function evidence(over: DeepPartial<CustomerEvidence> = {}): CustomerEvidence {
  const base = emptyEvidence();
  const out = { ...base } as Record<string, unknown>;
  for (const [k, v] of Object.entries(over)) {
    const current = (base as unknown as Record<string, unknown>)[k];
    const merge = v && typeof v === "object" && !Array.isArray(v) && current && typeof current === "object";
    out[k] = merge ? { ...(current as object), ...(v as object) } : v;
  }
  return out as unknown as CustomerEvidence;
}

export function context(over: { evidence?: CustomerEvidence; capabilities?: Capability[]; kind?: AccountKind; goals?: GoalKey[] } = {}): StepContext {
  return {
    evidence: over.evidence ?? evidence(),
    capabilities: new Set(over.capabilities ?? ["operator_tools"]),
    kind: over.kind ?? "operator",
    goals: over.goals ?? [],
  };
}

export const NO_PREFS = { acknowledged: {}, skipped: {} };

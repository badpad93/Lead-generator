/**
 * How seller-reported conditions read on Vending Trader. These are the
 * condition values the database accepts today; Excellent, Refurbished and
 * Needs Repair need a schema change and belong to the S4-02B listing
 * wizard. No wording here implies an inspection or a warranty. Pure module.
 */
import { isPreOwned, type PreOwnedCondition } from "./classification";

export interface ConditionCopy {
  label: string;
  meaning: string;
}

export const CONDITION_COPY: Record<PreOwnedCondition, ConditionCopy> = {
  like_new: { label: "Like New", meaning: "The seller describes little or no sign of use." },
  good: { label: "Good", meaning: "The seller describes normal wear." },
  fair: { label: "Fair", meaning: "The seller describes noticeable wear. Ask what may need attention." },
  for_parts: { label: "For Parts", meaning: "The seller is offering this for parts. Don't expect it to run." },
};

export const CONDITION_NOTE = "Condition is reported by the seller. Vending Connector has not inspected this machine.";

export function conditionCopy(v: unknown): ConditionCopy | null {
  return isPreOwned(v) ? CONDITION_COPY[v] : null;
}

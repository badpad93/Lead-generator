/**
 * The journey for each goal. Definitions are data: add, reorder or retire
 * steps here without touching the progress or recommendation engines.
 * Pure module.
 */
import type { GoalKey } from "./goals";
import type { JourneyDefinition } from "./types";
import { GROW_BUSINESS, OBTAIN_FINANCING, PURCHASE_EQUIPMENT, SELL_EQUIPMENT, START_BUSINESS } from "./catalogOperators";
import { BECOME_LOCATOR, BECOME_SUPPLIER, COFFEE_SERVICES, EXPLORE_PLATFORM, GET_VENDING_SERVICES } from "./catalogPartners";

export const JOURNEYS: Record<GoalKey, JourneyDefinition> = {
  start_business: START_BUSINESS,
  grow_business: GROW_BUSINESS,
  get_vending_services: GET_VENDING_SERVICES,
  purchase_equipment: PURCHASE_EQUIPMENT,
  obtain_financing: OBTAIN_FINANCING,
  sell_equipment: SELL_EQUIPMENT,
  become_locator: BECOME_LOCATOR,
  become_supplier: BECOME_SUPPLIER,
  coffee_services: COFFEE_SERVICES,
  explore_platform: EXPLORE_PLATFORM,
};

export function stepFor(goal: GoalKey, stepId: string) {
  return JOURNEYS[goal].steps.find((s) => s.id === stepId) ?? null;
}

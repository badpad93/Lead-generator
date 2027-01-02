import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Agreements the company still has to sign, across the three places they
 * are countersigned. Counts only: the admin banner links to each queue,
 * and the queue pages show the rows.
 */
export type CountersignQueueKey = "placement_provider" | "coffee_supply" | "machine_purchase" | "location_placement";

export interface CountersignQueue {
  key: CountersignQueueKey;
  label: string;
  href: string;
  count: number;
}

const QUEUES: Record<CountersignQueueKey, { label: string; href: string }> = {
  placement_provider: { label: "Placement provider agreements", href: "/admin/marketplace/agreements" },
  coffee_supply: { label: "Coffee supply agreements", href: "/admin/coffee/agreements" },
  machine_purchase: { label: "Machine purchase agreements", href: "/sales/agreements?status=partially_signed&type=machine_purchase" },
  location_placement: { label: "Location placement agreements", href: "/sales/agreements?status=partially_signed&type=location_placement" },
};

/** The status a signed-by-the-customer platform agreement waits in. */
export const PROVIDER_PENDING_STATUS = "provider_signed_pending_company_countersign";

type CountDb = Pick<SupabaseClient, "from">;

async function countProviderPending(db: CountDb, type: "placement_provider" | "coffee_supply"): Promise<number> {
  const { count, error } = await db
    .from("user_agreements")
    .select("id", { count: "exact", head: true })
    .eq("agreement_type", type)
    .eq("status", PROVIDER_PENDING_STATUS);
  if (error) throw new Error(`countersign queue: ${type} count failed`);
  return count ?? 0;
}

/** CRM agreements the customer signed and Apex has not (the "Apex Countersign" button's state). */
async function countCrmPending(db: CountDb, type: "machine_purchase" | "location_placement"): Promise<number> {
  const { count, error } = await db
    .from("purchase_agreements")
    .select("id", { count: "exact", head: true })
    .eq("agreement_type", type)
    .eq("agreement_status", "partially_signed")
    .is("apex_signed_at", null);
  if (error) throw new Error(`countersign queue: ${type} count failed`);
  return count ?? 0;
}

export async function loadCountersignQueues(db: CountDb): Promise<CountersignQueue[]> {
  const [placement, coffee, machine, location] = await Promise.all([
    countProviderPending(db, "placement_provider"),
    countProviderPending(db, "coffee_supply"),
    countCrmPending(db, "machine_purchase"),
    countCrmPending(db, "location_placement"),
  ]);
  const counts: Record<CountersignQueueKey, number> = {
    placement_provider: placement,
    coffee_supply: coffee,
    machine_purchase: machine,
    location_placement: location,
  };
  return (Object.keys(QUEUES) as CountersignQueueKey[]).map((key) => ({ key, ...QUEUES[key], count: counts[key] }));
}

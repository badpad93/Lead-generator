import { ensureContractForLocationServicesWorkflow } from "@/lib/marketplace/contracts";
import { isStorefrontFlagEnabled } from "@/lib/storefront/flags";

/**
 * REV-03: location request -> placement marketplace.
 *
 * Location requests start a location_services workflow at intake with no
 * deposit, so the deposit-driven marketplace bridge never fires for them.
 * This lets an admin publish one on demand, and (only when the
 * "marketplace.publish_location_requests" flag is on) publishes new ones
 * at intake. Uses the existing, idempotent bridge and its existing
 * contract defaults; it sets no new price, fee or payout.
 */
export async function publishLocationRequest(workflowId: string): Promise<{ contractId: string | null; created: boolean }> {
  return ensureContractForLocationServicesWorkflow(workflowId);
}

/** Publish at intake only when the platform flag is on. Never throws. */
export async function autoPublishLocationRequest(workflowId: string): Promise<boolean> {
  try {
    if (!(await isStorefrontFlagEnabled("marketplace.publish_location_requests"))) return false;
    const { contractId } = await publishLocationRequest(workflowId);
    return !!contractId;
  } catch (e) {
    console.error("[marketplace/publish] auto-publish failed:", e instanceof Error ? e.message : e);
    return false;
  }
}

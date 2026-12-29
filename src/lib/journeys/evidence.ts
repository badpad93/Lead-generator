/**
 * Evidence defaults. The server loader fills in what it can read; any
 * family it cannot read is listed in `unavailable` so no step is judged
 * from missing data. Pure module.
 */
import type { CustomerEvidence } from "./types";

export function emptyEvidence(): CustomerEvidence {
  return {
    unavailable: [],
    profile: { complete: false, companyName: false },
    financing: { status: null, machineId: null, documentUploaded: false },
    purchases: { confirmed: 0, openOrders: 0, deliveredOrders: 0 },
    workflows: { attention: [], open: 0, total: 0, locationRequest: null },
    listings: { submitted: 0, pending: 0, changesRequested: 0, live: 0, sold: 0, rejected: 0 },
    vendingRequests: { total: 0, open: 0, matched: 0, closed: 0, latestId: null },
    locator: { state: null, partner: false, partnerOnboarded: false, agreementSigned: false, submissions: 0, decided: 0 },
    supplier: { status: null, payoutReady: false },
    coffee: { applied: false, agreementSigned: false, accessEnabled: false, orders: 0, awaitingPaymentId: null },
    saved: { locations: 0 },
    website: { draftId: null, needsInformationId: null },
    lastActivityAt: null,
  };
}

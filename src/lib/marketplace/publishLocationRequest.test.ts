import { describe, it, expect, vi, beforeEach } from "vitest";

const ensure = vi.fn();
const flag = vi.fn();
vi.mock("@/lib/marketplace/contracts", () => ({ ensureContractForLocationServicesWorkflow: (id: string) => ensure(id) }));
vi.mock("@/lib/storefront/flags", () => ({ isStorefrontFlagEnabled: (k: string) => flag(k) }));
import { autoPublishLocationRequest, publishLocationRequest } from "./publishLocationRequest";

describe("REV-03 location request -> marketplace", () => {
  beforeEach(() => { ensure.mockReset(); flag.mockReset(); });

  it("does nothing at intake while the flag is off (the default)", async () => {
    flag.mockResolvedValue(false);
    expect(await autoPublishLocationRequest("wf-1")).toBe(false);
    expect(flag).toHaveBeenCalledWith("marketplace.publish_location_requests");
    expect(ensure).not.toHaveBeenCalled();
  });

  it("publishes at intake through the existing bridge when the flag is on", async () => {
    flag.mockResolvedValue(true);
    ensure.mockResolvedValue({ contractId: "c-1", created: true });
    expect(await autoPublishLocationRequest("wf-1")).toBe(true);
    expect(ensure).toHaveBeenCalledWith("wf-1");
  });

  it("never throws into the intake request", async () => {
    flag.mockResolvedValue(true);
    ensure.mockRejectedValue(new Error("db down"));
    expect(await autoPublishLocationRequest("wf-1")).toBe(false);
  });

  it("manual publish is the idempotent bridge", async () => {
    ensure.mockResolvedValue({ contractId: "c-1", created: false });
    expect(await publishLocationRequest("wf-1")).toEqual({ contractId: "c-1", created: false });
  });
});

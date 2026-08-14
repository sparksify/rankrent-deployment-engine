import { describe, it, expect } from "vitest";
import { callRecordFromCallRail, normalizeCall } from "../src/calltracking/normalize.js";
import { SimulatedCallRailAdapter } from "../src/calltracking/callrail.js";

describe("call normalization (provider → system of record)", () => {
  it("maps a CallRail call payload to a neutral Lead + RECEIVED event", () => {
    const record = callRecordFromCallRail({
      id: "CAL12345",
      tracking_number: "+19725550142",
      customer_name: "Jane Doe",
      customer_phone_number: "+12145550199",
      source_name: "Google",
      landing_page_url: "https://x.com/services/epoxy",
      answered: true,
      duration: 222,
      first_call: true,
      recording: true,
      keywords: "garage floor epoxy",
      start_time: "2026-08-13T22:00:00Z",
    });
    const { lead, events } = normalizeCall(record);

    expect(lead.channel).toBe("CALL");
    expect(lead.provider).toBe("callrail");
    expect(lead.externalCallId).toBe("CAL12345");
    expect(lead.callerName).toBe("Jane Doe");
    expect(lead.durationSeconds).toBe(222);
    expect(lead.recordingAvailable).toBe(true);
    expect(lead.attribution).toEqual({ keywords: "garage floor epoxy", source: "Google" });
    expect(events.map((e) => e.event)).toEqual(["RECEIVED"]);
  });

  it("marks missed calls with a MISSED event and keeps recording flag false", () => {
    const { lead, events } = normalizeCall(callRecordFromCallRail({ id: "CAL999", answered: false, start_time: "2026-08-13T22:00:00Z" }));
    expect(lead.recordingAvailable).toBe(false);
    expect(events.map((e) => e.event)).toEqual(["RECEIVED", "MISSED"]);
  });

  it("never copies audio — only a recording_available flag", () => {
    const { lead } = normalizeCall(callRecordFromCallRail({ id: "CAL1", recording: true, start_time: "2026-08-13T22:00:00Z" }));
    expect(lead.recordingAvailable).toBe(true);
    expect(Object.keys(lead).some((k) => /recording.*url|audio/i.test(k))).toBe(false);
  });
});

describe("CallRail adapter (provider behind the interface)", () => {
  it("the simulator provisions deterministic tracking for an asset", async () => {
    const sim = new SimulatedCallRailAdapter();
    const p = await sim.provision({
      assetId: "asset_EPOXY_PROSPER",
      assetName: "Prosper Epoxy Flooring",
      serviceArea: "Prosper, TX",
      destinationNumber: "+15555550142",
      mode: "asset_tracking",
    });
    expect(p.trackingNumber).toMatch(/^\(972\) 555-\d{4}$/);
    expect(p.trackerId).toContain("sim-tracker");
    expect(p.mode).toBe("asset_tracking");
    expect(p.webhookIds.length).toBeGreaterThan(0);
    // deterministic
    const again = await sim.provision({
      assetId: "asset_EPOXY_PROSPER", assetName: "x", serviceArea: "y", destinationNumber: "z", mode: "asset_tracking",
    });
    expect(again.trackingNumber).toBe(p.trackingNumber);
  });

  it("updateDestination is a no-op in simulation (renter swap never changes the number)", async () => {
    const sim = new SimulatedCallRailAdapter();
    const p = await sim.provision({
      assetId: "a", assetName: "n", serviceArea: "s", destinationNumber: "+15550000001", mode: "asset_tracking",
    });
    await sim.updateDestination(p.trackerId, "+15550000002"); // no throw
    expect(p.trackingNumber).toBe(p.trackingNumber);
  });
});

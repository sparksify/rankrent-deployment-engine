import type { CallTrackingAdapter } from "./adapter.js";
import type { CallRecord, ProvisionRequest, TrackingProvision } from "./types.js";
import { normalizeCall, type CallRailCallPayload } from "./normalize.js";

/**
 * CallRail implementation (API v3) — the telephony provider, kept behind
 * `CallTrackingAdapter`. The compiler never imports this class directly; the CLI
 * wires it in, so the core lead model stays provider-neutral.
 *
 * NOTE: exact request/response field names follow https://apidocs.callrail.com/
 * and should be re-verified against a live account when CALLRAIL_API_KEY is
 * provisioned. Auth is `Authorization: Token token={api_key}`.
 */

export class CallRailAdapter implements CallTrackingAdapter {
  readonly name = "callrail";

  constructor(
    private apiKey: string,
    private accountId: string
  ) {}

  private get base(): string {
    return `https://api.callrail.com/v3/a/${this.accountId}`;
  }

  private async request<T>(path: string, method: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.base}/${path}`, {
      method,
      headers: {
        Authorization: `Token token=${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(`CallRail ${method} ${path}: ${res.status} ${(await res.text()).slice(0, 300)}`);
    return (await res.json()) as T;
  }

  async provision(req: ProvisionRequest): Promise<TrackingProvision> {
    // 1. Create a company for the asset (CallRail companies group trackers).
    const company = await this.request<{ company: { id: string } }>("companies.json", "POST", {
      company: { name: req.assetName, time_zone: "America/Chicago" },
    });
    const companyId = company.company.id;

    // 2. Create a tracker + request a local tracking number, routed to the destination.
    const tracker = await this.request<{ tracker: { id: string; tracking_numbers?: Array<{ phone_number: string }> } }>(
      "trackers.json",
      "POST",
      {
        tracker: {
          name: req.assetName,
          tracking_source: "organic",
          destination_phone_number: req.destinationNumber,
          tracking_numbers: [req.mode === "visitor_attribution" ? "local" : "local"],
          company_id: companyId,
        },
      }
    );
    const trackerId = tracker.tracker.id;
    const trackingNumber = tracker.tracker.tracking_numbers?.[0]?.phone_number ?? "";

    // 3. Webhooks (post-call + call-modified) — best-effort registration.
    const webhookIds: string[] = [];
    if (req.webhookUrl) {
      try {
        const wh = await this.request<{ webhook: { id: string } }>("webhooks.json", "POST", {
          webhook: { url: req.webhookUrl, events: ["post_call", "call_modified"] },
        });
        webhookIds.push(wh.webhook.id);
      } catch (err) {
        // Webhook registration is non-fatal; reconciliation covers ingestion.
        console.warn(`CallRail webhook registration failed (reconciliation will cover): ${(err as Error).message}`);
      }
    }

    return { companyId, trackerId, trackingNumber, destinationNumber: req.destinationNumber, mode: req.mode, webhookIds };
  }

  async updateDestination(trackerId: string, destinationNumber: string): Promise<void> {
    await this.request(`trackers/${trackerId}.json`, "PUT", {
      tracker: { destination_phone_number: destinationNumber },
    });
  }

  async listCalls(since: Date): Promise<CallRecord[]> {
    const sinceStr = since.toISOString().slice(0, 10); // CallRail date_range is YYYY-MM-DD
    const data = await this.request<{ calls: CallRailCallPayload[]; total_records: number }>(
      `calls.json?date_range=${sinceStr}_${new Date().toISOString().slice(0, 10)}`,
      "GET"
    );
    return (data.calls ?? []).map((c) => normalizeCall(c).lead as unknown as CallRecord);
  }
}

/**
 * Deterministic in-memory simulator — used by `--dry-run` and tests. Produces
 * stable fake numbers and (optionally) seed calls so the provisioning workflow
 * and reconciliation logic can be exercised with no credentials and no network.
 */
export class SimulatedCallRailAdapter implements CallTrackingAdapter {
  readonly name = "callrail-sim";

  constructor(private seedCalls: CallRecord[] = []) {}

  private fakeNumber(assetId: string): string {
    let h = 0;
    for (const ch of assetId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return `(972) 555-${String(1000 + (h % 9000))}`;
  }

  async provision(req: ProvisionRequest): Promise<TrackingProvision> {
    const suffix = req.assetId.slice(-6);
    return {
      companyId: `sim-company-${suffix}`,
      trackerId: `sim-tracker-${suffix}`,
      trackingNumber: this.fakeNumber(req.assetId),
      destinationNumber: req.destinationNumber,
      mode: req.mode,
      webhookIds: ["sim-webhook-1"],
    };
  }

  async updateDestination(_trackerId: string, _destinationNumber: string): Promise<void> {
    // no-op in simulation
  }

  async listCalls(_since: Date): Promise<CallRecord[]> {
    return this.seedCalls;
  }
}

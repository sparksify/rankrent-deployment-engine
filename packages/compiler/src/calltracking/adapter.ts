import type { CallRecord, ProvisionRequest, TrackingProvision } from "./types.js";

/**
 * The telephony-provider boundary. The engine (and the Operations Engine) talk
 * to this interface, never to a specific provider. CallRail is one
 * implementation; another provider (or a test simulator) can be dropped in
 * without touching the core lead model or the provisioning workflow.
 */
export interface CallTrackingAdapter {
  readonly name: string;

  /**
   * Provision tracking for an asset: create the provider company (if needed),
   * request a local tracking number, create a tracker, route it to the
   * destination, and (optionally) register webhooks. Returns the resolved
   * tracking config to persist in `call_tracking`.
   */
  provision(req: ProvisionRequest): Promise<TrackingProvision>;

  /**
   * Re-point an existing tracker at a new destination. This is how a renter
   * change works: the public number and the site never change, only the route.
   */
  updateDestination(trackerId: string, destinationNumber: string): Promise<void>;

  /** List calls since a timestamp — the reconciliation source of truth. */
  listCalls(since: Date): Promise<CallRecord[]>;
}

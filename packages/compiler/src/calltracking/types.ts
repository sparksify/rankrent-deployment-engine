/**
 * Call-tracking domain types — PROVIDER-AGNOSTIC.
 *
 * RankRent OS is the system of record; a telephony provider (CallRail today)
 * is just an implementation behind `CallTrackingAdapter`. Nothing here names a
 * provider; provider-specific fields (company/tracker ids, webhook ids) live in
 * the adapter's `TrackingProvision` and in `call_tracking.config`, never in the
 * core lead model.
 */

export type TrackingMode = "asset_tracking" | "visitor_attribution";
export type CallTrackingStatus = "provisioning" | "active" | "failed" | "disabled";
export type LeadChannel = "CALL" | "FORM" | "SMS";
export type LeadEventType =
  | "RECEIVED"
  | "ROUTED"
  | "CONTACTED"
  | "QUALIFIED"
  | "QUOTED"
  | "WON"
  | "LOST"
  | "MISSED";

export interface ProvisionRequest {
  assetId: string;
  /** Brand/site name used for the provider company + tracker name. */
  assetName: string;
  serviceArea: string;
  /** Where calls route — the renter/operator destination. */
  destinationNumber: string;
  mode: TrackingMode;
  /** Where the provider posts call events (webhook receiver). */
  webhookUrl?: string;
}

export interface TrackingProvision {
  companyId: string;
  trackerId: string;
  /** Public number shown on the site. */
  trackingNumber: string;
  destinationNumber: string;
  mode: TrackingMode;
  webhookIds: string[];
}

/** A raw inbound call record from the provider (post-call / list-calls shape). */
export interface CallRecord {
  providerCallId: string;
  trackingNumber?: string;
  callerName?: string;
  callerNumber?: string;
  source?: string;
  landingPage?: string;
  answered?: boolean;
  durationSeconds?: number;
  firstTimeCaller?: boolean;
  recordingAvailable?: boolean;
  attribution?: Record<string, unknown>;
  occurredAt: string;
}

/** A normalized inbound lead (system of record shape; maps to `leads`). */
export interface NormalizedLead {
  channel: LeadChannel;
  provider?: string;
  externalCallId?: string;
  trackingNumber?: string;
  callerName?: string;
  callerNumber?: string;
  source?: string;
  landingPage?: string;
  answered?: boolean;
  durationSeconds?: number;
  firstTimeCaller?: boolean;
  recordingAvailable: boolean;
  attribution?: Record<string, unknown>;
  occurredAt: string;
}

export interface LeadEvent {
  event: LeadEventType;
  occurredAt: string;
  payload?: Record<string, unknown>;
}

/** The system of record has no notion of "provider" here — this is the result of normalizing one call. */
export interface NormalizedCall {
  lead: NormalizedLead;
  events: LeadEvent[];
}

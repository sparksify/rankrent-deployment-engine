import type { CallRecord, LeadEvent, NormalizedCall } from "./types.js";

/**
 * Normalize a provider call payload into the system-of-record shape.
 *
 * This is the single place provider-specific call fields map to the neutral
 * Lead + LeadEvents model. It is PURE (no I/O) so it is trivially testable and
 * shared by BOTH the webhook ingestion path and the reconciliation worker.
 *
 * Recording policy (V1): store only `recordingAvailable` + the provider call id
 * — never copy the audio into the system of record. Recordings are fetched from
 * the provider on demand by call id.
 */

/** A CallRail-style post-call / list-calls payload (loosely typed). */
export interface CallRailCallPayload {
  id?: string;
  tracking_number?: string;
  customer_name?: string;
  customer_phone_number?: string;
  source_name?: string;
  landing_page_url?: string;
  answered?: boolean;
  duration?: number;
  first_call?: boolean;
  recording?: boolean;
  keywords?: string;
  campaign?: string;
  start_time?: string;
  [k: string]: unknown;
}

export function normalizeCall(
  payload: CallRailCallPayload,
  fallbacks: { occurredAt?: string; channel?: "CALL" | "FORM" | "SMS" } = {}
): NormalizedCall {
  const occurredAt = payload.start_time ?? fallbacks.occurredAt ?? new Date().toISOString();

  const attribution: Record<string, unknown> = {};
  if (payload.keywords) attribution.keywords = payload.keywords;
  if (payload.campaign) attribution.campaign = payload.campaign;
  if (payload.source_name) attribution.source = payload.source_name;

  const lead = {
    channel: fallbacks.channel ?? "CALL",
    provider: "callrail",
    externalCallId: payload.id,
    trackingNumber: payload.tracking_number,
    callerName: payload.customer_name,
    callerNumber: payload.customer_phone_number,
    source: payload.source_name,
    landingPage: payload.landing_page_url,
    answered: payload.answered,
    durationSeconds: payload.duration,
    firstTimeCaller: payload.first_call,
    recordingAvailable: Boolean(payload.recording),
    attribution: Object.keys(attribution).length ? attribution : undefined,
    occurredAt,
  };

  // Post-call always starts the lead as RECEIVED; a missed/voicemail call is
  // additionally MISSED. ROUTED/CONTACTED/… are appended later by operators.
  const events: LeadEvent[] = [
    { event: "RECEIVED", occurredAt },
    ...(payload.answered === false ? [{ event: "MISSED" as const, occurredAt }] : []),
  ];

  return { lead, events };
}

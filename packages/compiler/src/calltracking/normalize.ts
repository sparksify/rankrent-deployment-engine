import type { CallRecord, LeadEvent, NormalizedCall } from "./types.js";

/**
 * Provider → system-of-record normalization. Two steps:
 *
 *   1. `callRecordFromCallRail` — maps the raw provider payload into the
 *      provider-agnostic `CallRecord` (the ONLY place CallRail field names live).
 *   2. `normalizeCall` — turns a `CallRecord` into the neutral Lead + LeadEvents.
 *
 * Both are PURE, so they are shared by the webhook ingestion path AND the
 * reconciliation worker. Recording policy (V1): store only `recordingAvailable`
 * + the provider call id — never copy the audio into the system of record.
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

export function callRecordFromCallRail(p: CallRailCallPayload): CallRecord {
  const attribution: Record<string, unknown> = {};
  if (p.keywords) attribution.keywords = p.keywords;
  if (p.campaign) attribution.campaign = p.campaign;
  if (p.source_name) attribution.source = p.source_name;

  return {
    providerCallId: p.id ?? "",
    trackingNumber: p.tracking_number,
    callerName: p.customer_name,
    callerNumber: p.customer_phone_number,
    source: p.source_name,
    landingPage: p.landing_page_url,
    answered: p.answered,
    durationSeconds: p.duration,
    firstTimeCaller: p.first_call,
    recordingAvailable: Boolean(p.recording),
    attribution: Object.keys(attribution).length ? attribution : undefined,
    occurredAt: p.start_time ?? new Date().toISOString(),
  };
}

export function normalizeCall(
  record: CallRecord,
  fallbacks: { channel?: "CALL" | "FORM" | "SMS" } = {}
): NormalizedCall {
  const occurredAt = record.occurredAt;

  const lead = {
    channel: fallbacks.channel ?? "CALL",
    provider: "callrail",
    externalCallId: record.providerCallId || undefined,
    trackingNumber: record.trackingNumber,
    callerName: record.callerName,
    callerNumber: record.callerNumber,
    source: record.source,
    landingPage: record.landingPage,
    answered: record.answered,
    durationSeconds: record.durationSeconds,
    firstTimeCaller: record.firstTimeCaller,
    recordingAvailable: record.recordingAvailable ?? false,
    attribution: record.attribution,
    occurredAt,
  };

  // A post-call event always opens the lead as RECEIVED; a missed call is
  // additionally MISSED. ROUTED/CONTACTED/… are appended later by operators.
  const events: LeadEvent[] = [
    { event: "RECEIVED", occurredAt },
    ...(record.answered === false ? [{ event: "MISSED" as const, occurredAt }] : []),
  ];

  return { lead, events };
}

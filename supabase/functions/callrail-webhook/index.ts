// Supabase Edge Function: CallRail webhook ingestion (fast path).
//
// Receives CallRail post-call / call-modified webhooks, normalizes the call into
// the provider-neutral `leads` + `lead_events` tables (system of record), and
// returns 200 so CallRail marks the webhook delivered. The RECONCILIATION worker
// (`rrde reconcile-calls`) back-fills anything this misses, because CallRail does
// not retry failed webhooks.
//
// Mirrors packages/compiler/src/calltracking/normalize.ts (kept inline because an
// Edge Function can't import the workspace TS package).
//
// Deploy:
//   supabase functions deploy callrail-webhook
//   supabase secrets set SUPABASE_SERVICE_ROLE_KEY=… SUPABASE_URL=…
// Then set the CallRail webhook URL to:
//   https://<project>.supabase.co/functions/v1/callrail-webhook

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } }
);

function toLead(assetId: string, call: Record<string, unknown>) {
  const occurredAt = (call.start_time as string) ?? new Date().toISOString();
  const attribution: Record<string, unknown> = {};
  if (call.keywords) attribution.keywords = call.keywords;
  if (call.campaign) attribution.campaign = call.campaign;
  if (call.source_name) attribution.source = call.source_name;

  return {
    asset_id: assetId,
    channel: "CALL",
    provider: "callrail",
    external_call_id: (call.id as string) ?? null,
    tracking_number: (call.tracking_number as string) ?? null,
    caller_name: (call.customer_name as string) ?? null,
    caller_number: (call.customer_phone_number as string) ?? null,
    source: (call.source_name as string) ?? null,
    landing_page: (call.landing_page_url as string) ?? null,
    answered: (call.answered as boolean) ?? null,
    duration_seconds: (call.duration as number) ?? null,
    first_time_caller: (call.first_call as boolean) ?? null,
    recording_available: Boolean(call.recording),
    attribution: Object.keys(attribution).length ? attribution : null,
    occurred_at: occurredAt,
  };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ ok: false, reason: "invalid json" }), { status: 400 });
  }

  // CallRail may wrap the call; accept both { call: {...} } and the bare payload.
  const call = (body.call as Record<string, unknown>) ?? body;
  const trackingNumber = call.tracking_number as string | undefined;
  if (!trackingNumber) {
    return new Response(JSON.stringify({ ok: false, reason: "missing tracking_number" }), { status: 200 });
  }

  // Resolve the asset by the active tracking number (the number belongs to the asset).
  const { data: ct } = await supabase
    .from("call_tracking")
    .select("asset_id")
    .eq("tracking_number", trackingNumber)
    .eq("status", "active")
    .limit(1);
  if (!ct || ct.length === 0) {
    return new Response(JSON.stringify({ ok: false, reason: "no active tracking for number" }), { status: 200 });
  }
  const assetId = (ct[0] as { asset_id: string }).asset_id;

  // Idempotent lead upsert on (provider, external_call_id).
  let leadId: string;
  const { data: existing } = await supabase
    .from("leads")
    .select("id")
    .eq("provider", "callrail")
    .eq("external_call_id", (call.id as string) ?? "")
    .limit(1);
  if (existing && existing.length > 0) {
    leadId = (existing[0] as { id: string }).id;
  } else {
    const { data: inserted } = await supabase.from("leads").insert([toLead(assetId, call)]).select("id");
    leadId = (inserted?.[0] as { id: string })?.id;
  }

  if (!leadId) {
    return new Response(JSON.stringify({ ok: false, reason: "lead insert failed" }), { status: 500 });
  }

  const occurredAt = (call.start_time as string) ?? new Date().toISOString();
  const events = [
    { lead_id: leadId, event: "RECEIVED", occurred_at: occurredAt },
    ...(call.answered === false ? [{ lead_id: leadId, event: "MISSED", occurred_at: occurredAt }] : []),
  ];
  await supabase.from("lead_events").insert(events);

  return new Response(JSON.stringify({ ok: true, lead_id: leadId }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
});

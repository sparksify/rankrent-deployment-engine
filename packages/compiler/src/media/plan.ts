import type { Blueprint } from "../types/blueprint.js";
import type { DesignSystem } from "../design/types.js";
import type { MediaPlan, MediaPlanSlot } from "./types.js";
import { titleCase } from "../util/text.js";

/**
 * Media Plan stage: derive the required media slots + art-direction briefs from
 * the Blueprint (services, geography) and Design System (archetype/palette).
 * Pure and deterministic — same blueprint + design ⇒ same plan.
 */
export function buildMediaPlan(bp: Blueprint, design: DesignSystem): MediaPlan {
  const city = bp.business.city;
  const region = bp.business.region;
  const service = bp.business.primaryService.toLowerCase();
  const slots: MediaPlanSlot[] = [];

  slots.push({
    key: "hero",
    role: "hero",
    width: 1600,
    height: 1040,
    brief: {
      subject: `a ${service} job in progress on a residential property in ${city}, ${region} — a professional crew working with realistic equipment, natural daylight`,
      mood: `${design.archetype}, premium commercial photography, grounded`,
    },
    provenancePolicy: ["operator_provided", "licensed_stock", "ai_generated"],
    alt: `${titleCase(service)} in progress on a residential property — representative image`,
  });

  slots.push({
    key: "method",
    role: "method",
    width: 1000,
    height: 760,
    brief: { subject: `a close-up of the ${service} process in action, showing the specific technique, materials, and finished result`, mood: "clear, technical, well-lit" },
    provenancePolicy: ["generated_diagram", "operator_provided", "ai_generated"],
    alt: `${titleCase(service)} process in action — representative image`,
  });

  slots.push({
    key: "area",
    role: "area",
    width: 1000,
    height: 760,
    brief: { subject: `stylized service-area map of ${city} and nearby towns`, mood: "clean topographic map" },
    provenancePolicy: ["geographic_reference", "operator_provided"],
    alt: `Stylized service-area map of ${city} and nearby towns`,
  });

  for (const svc of bp.services.filter((s) => s.kind !== "subservice")) {
    slots.push({
      key: `service:${svc.id.replace(/^service:/, "")}`,
      role: "service",
      serviceId: svc.id,
      width: 900,
      height: 640,
      brief: { subject: `${svc.name.toLowerCase()} on a residential property`, mood: `${design.archetype}, focused` },
      provenancePolicy: ["operator_provided", "licensed_stock", "ai_generated"],
      alt: `${svc.name} on a residential property — representative image`,
    });
  }

  return { assetId: bp.assetId, niche: bp.business.niche, designId: design.id, slots };
}

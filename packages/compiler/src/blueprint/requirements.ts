import type { ApprovedAsset } from "../contract/types.js";
import type { ConversionPlan, PagePlan, Requirement } from "../types/blueprint.js";
import { makeId } from "../util/text.js";

/**
 * Build the requirement sets. The crucial distinction is the `gate`:
 *
 *  - "generatable": generic factual/service/educational content the compiler
 *    may author deterministically (e.g. "explain what mudjacking is").
 *  - "provenance-required": a business-specific TRUST claim (licensing, years
 *    in business, ratings, testimonials, guarantees, completed-job counts).
 *    These render ONLY if backed by an approved evidence source. With no
 *    evidence bundle they are omitted — never fabricated.
 */
export function buildRequirements(
  asset: ApprovedAsset,
  pages: PagePlan[],
): {
  entity: Requirement[];
  trust: Requirement[];
  image: Requirement[];
  content: Requirement[];
} {
  const allPageIds = pages.map((p) => p.id);
  const servicePages = pages.filter((p) => p.type === "service" || p.type === "subservice");
  const locationPages = pages.filter((p) => p.type === "location");

  const entity: Requirement[] = [
    {
      id: "entity:business",
      appliesTo: allPageIds,
      description: `Define the service business entity for "${asset.primaryService.name}" (name, service type, area served).`,
      gate: "generatable",
    },
    {
      id: "entity:primary-geo",
      appliesTo: locationPages.map((p) => p.id),
      description: `Define the primary geographic entity "${asset.primaryGeography.city}, ${asset.primaryGeography.region}".`,
      gate: "generatable",
    },
    ...servicePages.map((p) => ({
      id: makeId("entity", p.id),
      appliesTo: [p.id],
      description: `Define the service entity "${p.primaryEntity}".`,
      gate: "generatable" as const,
    })),
  ];

  // Trust claims are enumerated as REQUIREMENTS but gated behind provenance.
  const trust: Requirement[] = [
    "Licensing and insurance status",
    "Years in business / experience",
    "Customer ratings and review counts",
    "Named customer testimonials",
    "Completed-project counts and case studies",
    "Named staff, certifications, and awards",
    "Warranties and satisfaction guarantees",
  ].map((claim, i) => ({
    id: makeId("trust", String(i), claim),
    appliesTo: allPageIds,
    description: `${claim} — display ONLY with an approved evidence source; otherwise omit.`,
    gate: "provenance-required",
  }));

  const image: Requirement[] = [
    {
      id: "image:hero",
      appliesTo: ["page:home"],
      description: "Hero image representing the service. Requires descriptive, non-deceptive alt text.",
      gate: "generatable",
    },
    ...servicePages.map((p) => ({
      id: makeId("image", p.id),
      appliesTo: [p.id],
      description: `Illustrative image for "${p.primaryEntity}" with descriptive alt text.`,
      gate: "generatable" as const,
    })),
  ];

  const content: Requirement[] = pages.map((p) => ({
    id: makeId("content", p.id),
    appliesTo: [p.id],
    description: `Cover topics for "${p.primaryEntity}": ${p.topics.join(", ")}.`,
    // Educational/service content is generatable; the claims layer still
    // strips any business-specific trust assertion that lacks evidence.
    gate: "generatable",
  }));

  return { entity, trust, image, content };
}

/** Conversion plan: deploy-controlled tokens, never a renter's identity. */
export function buildConversionPlan(asset: ApprovedAsset, pages: PagePlan[]): ConversionPlan {
  const urgency = asset.targetMarket.urgency ?? "considered";
  const primaryCta: "call" | "form" = urgency === "low" ? "form" : "call";
  const contact = pages.find((p) => p.type === "contact");
  const home = pages.find((p) => p.type === "homepage");

  return {
    phoneCtaToken: "{{TRACKING_PHONE}}",
    leadGatewayToken: "{{LEAD_GATEWAY_ENDPOINT}}",
    primaryCta,
    formFields: [
      { name: "name", label: "Your name", type: "text", required: true },
      { name: "phone", label: "Phone", type: "tel", required: true },
      { name: "email", label: "Email", type: "email", required: false },
      { name: "service", label: "Service needed", type: "select", required: false },
      { name: "zip", label: "ZIP code", type: "text", required: false },
      { name: "message", label: "Tell us about the project", type: "textarea", required: false },
    ],
    formPages: [contact?.id, home?.id].filter((x): x is string => Boolean(x)),
  };
}

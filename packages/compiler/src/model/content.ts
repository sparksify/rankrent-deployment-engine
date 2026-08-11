import type { Blueprint, PagePlan } from "../types/blueprint.js";
import type { Block } from "../types/site-model.js";
import type { ClaimsGate } from "./claims.js";
import { titleCase } from "../util/text.js";

/**
 * Deterministic content generation. Produces the ordered body blocks for a
 * page. All copy here is generic/service/educational — it never asserts a
 * business-specific trust claim. The ClaimsGate decides whether any
 * evidence-backed trust block may render; with no evidence we emit a
 * "commitment" block that makes only generatable statements.
 *
 * Copy is intentionally template-driven and varies by page type and recipe so
 * that different sites do not share identical DOM or wording.
 */

interface Ctx {
  bp: Blueprint;
  page: PagePlan;
  claims: ClaimsGate;
  recipe: string;
  /** Body contextual links resolved by the model builder (href + anchor). */
  contextualLinks: Array<{ href: string; anchor: string }>;
}

const b = (component: string, recipe: string, props: Record<string, unknown>): Block => ({
  component,
  recipe,
  props,
});

/** Trust/commitment block: evidence-backed claims if permitted, else generic. */
function trustOrCommitment(ctx: Ctx): Block {
  const { bp, claims, recipe } = ctx;
  if (claims.hasAnyTrust()) {
    return b("trust", `${recipe}-evidence`, {
      heading: "Why homeowners choose us",
      // Only evidence-backed items would be assembled here (none in Phase 1).
      items: [],
      note: "evidence-backed",
    });
  }
  // No evidence → make only generatable, non-fabricated commitments.
  return b("trust", `${recipe}-commitment`, {
    heading: `Our approach in ${bp.business.city}`,
    items: [
      {
        title: "Free, no-pressure quotes",
        body: "Tell us what's going on and we'll assess whether leveling is the right fix.",
      },
      {
        title: "Local service area",
        body: `We work throughout ${bp.business.serviceAreaLabel}.`,
      },
      {
        title: "Clear scope before work starts",
        body: "You'll know what's being done and why before anything begins.",
      },
    ],
  });
}

function ctaBanner(ctx: Ctx, heading: string): Block {
  return b("ctaBanner", ctx.recipe, {
    heading,
    phoneToken: ctx.bp.conversion.phoneCtaToken,
    primaryCta: ctx.bp.conversion.primaryCta,
  });
}

function relatedLinksBlock(ctx: Ctx): Block | null {
  if (ctx.contextualLinks.length === 0) return null;
  return b("relatedLinks", ctx.recipe, {
    heading: "Related",
    links: ctx.contextualLinks,
  });
}

function homepage(ctx: Ctx): Block[] {
  const { bp, recipe } = ctx;
  const services = bp.services.filter((s) => s.kind !== "subservice");
  return [
    b("hero", `${recipe}-primary`, {
      heading: `${titleCase(bp.business.primaryService)} in ${bp.business.city}, ${bp.business.regionCode ?? bp.business.region}`,
      sub: `Sunken or uneven concrete? We lift and re-level slabs across ${bp.business.serviceAreaLabel}.`,
      phoneToken: bp.conversion.phoneCtaToken,
      primaryCta: bp.conversion.primaryCta,
      imageRequirementId: "image:hero",
    }),
    b("serviceGrid", recipe, {
      heading: "Services we offer",
      services: services.map((s) => ({ name: s.name, href: s.slug, blurb: `${s.name} for residential and commercial slabs.` })),
    }),
    b("process", recipe, {
      heading: "How concrete leveling works",
      steps: [
        { title: "Assess", body: "We inspect the slab and the soil conditions underneath it." },
        { title: "Inject", body: "Material is pumped beneath the slab through small ports to fill voids." },
        { title: "Lift", body: "The slab is raised back to level as the voids fill." },
        { title: "Finish", body: "Ports are patched and the area is cleaned up." },
      ],
    }),
    trustOrCommitment(ctx),
    b("serviceAreaList", recipe, {
      heading: "Areas we serve",
      areas: bp.geographies.map((g) => ({ city: g.city, href: g.slug })),
    }),
    b("leadForm", recipe, {
      heading: "Request a free quote",
      fields: bp.conversion.formFields,
      gatewayToken: bp.conversion.leadGatewayToken,
    }),
    ctaBanner(ctx, "Get your uneven concrete fixed"),
  ];
}

function servicePage(ctx: Ctx): Block[] {
  const { bp, page, recipe } = ctx;
  const childSlugs = bp.services.filter((s) => s.parentId === page.serviceRef);
  const blocks: Block[] = [
    b("hero", `${recipe}-service`, {
      heading: `${page.primaryEntity} in ${bp.business.city}`,
      sub: `Professional ${page.primaryEntity.toLowerCase()} for homes and businesses across ${bp.business.serviceAreaLabel}.`,
      phoneToken: bp.conversion.phoneCtaToken,
      primaryCta: bp.conversion.primaryCta,
    }),
    b("richText", recipe, {
      heading: `What is ${page.primaryEntity.toLowerCase()}?`,
      paragraphs: [
        `${page.primaryEntity} restores a sunken or uneven slab to its intended position without full replacement.`,
        `In ${bp.business.city}, expansive soils and freeze-thaw cycles are common reasons slabs settle unevenly over time.`,
      ],
    }),
    b("process", recipe, {
      heading: "What to expect",
      steps: [
        { title: "Inspection", body: "We identify why the slab moved before recommending a fix." },
        { title: "Treatment", body: `${page.primaryEntity} is performed with minimal disruption.` },
        { title: "Cleanup", body: "The work area is left tidy and usable." },
      ],
    }),
  ];
  if (childSlugs.length) {
    blocks.push(
      b("serviceGrid", `${recipe}-children`, {
        heading: "Related leveling services",
        services: childSlugs.map((s) => ({ name: s.name, href: s.slug, blurb: `${s.name} specifics.` })),
      }),
    );
  }
  blocks.push(trustOrCommitment(ctx));
  const related = relatedLinksBlock(ctx);
  if (related) blocks.push(related);
  blocks.push(
    b("leadForm", recipe, {
      heading: `Request a ${page.primaryEntity.toLowerCase()} quote`,
      fields: bp.conversion.formFields,
      gatewayToken: bp.conversion.leadGatewayToken,
    }),
    ctaBanner(ctx, `Ready to fix it? Talk to a ${bp.business.city} crew`),
  );
  return blocks;
}

function locationPage(ctx: Ctx): Block[] {
  const { bp, page, recipe } = ctx;
  const blocks: Block[] = [
    b("hero", `${recipe}-location`, {
      heading: `${titleCase(bp.business.primaryService)} in ${page.primaryEntity}`,
      sub: `Serving ${page.primaryEntity} and nearby neighborhoods with concrete leveling and slab repair.`,
      phoneToken: bp.conversion.phoneCtaToken,
      primaryCta: bp.conversion.primaryCta,
    }),
    b("richText", recipe, {
      heading: `Concrete leveling for ${page.primaryEntity}`,
      paragraphs: [
        `We provide ${bp.business.primaryService.toLowerCase()} throughout ${page.primaryEntity}.`,
        `Local soil movement and drainage patterns influence how and why slabs settle here.`,
      ],
    }),
    b("serviceGrid", `${recipe}-compact`, {
      heading: "Services available here",
      services: bp.services
        .filter((s) => s.kind !== "subservice")
        .map((s) => ({ name: s.name, href: s.slug, blurb: "" })),
    }),
    trustOrCommitment(ctx),
  ];
  const related = relatedLinksBlock(ctx);
  if (related) blocks.push(related);
  blocks.push(
    b("leadForm", recipe, {
      heading: `Get a quote in ${page.primaryEntity}`,
      fields: bp.conversion.formFields,
      gatewayToken: bp.conversion.leadGatewayToken,
    }),
    ctaBanner(ctx, `Serving ${page.primaryEntity} — get a free estimate`),
  );
  return blocks;
}

/**
 * Canonical FAQ item set. Exported so the FAQ page block and the FAQPage
 * JSON-LD are generated from the SAME source (they must stay in sync for the
 * structured data to be valid and non-deceptive).
 */
export function faqItemsFor(bp: Blueprint): Array<{ q: string; a: string }> {
  return [
    {
      q: "How long does concrete leveling take?",
      a: "Most residential jobs are completed in a few hours and the surface is usable soon after.",
    },
    {
      q: "Is leveling cheaper than replacing the concrete?",
      a: "It is typically less costly and less disruptive than tear-out and replacement when the slab is sound.",
    },
    {
      q: "Why did my concrete sink in the first place?",
      a: `Common causes include soil settlement, poor drainage, and freeze-thaw cycles seen around ${bp.business.city}.`,
    },
    {
      q: "How long does the repair last?",
      a: "When the underlying cause is addressed, a properly leveled slab can stay stable for years.",
    },
    {
      q: "Do you serve my area?",
      a: `We cover ${bp.business.serviceAreaLabel}. Contact us to confirm your address.`,
    },
  ];
}

function faqPage(ctx: Ctx): Block[] {
  const { bp, recipe } = ctx;
  const faqs = faqItemsFor(bp);
  return [
    b("pageHeader", recipe, { heading: `${titleCase(bp.business.primaryService)} — Frequently Asked Questions` }),
    b("faq", recipe, { heading: "Common questions", items: faqs }),
    ctaBanner(ctx, "Still have questions? Ask us directly"),
  ];
}

function aboutPage(ctx: Ctx): Block[] {
  const { bp, recipe } = ctx;
  return [
    b("pageHeader", recipe, { heading: `About ${bp.brand.siteName}` }),
    b("richText", recipe, {
      paragraphs: [
        `${bp.brand.siteName} connects ${bp.business.city} property owners with concrete leveling and slab repair services.`,
        `We focus on ${bp.business.serviceAreaLabel} and match each project to an appropriate leveling method.`,
      ],
    }),
    trustOrCommitment(ctx),
    ctaBanner(ctx, "Tell us about your project"),
  ];
}

function contactPage(ctx: Ctx): Block[] {
  const { bp, recipe } = ctx;
  return [
    b("pageHeader", recipe, { heading: "Contact us for a free quote" }),
    b("contactInfo", recipe, {
      phoneToken: bp.conversion.phoneCtaToken,
      serviceArea: bp.business.serviceAreaLabel,
    }),
    b("leadForm", `${recipe}-full`, {
      heading: "Request a free estimate",
      fields: bp.conversion.formFields,
      gatewayToken: bp.conversion.leadGatewayToken,
    }),
  ];
}

function guidePage(ctx: Ctx): Block[] {
  const { bp, page, recipe } = ctx;
  const blocks: Block[] = [
    b("pageHeader", recipe, { heading: page.primaryEntity }),
    b("guideBody", recipe, {
      paragraphs: [
        `This guide explains ${page.primaryEntity.toLowerCase()} for property owners in ${bp.business.city}.`,
        `Understanding the cause helps you choose the right repair and avoid repeat problems.`,
        `Local factors — soil type, drainage, and seasonal freeze-thaw — all play a role.`,
      ],
    }),
  ];
  const related = relatedLinksBlock(ctx);
  if (related) blocks.push(related);
  blocks.push(ctaBanner(ctx, `Have a slab problem in ${bp.business.city}?`));
  return blocks;
}

/** Dispatch to the generator for the page's type. */
export function generateBlocks(ctx: Ctx): Block[] {
  switch (ctx.page.type) {
    case "homepage":
      return homepage(ctx);
    case "service":
    case "subservice":
      return servicePage(ctx);
    case "location":
      return locationPage(ctx);
    case "faq":
      return faqPage(ctx);
    case "about":
      return aboutPage(ctx);
    case "contact":
      return contactPage(ctx);
    case "guide":
      return guidePage(ctx);
    default:
      return [];
  }
}

export type { Ctx as ContentContext };

import type { Blueprint, PagePlan } from "../types/blueprint.js";
import type { Block } from "../types/site-model.js";
import type { ClaimsGate } from "./claims.js";
import type { NicheProfile } from "../niche/types.js";
import { fill } from "../niche/registry.js";
import { titleCase } from "../util/text.js";

/**
 * Deterministic content generation. Produces the ordered body blocks for a
 * page.
 *
 * Niche-varying copy (value props, process steps, FAQs, context sentences)
 * comes from the resolved NicheProfile — NOT hardcoded here — so the same code
 * generates a concrete-leveling site, a parking-lot-striping site, or any other
 * niche without a code change. All copy is generic/service/educational; it
 * never asserts a business-specific trust claim. The ClaimsGate still decides
 * whether any evidence-backed trust block may render.
 */

interface Ctx {
  bp: Blueprint;
  page: PagePlan;
  claims: ClaimsGate;
  profile: NicheProfile;
  recipe: string;
  /** Body contextual links resolved by the model builder (in-body "Related"). */
  contextualLinks: Array<{ href: string; anchor: string }>;
}

const b = (component: string, recipe: string, props: Record<string, unknown>): Block => ({
  component,
  recipe,
  props,
});

/** Interpolation vars available to profile templates for this page. */
function vars(bp: Blueprint, extra: Record<string, string> = {}): Record<string, string> {
  return {
    niche: bp.business.niche,
    nicheLower: bp.business.niche.toLowerCase(),
    service: bp.business.primaryService,
    primaryService: bp.business.primaryService,
    city: bp.business.city,
    region: bp.business.region,
    area: bp.business.serviceAreaLabel,
    ...extra,
  };
}

/** Trust/commitment block: evidence-backed claims if permitted, else generic. */
function trustOrCommitment(ctx: Ctx): Block {
  const { bp, claims, recipe } = ctx;
  if (claims.hasAnyTrust()) {
    return b("trust", `${recipe}-evidence`, {
      heading: "Why customers choose us",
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
        body: "Tell us about the job and we'll recommend the right approach.",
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
  return b("relatedLinks", ctx.recipe, { heading: "Related", links: ctx.contextualLinks });
}

function homepage(ctx: Ctx): Block[] {
  const { bp, profile, recipe } = ctx;
  const services = bp.services.filter((s) => s.kind !== "subservice");
  return [
    b("hero", `${recipe}-primary`, {
      heading: `${titleCase(bp.business.primaryService)} in ${bp.business.city}, ${bp.business.regionCode ?? bp.business.region}`,
      sub: fill(profile.heroValueProp, vars(bp)),
      phoneToken: bp.conversion.phoneCtaToken,
      primaryCta: bp.conversion.primaryCta,
      imageRequirementId: "image:hero",
    }),
    b("serviceGrid", recipe, {
      heading: "Services we offer",
      services: services.map((s) => ({
        name: s.name,
        href: s.slug,
        blurb: fill(profile.serviceBlurb, vars(bp, { service: s.name })),
      })),
    }),
    b("process", recipe, {
      heading: `How ${bp.business.primaryService.toLowerCase()} works`,
      steps: profile.process,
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
    ctaBanner(ctx, profile.ctaHeadline),
  ];
}

function servicePage(ctx: Ctx): Block[] {
  const { bp, page, profile, recipe } = ctx;
  const childSlugs = bp.services.filter((s) => s.parentId === page.serviceRef);
  const v = vars(bp, { service: page.primaryEntity });
  const blocks: Block[] = [
    b("hero", `${recipe}-service`, {
      heading: `${page.primaryEntity} in ${bp.business.city}`,
      sub: `Professional ${page.primaryEntity.toLowerCase()} for properties across ${bp.business.serviceAreaLabel}.`,
      phoneToken: bp.conversion.phoneCtaToken,
      primaryCta: bp.conversion.primaryCta,
    }),
    b("richText", recipe, {
      heading: `What is ${page.primaryEntity.toLowerCase()}?`,
      paragraphs: [fill(profile.problemContext, v), fill(profile.localContext, v)],
    }),
    b("process", recipe, { heading: "What to expect", steps: profile.process }),
  ];
  if (childSlugs.length) {
    blocks.push(
      b("serviceGrid", `${recipe}-children`, {
        heading: `Related ${bp.business.primaryService.toLowerCase()} services`,
        services: childSlugs.map((s) => ({
          name: s.name,
          href: s.slug,
          blurb: fill(profile.serviceBlurb, vars(bp, { service: s.name })),
        })),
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
    ctaBanner(ctx, `Ready to get started? Talk to a ${bp.business.city} crew`),
  );
  return blocks;
}

function locationPage(ctx: Ctx): Block[] {
  const { bp, page, profile, recipe } = ctx;
  const v = vars(bp, { city: page.primaryEntity });
  const blocks: Block[] = [
    b("hero", `${recipe}-location`, {
      heading: `${titleCase(bp.business.primaryService)} in ${page.primaryEntity}`,
      sub: `Serving ${page.primaryEntity} and nearby areas with ${bp.business.niche.toLowerCase()}.`,
      phoneToken: bp.conversion.phoneCtaToken,
      primaryCta: bp.conversion.primaryCta,
    }),
    b("richText", recipe, {
      heading: `${titleCase(bp.business.primaryService)} for ${page.primaryEntity}`,
      paragraphs: [
        `We provide ${bp.business.primaryService.toLowerCase()} throughout ${page.primaryEntity}.`,
        fill(profile.localContext, v),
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
 * Canonical FAQ item set for this niche (from the profile, interpolated).
 * Exported so the FAQ page block and the FAQPage JSON-LD are generated from the
 * SAME source (they must stay in sync for valid, non-deceptive structured data).
 */
export function faqItemsFor(bp: Blueprint, profile: NicheProfile): Array<{ q: string; a: string }> {
  const v = vars(bp);
  return profile.faqs.map((f) => ({ q: fill(f.q, v), a: fill(f.a, v) }));
}

function faqPage(ctx: Ctx): Block[] {
  const { bp, profile, recipe } = ctx;
  return [
    b("pageHeader", recipe, {
      heading: `${titleCase(bp.business.primaryService)} — Frequently Asked Questions`,
    }),
    b("faq", recipe, { heading: "Common questions", items: faqItemsFor(bp, profile) }),
    ctaBanner(ctx, "Still have questions? Ask us directly"),
  ];
}

function aboutPage(ctx: Ctx): Block[] {
  const { bp, recipe } = ctx;
  return [
    b("pageHeader", recipe, { heading: `About ${bp.brand.siteName}` }),
    b("richText", recipe, {
      paragraphs: [
        `${bp.brand.siteName} connects ${bp.business.city} property owners and businesses with ${bp.business.niche.toLowerCase()} services.`,
        `We focus on ${bp.business.serviceAreaLabel} and match each project to the right approach.`,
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
        `Understanding the details helps you choose the right ${bp.business.niche.toLowerCase()} approach and avoid repeat problems.`,
        `Local conditions in ${bp.business.city}, ${bp.business.region} all play a role.`,
      ],
    }),
  ];
  const related = relatedLinksBlock(ctx);
  if (related) blocks.push(related);
  blocks.push(ctaBanner(ctx, `Have a ${bp.business.niche.toLowerCase()} project in ${bp.business.city}?`));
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

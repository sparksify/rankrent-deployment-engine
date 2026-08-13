import type { Blueprint, PagePlan } from "../types/blueprint.js";
import type { Block } from "../types/site-model.js";
import type { ClaimsGate } from "./claims.js";
import type { NicheProfile } from "../niche/types.js";
import type { Playbook, PageLayout, SectionSlot } from "../playbook/types.js";
import { fill } from "../niche/registry.js";
import { titleCase } from "../util/text.js";

/**
 * Deterministic content generation, composed by a PLAYBOOK.
 *
 * Page structure (which sections appear, in what order, with which variant)
 * comes from the resolved Playbook — not hardcoded here. Niche-varying COPY
 * comes from the NicheProfile. This file owns only reusable SECTION BUILDERS;
 * it contains no niche- or site-specific branches. The same builders compose a
 * conversion site, an authority site, or a compact site purely from data.
 *
 * All copy is generic/service/educational; it never asserts a business-specific
 * trust claim. The ClaimsGate still decides whether any evidence-backed trust
 * block may render.
 */

interface Ctx {
  bp: Blueprint;
  page: PagePlan;
  claims: ClaimsGate;
  profile: NicheProfile;
  playbook: Playbook;
  /** Base component recipe family (e.g. "recipe-a"). */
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

// ------------------------------------------------------------------ sections

type SectionBuilder = (ctx: Ctx, slot: SectionSlot) => Block | Block[] | null;

function heroSection(ctx: Ctx, slot: SectionSlot): Block {
  const { bp, page, profile } = ctx;
  const recipe = slot.recipe ?? "primary";
  const conv = { phoneToken: bp.conversion.phoneCtaToken, primaryCta: bp.conversion.primaryCta };
  const chips = profile.heroChips;
  switch (page.type) {
    case "homepage":
      return b("hero", recipe, {
        heading: profile.heroHeadline
          ? fill(profile.heroHeadline, vars(bp))
          : `${titleCase(bp.business.primaryService)} in ${bp.business.city}, ${bp.business.regionCode ?? bp.business.region}`,
        accentWord: profile.heroHeadlineAccent ? fill(profile.heroHeadlineAccent, vars(bp)) : undefined,
        sub: fill(profile.heroValueProp, vars(bp)),
        chips,
        imageRequirementId: "image:hero",
        ...conv,
      });
    case "service":
    case "subservice":
      return b("hero", recipe === "primary" ? "service" : recipe, {
        heading: `${page.primaryEntity} in ${bp.business.city}`,
        sub: `Professional ${page.primaryEntity.toLowerCase()} for properties across ${bp.business.serviceAreaLabel}.`,
        chips,
        ...conv,
      });
    case "location":
      return b("hero", recipe === "primary" ? "location" : recipe, {
        heading: `${titleCase(bp.business.primaryService)} in ${page.primaryEntity}`,
        sub: `Serving ${page.primaryEntity} and nearby areas with ${bp.business.niche.toLowerCase()}.`,
        chips,
        ...conv,
      });
    // Utility page types get a page header instead of a full hero.
    case "faq":
      return b("pageHeader", recipe, {
        heading: `${titleCase(bp.business.primaryService)} — Frequently Asked Questions`,
      });
    case "about":
      return b("pageHeader", recipe, { heading: `About ${bp.brand.siteName}` });
    case "contact":
      return b("pageHeader", recipe, { heading: "Contact us for a free quote" });
    case "guide":
      return b("pageHeader", recipe, { heading: page.primaryEntity });
    default:
      return b("pageHeader", recipe, { heading: page.workingTitle });
  }
}

function introSection(ctx: Ctx, slot: SectionSlot): Block | null {
  const { bp, page, profile, recipe } = ctx;
  const r = slot.recipe ?? recipe;
  switch (page.type) {
    case "service":
    case "subservice": {
      const v = vars(bp, { service: page.primaryEntity });
      return b("richText", r, {
        heading: `What is ${page.primaryEntity.toLowerCase()}?`,
        paragraphs: [fill(profile.problemContext, v), fill(profile.localContext, v)],
      });
    }
    case "location": {
      const v = vars(bp, { city: page.primaryEntity });
      return b("richText", r, {
        heading: `${titleCase(bp.business.primaryService)} for ${page.primaryEntity}`,
        paragraphs: [
          `We provide ${bp.business.primaryService.toLowerCase()} throughout ${page.primaryEntity}.`,
          fill(profile.localContext, v),
        ],
      });
    }
    case "about":
      return b("richText", r, {
        paragraphs: [
          `${bp.brand.siteName} connects ${bp.business.city} property owners and businesses with ${bp.business.niche.toLowerCase()} services.`,
          `We focus on ${bp.business.serviceAreaLabel} and match each project to the right approach.`,
        ],
      });
    case "guide":
      return b("guideBody", r, {
        paragraphs: [
          `This guide explains ${page.primaryEntity.toLowerCase()} for property owners in ${bp.business.city}.`,
          `Understanding the details helps you choose the right ${bp.business.niche.toLowerCase()} approach and avoid repeat problems.`,
          `Local conditions in ${bp.business.city}, ${bp.business.region} all play a role.`,
        ],
      });
    default:
      return null;
  }
}

/** Optional data-driven icon hint (profile.serviceIconHints keyword → icon key). */
function iconHint(profile: NicheProfile, serviceName: string): string | undefined {
  const hints = profile.serviceIconHints;
  if (!hints) return undefined;
  const n = serviceName.toLowerCase();
  for (const [keyword, iconKey] of Object.entries(hints)) if (n.includes(keyword.toLowerCase())) return iconKey;
  return undefined;
}

function servicesSection(ctx: Ctx, slot: SectionSlot): Block | null {
  const { bp, page, profile } = ctx;
  const nonSub = bp.services.filter((s) => s.kind !== "subservice");
  const withBlurb = (name: string) => fill(profile.serviceBlurb, vars(bp, { service: name }));
  const item = (s: { id: string; name: string; slug: string }, blurb: string) => ({
    id: s.id,
    name: s.name,
    href: s.slug,
    blurb,
    icon: iconHint(profile, s.name),
  });
  switch (page.type) {
    case "homepage":
      return b("serviceGrid", slot.recipe ?? "grid", {
        heading: "Services we offer",
        services: nonSub.map((s) => item(s, withBlurb(s.name))),
      });
    case "location":
      return b("serviceGrid", slot.recipe ?? "compact", {
        heading: "Services available here",
        services: nonSub.map((s) => item(s, "")),
      });
    case "service":
    case "subservice": {
      const children = bp.services.filter((s) => s.parentId === page.serviceRef);
      if (!children.length) return null;
      return b("serviceGrid", slot.recipe ?? "children", {
        heading: `Related ${bp.business.primaryService.toLowerCase()} services`,
        services: children.map((s) => item(s, withBlurb(s.name))),
      });
    }
    default:
      return null;
  }
}

function problemSection(ctx: Ctx, slot: SectionSlot): Block | null {
  const { bp, profile } = ctx;
  const points = profile.problemPoints;
  if (!points || points.length === 0) return null;
  const v = vars(bp);
  return b("problem", slot.recipe ?? "split", {
    heading: fill(profile.problemHeading ?? "Why it matters", v),
    intro: fill(profile.problemIntro ?? "", v),
    points: points.map((p) => ({ title: fill(p.title, v), body: fill(p.body, v) })),
    methodLabel: fill(profile.methodLabel ?? "Our method", v),
    methodNote: fill(profile.methodNote ?? "Minimal disruption", v),
  });
}

function processSection(ctx: Ctx, slot: SectionSlot): Block | null {
  const { bp, page, profile } = ctx;
  const r = slot.recipe ?? "row";
  if (page.type === "homepage")
    return b("process", r, { heading: `How ${bp.business.primaryService.toLowerCase()} works`, steps: profile.process });
  if (page.type === "service" || page.type === "subservice")
    return b("process", r, { heading: "What to expect", steps: profile.process });
  return null;
}

/** Hero-adjacent reassurance strip (title + sub-line). Truthful, non-claim. */
function reassuranceSection(ctx: Ctx, slot: SectionSlot): Block | null {
  const { bp, profile } = ctx;
  const items = profile.reassurance ?? profile.commitments?.slice(0, 4).map((c) => ({ title: c.title, sub: c.body }));
  if (!items || items.length === 0) return null;
  const v = vars(bp);
  return b("reassurance", slot.recipe ?? "strip", {
    items: items.map((i) => ({ title: fill(i.title, v), sub: fill(i.sub, v) })),
  });
}

function trustSection(ctx: Ctx, slot: SectionSlot): Block {  const { bp, claims, profile } = ctx;
  const r = slot.recipe ?? "cards";
  if (claims.hasAnyTrust()) {
    // Evidence-backed items would be assembled here (none in Phase 1).
    return b("trust", `${r}-evidence`, { heading: "Why customers choose us", items: [], note: "evidence-backed" });
  }
  const items = profile.commitments.map((c) => ({
    title: fill(c.title, vars(bp)),
    body: fill(c.body, vars(bp)),
  }));
  return b("trust", r, { heading: `Our approach in ${bp.business.city}`, items });
}

function serviceAreasSection(ctx: Ctx, slot: SectionSlot): Block | null {
  const { bp, page } = ctx;
  if (page.type !== "homepage") return null;
  return b("serviceAreaList", slot.recipe ?? "grid", {
    heading: "Areas we serve",
    areas: bp.geographies.map((g) => ({ city: g.city, href: g.slug })),
  });
}

function leadFormSection(ctx: Ctx, slot: SectionSlot): Block {
  const { bp, page } = ctx;
  const r = slot.recipe ?? "inline";
  let heading = "Request a free quote";
  if (page.type === "service" || page.type === "subservice") heading = `Request a ${page.primaryEntity.toLowerCase()} quote`;
  else if (page.type === "location") heading = `Get a quote in ${page.primaryEntity}`;
  else if (page.type === "contact") heading = "Request a free estimate";
  return b("leadForm", r, {
    heading,
    fields: bp.conversion.formFields,
    gatewayToken: bp.conversion.leadGatewayToken,
  });
}

function ctaSection(ctx: Ctx, slot: SectionSlot): Block {
  const { bp, page, profile } = ctx;
  const r = slot.recipe ?? "band";
  let heading = profile.ctaHeadline;
  if (page.type === "service" || page.type === "subservice") heading = `Ready to get started? Talk to a ${bp.business.city} crew`;
  else if (page.type === "location") heading = `Serving ${page.primaryEntity} — get a free estimate`;
  else if (page.type === "guide") heading = `Have a ${bp.business.niche.toLowerCase()} project in ${bp.business.city}?`;
  else if (page.type === "faq") heading = "Still have questions? Ask us directly";
  else if (page.type === "about") heading = "Tell us about your project";
  return b("ctaBanner", r, { heading, phoneToken: bp.conversion.phoneCtaToken, primaryCta: bp.conversion.primaryCta });
}

function faqInlineSection(ctx: Ctx, slot: SectionSlot): Block {
  const { bp, profile } = ctx;
  return b("faq", slot.recipe ?? "inline", { heading: "Common questions", items: faqItemsFor(bp, profile) });
}

function guidesSection(ctx: Ctx, slot: SectionSlot): Block | null {
  const { bp } = ctx;
  const guides = bp.pages.filter((p) => p.type === "guide");
  if (!guides.length) return null;
  return b("relatedLinks", slot.recipe ?? "guides", {
    heading: "Guides & resources",
    links: guides.map((p) => ({ href: p.slug, anchor: p.primaryEntity })),
  });
}

function relatedLinksSection(ctx: Ctx, slot: SectionSlot): Block | null {
  if (ctx.contextualLinks.length === 0) return null;
  return b("relatedLinks", slot.recipe ?? "related", { heading: "Related", links: ctx.contextualLinks });
}

function contactInfoSection(ctx: Ctx, slot: SectionSlot): Block {
  const { bp } = ctx;
  return b("contactInfo", slot.recipe ?? ctx.recipe, {
    phoneToken: bp.conversion.phoneCtaToken,
    serviceArea: bp.business.serviceAreaLabel,
  });
}

const SECTIONS: Record<string, SectionBuilder> = {
  hero: heroSection,
  reassurance: reassuranceSection,
  intro: introSection,
  services: servicesSection,
  problem: problemSection,
  process: processSection,
  trust: trustSection,
  serviceAreas: serviceAreasSection,
  leadForm: leadFormSection,
  cta: ctaSection,
  faqInline: faqInlineSection,
  guides: guidesSection,
  relatedLinks: relatedLinksSection,
  contactInfo: contactInfoSection,
};

// ------------------------------------------------------------- layout lookup

/**
 * Built-in layouts for the utility page types. These are stable across
 * playbooks (they are not the SEO-variable pages), keeping playbook JSON focused
 * on homepage/service/location.
 */
const BUILTIN_LAYOUTS: Record<string, PageLayout> = {
  faq: { sections: [{ section: "hero" }, { section: "faqInline", recipe: "full" }, { section: "cta" }] },
  about: { sections: [{ section: "hero" }, { section: "intro" }, { section: "trust", recipe: "cards" }, { section: "cta" }] },
  contact: { sections: [{ section: "hero" }, { section: "contactInfo" }, { section: "leadForm", recipe: "full" }] },
  guide: { sections: [{ section: "hero" }, { section: "intro" }, { section: "relatedLinks" }, { section: "cta" }] },
};

function resolveLayout(playbook: Playbook, page: PagePlan): PageLayout {
  // Subservices follow the playbook's (variable) service layout.
  if (page.type === "subservice") return playbook.layouts["service"] ?? BUILTIN_LAYOUTS["service"] ?? { sections: [{ section: "hero" }] };
  return playbook.layouts[page.type] ?? BUILTIN_LAYOUTS[page.type] ?? { sections: [{ section: "hero" }] };
}

/**
 * Canonical FAQ item set for this niche (from the profile, interpolated).
 * Exported so the FAQ block and the FAQPage JSON-LD come from the SAME source.
 */
export function faqItemsFor(bp: Blueprint, profile: NicheProfile): Array<{ q: string; a: string }> {
  const v = vars(bp);
  return profile.faqs.map((f) => ({ q: fill(f.q, v), a: fill(f.a, v) }));
}

/** Compose a page's blocks by running the playbook's section list for its type. */
export function generateBlocks(ctx: Ctx): Block[] {
  const layout = resolveLayout(ctx.playbook, ctx.page);
  const blocks: Block[] = [];
  for (const slot of layout.sections) {
    const builder = SECTIONS[slot.section];
    if (!builder) continue;
    const out = builder(ctx, slot);
    if (!out) continue;
    if (Array.isArray(out)) blocks.push(...out);
    else blocks.push(out);
  }
  return blocks;
}

export type { Ctx as ContentContext };

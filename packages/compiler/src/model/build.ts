import type { ApprovedAsset } from "../contract/types.js";
import type { Blueprint, LinkEdge, PagePlan } from "../types/blueprint.js";
import type { Breadcrumb, RenderedPage, ResolvedLink, SiteModel } from "../types/site-model.js";
import { SITE_MODEL_VERSION } from "../version.js";
import { ClaimsGate, loadEvidenceStore } from "./claims.js";
import { faqItemsFor, generateBlocks } from "./content.js";
import { buildJsonLd } from "./schema.js";
import { buildSeo, canonicalUrl } from "./seo.js";
import { resolveNicheProfile } from "../niche/registry.js";
import { loadPlaybook } from "../playbook/registry.js";
import { resolveDesignSystem, resolveMedia } from "../design/registry.js";
import { titleCase } from "../util/text.js";

export interface BuildModelOptions {
  /** Absolute site origin for canonicals/OG/sitemap, e.g. https://example.com */
  origin?: string;
  /**
   * Deploy safety mode. "preview" (default) makes conversion placeholders
   * visibly inert so a preview visitor cannot believe they submitted a real
   * request; "production" is reserved for a future credentialed release path.
   */
  deployMode?: "preview" | "production";
}

/** Resolve a page id to its slug for link href construction. */
function slugOf(pages: PagePlan[], id: string): string | null {
  return pages.find((p) => p.id === id)?.slug ?? null;
}

/** Derive breadcrumbs from slug depth. */
function breadcrumbsFor(bp: Blueprint, page: PagePlan): Breadcrumb[] {
  const crumbs: Breadcrumb[] = [{ label: "Home", href: "/" }];
  if (page.slug === "/") return crumbs;
  const segments = page.slug.split("/").filter(Boolean);
  let acc = "";
  for (let i = 0; i < segments.length; i++) {
    acc += `/${segments[i]}`;
    const match = bp.pages.find((p) => p.slug === acc);
    const label = match ? match.primaryEntity : titleCase(segments[i]!.replace(/-/g, " "));
    // Intermediate section paths (e.g. /services) may have no page of their
    // own; render them as non-linking crumbs (empty href) rather than dead links.
    crumbs.push({ label, href: match ? acc : "" });
  }
  return crumbs;
}

/**
 * Compile a validated ApprovedAsset + its Blueprint into a render-ready
 * SiteModel. This is the last stage before Astro renders static output.
 */
export function buildSiteModel(
  asset: ApprovedAsset,
  bp: Blueprint,
  opts: BuildModelOptions = {},
): SiteModel {
  const origin = (opts.origin ?? `https://${bp.brand.domain}`).replace(/\/+$/, "");
  const claims = new ClaimsGate(loadEvidenceStore(asset));
  // Resolve the niche profile (data-driven copy/art). Falls back to a credible
  // generic default for any niche without a specific profile.
  const profile = resolveNicheProfile(bp.business.niche);
  // Research-supplied content (contract) overrides niche-profile defaults.
  const content = asset.content;
  if (content) {
    if (content.heroHeadline !== undefined) profile.heroHeadline = content.heroHeadline;
    if (content.heroHeadlineAccent !== undefined) profile.heroHeadlineAccent = content.heroHeadlineAccent;
    if (content.heroValueProp !== undefined) profile.heroValueProp = content.heroValueProp;
    if (content.heroChips) profile.heroChips = content.heroChips;
    if (content.reassurance) profile.reassurance = content.reassurance;
    if (content.process) profile.process = content.process;
    if (content.faqs) profile.faqs = content.faqs;
    if (content.commitments) profile.commitments = content.commitments;
    if (content.problemHeading !== undefined) profile.problemHeading = content.problemHeading;
    if (content.problemIntro !== undefined) profile.problemIntro = content.problemIntro;
    if (content.problemPoints) profile.problemPoints = content.problemPoints;
  }
  const siteName = content?.brandName ?? bp.brand.siteName;
  // Load the structural playbook the Blueprint deterministically selected.
  const playbook = loadPlaybook(bp.playbookId);
  // Visual design layer: intentional art direction + typed media (not hashed).
  const design = resolveDesignSystem(bp.business.niche);
  const media = resolveMedia(asset.identity.assetId);

  const toLink = (edge: LinkEdge): ResolvedLink | null => {
    const href = slugOf(bp.pages, edge.to);
    if (!href) return null;
    return { href, targetPageId: edge.to, anchor: edge.anchorHint, rel: edge.rel };
  };

  const nav = bp.linkGraph
    .filter((e) => e.rel === "primary-nav")
    .map(toLink)
    .filter((x): x is ResolvedLink => x !== null);

  const footerLinks = bp.linkGraph
    .filter((e) => e.rel === "footer")
    .map(toLink)
    .filter((x): x is ResolvedLink => x !== null);

  const pages: RenderedPage[] = bp.pages.map((page) => {
    // Contextual links originating from this page (for in-body "Related" block).
    const contextualLinks = bp.linkGraph
      .filter((e) => e.from === page.id && (e.rel === "contextual" || e.rel === "related"))
      .map(toLink)
      .filter((x): x is ResolvedLink => x !== null)
      // avoid linking a page to itself and de-dupe hrefs
      .filter((l, i, arr) => arr.findIndex((o) => o.href === l.href) === i)
      .slice(0, 6)
      .map((l) => ({ href: l.href, anchor: l.anchor }));

    const breadcrumbs = breadcrumbsFor(bp, page);
    const blocks = generateBlocks({ bp, page, claims, profile, playbook, recipe: bp.generator.recipe, contextualLinks });
    const seo = buildSeo(bp, page, origin, profile);
    const faqItems = page.type === "faq" ? faqItemsFor(bp, profile) : null;
    const jsonLd = buildJsonLd(bp, page, origin, breadcrumbs, claims, faqItems);

    return {
      id: page.id,
      type: page.type,
      slug: page.slug,
      name: page.primaryEntity,
      seo,
      breadcrumbs,
      blocks,
      jsonLd,
      indexable: page.indexable,
    };
  });

  const sitemap = pages
    .filter((p) => p.indexable)
    .map((p) => ({
      loc: canonicalUrl(origin, p.slug),
      changefreq: p.type === "guide" || p.type === "faq" ? "monthly" : "weekly",
      priority: p.type === "homepage" ? 1.0 : p.type === "service" ? 0.8 : 0.6,
    }));

  return {
    siteModelVersion: SITE_MODEL_VERSION,
    generator: bp.generator,
    assetId: bp.assetId,
    design,
    media,
    site: {
      name: siteName,
      tagline: bp.brand.tagline,
      domain: bp.brand.domain,
      origin,
      phoneToken: bp.conversion.phoneCtaToken,
      leadGatewayToken: bp.conversion.leadGatewayToken,
      serviceAreaLabel: bp.business.serviceAreaLabel,
      heroMotif: profile.heroMotif,
      logoLight: media.slots.logoLight?.src,
      logoDark: media.slots.logoDark?.src,
      // Conversion microcopy (configurable so it can't silently become a claim).
      callCtaLabel: profile.callCtaLabel,
      quoteCtaLabel: profile.quoteCtaLabel,
      // Structural presentation from the playbook.
      playbookId: bp.playbookId,
      playbookVersion: bp.playbookVersion,
      footerStyle: playbook.footerStyle,
      deployMode: opts.deployMode ?? "preview",
      locale: "en-US",
    },
    nav,
    footerLinks,
    pages,
    sitemap,
    provenance: {
      assetId: bp.provenance.assetId,
      researchRunId: bp.provenance.researchRunId,
      scoringRunId: bp.provenance.scoringRunId ?? null,
      evidenceBundleId: bp.provenance.evidenceBundleId ?? null,
      approvedAt: bp.provenance.approvedAt,
      hasTrustEvidence: claims.hasAnyTrust(),
    },
  };
}

/**
 * Site Model types.
 *
 * The Site Model is the render-ready compilation output: fully resolved pages
 * with SEO metadata, ordered component blocks (with props), breadcrumbs,
 * resolved internal links, and JSON-LD schema objects. The Astro app consumes
 * this file and renders the static site from it — it contains no business
 * logic, only data.
 *
 * Everything in here is DERIVED from the Blueprint. Nothing new is invented at
 * this stage that could not be traced back to the Blueprint or the contract.
 */

import type { GeneratorStamp, PageType } from "./blueprint.js";
import type { DesignSystem, MediaManifest } from "../design/types.js";

/** A resolved internal link (absolute path + validated target page id). */
export interface ResolvedLink {
  href: string;
  targetPageId: string;
  anchor: string;
  rel: string;
}

/** A component block instance: which component, which recipe/variant, its props. */
export interface Block {
  /** Component key mapped to an Astro component by the site app. */
  component: string;
  /** Named recipe/variant so sites don't share identical DOM. */
  recipe: string;
  props: Record<string, unknown>;
}

export interface SeoMeta {
  title: string;
  description: string;
  canonical: string;
  robots: string;
  openGraph: {
    title: string;
    description: string;
    type: string;
    url: string;
    siteName: string;
  };
}

export interface Breadcrumb {
  label: string;
  href: string;
}

export interface RenderedPage {
  id: string;
  type: PageType;
  slug: string;
  /** Human-readable name (service name, city, or topic) for nav/breadcrumbs. */
  name: string;
  seo: SeoMeta;
  breadcrumbs: Breadcrumb[];
  blocks: Block[];
  /** JSON-LD objects to emit in a <script type="application/ld+json"> per page. */
  jsonLd: Record<string, unknown>[];
  indexable: boolean;
}

export interface SiteModel {
  siteModelVersion: string;
  generator: GeneratorStamp;
  assetId: string;
  /** Visual design layer (intentional art direction). */
  design: DesignSystem;
  /** Typed media manifest (provenance-tagged images). */
  media: MediaManifest;
  site: {
    name: string;
    tagline: string;
    domain: string;
    /** Fully-qualified site origin used for canonicals/OG/sitemap. */
    origin: string;
    /** Deploy-config placeholder tokens surfaced to the renderer. */
    phoneToken: string;
    leadGatewayToken: string;
    serviceAreaLabel: string;
    /** Hero art motif id (from the niche profile) consumed by the renderer. */
    heroMotif: string;
    /** Brand lockup logo (light + dark) — committed, optional. */
    logoLight?: string;
    logoDark?: string;
    /** Configurable conversion microcopy. */
    callCtaLabel: string;
    quoteCtaLabel: string;
    /** Structural playbook applied to this site. */
    playbookId: string;
    playbookVersion: string;
    /** Footer/internal-link presentation variant. */
    footerStyle: string;
    /** Deploy safety mode: preview (inert conversion) or production. */
    deployMode: "preview" | "production";
    locale: string;
  };
  /** Global navigation derived from the link graph (primary-nav edges). */
  nav: ResolvedLink[];
  footerLinks: ResolvedLink[];
  pages: RenderedPage[];
  /** Sitemap entries (indexable pages only). */
  sitemap: Array<{ loc: string; changefreq: string; priority: number }>;
  /** Echo of upstream provenance ids for auditability of the built asset. */
  provenance: Record<string, unknown>;
}

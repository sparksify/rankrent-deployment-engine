/**
 * Loads the compiled site model. This is the ONLY data source for the site —
 * the Astro app has no other business logic. Types are a light local mirror of
 * @rrde/compiler's SiteModel (kept intentionally loose on block props, which
 * are validated upstream by the compiler + QA).
 */
import raw from "../data/site-model.json";

export interface Block {
  component: string;
  recipe: string;
  props: Record<string, any>;
}

export interface ResolvedLink {
  href: string;
  targetPageId: string;
  anchor: string;
  rel: string;
}

export interface Breadcrumb {
  label: string;
  href: string;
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

export interface RenderedPage {
  id: string;
  type: string;
  slug: string;
  name: string;
  seo: SeoMeta;
  breadcrumbs: Breadcrumb[];
  blocks: Block[];
  jsonLd: Record<string, any>[];
  indexable: boolean;
}

export interface DesignSystem {
  id: string;
  archetype: string;
  label: string;
  palette: Record<string, string>;
  typography: { display: string; body: string };
  radius: { card: string; button: string; pill: string };
  container: string;
}
export interface MediaSlot {
  src: string;
  alt: string;
  provenance: string;
  kind: string;
  focal?: string;
  depictsRealWork?: boolean;
}
export interface MediaManifest {
  assetId: string;
  slots: {
    hero?: MediaSlot;
    method?: MediaSlot;
    area?: MediaSlot;
    services?: Record<string, MediaSlot>;
  };
}

export interface SiteModel {
  siteModelVersion: string;
  assetId: string;
  design: DesignSystem;
  media: MediaManifest;
  site: {
    name: string;
    tagline: string;
    domain: string;
    origin: string;
    phoneToken: string;
    leadGatewayToken: string;
    serviceAreaLabel: string;
    heroMotif: string;
    logoLight?: string;
    logoDark?: string;
    callCtaLabel: string;
    quoteCtaLabel: string;
    playbookId: string;
    playbookVersion: string;
    footerStyle: string;
    deployMode: "preview" | "production";
    locale: string;
  };
  nav: ResolvedLink[];
  footerLinks: ResolvedLink[];
  pages: RenderedPage[];
}

export const model = raw as unknown as SiteModel;

/** Normalize a model slug ("/", "/services/x") to an Astro route param. */
export function slugToParam(slug: string): string | undefined {
  if (slug === "/") return undefined;
  return slug.replace(/^\/+/, "");
}

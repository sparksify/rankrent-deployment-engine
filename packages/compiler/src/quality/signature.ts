import type { SiteModel } from "../types/site-model.js";

/**
 * Compact STRUCTURAL SIGNATURE of a compiled site — the golden-output
 * regression surface. It deliberately captures structure + SEO-critical
 * metadata (not every byte) so it detects unexpected changes in:
 *   page inventory · heading presence · metadata · schema types · homepage
 *   structure · conversion elements · internal linking · sitemap membership,
 * while staying small and deterministic. Cross-site convergence is guarded
 * separately (playbook tests); this guards per-site drift.
 */
export interface StructuralSignature {
  playbookId: string;
  playbookVersion: string;
  heroMotif: string;
  pageInventory: string[]; // "slug:type", sorted
  homepageStructure: string[]; // ordered homepage block components
  nav: string[]; // nav hrefs
  footerLinkCount: number;
  sitemap: string[]; // sorted sitemap locs
  pages: Record<
    string,
    {
      type: string;
      indexable: boolean;
      h1: number; // count of hero/pageHeader blocks (H1 source)
      blocks: string[]; // ordered component sequence
      schema: string[]; // json-ld @types
      conversion: { cta: boolean; form: boolean; phone: boolean };
      seo: { title: string; description: string; canonical: string; robots: string };
    }
  >;
}

const CONVERSION = new Set(["hero", "ctaBanner", "leadForm", "contactInfo"]);

export function structuralSignature(model: SiteModel): StructuralSignature {
  const bySlug = [...model.pages].sort((a, b) => a.slug.localeCompare(b.slug));
  const home = model.pages.find((p) => p.type === "homepage");

  const pages: StructuralSignature["pages"] = {};
  for (const p of bySlug) {
    const components = p.blocks.map((b) => b.component);
    pages[p.slug] = {
      type: p.type,
      indexable: p.indexable,
      h1: p.blocks.filter((b) => b.component === "hero" || b.component === "pageHeader").length,
      blocks: components,
      schema: p.jsonLd.map((n) => String(n["@type"] ?? "?")),
      conversion: {
        cta: components.some((c) => CONVERSION.has(c)),
        form: components.includes("leadForm"),
        phone: p.blocks.some((b) => typeof b.props?.phoneToken === "string" || b.component === "contactInfo"),
      },
      seo: { title: p.seo.title, description: p.seo.description, canonical: p.seo.canonical, robots: p.seo.robots },
    };
  }

  return {
    playbookId: model.site.playbookId,
    playbookVersion: model.site.playbookVersion,
    heroMotif: model.site.heroMotif,
    pageInventory: bySlug.map((p) => `${p.slug}:${p.type}`),
    homepageStructure: home ? home.blocks.map((b) => b.component) : [],
    nav: model.nav.map((l) => l.href),
    footerLinkCount: model.footerLinks.length,
    sitemap: model.sitemap.map((s) => s.loc).sort(),
    pages,
  };
}

import type {
  GeographyNode,
  InternalLinkStrategy,
  LinkEdge,
  PagePlan,
  ServiceNode,
} from "../types/blueprint.js";

/**
 * Deterministic internal-link graph generation.
 *
 * Links are computed from the Blueprint, never invented ad hoc by a language
 * model at content time. The strategy parameter selects an emphasis; each
 * strategy is a pure function of the page set, so link structure is
 * reproducible and auditable. New strategies can be added without touching the
 * renderer.
 */
export function buildLinkGraph(
  pages: PagePlan[],
  services: ServiceNode[],
  geographies: GeographyNode[],
  strategy: InternalLinkStrategy,
): LinkEdge[] {
  const edges: LinkEdge[] = [];
  const byId = new Map(pages.map((p) => [p.id, p]));
  const home = pages.find((p) => p.type === "homepage")!;
  const servicePages = pages.filter((p) => p.type === "service");
  const subservicePages = pages.filter((p) => p.type === "subservice");
  const locationPages = pages.filter((p) => p.type === "location");
  const guidePages = pages.filter((p) => p.type === "guide");
  const about = pages.find((p) => p.type === "about");
  const contact = pages.find((p) => p.type === "contact");
  const faq = pages.find((p) => p.type === "faq");
  const primaryService = servicePages[0];
  const primaryLocation = locationPages.find(
    (p) => p.geoRef === geographies.find((g) => g.kind === "primary")?.id,
  );

  const add = (
    from: PagePlan | undefined,
    to: PagePlan | undefined,
    rel: LinkEdge["rel"],
    anchorHint: string,
  ) => {
    if (!from || !to || from.id === to.id) return;
    if (!byId.has(to.id)) return;
    // de-dupe identical edges
    if (edges.some((e) => e.from === from.id && e.to === to.id && e.rel === rel)) return;
    edges.push({ from: from.id, to: to.id, rel, anchorHint });
  };

  // --- Primary navigation (present on every page via the header) ---
  // Nav uses short, stable labels rather than each page's full working title,
  // so the header stays compact regardless of niche/geography.
  const navItems: Array<[PagePlan | undefined, string]> = [
    [primaryService, "Services"],
    [primaryLocation, "Service Areas"],
    [about, "About"],
    [faq, "FAQs"],
    [contact, "Contact"],
  ];
  for (const [t, label] of navItems) add(home, t, "primary-nav", label);

  // --- Footer: comprehensive link hub (authentic R&R pattern) ---
  for (const p of [...servicePages, ...subservicePages, ...locationPages, ...guidePages, about, faq, contact]) {
    add(home, p, "footer", p?.primaryEntity ?? "");
  }

  // --- Breadcrumb parentage from slug depth ---
  for (const sub of subservicePages) {
    const parent = servicePages.find((s) => sub.slug.startsWith(s.slug + "/"));
    add(sub, parent, "breadcrumb", parent?.primaryEntity ?? "");
    add(parent, sub, "contextual", sub.primaryEntity); // parent lists its subservices
  }

  // --- Strategy-specific contextual emphasis ---
  switch (strategy) {
    case "homepage-focused":
      // Deep pages point back to the money homepage.
      for (const p of [...servicePages, ...locationPages, ...guidePages]) {
        add(p, home, "contextual", home.primaryEntity);
      }
      break;

    case "service-push":
      // Locations and guides funnel into service pages; services cross-link.
      for (const loc of locationPages) {
        add(loc, primaryService, "contextual", primaryService?.primaryEntity ?? "");
        for (const s of servicePages.slice(1, 3)) add(loc, s, "related", s.primaryEntity);
      }
      for (const g of guidePages) add(g, primaryService, "contextual", primaryService?.primaryEntity ?? "");
      for (const s of servicePages) {
        for (const other of servicePages) add(s, other, "related", other.primaryEntity);
        add(s, primaryLocation, "contextual", primaryLocation?.primaryEntity ?? "");
      }
      break;

    case "geo-push":
      // Services and guides funnel into location pages; locations cross-link.
      for (const s of servicePages) add(s, primaryLocation, "contextual", primaryLocation?.primaryEntity ?? "");
      for (const g of guidePages) add(g, primaryLocation, "contextual", primaryLocation?.primaryEntity ?? "");
      for (const loc of locationPages) {
        for (const other of locationPages) add(loc, other, "related", other.primaryEntity);
        add(loc, primaryService, "contextual", primaryService?.primaryEntity ?? "");
      }
      break;

    case "pillar-cluster":
      // Guides (cluster) link to their pillar service; pillar links back to cluster.
      for (const g of guidePages) {
        add(g, primaryService, "contextual", primaryService?.primaryEntity ?? "");
        add(primaryService, g, "related", g.primaryEntity);
      }
      for (const loc of locationPages) add(loc, primaryService, "contextual", primaryService?.primaryEntity ?? "");
      break;
  }

  // --- Universal conversion links: everything can reach contact ---
  for (const p of pages) add(p, contact, "contextual", "Get a free quote");

  // --- Related nearby locations (geo internal mesh) ---
  for (const loc of locationPages) {
    for (const other of locationPages.slice(0, 3)) add(loc, other, "related", other.primaryEntity);
  }

  return edges;
}

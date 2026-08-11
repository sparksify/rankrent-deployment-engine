/**
 * Site Playbook — versioned, data-driven structural recipe.
 *
 * A playbook decides SITE STRUCTURE: which sections appear on each page type,
 * in what order, and with which composition variant. It changes DOM/section
 * composition — not merely colors or copy. Playbooks compose the SAME shared
 * components/sections; they never duplicate page implementations, and the
 * compiler contains no niche- or site-specific branches.
 *
 * Playbooks are data (repo-root `playbooks/*.json`). Selection is deterministic
 * and recorded in the Blueprint (playbookId + playbookVersion) for reproducible
 * SEO experimentation.
 */

/** One ordered slot in a page layout: which section, and an optional variant. */
export interface SectionSlot {
  /** Section key resolved by the compiler's section registry. */
  section: string;
  /** Composition/variant hint passed to the section + its component. */
  recipe?: string;
}

export interface PageLayout {
  sections: SectionSlot[];
}

export interface Playbook {
  /** Stable id, e.g. "local-service-conversion.v1" (also the filename). */
  id: string;
  /** Semantic version of this playbook's structure. */
  version: string;
  label: string;
  description: string;
  /** Footer/internal-link presentation variant ("mega" | "slim" | …). */
  footerStyle: string;
  /**
   * Per-page-type ordered section layouts. Only the SEO-variable page types
   * (homepage/service/location) need be specified; utility page types fall back
   * to built-in defaults shared across playbooks.
   */
  layouts: Record<string, PageLayout>;
}

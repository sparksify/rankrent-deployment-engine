/**
 * DesignSystem.v1 + MediaManifest — the explicit VISUAL DESIGN LAYER.
 *
 * Conceptually: ApprovedAsset → Blueprint → (Design Brief →) DesignSystem +
 * MediaManifest → Site Model → Astro. This layer is data (repo-root
 * `design-systems/*.json`, `media/*.json`), resolved by the compiler and
 * attached to the model. It replaces deterministic hue-hashing with INTENTIONAL
 * art direction, and gives every image a typed provenance so we never present
 * generated/stock imagery as a real completed customer project.
 *
 * It carries NO business trust claims — the provenance/claims gate remains
 * authoritative for factual assertions.
 */

export interface DesignPalette {
  ink: string;
  brand: string;
  brandDark: string;
  brandTint: string;
  accent: string;
  accentDark: string;
  surface: string;
  surfaceAlt: string;
  card: string;
  border: string;
  onBrand: string;
  onAccent: string;
}

export interface DesignSystem {
  id: string;
  /** e.g. "residential-trade" — the intentional art-direction archetype. */
  archetype: string;
  label: string;
  palette: DesignPalette;
  typography: {
    display: string;
    body: string;
  };
  radius: { card: string; button: string; pill: string };
  container: string;
}

/** How an image was sourced — never present non-real imagery as completed work. */
export type MediaProvenance =
  | "operator_provided"
  | "licensed_stock"
  | "ai_generated"
  | "generated_diagram"
  | "geographic_reference"
  | "placeholder";

export interface MediaSlot {
  /** Same-origin path to the asset (never an external hotlink). */
  src: string;
  alt: string;
  provenance: MediaProvenance;
  /** Slot role: hero | service | method | area | diagram | icon. */
  kind: string;
  /** Optional focal hint for object-position. */
  focal?: string;
  /** True only for real completed-work photos (operator_provided). Gate for "our work" captions. */
  depictsRealWork?: boolean;
}

export interface MediaManifest {
  assetId: string;
  /** Total USD spent generating media imagery (hero/method/area/services). */
  costUsd?: number;
  /** Total USD spent generating the brand lockup (logo). */
  logoCostUsd?: number;
  slots: {
    hero?: MediaSlot;
    method?: MediaSlot;
    area?: MediaSlot;
    /** service node id → image. */
    services?: Record<string, MediaSlot>;
    /** Brand lockup logos (horizontal wordmark + mark). */
    logoLight?: MediaSlot;
    logoDark?: MediaSlot;
  };
}

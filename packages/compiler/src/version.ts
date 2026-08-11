/**
 * Versioning surface for the compiler. These strings are stamped into every
 * Blueprint and Site Model so that, later, RankRent OS performance data can be
 * attributed to specific generator/playbook/recipe versions and we can learn
 * which approaches rank and convert better.
 */
export const ENGINE = "rrde";
export const ENGINE_VERSION = "0.1.0";
export const BLUEPRINT_VERSION = "1.0.0";
export const SITE_MODEL_VERSION = "1.0.0";
export const DEPLOY_ARTIFACT_VERSION = "1.0";

/** Default deterministic playbook + component recipe used in Phase 1. */
export const DEFAULT_PLAYBOOK = "local-lead-gen.v1";
export const DEFAULT_RECIPE = "recipe-a";

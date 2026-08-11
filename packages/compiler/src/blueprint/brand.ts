import type { ApprovedAsset } from "../contract/types.js";
import type { BrandIdentity } from "../types/blueprint.js";
import { titleCase } from "../util/text.js";

/**
 * Derive a descriptive brand/site identity from the approved asset.
 *
 * Rank & Rent sites use descriptive, geo+service names ("Colorado Springs
 * Concrete Leveling") rather than impersonating a specific real company. This
 * is deliberate: the asset has no renter yet, and a descriptive name is both
 * honest and keyword-relevant. We never fabricate a fake company legal name,
 * founder, or history here.
 */
export function deriveBrand(asset: ApprovedAsset): BrandIdentity {
  const city = asset.primaryGeography.city;
  const service = asset.primaryService.name;
  const siteName = titleCase(`${city} ${service}`);
  const domain =
    asset.domainStrategy?.candidateDomain ??
    `${city}${service}`.toLowerCase().replace(/[^a-z0-9]/g, "") + ".com";

  return {
    siteName,
    tagline: `${titleCase(service)} across ${city} and the surrounding ${asset.primaryGeography.region} area.`,
    domain,
    voice: ["straightforward", "local", "expert", "reassuring", "no-hype"],
  };
}

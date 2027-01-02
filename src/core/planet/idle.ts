/** Says when a parameter makes no difference on a planet as it now is, and why. */

import { SHEET_FROM } from './body.ts';
import { hasGiant } from './neighbors.ts';
import type { NumericParameterKey, PlanetParameters } from './parameters.ts';
import type { PlanetFacts } from './physics.ts';

const NO_AIR = 'There is too little air to carry it, so it changes nothing.';

/** A sentence for a visitor when moving this value would change nothing, or null. */
/**
 * A sentence for a visitor when moving this value would change nothing for the settlement, or null.
 * The land and the clouds may still look different, so a sentence may not deny that.
 */
export function whyIdle(
  key: NumericParameterKey,
  parameters: PlanetParameters,
  facts: PlanetFacts,
): string | null {
  const starless = facts.star === null;
  switch (key) {
    case 'systemAgeGigayears':
      // A giant goes on cooling without a star.
      return starless && !hasGiant(parameters) ? 'Without a star, it changes nothing.' : null;
    case 'orbitAu':
    case 'eccentricity':
    case 'axialTiltDegrees':
    case 'homeOrbitAu':
      return starless ? 'Without a star, it changes nothing.' : null;
    case 'rotationHours':
      if (hasGiant(parameters)) return 'The giant holds this moon, so its distance sets the day.';
      return starless ? 'Without a star, no day comes of it.' : null;
    case 'giantDistanceKm':
    case 'moonEccentricity':
    case 'siteTurnDegrees':
    case 'ringShare':
      return hasGiant(parameters) ? null : 'Without a giant, it changes nothing.';
    case 'groundIceShare':
      if (facts.site.kind === 'floating') {
        return 'The settlement drinks from the clouds, so nobody needs this ice.';
      }
      if (facts.water === 'sea')
        return 'The settlement drinks from the sea, so nobody needs this ice.';
      // Where the bedrock is ice, this value decides how much of it lies open.
      if (facts.water === 'ice' && parameters.waterCoverage > SHEET_FROM)
        return 'The settlement stands on an ice sheet, so nobody needs this ice.';
      return null;
    case 'hazeOpticalDepth':
      return parameters.hazeOpticalDepth > 0 && facts.hazeOpticalDepth === 0 ? NO_AIR : null;
    case 'cloudOpticalDepth':
      return parameters.cloudOpticalDepth > 0 && facts.cloudOpticalDepth === 0 ? NO_AIR : null;
    case 'supplyCargoTonnes':
      return facts.supply === null ? 'No ship will come, so it changes nothing.' : null;
    default:
      return null;
  }
}

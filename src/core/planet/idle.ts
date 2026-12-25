/** Says when a parameter makes no difference on a planet as it now is, and why. */

import { SHEET_FROM } from './body.ts';
import type { NumericParameterKey, PlanetParameters } from './parameters.ts';
import type { PlanetFacts } from './physics.ts';

/** A sentence for a visitor when moving this value would change nothing, or null. */
export function whyIdle(
  key: NumericParameterKey,
  parameters: PlanetParameters,
  facts: PlanetFacts,
): string | null {
  const starless = facts.star === null;
  switch (key) {
    case 'systemAgeGigayears':
    case 'orbitAu':
    case 'eccentricity':
    case 'axialTiltDegrees':
    case 'rotationHours':
      return starless ? 'Without a star, it changes nothing.' : null;
    case 'groundIceShare':
      if (facts.site.kind === 'floating') {
        return 'The settlement drinks from the clouds, so it changes nothing.';
      }
      if (facts.water === 'sea')
        return 'The settlement drinks from the sea, so it changes nothing.';
      // Where the bedrock is ice, this value decides how much of it lies open.
      if (facts.water === 'ice' && parameters.waterCoverage > SHEET_FROM)
        return 'The settlement stands on an ice sheet, so it changes nothing.';
      return null;
    case 'supplyCargoTonnes':
      return parameters.supplyIntervalYears === 0
        ? 'No ship will come, so it changes nothing.'
        : null;
    default:
      return null;
  }
}

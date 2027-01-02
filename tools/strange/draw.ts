/**
 * Worlds that nobody designed: drawn by the generator, pushed to both ends of every dial, and with
 * all dials thrown at once, as a visitor does who plays with them.
 */

import { RandomStream } from '../../src/core/random.ts';
import { checkPlanet } from '../../src/core/planet/check.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { settle } from '../../src/core/planet/neighbors.ts';
import {
  NO_CALIBRATION,
  NO_GIANT,
  PARAMETER_DEFINITIONS,
  type Planet,
  type PlanetParameters,
} from '../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { scaleOf } from '../../src/app/scale.ts';

/** How a world came to be: known, drawn by the generator, one dial at its end, or all dials thrown. */
export type Source = 'preset' | 'lot' | 'end' | 'throw';

export interface StrangeWorld {
  name: string;
  source: Source;
  planet: Planet;
  /** Whether the page lets people settle there. */
  isSettled: boolean;
}

const isSettled = ({ parameters }: Planet): boolean =>
  !checkPlanet(parameters, derivePlanet(parameters)).some(
    ({ severity }) => severity === 'impossible',
  );

const worldOf = (name: string, source: Source, planet: Planet): StrangeWorld => {
  const settled = { ...planet, parameters: settle(planet.parameters) };
  return { name, source, planet: settled, isSettled: isSettled(settled) };
};

/** Changes a world as the dials of the page do. */
const changed = (planet: Planet, id: string, changes: Partial<PlanetParameters>): Planet => ({
  ...planet,
  id,
  parameters: { ...planet.parameters, ...changes },
});

export const byLot = (number: number): StrangeWorld =>
  worldOf(`r${number}`, 'lot', generatePlanet(number));

/** Both ends of every dial, from each known world. */
export const atTheEnds = (bases: readonly Planet[] = PRESETS): StrangeWorld[] =>
  bases.flatMap((base) =>
    PARAMETER_DEFINITIONS.flatMap(({ key, minimum, maximum }) =>
      ([minimum, maximum] as const).map((value, end) => {
        const name = `${base.id}:${key}:${end === 0 ? 'least' : 'most'}`;
        return worldOf(name, 'end', changed(base, name, { [key]: value }));
      }),
    ),
  );

/** All dials at once at places by lot. Only throws on which people could settle count. */
export function thrown(number: number): StrangeWorld {
  for (let attempt = 0; ; attempt += 1) {
    const random = new RandomStream('thrown', number, attempt);
    const dials = Object.fromEntries(
      PARAMETER_DEFINITIONS.map((definition) => {
        // An end is drawn more often than a place beside it: there, somebody pushed the dial home.
        const share = random.chance(0.15) ? random.integer(0, 1) : random.uniform();
        return [definition.key, scaleOf(definition).valueAt(share)];
      }),
    ) as Partial<PlanetParameters>;
    const name = `t${number}`;
    const parameters: PlanetParameters = {
      ...PRESETS[0]!.parameters,
      ...NO_GIANT,
      ...dials,
      // Seven of ten worlds circle no giant and stand on the ground. Else the two would rule.
      ...(random.chance(0.7) ? NO_GIANT : {}),
      ...(random.chance(0.7) ? { siteAltitudeKilometers: 0 } : {}),
      ...(random.chance(0.15) ? { starMassSolar: 0 } : {}),
      tidallyLocked: random.chance(0.3),
      air: {
        co2: random.uniform() ** 3,
        n2: random.uniform(),
        o2: random.chance(0.3) ? random.uniform() * 0.3 : 0,
        h2: random.chance(0.2) ? random.uniform() : 0,
        ch4: random.chance(0.3) ? random.uniform() * 0.1 : 0,
      },
      calibration: NO_CALIBRATION,
    };
    const planet: Planet = { id: name, name, summary: '', parameters, provenance: {} };
    const world = worldOf(name, 'throw', planet);
    if (world.isSettled) return world;
  }
}

/** Finds a world again by the name that `faults.ts` prints. */
export function worldNamed(name: string): StrangeWorld {
  const [base, key] = name.split(':');
  const preset = PRESETS.find(({ id }) => id === base);
  if (preset)
    return key
      ? atTheEnds([preset]).find((world) => world.name === name)!
      : worldOf(name, 'preset', preset);
  const number = Number(name.slice(1));
  return name.startsWith('t') ? thrown(number) : byLot(number);
}

/** What the first people notice about the place in which they landed. */

import { boiledOut } from '../planet/ices.ts';
import type { GasName } from '../planet/physics.ts';
import { record, structuresOf } from './colony.ts';
import { firstKite } from './kites.ts';
import type { ColonyContext } from './types.ts';

const GAS_NAMES_IN_WORDS: Record<GasName, string> = {
  co2: 'carbon dioxide',
  n2: 'nitrogen',
  o2: 'oxygen',
  h2: 'hydrogen',
  ch4: 'methane',
};
/** Below this, in kelvin, a mask alone is worth a word. */
const BITTER_COLD = 200;

/** Writes down how people dress outside, and how their houses stand, where that is unusual. */
export function noteArrival(context: ColonyContext): void {
  const { facts, state } = context;
  const { site } = facts;
  if (site.suit === 'mask' && site.temperatureKelvin < BITTER_COLD) {
    record(state, {
      kind: 'milestone',
      weight: 1,
      text: 'Nobody needs a pressure suit here. A coat and a mask are enough.',
      causes: [{ fact: describePressure(site.pressureBar), always: true }],
    });
  }
  const lost = boiledOut(facts);
  if (lost) {
    const name = GAS_NAMES_IN_WORDS[lost.gas];
    record(state, {
      kind: 'milestone',
      weight: 1,
      text: lost.frozen
        ? `The houses stand on legs. A warm floor would turn the frozen ${name} below it to gas.`
        : `The houses stand on legs. A warm floor would boil the ${name} out of the wet ground.`,
      causes: [
        {
          fact: `${lost.frozen ? `Frozen ${name} turns to gas` : `${name[0]!.toUpperCase()}${name.slice(1)} boils`} here at −${Math.round(273.15 - lost.kelvin)} °C.`,
          always: true,
        },
      ],
    });
  }
  // Robots have set up what came with the ship. Later kites tell of themselves when they are built.
  const [kite] = structuresOf(state, 'high-kite');
  if (kite) {
    const { text, causes } = firstKite(facts);
    record(state, { kind: 'milestone', weight: 1, text, causes, structures: [kite.id] });
  }
}

function describePressure(bar: number): string {
  const times = bar / 1.013;
  if (times > 1.15) return `The air presses ${times.toFixed(1)} times as hard as on Earth.`;
  if (times < 0.85) return `The air presses ${Math.round(100 * times)}% as hard as on Earth.`;
  return 'The air presses about as hard as on Earth.';
}

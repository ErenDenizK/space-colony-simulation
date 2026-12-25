/** Diseases of the crops. Beds full of one plant fall ill together. */

import { chanceWithin } from '../../random.ts';
import { luck, record, structuresOf } from '../colony.ts';
import { STEP_DAYS, type ColonySystem } from '../types.ts';

const DISEASES: readonly string[] = [
  'A gray mold',
  'A root rot',
  'A leaf rust',
  'A mildew',
  'A wilt that nobody knows',
];

/** Outbreaks per year in a small set of greenhouses (invented; no closed farm ran long enough). */
const BLIGHTS_PER_YEAR = 0.045;

export const farmSystem: ColonySystem = {
  id: 'farm',
  purpose: 'Lets crop diseases come and go.',
  reads: ['clock', 'structures', 'society'],
  writes: ['farm', 'log'],
  step(context) {
    const { state } = context;
    const { farm } = state;
    if (farm.blight && state.clock.day >= farm.blight.endDay) {
      record(state, {
        kind: 'blight',
        weight: 0,
        text: 'The new beds are healthy.',
        causes: [{ event: farm.blight.event }],
      });
      farm.blight = null;
    }
    if (farm.blight) return;
    const beds = structuresOf(state, 'greenhouse').length;
    if (beds === 0) return;
    const random = luck(context, 'blight');
    // Knowledge brings more kinds of seed and cleaner rooms.
    const rate = BLIGHTS_PER_YEAR * Math.sqrt(beds / 4) * (1.2 - 0.8 * state.society.technology);
    if (!random.chance(chanceWithin(rate, STEP_DAYS))) return;
    const share = random.between(0.25, 0.8);
    const event = record(state, {
      kind: 'blight',
      weight: share > 0.55 ? 2 : 1,
      text: `${random.pick(DISEASES)} takes ${share > 0.65 ? 'most' : share > 0.4 ? 'half' : 'a third'} of the crops.`,
      causes: [{ fact: 'All the beds share the same water, the same air, and the same seeds.' }],
    });
    farm.blight = { event, share, endDay: state.clock.day + random.between(80, 210) };
  },
};

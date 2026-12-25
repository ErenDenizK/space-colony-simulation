/** Diseases of the crops. Beds full of one plant fall ill together. */

import { smoothstep } from '../../math.ts';
import { chanceWithin } from '../../random.ts';
import { eventsOf, isSpared, luck, record, structuresOf } from '../colony.ts';
import { DAYS_PER_YEAR, STEP_DAYS, type ColonySystem } from '../types.ts';

const DISEASES: readonly string[] = [
  'gray mold',
  'root rot',
  'leaf rust',
  'mildew',
  'strange wilt',
];

/** Outbreaks per year in a small set of greenhouses (invented; no closed farm ran long enough). */
const BLIGHTS_PER_YEAR = 0.045;

/**
 * A disease that has been in the beds stays in the pipes and the seeds. For this many days
 * it can come back (theoretical: known from single-crop farms; the numbers are invented).
 */
const SPORES_LAST_DAYS = 1_100;
/** Returns per year while the spores last and nobody knows better. */
const RETURNS_PER_YEAR = 0.42;

/**
 * Chance that a disease in a large farm takes nearly everything. Where every bed grows the same
 * plant, nothing stops it: Ireland's potatoes in 1845, and a ninth or more of the maize in the
 * United States in 1970 (both from memory). The numbers are invented.
 */
const GREAT_CHANCE = 0.35;
/** Greenhouses from which a great crop failure is possible, and from which it is as likely as it gets. */
const GREAT_BEDS = [12, 70] as const;
/** Days longer that it lasts, until clean seeds are grown from what is left. */
const GREAT_DAYS = [90, 330] as const;
/** New seeds keep the next one away for this long. */
const GREAT_GAP_YEARS = 20;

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
      farm.lastBlight = farm.blight;
      farm.blight = null;
    }
    if (farm.spores && state.clock.day >= farm.spores.endDay) farm.spores = null;
    if (farm.blight || isSpared(context)) return;
    const beds = structuresOf(state, 'greenhouse').length;
    if (beds === 0) return;
    const random = luck(context, 'blight');
    // Knowledge brings more kinds of seed and cleaner rooms.
    const rate = BLIGHTS_PER_YEAR * Math.sqrt(beds / 4) * (1.2 - 0.8 * state.society.technology);
    const { spores } = farm;
    const again = RETURNS_PER_YEAR * (1 - 0.75 * state.society.technology);
    const returns = spores !== null && random.chance(chanceWithin(again, STEP_DAYS));
    if (!returns && !random.chance(chanceWithin(rate, STEP_DAYS))) return;
    const ordinary = random.between(0.25, 0.8);
    const last = eventsOf(state, 'blight').findLast((event) => event.weight === 3);
    const rare = luck(context, 'great blight');
    const great =
      !returns &&
      (!last || state.clock.day - last.day > GREAT_GAP_YEARS * DAYS_PER_YEAR) &&
      rare.chance(GREAT_CHANCE * smoothstep(...GREAT_BEDS, beds));
    const share = great ? 0.62 + 0.32 * ordinary : ordinary;
    const loss =
      share > 0.8 ? 'nearly all' : share > 0.65 ? 'most' : share > 0.4 ? 'half' : 'a third';
    const disease = returns ? spores.disease : random.pick(DISEASES);
    const event = record(state, {
      kind: 'blight',
      weight: great ? 3 : share > 0.55 ? 2 : 1,
      text: returns
        ? `The ${disease} is back and takes ${loss} of the crops.`
        : `A ${disease} takes ${loss} of the crops.`,
      causes: returns
        ? [{ event: spores.event }, { fact: 'It had stayed in the pipes and in the seeds.' }]
        : [{ fact: 'All the beds share the same water, the same air, and the same seeds.' }],
    });
    const endDay =
      state.clock.day + random.between(80, 210) + (great ? rare.between(...GREAT_DAYS) : 0);
    farm.blight = { event, share, endDay };
    farm.past.push({ event, share, startDay: state.clock.day, endDay });
    farm.spores = { disease, event, endDay: endDay + SPORES_LAST_DAYS };
  },
};

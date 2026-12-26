/** Diseases of the crops. Beds full of one plant fall ill together. */

import { smoothstep } from '../../math.ts';
import { chanceWithin } from '../../random.ts';
import { eventsOf, isSpared, luck, record, structuresOf } from '../colony.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type Blight,
  type ColonyState,
  type ColonySystem,
} from '../types.ts';

const DISEASES: readonly string[] = [
  'gray mold',
  'root rot',
  'leaf rust',
  'mildew',
  'strange wilt',
];
/**
 * Diseases that hardly any crop is safe from. Root rot swims from plant to plant wherever all beds
 * share their water, and losses range from slight to total
 * (https://www.scielo.br/j/sp/a/cGCh3FGRRzGLVFJf577mypy/, excerpt only).
 */
const GREAT_DISEASES: readonly string[] = ['gray mold', 'root rot'];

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
 * Chance that a disease in a large farm grows into a great failure (invented). It goes like the
 * potato blight in Ireland, which took a third to a half of the first harvest, three quarters or
 * more of the second, and then came and went for years
 * (https://pmc.ncbi.nlm.nih.gov/articles/PMC6735970/, excerpt only).
 */
const GREAT_CHANCE = 0.35;
/** Greenhouses from which a great failure is possible, and from which it is as likely as it gets. */
const GREAT_BEDS = [12, 70] as const;
/** Share of the harvest that is lost from the first, the second, and the third sowing. */
const GREAT_LOSSES = [
  [0.35, 0.52],
  [0.7, 0.92],
  [0.25, 0.5],
] as const;
/** Days between these sowings, and from the last one to healthy beds (invented). */
const SOWING_DAYS = [280, 440] as const;
/** New seeds keep the next great failure away for this long (invented). */
const GREAT_GAP_YEARS = 20;

function sayLoss(share: number): string {
  return share > 0.8
    ? 'nearly all of the crops'
    : share > 0.6
      ? 'most of the crops'
      : share > 0.4
        ? 'half of the crops'
        : 'a third of the crops';
}

/** The next sowing of a great failure: first worse, because the seeds came from sick plants. */
function turnBlight(state: ColonyState, blight: Blight): void {
  const [next] = blight.turns;
  if (!next || state.clock.day < next.day) return;
  blight.turns.shift();
  const worse = next.share > blight.share;
  blight.share = next.share;
  const event = record(state, {
    kind: 'blight',
    weight: worse ? 2 : 0,
    text: worse
      ? `The ${blight.disease} comes back with the next sowing, and worse. It takes ${sayLoss(next.share)}.`
      : `More beds are healthy again. The ${blight.disease} still takes ${sayLoss(next.share)}.`,
    causes: [
      { event: blight.event },
      ...(worse ? [{ fact: 'The new seeds came from sick plants.' }] : []),
    ],
  });
  if (worse) blight.event = event;
  // The record starts a new stretch, so that the picture knows how many beds were bare on any day.
  const before = state.farm.past.at(-1)!;
  before.endDay = state.clock.day;
  const { source } = before;
  const { share, endDay } = blight;
  state.farm.past.push({ source, event, share, startDay: state.clock.day, endDay });
}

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
    if (farm.blight) turnBlight(state, farm.blight);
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
    const { day } = state.clock;
    const losses = GREAT_LOSSES.map(([least, most]) => rare.between(least, most));
    const share = great ? losses[0]! : ordinary;
    const disease = returns
      ? spores.disease
      : great
        ? rare.pick(GREAT_DISEASES)
        : random.pick(DISEASES);
    const event = record(state, {
      kind: 'blight',
      weight: great ? 3 : share > 0.55 ? 2 : 1,
      text: returns
        ? `The ${disease} is back and takes ${sayLoss(share)}.`
        : `A ${disease} takes ${sayLoss(share)}.${great ? ' It is in the pipes, and every bed drinks from them.' : ''}`,
      causes: returns
        ? [{ event: spores.event }, { fact: 'It had stayed in the pipes and in the seeds.' }]
        : [{ fact: 'All the beds share the same water, the same air, and the same seeds.' }],
    });
    let until = day;
    const turns = (great ? losses.slice(1) : []).map((next) => {
      until += rare.between(...SOWING_DAYS);
      return { day: until, share: next };
    });
    const endDay = until + (great ? rare.between(...SOWING_DAYS) : random.between(80, 210));
    farm.blight = { event, startedDay: day, endDay, share, disease, turns };
    farm.past.push({ source: event, event, share, startDay: day, endDay });
    farm.spores = { disease, event, endDay: endDay + SPORES_LAST_DAYS };
  },
};

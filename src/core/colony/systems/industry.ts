/** Turns ground or air into building material, material into parts, and parts into electronics. */

import { clamp } from '../../math.ts';
import { electronicsFor, eventsOf, living, move, structureIndex, structuresOf } from '../colony.ts';
import {
  ELECTRONICS_OUTPUT,
  FOUNDRY_OUTPUT,
  STRUCTURE_TYPES,
  WORKSHOP_OUTPUT,
} from '../content.ts';
import { lastLoss, longestOutage, outageCauses, updateShortage } from '../trouble.ts';
import { ageYears, living as livingPeople, record } from '../colony.ts';
import { heaviestBurden, mainLoss, raysAbove, shipTrouble } from '../burden.ts';
import { hasOre, keepWorn, makeParts, metalCauses, mostParts, watchMetal } from '../metal.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type ColonySystem,
  type EventCause,
  type StructureKind,
} from '../types.ts';
import { PARTS_RUN_OUT, wearFactor } from './maintenance.ts';
import { generatorOutput } from './power.ts';

/** Kilograms that upkeep, repairs, and overhauls of everything standing use in one year. */
export function yearlyUpkeep(context: ColonyContext): { parts: number; electronics: number } {
  let parts = 0;
  let electronics = 0;
  const { factor } = wearFactor(context);
  const { technology } = context.state.society;
  // Many rules ask for this in every step, and it changes only with the structures.
  const known = structureIndex(context.state);
  const last = known?.upkeep;
  if (last?.technology === technology && last.factor === factor) return last;
  const each = new Map<StructureKind, { parts: number; electronics: number }>();
  for (const structure of context.state.structures) {
    if (structure.status === 'ruined') continue;
    let one = each.get(structure.kind);
    if (!one) {
      one = {
        parts: STRUCTURE_TYPES[structure.kind].parts * (0.022 + 0.026 * factor),
        electronics: electronicsFor(context.state, structure.kind) * (0.025 + 0.034 * factor),
      };
      each.set(structure.kind, one);
    }
    parts += one.parts;
    electronics += one.electronics;
  }
  const upkeep = { technology, factor, parts, electronics };
  if (known) known.upkeep = upkeep;
  return upkeep;
}

/** What works of a kind could make in one step with power and full crews, in kilograms. */
function fullOutput(context: ColonyContext, kind: IndustryKind, perDay: number): number {
  let output = 0;
  for (const works of structuresOf(context.state, kind)) {
    output += perDay * (0.55 + 0.45 * works.condition);
  }
  return output * STEP_DAYS;
}

function outputOf(context: ColonyContext, kind: IndustryKind, perDay: number): number {
  const { power, labor } = context.state;
  const hands = kind === 'workshop' ? labor.workshops : labor.industry;
  return fullOutput(context, kind, perDay) * power.industry * hands;
}

export type IndustryKind = 'foundry' | 'workshop' | 'electronics-works';
export const INDUSTRY_KINDS: readonly IndustryKind[] = ['foundry', 'workshop', 'electronics-works'];

/** The store that each kind of works tries to fill, in kilograms. */
export function industryTarget(context: ColonyContext, kind: IndustryKind): number {
  const people = living(context.state).length;
  const upkeep = yearlyUpkeep(context);
  switch (kind) {
    case 'foundry':
      return 60_000 + people * 700;
    case 'workshop':
      return 9_000 + upkeep.parts * 2.5 + people * 60;
    case 'electronics-works':
      return 1_800 + upkeep.electronics * 4;
  }
}

/** How hard a kind of works has to run now. Full stores send its people to other work. */
export function industryLoad(context: ColonyContext, kind: IndustryKind): number {
  const { stocks } = context.state;
  const stock = {
    foundry: stocks.material,
    workshop: stocks.parts,
    'electronics-works': stocks.electronics,
  };
  const load = clamp((1.12 - stock[kind] / industryTarget(context, kind)) * 4, 0.08, 1);
  if (kind !== 'workshop' || hasOre(context.facts)) return load;
  // Nobody stands at a bench for which there is no metal.
  const busy = mostParts(context) / Math.max(1, fullOutput(context, 'workshop', WORKSHOP_OUTPUT));
  return clamp(busy, 0.08, load);
}

/** Below this share of staffed workshops, the shelves empty whatever else happens (invented). */
const HALF_EMPTY = 0.5;
/** Days of empty workshops after which the log says so (invented). */
const EMPTY_DAYS = 500;
/** Years of upkeep in store below which a careful council worries (invented). */
const THIN_YEARS = 2;
/** Years over which what the workshops did not make stops counting (invented). */
const FADE_YEARS = 12;

/** Who is left to run the workshops, and who is too young or too old for it. */
function describeHands(state: ColonyState): EventCause {
  const people = livingPeople(state);
  let old = 0;
  let young = 0;
  for (const person of people) {
    const age = ageYears(state, person);
    if (age > 62) old += 1;
    else if (age < 16) young += 1;
  }
  return {
    fact: `Of ${people.length} people, ${old} are past sixty-two and ${young} are children.`,
  };
}

/**
 * Watches the workshops: how many of them have hands, and what never got made. A town whose
 * landing crew grows old together loses its spares years before it misses them.
 */
function watchWorks(context: ColonyContext, full: number): void {
  const { state } = context;
  const { works } = state;
  const hands = state.labor.workshops;
  works.staffed += (hands - works.staffed) * 0.25;
  works.shortDays = works.staffed < HALF_EMPTY ? works.shortDays + STEP_DAYS : 0;
  const fade = 1 - STEP_DAYS / (FADE_YEARS * DAYS_PER_YEAR);
  works.missed.hands = works.missed.hands * fade + Math.max(0, full * (1 - hands));
  works.missed.power =
    works.missed.power * fade + Math.max(0, full * hands * (1 - state.power.industry));
  if (works.empty === null && works.shortDays >= EMPTY_DAYS) {
    works.empty = record(state, {
      kind: 'milestone',
      weight: 2,
      text: `Half of the workshops stand empty. There are not enough hands for them.`,
      causes: [
        // Where rays keep people inside, the work outside takes the hands from the benches.
        ...raysAbove(context),
        describeHands(state),
        ...mainLoss(state, 9 * DAYS_PER_YEAR, 0.1),
        {
          fact: `For ${Math.round(works.shortDays / DAYS_PER_YEAR)} years, fewer than half of them have had anyone in them.`,
        },
      ],
    });
  } else if (works.empty !== null && works.staffed > 0.75) {
    works.empty = null;
  }
}

/** The shelves get thinner years before the first machine waits for a part. */
function watchStore(context: ColonyContext, upkeep: number): void {
  const { state } = context;
  const { works } = state;
  const years = state.stocks.parts / Math.max(1, upkeep);
  if (works.thinning !== null) {
    if (years > THIN_YEARS * 1.6) works.thinning = null;
    return;
  }
  if (years > THIN_YEARS || state.shortages.parts) return;
  const before = state.history.findLast(
    (sample) => sample.day < state.clock.day - 2 * DAYS_PER_YEAR,
  );
  if (!before || state.stocks.parts > before.partsKilograms * 0.8) return;
  works.thinning = record(state, {
    kind: 'milestone',
    weight: 1,
    text: `The spare parts in store would last about ${years < 1.2 ? 'a year' : 'two years'}, and the shelves are getting emptier.`,
    causes: [
      ...partsCauses(context),
      {
        fact: `Keeping this place alive uses ${Math.round(upkeep / 1000)} tonnes of spare parts a year.`,
      },
    ],
  });
}

/** Spare parts that the ships would have brought, had they kept coming, in kilograms. */
function missedCargo(state: ColonyState): number {
  const { trouble } = state.supply;
  if (trouble === null) return 0;
  const { day } = state.log[trouble]!;
  const brought = state.flows['ship cargo']?.parts ?? 0;
  return (brought / Math.max(1, day)) * (state.clock.day - day);
}

/** The last lack of power, also where the lamps burn again since. The works still miss its years. */
function darkWorks(state: ColonyState): EventCause[] {
  const last = state.shortages.power?.event;
  if (last !== undefined) return [{ event: last }];
  const since = state.clock.day - FADE_YEARS * DAYS_PER_YEAR;
  const before = eventsOf(state, 'shortage').findLast(({ shortage }) => shortage === 'power');
  return before && before.day > since ? [{ event: before.id }] : [];
}

/** Why there are no spares, by what each reason cost in kilograms. */
function partsCauses(context: ColonyContext): EventCause[] {
  const { state, facts } = context;
  const { works } = state;
  const output = (kind: StructureKind): number => generatorOutput(facts, kind);
  const empty = works.empty === null ? [] : [{ event: works.empty }];
  const broken = outageCauses(state, ['workshop', 'foundry']);
  const outages = broken.length > 0 ? broken : lastLoss(state, ['workshop', 'foundry']);
  const weighed: { lost: number; causes: EventCause[] }[] = [
    { lost: missedCargo(state), causes: shipTrouble(state) },
    { lost: works.missed.hands, causes: [...empty, ...(empty.length > 0 ? [] : outages)] },
    {
      lost: works.missed.power,
      causes: darkWorks(state),
    },
  ];
  const ordered = weighed
    .filter(({ lost, causes }) => lost > 0 && causes.length > 0)
    .sort((a, b) => b.lost - a.lost)
    .flatMap(({ causes }) => causes);
  const burden = heaviestBurden(context, wearFactor(context), output);
  const metal = metalCauses(context, yearlyUpkeep(context).parts);
  // Benches without anything to work on stand still whatever else is wrong.
  const isBare =
    metal.length === 0 && mostParts(context) < fullOutput(context, 'workshop', WORKSHOP_OUTPUT);
  const bare = isBare ? longestOutage(state, ['foundry']) : [];
  if (bare.length > 0) return [...bare, ...ordered, ...burden];
  return structuresOf(state, 'workshop').length === 0
    ? [...outages, ...metal, ...ordered, ...burden]
    : [...metal, ...ordered, ...burden, ...outages];
}

export const industrySystem: ColonySystem = {
  id: 'industry',
  purpose: 'Makes building material, spare parts, and, late and with effort, electronics.',
  reads: [
    'structures',
    'afloat',
    'power',
    'labor',
    'society',
    'people',
    'clock',
    'history',
    'supply',
    'environment',
  ],
  writes: ['stocks', 'flows', 'shortages', 'works', 'metal', 'log'],
  step(context) {
    const { state, facts } = context;
    if (living(state).length === 0) return;
    const upkeep = yearlyUpkeep(context);
    const output = (kind: StructureKind): number => generatorOutput(facts, kind);
    const skill = 0.8 + 0.4 * state.society.technology;

    // Air holds little to build with, so floating works are slow. So are those that draw
    // magnesium out of the sea.
    const richness = { ground: 1, floating: 0.4, sea: 0.33 }[facts.site.kind];
    const material = Math.min(
      outputOf(context, 'foundry', FOUNDRY_OUTPUT) * richness * skill,
      Math.max(0, industryTarget(context, 'foundry') - state.stocks.material),
    );
    if (material > 0) move(state, 'material won', { material });

    const fullParts = fullOutput(context, 'workshop', WORKSHOP_OUTPUT) * skill;
    const parts = Math.min(
      outputOf(context, 'workshop', WORKSHOP_OUTPUT) * skill,
      Math.max(0, industryTarget(context, 'workshop') - state.stocks.parts),
      mostParts(context),
    );
    if (parts > 0) makeParts(context, parts);

    const electronics = Math.min(
      outputOf(context, 'electronics-works', ELECTRONICS_OUTPUT) * skill,
      Math.max(0, industryTarget(context, 'electronics-works') - state.stocks.electronics),
      state.stocks.parts / 3,
    );
    if (electronics > 0) {
      move(state, 'electronics made', { electronics, parts: -3 * electronics });
      // A third becomes the chips and their boards, and the rest is waste.
      keepWorn(context, 2 * electronics);
    }

    watchWorks(context, fullParts);
    watchMetal(context, upkeep.parts);
    watchStore(context, upkeep.parts);
    updateShortage(context, {
      kind: 'parts',
      depth: clamp(1 - state.stocks.parts / Math.max(1, upkeep.parts * 0.25), 0, 1),
      threshold: 0.3,
      begins: PARTS_RUN_OUT,
      ends: 'There are enough spare parts again.',
      worse: 'There are no spare parts left at all.',
      causes: () => partsCauses(context),
      otherwise:
        structuresOf(state, 'workshop').length === 0
          ? 'There is no workshop to make more.'
          : state.labor.workshops < 0.35
            ? 'Nobody is free to run the workshops.'
            : 'The colony wears out more than its workshops can make.',
    });
    updateShortage(context, {
      kind: 'electronics',
      depth: clamp(1 - state.stocks.electronics / Math.max(1, upkeep.electronics * 0.5), 0, 1),
      threshold: 0.3,
      begins: 'The last spare electronics are being shared out.',
      ends: 'There are spare electronics again.',
      causes: () => {
        const broken = outageCauses(state, ['electronics-works']);
        const causes = [
          ...shipTrouble(state),
          ...(broken.length > 0 ? broken : lastLoss(state, ['electronics-works'])),
        ];
        if (structuresOf(state, 'electronics-works').length === 0) {
          const once = state.structures.some((item) => item.kind === 'electronics-works');
          return [
            ...causes,
            {
              fact: once
                ? 'The last electronics works is gone, and nobody else can make a chip.'
                : 'Nobody here can make a chip. Every one of them came from home.',
            },
          ];
        }
        return [...causes, ...heaviestBurden(context, wearFactor(context), output)];
      },
      otherwise: 'The electronics works cannot keep up with what breaks.',
    });
  },
};

/** Wear, breakdowns, repairs, and overhauls. */

import { clamp } from '../../math.ts';
import { happensWithin } from '../../random.ts';
import {
  countOf,
  currentHome,
  electronicsFor,
  emptyStocks,
  eventsOf,
  isUndone,
  living,
  luck,
  luckOfEach,
  move,
  record,
  setStatus,
  shortageCause,
  standing,
  structureName,
  structuresOf,
  typeOf,
} from '../colony.ts';
import { mainLoss, raysAbove } from '../burden.ts';
import { GREENHOUSE_FEEDS, HOUSE_CAPACITY } from '../content.ts';
import { EMPTY_AT, afterLastReactor, fuelEnds, fuelYears, reactorLoads } from '../fuel.ts';
import { isAfloat, jointWork, raftRows, windNow } from '../afloat.ts';
import { clearWrecks, isLastFoundry, keepWorn } from '../metal.ts';
import { breakStructure, ruinStructure } from '../trouble.ts';
import { FUEL_LEFT, measurePowerSupply } from './power.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type ColonySystem,
  type EventCause,
  type Person,
  type Structure,
  type StructureKind,
} from '../types.ts';

/** How much more often a turbine fails in gusts as strong as a hurricane (invented). */
const STORM_ON_TURBINES = 12;

/** How much faster things wear out here than on a mild world. */
export function wearFactor(context: ColonyContext): { factor: number; reason: string } {
  const { facts, experiment, state } = context;
  const site = facts.site;
  const parameters = experiment.planet.parameters;
  const dust =
    facts.water === 'sea' || site.pressureBar < 0.0005
      ? 0
      : 0.35 * clamp(parameters.hazeOpticalDepth * state.environment.dustFactor, 0, 2);
  const cold = 0.2 * Math.max(0, (260 - site.temperatureKelvin) / 100);
  const heat = 0.7 * Math.max(0, (site.temperatureKelvin - 305) / 100);
  if (site.kind === 'floating') {
    const base = facts.clouds === 'acid' ? 1.5 : 1.2;
    const reason =
      Math.max(heat, cold) > base - 1
        ? heat > cold
          ? 'The heat ages everything.'
          : 'In this cold, metal turns brittle.'
        : facts.clouds === 'acid'
          ? 'Acid in the cloud eats at every seal.'
          : 'Nothing on a platform ever hangs still.';
    return { factor: base + heat + cold, reason };
  }
  const swing = 0.15 * clamp(site.temperatureSwingKelvin / 100, 0, 1);
  const largest = Math.max(dust, cold, heat, swing);
  const reason =
    largest < 0.08
      ? 'Every machine fails some day, even on a mild world.'
      : largest === dust
        ? 'Fine dust gets into every bearing.'
        : largest === cold
          ? 'In this cold, metal turns brittle.'
          : largest === heat
            ? 'The heat ages everything.'
            : 'Hot days and freezing nights work every joint loose.';
  return { factor: 1 + dust + cold + heat + swing, reason };
}

/** Rot and rust at the joints of a raft that no wave ever moves (invented). */
const STILL_WATER = 0.7;
/** How much faster things wear out in the spray of the outer row (invented). */
const SPRAY = 1.25;

interface WearAtSea {
  /** How fast something wears out, from how fast it would wear out on land. */
  factorOf: (structure: Structure, onLand: number) => number;
  /** What the log says about a joint that breaks without a storm. */
  reasonOf: (raft: Structure) => string;
}

/**
 * How fast things wear out in a town on rafts. The waves work the joints of the outer row, and
 * their spray gets into whatever stands there. Null where nobody lives at sea.
 */
function wearAtSea(context: ColonyContext): WearAtSea | null {
  if (!isAfloat(context)) return null;
  const rows = raftRows(context.state);
  const wind = windNow(context);
  const work = new Map<number, number>();
  for (const row of rows.values())
    if (!work.has(row)) work.set(row, jointWork(context.facts, wind, row));
  return {
    factorOf: ({ id, kind, raft }, onLand) => {
      if (kind === 'raft') return Math.min(12, STILL_WATER + 0.5 * work.get(rows.get(id) ?? 0)!);
      return raft !== null && rows.get(raft) === 0 ? onLand * SPRAY : onLand;
    },
    reasonOf: ({ id }) =>
      rows.get(id) === 0
        ? 'The outer rafts take the waves first.'
        : 'Water eats at every joint, even where no wave comes.',
  };
}

/** Structures that still serve someone. Empty houses are left to themselves. */
function isNeeded(context: ColonyContext, structure: Structure, occupied: Set<number>): boolean {
  if (structure.kind !== 'house') return true;
  if (occupied.has(structure.id)) return true;
  const houses = standing(context.state, 'house').length;
  return houses * HOUSE_CAPACITY < living(context.state).length * 1.5 + 10;
}

/** Years of reactor fuel at which a colony without ships is told (invented). */
const WARN_YEARS = 4;

/**
 * Reactors burn fuel that nobody here can make. Where no ship will bring more, the colony is
 * told while there is still time to build something else.
 */
function warnAboutFuel(context: ColonyContext): void {
  const { state } = context;
  if (state.clock.step % 36 !== 0) return;
  const reactors = standing(state, 'reactor');
  if (reactors.length === 0 || state.supply.nextShipDay !== null) return;
  if (state.supply.reactorKits > 0) return;
  if (eventsOf(state, 'milestone').some((event) => event.text.startsWith(FUEL_LEFT))) return;
  const years = fuelYears(context);
  if (years > WARN_YEARS) return;
  const { solar, steady, reactors: made } = measurePowerSupply(context);
  const share = made / Math.max(1, solar + steady);
  record(state, {
    kind: 'milestone',
    weight: 2,
    text: `${FUEL_LEFT} ${countOf(Math.max(1, Math.round(years)), 'year')} of fuel left at this rate, and no ship will bring more.`,
    causes: [
      ...fuelEnds(state),
      {
        fact: `${Math.round(100 * share)}% of the power here comes from them.`,
      },
    ],
  });
}

export const maintenanceSystem: ColonySystem = {
  id: 'maintenance',
  purpose: 'Wears structures down, breaks them, and repairs them as far as hands and parts allow.',
  reads: [
    'clock',
    'people',
    'ship',
    'labor',
    'environment',
    'society',
    'rules',
    'shortages',
    'supply',
    'site',
    'power',
    'farm',
    'air',
    'metal',
  ],
  writes: ['structures', 'stocks', 'flows', 'people', 'society', 'log'],
  step(context) {
    const { state } = context;
    if (living(state).length === 0) return;
    warnAboutFuel(context);
    const { factor, reason } = wearFactor(context);
    const seaWear = wearAtSea(context);
    const occupied = new Set<number>();
    for (const person of living(state)) {
      const home = currentHome(person);
      if (home !== null) occupied.add(home);
      // A house that someone waits to go back to is still worth repairing.
      if (person.claim !== null) occupied.add(person.claim);
    }
    const hands = state.labor.coverage.engineer;
    // When parts run out, what keeps people alive gets them first.
    const scarce = state.shortages.parts !== undefined;
    const chance = luckOfEach(context, 'failure');
    const order = state.structures
      .filter((structure) => structure.status !== 'ruined')
      .sort((a, b) => typeOf(a).priority - typeOf(b).priority || a.id - b.id);

    const flow = (state.flows.upkeep ??= emptyStocks());
    const { stocks } = state;
    const share = STEP_DAYS / DAYS_PER_YEAR;
    const before = flow.parts;
    clearWrecks(context);
    const loads = reactorLoads(context);
    for (const structure of order) {
      // Something earlier in the list may have needed its machines.
      if (isGone(structure)) continue;
      const type = typeOf(structure);
      const needed = isNeeded(context, structure, occupied);
      let care = 0;
      if (needed) {
        const parts = type.parts * 0.022 * share;
        const electronics = electronicsFor(state, structure.kind) * 0.025 * share;
        const supplied = Math.min(
          1,
          state.stocks.parts / Math.max(parts, 1e-9),
          0.4 + 0.6 * Math.min(1, state.stocks.electronics / Math.max(electronics, 1e-9)),
          scarce && type.priority > 3 ? 0.3 : 1,
        );
        // The same as `move`, written out because it happens for every machine in every step.
        const usedParts = Math.min(stocks.parts, parts * supplied);
        const usedElectronics = Math.min(stocks.electronics, electronics * supplied);
        stocks.parts = Math.max(0, stocks.parts - usedParts);
        stocks.electronics = Math.max(0, stocks.electronics - usedElectronics);
        flow.parts -= usedParts;
        flow.electronics -= usedElectronics;
        care = supplied * hands;
      }
      // A reactor ends with its fuel, and that burns as fast as the town needs it.
      const wear =
        structure.kind === 'reactor'
          ? (share / type.lifetimeYears) * (loads.get(structure) ?? 0)
          : (share / (type.lifetimeYears * structure.durability)) *
            (seaWear?.factorOf(structure, factor) ?? factor) *
            (2.4 - 1.4 * care);
      structure.condition = clamp(structure.condition - wear, 0, 1);

      if (structure.status === 'broken') {
        repair(context, structure, hands, needed, occupied);
        continue;
      }
      const worth = structure.kind === 'raft' ? 0.5 : 0.4;
      if (structure.condition < worth && needed && structure.kind !== 'reactor') {
        overhaul(context, structure, hands);
      }
      if (structure.condition <= EMPTY_AT) {
        retire(context, structure, needed);
        continue;
      }
      const worn = 1 - structure.condition;
      const { storm } = state.environment;
      const gusts = structure.kind === 'wind-turbine' ? (storm?.force ?? 0) : 0;
      const rate =
        type.failuresPerYear *
        factor *
        (0.5 + 4.5 * worn * worn) *
        (1.8 - 0.8 * care) *
        (1 + STORM_ON_TURBINES * gusts);
      if (
        happensWithin(chance(structure.id).uniform(), rate, STEP_DAYS) &&
        !isUndone(context, 'failure', structure.id)
      ) {
        const causes: EventCause[] = [];
        if (storm && gusts > 0.2) causes.push({ event: storm.event });
        if (care < 0.6) {
          causes.push(...shortageCause(state, 'parts'), ...shortageCause(state, 'electronics'));
          if (hands < 0.6) {
            causes.push(...fewHands(context));
          }
        }
        // What is used up in a reactor is its fuel, and the town speaks of that on its own.
        if (worn > 0.45 && structure.kind !== 'reactor') {
          const years = Math.round((state.clock.day - structure.builtDay) / DAYS_PER_YEAR);
          causes.push(...scarceYears(state), {
            fact: `${structureName(structure)} is ${years} years old and badly worn.`,
          });
        }
        const atSea = structure.kind === 'raft' ? seaWear?.reasonOf(structure) : undefined;
        causes.push({ fact: atSea ?? reason });
        const left = structuresOf(state, structure.kind).length - 1;
        const vital = type.priority <= 3;
        const label = type.label.toLowerCase();
        breakStructure(
          context,
          structure,
          causes,
          structure.kind === 'raft'
            ? `A joint of ${structureName(structure)} breaks.`
            : `${structureName(structure)} breaks down.${
                !vital || left > 1
                  ? ''
                  : left === 1
                    ? ` Only one ${label} still runs.`
                    : ` No ${label} runs now.`
              }`,
          vital &&
            structure.kind !== 'raft' &&
            left <= 1 &&
            (left === 0 || !warnedAbout(state, structure.kind))
            ? 1
            : 0,
        );
      }
    }
    keepWorn(context, before - flow.parts);
  },
};

/** The last time that parts ran out. A machine that is worn now was not rebuilt then. */
function scarceYears(state: ColonyState): EventCause[] {
  const event = eventsOf(state, 'shortage').findLast((entry) => entry.text === PARTS_RUN_OUT);
  return event && state.clock.day - event.day < 9 * DAYS_PER_YEAR ? [{ event: event.id }] : [];
}

/** The engineer who has repaired something. They take turns, one after another. */
function repairer(state: ColonyState, { id }: Structure): Person | undefined {
  const inBed = new Set(state.ship?.sick.map(({ person }) => person));
  const engineers = living(state).filter(
    (person) => person.occupation === 'engineer' && !inBed.has(person.id),
  );
  return engineers[(id + state.clock.step) % Math.max(1, engineers.length)];
}

/** Share of a repair that is done in one step. */
function repairSpeed(structure: Structure, hands: number): number {
  // A small job takes a step or two when there are hands, a big one a season.
  const speed = clamp(170 / typeOf(structure).labor, 0.12, 0.9) * (structure.improvised ? 0.4 : 1);
  return speed * (0.1 + 0.9 * hands);
}

/** Steps until something broken works again, or Infinity while nobody has begun. */
export function repairSteps(structure: Structure, hands: number): number {
  if (structure.repair <= 0) return Infinity;
  return Math.ceil((1 - structure.repair) / repairSpeed(structure, hands));
}

function repair(
  context: ColonyContext,
  structure: Structure,
  hands: number,
  needed: boolean,
  occupied: ReadonlySet<number>,
): void {
  const { state } = context;
  const type = typeOf(structure);
  const downDays = state.clock.day - (structure.timeline.at(-1)?.day ?? state.clock.day);
  const parts = type.parts * 0.07;
  const electronics = electronicsFor(state, structure.kind) * 0.12;
  // Machines that run without their electronics never run well.
  let improvised = structure.improvised;
  if (needed && structure.repair === 0) {
    if (state.stocks.parts < parts || state.stocks.electronics < electronics) {
      salvage(context, structure, parts, electronics, occupied);
    }
    if (state.stocks.parts >= parts && state.stocks.electronics >= electronics) {
      move(state, 'repairs', { parts: -parts, electronics: -electronics });
      keepWorn(context, parts);
      structure.repair = 0.01;
      improvised = false;
    } else if (
      type.priority <= 3 &&
      state.stocks.parts >= parts * 2.5 &&
      luck(context, 'improvise', structure.id).chance(0.1 + 0.25 * state.society.technology)
    ) {
      move(state, 'repairs', { parts: -parts * 2.5 });
      keepWorn(context, parts * 2.5);
      structure.repair = 0.01;
      improvised = true;
    }
    structure.improvised = improvised;
    const broken = structure.timeline.at(-1);
    if (structure.repair > 0 && broken) broken.workFrom = state.clock.day;
  }
  if (structure.repair > 0) {
    structure.repair += repairSpeed(structure, hands);
    if (structure.repair >= 1) {
      const event = structure.brokenBy;
      setStatus(state, structure, 'working');
      structure.repair = 0;
      // A new pump brings no new fuel.
      if (structure.kind !== 'reactor') {
        structure.condition = Math.max(structure.condition, improvised ? 0.3 : 0.5);
      }
      const first = improvised && !state.log.some((entry) => entry.text.endsWith(BY_HAND));
      // Where the town stood on the day of the landing, people speak only of what all depended on.
      const wasVital = event !== null && state.log[event]!.weight > 0;
      const who = state.ship || wasVital ? repairer(state, structure) : undefined;
      record(state, {
        kind: 'repaired',
        weight: first ? 1 : 0,
        text: improvised
          ? `${structureName(structure)} ${BY_HAND}`
          : who
            ? `${who.name} has repaired ${structureName(structure)}.`
            : `${structureName(structure)} works again.`,
        causes: [
          ...(event === null ? [{ fact: 'Repair finished.' }] : [{ event }]),
          ...(improvised ? shortageCause(state, 'electronics') : []),
        ],
        ...(who ? { people: [who.id] } : {}),
        structures: [structure.id],
      });
      structure.brokenBy = null;
      return;
    }
  }
  if (downDays > 900 || structure.condition <= 0.02) {
    const causes: EventCause[] = [
      ...(structure.brokenBy === null ? [] : [{ event: structure.brokenBy }]),
      ...shortageCause(state, 'electronics'),
      ...shortageCause(state, 'parts'),
    ];
    ruinStructure(
      context,
      structure,
      'fallen',
      causes.length > 0 ? causes : [{ fact: 'Nobody needed it any more.' }],
      `${structureName(structure)} is given up.`,
      'abandoned',
    );
  }
}

/** What the log says when spare parts run out. */
export const PARTS_RUN_OUT = 'Spare parts are running out.';

const BY_HAND = 'runs again without its electronics. Someone has to watch it day and night.';

function isGone(structure: Structure): boolean {
  return structure.status === 'ruined';
}

/** True when the log has already said that this kind of machine is down to its last one. */
function warnedAbout(state: ColonyState, kind: StructureKind): boolean {
  for (let i = state.log.length - 1; i >= 0; i -= 1) {
    const event = state.log[i];
    if (!event || state.clock.day - event.day > 1500) return false;
    const [id] = event.structures;
    if (event.kind !== 'failure' || event.weight === 0 || id === undefined) continue;
    if (state.structures[id]?.kind === kind) return true;
  }
  return false;
}

/** Share of a structure's machines that still fit somewhere else. */
const SALVAGED_SHARE = 0.4;

/**
 * Takes something apart so that something vital can run again.
 *
 * It gives up what is already broken first, then empty houses, then what the
 * colony can live without the longest.
 */
function salvage(
  context: ColonyContext,
  target: Structure,
  parts: number,
  electronics: number,
  occupied: ReadonlySet<number>,
): void {
  const { state } = context;
  const type = typeOf(target);
  if (type.priority > 3) return;
  const working = structuresOf(state, target.kind).length;
  const all = state.structures.filter(
    (structure) => structure.kind === target.kind && structure.status !== 'ruined',
  ).length;
  if (working > all * 0.6) return;
  const yields = (structure: Structure): boolean => {
    const share = SALVAGED_SHARE * (0.4 + 0.6 * structure.condition);
    return (
      state.stocks.parts + typeOf(structure).parts * share >= parts &&
      state.stocks.electronics + structure.electronics * share >= electronics
    );
  };
  // Greenhouses that the colony needs to eat, with a little margin for a bad harvest.
  const fed = Math.ceil((living(state).length * 1.15) / GREENHOUSE_FEEDS);
  const rank = (structure: Structure): number => {
    const kind = typeOf(structure);
    if (structure.id === target.id || structure.status === 'ruined') return -1;
    if (isLastFoundry(context, structure.kind)) return -1;
    // Never one vital machine for another that matters less.
    const spare = structure.kind === target.kind || kind.priority > type.priority;
    if (structure.status === 'broken' && structure.repair === 0) {
      return spare ? 100 + kind.priority : -1;
    }
    if (kind.priority <= 3) return -1;
    // Beds that still feed people are not spare parts, whatever else stands still.
    if (structure.kind === 'greenhouse' && structuresOf(state, 'greenhouse').length <= fed) {
      return -1;
    }
    if (structure.kind === 'house') return occupied.has(structure.id) ? -1 : 50;
    return kind.priority;
  };
  let victim: Structure | null = null;
  for (const structure of state.structures) {
    if (rank(structure) < 0 || !yields(structure)) continue;
    if (victim === null || rank(structure) > rank(victim)) victim = structure;
  }
  if (victim === null) return;
  const stood = victim.status === 'working';
  const share = SALVAGED_SHARE * (0.4 + 0.6 * victim.condition);
  move(state, 'salvaged', {
    parts: typeOf(victim).parts * share,
    electronics: victim.electronics * share,
  });
  ruinStructure(
    context,
    victim,
    'taken apart',
    [
      ...(target.brokenBy === null ? [] : [{ event: target.brokenBy }]),
      ...shortageCause(state, 'electronics'),
      ...shortageCause(state, 'parts'),
      { fact: 'There were no spares left.' },
    ],
    stood
      ? `${structureName(victim)} is taken apart so that ${structureName(target)} can run again.`
      : `Nobody can repair ${structureName(victim)}, so it is taken apart for ${structureName(target)}.`,
    'abandoned',
    state.log.some(
      (event) => event.text.includes(' taken apart ') && state.clock.day - event.day < 1500,
    )
      ? 0
      : 1,
  );
}

/** Share of the work for engineers that has to be done before they rebuild what is worn (invented). */
const HANDS_TO_REBUILD = 0.7;

/** Why there are too few engineers. */
function fewHands(context: ColonyContext): EventCause[] {
  return [
    ...mainLoss(context.state, 9 * DAYS_PER_YEAR, 0.15),
    ...raysAbove(context),
    { fact: 'Too few engineers are left to look after the machines.' },
  ];
}

/** Takes a worn structure apart and rebuilds it, which costs about a third of a new one. */
function overhaul(context: ColonyContext, structure: Structure, hands: number): void {
  const { state } = context;
  const type = typeOf(structure);
  const parts = type.parts * 0.3;
  const electronics = electronicsFor(state, structure.kind) * 0.35;
  // A careful council keeps parts back for the machines that keep everyone alive.
  const reserve = type.priority > 2 ? 9_000 * state.society.caution : 0;
  if (
    hands < HANDS_TO_REBUILD ||
    state.stocks.parts < parts * 1.6 + reserve ||
    state.stocks.electronics < electronics * 1.3
  )
    return;
  if (!luck(context, 'overhaul', structure.id).chance(0.12)) return;
  move(state, 'overhauls', { parts: -parts, electronics: -electronics });
  keepWorn(context, parts);
  structure.condition = 0.94;
  structure.improvised = false;
  record(state, {
    kind: 'repaired',
    weight: 0,
    text:
      structure.kind === 'heat-well'
        ? `${structureName(structure)} is drilled deeper, into rock that is still hot.`
        : `${structureName(structure)} is overhauled.`,
    causes: [
      {
        fact:
          structure.kind === 'heat-well'
            ? 'A well cools the rock around it a little every year.'
            : 'It was worn, and there were parts and hands to rebuild it.',
      },
    ],
    structures: [structure.id],
  });
}

function retire(context: ColonyContext, structure: Structure, needed: boolean): void {
  const { state } = context;
  const name = structureName(structure);
  if (structure.kind === 'reactor') {
    ruinStructure(
      context,
      structure,
      'spent',
      fuelEnds(state),
      `${name} has burned the last of its fuel.${afterLastReactor(context, structure)}`,
    );
    return;
  }
  const causes: EventCause[] = needed
    ? [
        ...shortageCause(state, 'parts'),
        ...shortageCause(state, 'electronics'),
        ...(state.labor.coverage.engineer < HANDS_TO_REBUILD ? fewHands(context) : []),
      ]
    : [{ fact: 'Nobody has lived or worked there for years.' }];
  ruinStructure(
    context,
    structure,
    'fallen',
    causes.length > 0 ? causes : [{ fact: `${name} wore out before anyone could rebuild it.` }],
    needed ? `${name} is worn out.` : `${name} falls into ruin, empty.`,
    'worn-out',
    needed ? 1 : 0,
  );
}

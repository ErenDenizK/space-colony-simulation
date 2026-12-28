/**
 * Says whether a stored colony has every part that the rules of today read.
 *
 * The shared colony outlives the rules that founded it. A part that nobody filled in would turn
 * into "not a number" years later, so a colony that is handed over is compared with an example.
 */

import { PRESETS } from '../planet/presets.ts';
import { runColonyUntil } from './engine.ts';
import type {
  Growth,
  HomeShip,
  Master,
  AfloatState,
  Blight,
  Blow,
  Choice,
  ColonyEvent,
  ColonyState,
  Experiment,
  Field,
  Friendship,
  MetalState,
  Outbreak,
  Partnership,
  PastBlight,
  Person,
  Project,
  Quarrel,
  Rule,
  Shortage,
  Spell,
  Spores,
  Storm,
} from './types.ts';

/*
 * One of each thing that a new colony does not have yet. Its values mean nothing. The compiler
 * asks for every new field here, and that is the moment to think of `UPGRADES` as well.
 */
const SHORTAGE: Shortage = {
  startedDay: 0,
  event: 0,
  opened: 0,
  depth: 0,
  told: 0,
  first: 0,
  calmSteps: 0,
};
const STORM: Storm = {
  event: 0,
  startDay: 0,
  endDay: 0,
  opticalDepth: 0,
  force: 0,
  strength: 0,
};
const BLOW: Blow = { event: 0, day: 0, strength: 0 };
const FIELD: Field = { day: 0, meters: 0, degrees: 0 };
const BLIGHT: Blight = {
  event: 0,
  startedDay: 0,
  endDay: 0,
  share: 0,
  disease: '',
  great: false,
  turns: [{ day: 0, share: 0 }],
};
const PAST_BLIGHT: PastBlight = { source: 0, event: 0, startDay: 0, endDay: 0, share: 0 };
const SPORES: Spores = { disease: '', event: 0, endDay: 0 };
const OUTBREAK: Outbreak = { event: 0, name: '', endDay: 0, spread: 0, lethality: 0 };
const SPELL: Spell = { person: 0, from: 0, until: 0, days: 0 };
const GROWTH: Growth = { day: 0, labor: 0 };
const SHIP: HomeShip = {
  beds: 0,
  kilowatts: 0,
  until: 0,
  leaves: 'home',
  isOver: false,
  filterDays: 0,
  hold: 0,
  panels: 0,
  plan: {},
  aboard: 0,
  days: [{ day: 0, aboard: 0, filterDays: 0, holdTonnes: 0 }],
  unloading: [SPELL],
  warned: null,
  halts: [{ from: 0, until: null, kind: 'house', needed: 0, why: 'slow' }],
  sick: [{ person: 0, event: 0, until: 0 }],
  ended: null,
};
const PROJECT: Project = {
  id: 0,
  kind: 'house',
  plot: 0,
  number: 1,
  begunDay: 0,
  lead: 0,
  crew: 1,
  spells: [SPELL],
  growth: [GROWTH],
  manner: { homes: 'farms', depth: 'dig' },
  laborDone: 0,
  haul: 0,
  decision: 0,
};
const RULE: Rule = {
  kind: 'distance',
  since: 0,
  until: null,
  lastBlow: 0,
  event: 0,
  reason: 0,
  dead: 0,
  author: null,
  dropped: null,
  droppedBy: null,
  memory: 0,
};
const METAL: MetalState = { told: 0, first: 0, least: 0, scarce: null, halted: null };
const AFLOAT: AfloatState = { waveMeters: 0, stormSeen: null };
const FRIENDSHIP: Friendship = { a: 0, b: 0, ground: 'ship', strength: 0, from: 0, until: null };
const QUARREL: Quarrel = { a: 0, b: 0, since: 0, until: null, event: 0, over: 0 };
const CHOICE: Choice = {
  fork: 'course',
  way: 'grow',
  since: 0,
  bound: 0,
  until: null,
  event: 0,
  votes: 0,
  against: 0,
  custom: false,
  regret: null,
};
const MASTER: Master = { occupation: 'engineer', person: 0, gapUntil: null, event: null };
const EVENT: ColonyEvent = {
  id: 0,
  day: 0,
  kind: 'landing',
  weight: 0,
  text: '',
  causes: [],
  people: [],
  structures: [],
};
const BOND: Partnership = { id: 0, from: 0, until: null, end: null };
const END: NonNullable<Person['end']> = { day: 0, kind: 'died', cause: null, event: 0 };

/** Long enough for a new colony to have its first line of statistics. */
const EXAMPLE_DAYS = 100;

/** Books that are open for entries of any name, each with what one entry looks like. */
function bookLike<T>(book: object, entry: T): Record<string, T> {
  return Object.fromEntries(Object.keys(book).map((key) => [key, entry]));
}

/**
 * A new colony under the rules of today that has everything a colony can have: a shortage of
 * whatever `state` runs short of, a storm, a sick harvest, friends, a quarrel, and a grave.
 */
export function exampleFor(experiment: Experiment, state: ColonyState): ColonyState {
  const example = runColonyUntil(experiment, EXAMPLE_DAYS).state;
  const { environment, farm, people, site, society, stocks, structures, ties } = example;
  return {
    ...example,
    environment: { ...environment, storm: STORM, storms: [STORM], quakes: [BLOW], flares: [BLOW] },
    site: { ...site, fields: [FIELD] },
    farm: { ...farm, blight: BLIGHT, lastBlight: BLIGHT, spores: SPORES, past: [PAST_BLIGHT] },
    people: [
      {
        ...people[0]!,
        partners: [BOND],
        alone: [{ since: 0, until: null }],
        end: END,
        parents: [0],
      },
    ],
    flows: bookLike(state.flows, stocks),
    structures: [{ ...structures[0]!, spells: [SPELL], growth: [GROWTH], manner: PROJECT.manner }],
    ship: { ...SHIP, plan: state.ship?.plan ?? {} },
    projects: [PROJECT],
    society: { ...society, strike: { event: 0, endDay: 0 }, outbreak: OUTBREAK },
    rules: [RULE],
    metal: METAL,
    ways: {
      past: [CHOICE],
      firstHouses: 0,
      masters: [MASTER],
      dark: { event: 0, endDay: 0 },
    },
    afloat: AFLOAT,
    ties: { ...ties, friendships: [FRIENDSHIP], quarrels: [QUARREL] },
    shortages: bookLike(state.shortages, SHORTAGE),
    log: [EVENT],
    outcome: { kind: 'alive', day: 0, event: 0 },
  };
}

function missing(model: unknown, value: unknown, path: string): string | null {
  if (typeof model !== 'object' || model === null) return value === undefined ? path : null;
  // A part can be null today and hold something tomorrow.
  if (typeof value !== 'object' || value === null) return value === undefined ? path : null;
  if (Array.isArray(model)) {
    const [first] = model as unknown[];
    if (first === undefined || !Array.isArray(value)) return null;
    for (const [index, entry] of (value as unknown[]).entries()) {
      const found = missing(first, entry, `${path}.${index}`);
      if (found) return found;
    }
    return null;
  }
  for (const [key, part] of Object.entries(model)) {
    const found = missing(part, (value as Record<string, unknown>)[key], `${path}.${key}`);
    if (found) return found;
  }
  return null;
}

/** Says which part a stored colony lacks although the rules of today may read it, or null. */
export function missingPart({
  experiment,
  state,
}: {
  experiment: Experiment;
  state: ColonyState;
}): string | null {
  const { id, parameters } = experiment.planet;
  const preset = PRESETS.find((planet) => planet.id === id);
  return (
    (preset ? missing(preset.parameters, parameters, 'planet') : null) ??
    missing(exampleFor(experiment, state), state, 'state')
  );
}

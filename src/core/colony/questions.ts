/** Questions that a visitor can ask about a colony: what if one thing had been different? */

import { clamp } from '../math.ts';
import { deriveSupply } from '../planet/orbits.ts';
import { structureName, typeOf } from './colony.ts';
import { EVENT_TYPES, isYours } from './events.ts';
import { beginningOf } from './systems/farm.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyEvent,
  type ColonyState,
  type Experiment,
  type Intervention,
} from './types.ts';

/** One thing that could have been different from one day on. */
export interface Question {
  /** The last day that both futures share. */
  readonly day: number;
  /** The end of a sentence that begins with "What if, in year 40,". */
  readonly text: string;
  /** A name for the other future, such as "With the ship". */
  readonly label: string;
  readonly intervention: Intervention;
  /**
   * The day after which luck may differ when the question is asked again. A question about a
   * storm makes sense only where the storm comes, so there luck changes after it.
   */
  readonly luckDay: number;
}

/** Spare parts and electronics on a ship that somebody sends, in tonnes. */
export const SPARES_TONNES = 40;
/** People on such a ship, as a share of those who live there. */
export const SHIP_SHARE = 0.25;
/** Days before a breakdown on which the machine is replaced, so that nobody misses it. */
const IN_TIME_DAYS = 90;
/** Days after a blow for which "What if?" still means the blow. */
const FRESH_DAYS = 240;

function endsShips(event: ColonyEvent): boolean {
  return event.kind === 'support-changed' && event.weight === 3;
}

/** Whether ships still came on a day. */
export function shipsCome(
  { log }: ColonyState,
  { planet, interventions }: Experiment,
  day: number,
): boolean {
  if (deriveSupply(planet.parameters) === null) return false;
  // A visitor can end them as well, and the log calls that a deed.
  if (interventions.some((deed) => deed.kind === 'end-ships' && deed.day <= day)) return false;
  return !log.some((event) => event.day <= day && endsShips(event));
}

export function peopleOn({ people }: ColonyState, day: number): number {
  return people.filter(({ arrivedDay, end }) => arrivedDay <= day && (!end || end.day > day))
    .length;
}

/** Whether what the town will be built of still lay in the hold of the ship on a day. */
function hasCrates({ ship }: ColonyState, day: number): boolean {
  return (ship?.days.findLast((one) => one.day <= day)?.holdTonnes ?? 0) > 0;
}

/** The last step that ends before or on a day. */
export function stepOf(day: number): number {
  return Math.max(0, Math.floor(day / STEP_DAYS) * STEP_DAYS);
}

/** Puts a change into words, or null where it makes no sense in this run. */
export function ask(state: ColonyState, day: number, intervention: Intervention): Question | null {
  const say = (text: string, label: string, luckDay = day): Question => ({
    day,
    text,
    label,
    intervention,
    luckDay,
  });
  switch (intervention.kind) {
    case 'send-ship': {
      const { people = 0, tonnes = 0, reactors = 0 } = intervention;
      if (reactors > 0)
        return say(
          `a ship had brought ${reactors === 1 ? 'a reactor' : `${reactors} reactors`}?`,
          'With new reactors',
        );
      return people > 0
        ? say(`a ship had brought ${people} more people?`, 'With the ship')
        : say(
            `a ship had brought ${tonnes} tonnes of spare parts and electronics?`,
            'With the spares',
          );
    }
    case 'end-ships':
      return say('no ship had ever come again?', 'Without ships');
    case 'keep-ships': {
      const cut = state.log.some(
        (event) => event.day === intervention.day && event.kind === 'support-changed',
      );
      return say(
        'the ships had never stopped coming?',
        'With all ships',
        cut ? intervention.day : day,
      );
    }
    case 'send-home':
      return say('half of the people had gone home?', 'With half of them');
    case 'burn-stores':
      return say(
        hasCrates(state, day)
          ? 'a fire had burned the machines and the spare parts in their ship?'
          : 'a fire had burned all their spare parts?',
        'After the fire',
      );
    case 'other-luck':
      return say('only luck had been different?', 'With other luck');
    case 'lose-ship':
      return say('the next ship had been lost?', 'Without that ship');
    case 'start-storm':
      return say('a great storm had risen?', 'With the storm');
    case 'start-flare':
      return say('the star had thrown a great flare at them?', 'With the flare');
    case 'shake-ground':
      return say('a violent quake had shaken them?', 'With the quake');
    case 'start-outbreak':
      return say('an illness had come that no medicine stops?', 'With the illness');
    case 'renew':
    case 'break-machine':
    case 'tear-wall':
    case 'strike': {
      const { kind, structure } = intervention;
      const one = structure === undefined ? undefined : state.structures[structure];
      if (!one || one.builtDay > day) return null;
      const name = structureName(one);
      if (kind === 'renew')
        return say(`they had replaced ${name}?`, `With a new ${typeOf(one).label.toLowerCase()}`);
      if (kind === 'break-machine') return say(`${name} had broken down?`, 'With the breakdown');
      return kind === 'tear-wall'
        ? say(`a wall of ${name} had torn open?`, 'With the torn wall')
        : say(`a stone from the sky had hit ${name}?`, 'With the impact');
    }
    case 'spare': {
      const event = state.log.find(
        ({ day, kind, weight }) =>
          day === intervention.day && weight > 0 && EVENT_TYPES[kind].without,
      );
      return event ? say(...EVENT_TYPES[event.kind].without!, intervention.day) : null;
    }
    default:
      return null;
  }
}

/** The question whether something had to happen, or null where nobody could have changed it. */
export function questionAbout(state: ColonyState, event: ColonyEvent): Question | null {
  // The step before the one in which it happened.
  const day = event.day - STEP_DAYS;
  // What a visitor did is asked about by leaving it out, and that future is there already.
  if (day < 0 || isYours(event)) return null;
  if (event.kind === 'support-changed')
    return ask(state, day, { day: event.day, kind: 'keep-ships' });
  if (event.kind === 'failure' || event.kind === 'worn-out') {
    const [structure] = event.structures;
    const before = stepOf(event.day - IN_TIME_DAYS);
    if (structure === undefined) return null;
    return ask(state, before, { day: before + STEP_DAYS, kind: 'renew', structure });
  }
  if (!EVENT_TYPES[event.kind].without || event.weight === 0) return null;
  if (event.kind === 'blight') {
    // Its loss is told later than its beginning, and only the beginning can be spared.
    const first = beginningOf(state, event);
    if (first !== event) return questionAbout(state, first);
  }
  return ask(state, day, { day: event.day, kind: 'spare' });
}

/** What could have been different from a day on. Empty once nobody is left. */
export function questionsAt(
  state: ColonyState,
  experiment: Experiment,
  shownDay: number,
): Question[] {
  const day = stepOf(shownDay);
  const people = peopleOn(state, day);
  if (people === 0 || day >= (state.outcome?.day ?? Infinity) - STEP_DAYS) return [];
  const next = day + STEP_DAYS;
  const blow = state.log
    .filter((event) => event.day <= shownDay && event.day > shownDay - FRESH_DAYS)
    .filter((event) => event.weight > 0)
    .sort((a, b) => b.weight - a.weight || b.day - a.day)
    .map((event) => questionAbout(state, event))
    .find((question) => question !== null);
  const ships = shipsCome(state, experiment, day);
  // The promise changes something only where somebody broke it.
  const broken = state.log.some((event) => event.day > day && event.kind === 'support-changed');
  const changes: (Intervention | false)[] = [
    { day: next, kind: 'send-ship', people: Math.max(6, Math.round(people * SHIP_SHARE)) },
    { day: next, kind: 'send-ship', tonnes: SPARES_TONNES },
    ships && { day: next, kind: 'end-ships' },
    ships && broken && { day: next, kind: 'keep-ships' },
    { day: next, kind: 'send-home', share: 0.5 },
    { day: next, kind: 'burn-stores' },
    { day, kind: 'other-luck', seed: 1 },
  ];
  return [blow, ...changes.map((change) => (change ? ask(state, day, change) : null))].filter(
    (question) => question !== null && question !== undefined,
  );
}

/** The same experiment with one thing changed, or with other luck, or with both. */
export function askedOf(
  experiment: Experiment,
  question: Question,
  changed: boolean,
  luck: number | null,
): Experiment {
  const interventions = [...experiment.interventions];
  if (changed) interventions.push(question.intervention);
  if (luck !== null) interventions.push({ day: question.luckDay, kind: 'other-luck', seed: luck });
  return { ...experiment, interventions };
}

/** Short names of the changes for the address of the page. */
const SHORT = {
  people: 'send-ship',
  spares: 'send-ship',
  noships: 'end-ships',
  ships: 'keep-ships',
  half: 'send-home',
  fire: 'burn-stores',
  renew: 'renew',
  spare: 'spare',
  luck: 'other-luck',
  reactors: 'send-ship',
  lost: 'lose-ship',
  storm: 'start-storm',
  flare: 'start-flare',
  quake: 'shake-ground',
  illness: 'start-outbreak',
  break: 'break-machine',
  tear: 'tear-wall',
  strike: 'strike',
} as const;

/** Writes a question as a short text without spaces, such as `14600_people_29`. */
export function writeQuestion({ day, intervention }: Question): string {
  const { kind } = intervention;
  if (kind === 'send-ship') {
    const { people = 0, tonnes = 0, reactors = 0 } = intervention;
    if (reactors > 0) return `${day}_reactors_${reactors}`;
    return people > 0 ? `${day}_people_${people}` : `${day}_spares_${tonnes}`;
  }
  const short = Object.entries(SHORT).find(([, long]) => long === kind)?.[0] ?? kind;
  const value =
    'structure' in intervention
      ? intervention.structure
      : kind === 'other-luck'
        ? intervention.seed
        : undefined;
  return value === undefined ? `${day}_${short}` : `${day}_${short}_${value}`;
}

/** Reads a text from `writeQuestion`. Null where it makes no sense in this run. */
export function readQuestion(state: ColonyState, text: string): Question | null {
  const match = /^(\d{1,6})_([a-z]+)(?:_(\d{1,6}))?$/.exec(text);
  if (!match) return null;
  const day = stepOf(Number(match[1]));
  const value = Number(match[3] ?? 0);
  if (peopleOn(state, day) === 0) return null;
  const next = day + STEP_DAYS;
  const short = match[2] as keyof typeof SHORT;
  switch (short) {
    case 'people':
      return ask(state, day, { day: next, kind: 'send-ship', people: clamp(value, 1, 500) });
    case 'spares':
      return ask(state, day, { day: next, kind: 'send-ship', tonnes: clamp(value, 1, 500) });
    case 'noships':
      return ask(state, day, { day: next, kind: 'end-ships' });
    case 'ships':
      return ask(state, day, { day: next, kind: 'keep-ships' });
    case 'half':
      return ask(state, day, { day: next, kind: 'send-home', share: 0.5 });
    case 'fire':
      return ask(state, day, { day: next, kind: 'burn-stores' });
    case 'renew':
      return ask(state, day, { day: next, kind: 'renew', structure: value });
    case 'reactors':
      return ask(state, day, { day: next, kind: 'send-ship', reactors: clamp(value, 1, 9) });
    case 'break':
    case 'tear':
    case 'strike':
      return ask(state, day, { day: next, kind: SHORT[short], structure: value });
    case 'lost':
    case 'storm':
    case 'flare':
    case 'quake':
    case 'illness':
    case 'spare':
      return ask(state, day, { day: next, kind: SHORT[short] });
    case 'luck':
      return ask(state, day, { day, kind: 'other-luck', seed: clamp(value, 1, 1000) });
    default:
      return null;
  }
}

/** The year in which a question is asked. A blow is named by the year in which it came. */
export function yearAsked({ day, intervention }: Question): number {
  return Math.floor(Math.max(day, intervention.day) / DAYS_PER_YEAR);
}

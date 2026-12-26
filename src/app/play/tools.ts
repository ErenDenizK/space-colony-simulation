/** The tools that a visitor can hold: ways of seeing, and ways of stepping in. */

import { commandsAt, type Command } from '../../core/colony/commands.ts';
import type { Question } from '../../core/colony/questions.ts';
import type { ColonyState, Experiment, Intervention, Structure } from '../../core/colony/types.ts';
import { statusAt } from '../../view/windows.ts';
import type { Thing } from './things.ts';

/** The eyes that have a key. Each of them has more than one look, and this is the plain one. */
export type SightKind = 'heat' | 'stores' | 'ground';

/** A way of seeing the same land. */
export interface Sight {
  readonly eye: SightKind | null;
  readonly name: string;
  readonly words: string;
}

export const SIGHTS: readonly Sight[] = [
  { eye: null, name: 'Daylight', words: 'As a person would see it.' },
  { eye: 'heat', name: 'Heat', words: 'How warm each wall, window, and person is.' },
  { eye: 'stores', name: 'Stores', words: 'What is left of food, spare parts, and water.' },
  { eye: 'ground', name: 'Ground', words: 'What the ground is made of.' },
];

export type DeedName =
  | 'break'
  | 'tear'
  | 'strike'
  | 'renew'
  | 'storm'
  | 'flare'
  | 'quake'
  | 'illness'
  | 'people'
  | 'spares'
  | 'reactors'
  | 'lose ship'
  | 'no ships';

/** Where a command of the core is given. A number is a structure. */
export type Recipient = 'sky' | 'star' | 'ground' | 'people' | 'pad' | number;

/** A way of stepping in. Only what reaches a colony from outside is here. What its people decide is theirs. */
export interface DeedTool {
  readonly name: DeedName;
  readonly words: string;
  /** What it does, for somebody who has not used it yet. After "Hold to" for a heavy one. */
  readonly effect: string;
  /** What is said once it has been done. */
  readonly did: string;
  /** To what it is done. A tool for a structure is used on one in the picture. */
  readonly at: Exclude<Recipient, number> | 'structure';
  readonly aims: boolean;
  /** Whether it takes away what nobody can make good. Then it has to be held, and not clicked. */
  readonly isHeavy: boolean;
}

const aimed = { at: 'structure', aims: true, isHeavy: false } as const;
const on = (at: Exclude<Recipient, number>, isHeavy = false) =>
  ({ at, aims: false, isHeavy }) as const;

export const DEED_TOOLS: readonly DeedTool[] = [
  {
    name: 'break',
    words: 'Break',
    effect: 'It stops until somebody mends it.',
    did: 'You broke it.',
    ...aimed,
  },
  {
    name: 'tear',
    words: 'Tear open',
    effect: 'tear one of its walls open',
    did: 'You tore a wall open.',
    ...aimed,
    isHeavy: true,
  },
  {
    name: 'strike',
    words: 'Strike',
    effect: 'let a stone from the sky hit it',
    did: 'You let a stone hit it.',
    ...aimed,
    isHeavy: true,
  },
  {
    name: 'renew',
    words: 'Renew',
    effect: 'It is as good as on its first day.',
    did: 'You made it new.',
    ...aimed,
  },
  {
    name: 'storm',
    words: 'Storm',
    effect: 'A great storm comes up.',
    did: 'You sent a storm.',
    ...on('sky'),
  },
  {
    name: 'flare',
    words: 'Flare',
    effect: 'The star flares up.',
    did: 'You let the star flare.',
    ...on('star'),
  },
  {
    name: 'quake',
    words: 'Quake',
    effect: 'The ground shakes under the town.',
    did: 'You shook the ground.',
    ...on('ground'),
  },
  {
    name: 'illness',
    words: 'Illness',
    effect: 'send an illness that no medicine stops',
    did: 'You sent an illness.',
    ...on('people', true),
  },
  {
    name: 'people',
    words: 'Send people',
    effect: 'A ship lands with volunteers.',
    did: 'You sent a ship with people.',
    ...on('pad'),
  },
  {
    name: 'spares',
    words: 'Send spares',
    effect: 'A ship lands with spare parts.',
    did: 'You sent a ship with spare parts.',
    ...on('pad'),
  },
  {
    name: 'reactors',
    words: 'Send reactors',
    effect: 'A ship lands with reactors.',
    did: 'You sent a ship with reactors.',
    ...on('pad'),
  },
  {
    name: 'lose ship',
    words: 'Lose a ship',
    effect: 'The next ship never arrives.',
    did: 'You took the next ship away.',
    ...on('pad'),
  },
  {
    name: 'no ships',
    words: 'End ships',
    effect: 'end the ships for good',
    did: 'You ended the ships.',
    ...on('pad', true),
  },
];

const NAMES: Partial<Record<Intervention['kind'], DeedName>> = {
  'break-machine': 'break',
  'tear-wall': 'tear',
  strike: 'strike',
  renew: 'renew',
  'start-storm': 'storm',
  'start-flare': 'flare',
  'shake-ground': 'quake',
  'start-outbreak': 'illness',
  'lose-ship': 'lose ship',
  'end-ships': 'no ships',
};

/** The tool that does what a question asks about, so that one deed has one name everywhere. */
export function toolFor({ intervention }: Pick<Question, 'intervention'>): DeedTool | undefined {
  const { kind } = intervention;
  const ship =
    kind === 'send-ship' &&
    (intervention.reactors ? 'reactors' : intervention.people ? 'people' : 'spares');
  const name = ship || NAMES[kind];
  return DEED_TOOLS.find((tool) => tool.name === name);
}

/** What the core has answered for the last day that somebody asked about. */
let asked: {
  readonly state: ColonyState;
  readonly day: number;
  readonly all: Map<Recipient, readonly Command[]>;
  /** Which tools can be used on structures of one kind in one state. */
  readonly alike: Map<string, ReadonlySet<DeedName>>;
} | null = null;

function answersOn(state: ColonyState, day: number): NonNullable<typeof asked> {
  if (asked?.state !== state || asked.day !== day)
    asked = { state, day, all: new Map(), alike: new Map() };
  return asked;
}

/**
 * What can be done on a day at one place. Many keys ask about the same day, and each answer looks at
 * the whole planet. A colony with another experiment is another state, so the state and the day say
 * enough.
 */
export function ordersAt(
  at: Recipient,
  state: ColonyState,
  experiment: Experiment,
  day: number,
): readonly Command[] {
  const { all } = answersOn(state, day);
  let orders = all.get(at);
  if (!orders) all.set(at, (orders = commandsAt(state, experiment, day, at)));
  return orders;
}

/**
 * The tools that can be used on a structure. All of one kind that are in one state are alike, so one
 * answer is enough for hundreds of them.
 */
export function toolsOnto(
  structure: Structure,
  state: ColonyState,
  experiment: Experiment,
  day: number,
): ReadonlySet<DeedName> {
  const { alike } = answersOn(state, day);
  const key = `${structure.kind} ${statusAt(structure, day)}`;
  let names = alike.get(key);
  if (!names) {
    const orders = ordersAt(structure.id, state, experiment, day);
    names = new Set(orders.flatMap((order) => toolFor(order)?.name ?? []));
    alike.set(key, names);
  }
  return names;
}

/** All tools that can do something on a day. */
export function toolsOn(state: ColonyState, experiment: Experiment, day: number): DeedTool[] {
  const useful = new Set<DeedName>();
  for (const structure of state.structures)
    for (const name of toolsOnto(structure, state, experiment, day)) useful.add(name);
  return DEED_TOOLS.filter(({ name, aims }) =>
    aims ? useful.has(name) : deedOf(name, null, state, experiment, day) !== null,
  );
}

/** Finds out what a tool would do on a day, or null where it can do nothing. */
export function deedOf(
  name: DeedName,
  thing: Thing | null,
  state: ColonyState,
  experiment: Experiment,
  day: number,
): Question | null {
  const { at } = DEED_TOOLS.find((tool) => tool.name === name)!;
  if (at === 'structure' && thing?.kind !== 'structure') return null;
  const place = at === 'structure' ? (thing as { structure: number }).structure : at;
  return ordersAt(place, state, experiment, day).find((one) => toolFor(one)?.name === name) ?? null;
}

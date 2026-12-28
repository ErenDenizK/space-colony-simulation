/**
 * What the report, the page, and the questions of a visitor have to know about each kind of event.
 *
 * What happens, and why, stands where a system calls `record`. This is the rest, and the compiler
 * asks for an entry for every kind. Most events need nothing special.
 */

import type { ColonyEvent, ColonyState, EventKind } from './types.ts';

/** The cause of everything that a visitor did. */
export const YOURS = 'You changed this.';

/** Whether a visitor made something happen, and not the world or the people. */
export function isYours({ causes }: Pick<ColonyEvent, 'causes'>): boolean {
  return causes.some((cause) => 'fact' in cause && cause.fact === YOURS);
}

/**
 * The first event of a kind in the log, which says what in this world does it. The later ones only
 * say what the town has counted. What a visitor did has a reason of its own.
 */
export function firstLike({ log }: Pick<ColonyState, 'log'>, event: ColonyEvent): ColonyEvent {
  if (isYours(event)) return event;
  return log.find((one) => one.kind === event.kind && !isYours(one)) ?? event;
}

export interface EventType {
  /** The first one is news of its own, so the telling sooner stops the clock for it. */
  first: boolean;
  /** The world itself deals this blow, so the telling says what in this world does it. */
  fromTheWorld: boolean;
  /**
   * When the story no longer tells of one more: after a few with the same `text`, or after a few
   * of this `kind`, whatever they are called. Null if each of them is news.
   */
  fades: 'text' | 'kind' | null;
  /** One and many of them, for "They came through 12 storms". Null if nobody counts them. */
  counted: readonly [one: string, many: string] | null;
  /**
   * For what chance brings: the end of "What if", and a name for the future without it. The system
   * has to ask `isSpared` before it lets chance strike. Null for what follows from something else.
   */
  without: readonly [text: string, label: string] | null;
  /**
   * For a blow that can end a colony: its name in a list, such as "a great fire", with how many
   * structures it hit. Null for everything else.
   */
  blow: ((event: ColonyEvent, hits: number) => string | null) | null;
  /** For what happens to machines: "5 workshops ..." when many go in one year. */
  machines: string | null;
}

const PLAIN: EventType = {
  first: false,
  fromTheWorld: false,
  fades: null,
  counted: null,
  without: null,
  blow: null,
  machines: null,
};

/** The name of a disease, as one of the lines about it gives it. */
function nameDisease({ text }: ColonyEvent): string | null {
  const name = /(?:^|\. )(?:An?|The) (.+?) (?:spreads|takes|took|is back)/.exec(text)?.[1];
  return name ? `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}` : null;
}

export const EVENT_TYPES: Readonly<Record<EventKind, EventType>> = {
  landing: PLAIN,
  giant: PLAIN,
  'ship-arrived': { ...PLAIN, fades: 'kind' },
  'ship-lost': {
    ...PLAIN,
    first: true,
    without: ['the ship had landed safely?', 'With a safe landing'],
  },
  'ship-missed': PLAIN,
  'support-changed': { ...PLAIN, first: true },
  storm: {
    ...PLAIN,
    first: true,
    fromTheWorld: true,
    fades: 'text',
    counted: ['storm', 'storms'],
    without: ['the storm had passed them by?', 'Without the storm'],
    blow: ({ text }) => (text.includes('dust') ? 'a great dust storm' : 'a great storm'),
  },
  'storm-ended': PLAIN,
  flare: {
    ...PLAIN,
    first: true,
    fromTheWorld: true,
    fades: 'text',
    counted: ['flare', 'flares'],
    without: ['the star had stayed calm?', 'Without the flare'],
    blow: (_, hits) => (hits > 1 ? `a flare that burned out ${hits} machines` : 'a great flare'),
  },
  quake: {
    ...PLAIN,
    first: true,
    fromTheWorld: true,
    fades: 'text',
    counted: ['quake', 'quakes'],
    without: ['the ground had not shaken?', 'Without the quake'],
    blow: (_, hits) => (hits > 1 ? `a quake that cracked ${hits} buildings` : 'a violent quake'),
  },
  impact: {
    ...PLAIN,
    first: true,
    fromTheWorld: true,
    without: ['the stone from the sky had missed them?', 'Without the impact'],
    blow: () => 'a hit by a small meteoroid',
  },
  slide: {
    ...PLAIN,
    first: true,
    fromTheWorld: true,
    without: ['the slope had held?', 'With a slope that holds'],
    blow: (_, hits) => (hits > 1 ? `a slide that took ${hits} buildings` : 'a slide'),
  },
  flood: {
    ...PLAIN,
    first: true,
    fromTheWorld: true,
    fades: 'kind',
    counted: ['flood', 'floods'],
    without: ['the water had stayed in its bed?', 'Without the flood'],
    blow: (_, hits) => (hits > 1 ? `a flood in ${hits} buildings` : 'a flood'),
  },
  drift: { ...PLAIN, first: true, fades: 'kind' },
  climate: { ...PLAIN, first: true },
  season: { ...PLAIN, counted: ['winter', 'winters'] },
  deposit: { ...PLAIN, first: true },
  built: PLAIN,
  moved: PLAIN,
  failure: { ...PLAIN, machines: 'break down' },
  repaired: PLAIN,
  abandoned: { ...PLAIN, machines: 'are given up' },
  'worn-out': { ...PLAIN, machines: 'are worn out' },
  cleared: PLAIN,
  shortage: { ...PLAIN, fades: 'text' },
  'shortage-ended': PLAIN,
  decision: PLAIN,
  blight: {
    ...PLAIN,
    first: true,
    fades: 'kind',
    counted: ['crop disease', 'crop diseases'],
    without: ['the blight had spared the greenhouses?', 'Without the blight'],
    blow: nameDisease,
  },
  fire: { ...PLAIN, blow: () => 'a great fire' },
  outbreak: {
    ...PLAIN,
    first: true,
    fades: 'kind',
    counted: ['wave of illness', 'waves of illness'],
    without: ['the illness had not come?', 'Without the illness'],
    blow: nameDisease,
  },
  'outbreak-ended': PLAIN,
  illness: PLAIN,
  'illness-ended': PLAIN,
  birth: PLAIN,
  death: PLAIN,
  departure: PLAIN,
  tie: PLAIN,
  unrest: { ...PLAIN, first: true },
  knowledge: { ...PLAIN, first: true },
  milestone: PLAIN,
  election: PLAIN,
  rule: PLAIN,
  intervention: PLAIN,
  end: PLAIN,
};

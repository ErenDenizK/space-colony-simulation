/**
 * What can be done at a place: at a house, a machine, a person, a stone, the sky, somebody's window,
 * the open land of a town, and a world where nobody lives yet.
 *
 * Every direction keeps its meaning everywhere, so that a hand can learn it: far up lies the way
 * out, below it what can be looked at, in the middle what helps, below that what changes things,
 * and far down the way in.
 */

import type { Intervention } from '../../core/colony/types.ts';
import { cardIn, deedsIn } from '../compared/cards.ts';
import type { Deed } from '../deeds.ts';
import type { IconName } from '../frost/icons.ts';
import { SCALE_WORDS, SCALES, type Scale } from '../play/eye.ts';
import type { Play } from '../play/play.ts';
import { DEED_TOOLS, type DeedName } from '../play/tools.ts';
import type { OfferName, Visit } from '../visit.ts';
import { townOn } from './town.ts';

/** The five directions, from the top down. */
export const OUT = 0;
export const LOOK = 1;
export const HELP = 2;
export const CHANGE = 3;
export const IN = 4;
export type Slot = typeof OUT | typeof LOOK | typeof HELP | typeof CHANGE | typeof IN;

/** What opens in the pane beside a place when its bead is touched. */
export type PageName = 'eyes' | 'hands' | 'compare' | 'ships' | 'residents' | 'worlds' | 'world';

export interface Bead {
  readonly slot: Slot;
  readonly icon: IconName;
  readonly words: string;
  /** What comes of it, for somebody who has not used it yet. */
  readonly hint: string;
  /** It opens this page, */
  readonly page?: PageName;
  /** or it does something at once. */
  readonly act?: () => void;
  readonly tool?: string;
  readonly isLit?: boolean;
  /** Whether it is what most visitors came for. */
  readonly isMain?: boolean;
}

export interface Subject {
  /** Whatever it is about. Another one is another piece of glass. */
  readonly key: string;
  readonly title: string;
  readonly state: string;
  readonly isTrouble: boolean;
  /** Whether a century is being worked out. */
  readonly isRunning?: boolean;
  readonly text: string;
  /** A second thought, more quietly. */
  readonly aside: string;
  readonly beads: readonly Bead[];
}

const ICONS: Record<DeedName, IconName> = {
  break: 'break',
  renew: 'renew',
  storm: 'storm',
  people: 'people',
  spares: 'ship',
  burn: 'fire',
  home: 'leave',
  'no ships': 'close',
  'all ships': 'ship',
};
export const iconOf = (name: DeedName): IconName => ICONS[name];

/** Which tool does the same as a deed. */
function toolOf(change: Intervention): DeedName | null {
  switch (change.kind) {
    case 'send-ship':
      return change.people ? 'people' : 'spares';
    case 'end-ships':
      return 'no ships';
    case 'keep-ships':
      return 'all ships';
    case 'send-home':
      return 'home';
    case 'burn-stores':
      return 'burn';
    case 'renew':
      return 'renew';
    case 'break-machine':
      return 'break';
    case 'start-storm':
      return 'storm';
    default:
      return null;
  }
}

const SLOTS: Partial<Record<DeedName, Slot>> = {
  renew: HELP,
  break: CHANGE,
  storm: CHANGE,
  home: CHANGE,
  burn: IN,
};

const SCALE_ICONS: Record<Scale, IconName> = {
  window: 'window',
  town: 'town',
  planet: 'planet',
  system: 'system',
};
const SCALE_HINTS: Record<Scale, string> = {
  window: 'Go down and look into a room.',
  town: 'Go down to the town.',
  planet: 'Rise until the whole planet is there.',
  system: 'Rise until the planet is a point among others.',
};

/** Everything that a subject is made from. */
export interface Context {
  readonly visit: Visit;
  readonly play: Play;
  /** What the page says to somebody new. */
  readonly greeting: string;
  /** What went wrong, if something did. */
  readonly trouble: string;
  /** Does something to the colony. */
  readonly stepIn: (deed: Deed) => void;
  readonly choosePerson: (person: number) => void;
  readonly chooseHouse: (house: number) => void;
}

const offered = (visit: Visit, name: OfferName) => visit.offers.find((one) => one.name === name);

/** The ways out and in from where the eye is, as beads. */
function ways({ visit, play }: Context): Bead[] {
  const { eye } = play;
  const at = SCALES.indexOf(eye.scale);
  const beads: Bead[] = [];
  const add = (slot: Slot, scale: Scale | undefined): void => {
    if (!scale || !eye.canGoTo(scale)) return;
    // The town knows whose window the way down leads to.
    const isKnown = scale === 'window' && visit.mainWords.startsWith('Go down to ');
    const words = isKnown ? visit.mainWords.slice('Go down to '.length) : SCALE_WORDS[scale];
    beads.push({
      slot,
      icon: SCALE_ICONS[scale],
      words: `${words[0]!.toUpperCase()}${words.slice(1)}`,
      hint: SCALE_HINTS[scale],
      act: () => eye.goTo(scale),
    });
  };
  add(OUT, SCALES[at + 1]);
  add(IN, SCALES[at - 1]);
  return beads;
}

/** A world on which nobody has landed. */
export function worldSubject(context: Context): Subject {
  const { visit, play, greeting, trouble } = context;
  const beads: Bead[] = [];
  if (visit.running)
    return {
      key: 'world',
      title: visit.base.name,
      state: '',
      isTrouble: false,
      isRunning: true,
      text: visit.mainWords,
      aside: '',
      beads,
    };
  if (play.eye.scale === 'system') beads.push(...ways(context));
  else {
    beads.push(...ways(context).filter(({ slot }) => slot === OUT));
    beads.push({
      slot: LOOK,
      icon: 'planet',
      words: 'Other worlds',
      hint: 'Known worlds, and those that nobody has seen.',
      page: 'worlds',
    });
    beads.push({
      slot: HELP,
      icon: 'change',
      words: 'Change it',
      hint: 'Its star, its air, its ground, and who goes there.',
      page: 'world',
    });
    const undo = offered(visit, 'undo');
    if (undo)
      beads.push({
        slot: CHANGE,
        icon: 'undo',
        words: 'Undo',
        hint: 'The world and the colony from before the change.',
        act: undo.act,
      });
    if (visit.isMainReady)
      beads.push({
        slot: IN,
        icon: 'land',
        words: visit.mainWords.replace(' with this change', ''),
        hint: greeting,
        isMain: true,
        act: () => visit.act(),
      });
  }
  return {
    key: 'world',
    title: visit.base.name,
    state: '',
    isTrouble: trouble !== '' || visit.isHopeless,
    text: trouble || visit.base.summary,
    aside: visit.isHopeless ? visit.mainWords : trouble ? '' : greeting,
    beads,
  };
}

/** The open land, or the planet of a colony seen from above. */
export function townSubject(context: Context): Subject {
  const { visit, play } = context;
  const { colony, other, shared, followed, run, day } = visit;
  const beads = ways(context);
  const { scale } = play.eye;
  if (scale === 'town')
    beads.push({
      slot: LOOK,
      icon: 'eyes',
      words: 'See',
      hint: 'Other ways of seeing the same land.',
      page: 'eyes',
      isLit: play.sight !== null,
    });
  if (play.tools.length > 0 && scale !== 'system')
    beads.push({
      slot: HELP,
      icon: 'hands',
      words: 'Step in',
      hint: 'Change something, and see what comes of it.',
      page: 'hands',
    });
  if (
    scale !== 'system' &&
    !shared &&
    !followed &&
    (other || visit.questions.length > 0 || visit.isOver)
  )
    beads.push({
      slot: CHANGE,
      icon: 'compare',
      words: 'What if',
      hint: 'One thing is different, and both futures stand side by side.',
      page: 'compare',
    });
  return {
    key: 'town',
    title: colony.name,
    state: '',
    isTrouble: false,
    text: run ? townOn(run.state, day) : '',
    aside: '',
    beads,
  };
}

/** The room behind the window that the eye has gone down to. */
export function windowSubject(context: Context): Subject {
  const { visit } = context;
  const { resident } = visit;
  const beads = ways(context);
  const another = offered(visit, 'another window');
  if (another)
    beads.push({
      slot: LOOK,
      icon: 'window',
      words: 'Another window',
      hint: 'Somebody else is at home as well.',
      act: another.act,
    });
  const follow = offered(visit, 'follow');
  if (follow)
    beads.push({
      slot: HELP,
      icon: 'follow',
      words: follow.text,
      hint: 'This life, from its first day here to its last.',
      act: follow.act,
    });
  return {
    key: 'window',
    title: resident?.name ?? '',
    state: '',
    isTrouble: false,
    text:
      typeof resident?.text === 'string'
        ? resident.text
        : (resident?.text.map((one) => `${one.future}: ${one.text}`).join(' ') ?? ''),
    aside: '',
    beads,
  };
}

/** Whether a sentence only repeats how many live in a house. */
const isCount = (sentence: string): boolean => / lives? here\.$/.test(sentence);

/** Something that the visitor has chosen in the picture. */
export function thingSubject(context: Context): Subject | null {
  const { visit, play } = context;
  const { thing } = play;
  const card = cardIn(play);
  if (!thing || !card) return null;
  const deeds = deedsIn(play);
  const beads: Bead[] = [];
  const key =
    thing.kind === 'structure'
      ? `structure ${thing.structure}`
      : thing.kind === 'sky'
        ? 'sky'
        : `${thing.kind} ${thing.person}`;
  if (thing.kind === 'sky') {
    beads.push(...ways(context).filter(({ slot }) => slot === OUT));
    if (deeds.some(({ question }) => question.intervention.kind !== 'start-storm'))
      beads.push({
        slot: HELP,
        icon: 'ship',
        words: 'Ships',
        hint: 'Send one, or let none come any more.',
        page: 'ships',
      });
  }
  if (card.people.length > 0)
    beads.push({
      slot: LOOK,
      icon: 'people',
      words: 'Residents',
      hint: 'Everybody who lives here.',
      page: 'residents',
    });
  for (const deed of deeds) {
    const name = toolOf(deed.question.intervention);
    const slot = name ? SLOTS[name] : undefined;
    if (!name || slot === undefined) continue;
    const { words, effect } = DEED_TOOLS.find((one) => one.name === name)!;
    beads.push({
      slot,
      icon: ICONS[name],
      words,
      hint: effect,
      tool: name,
      act: () => context.stepIn(deed),
    });
  }
  if (thing.kind === 'person' || thing.kind === 'stone') {
    const person = visit.run?.state.people[thing.person];
    const house = person?.homes.findLast(({ day }) => day <= visit.day)?.house;
    if (thing.kind === 'person' && house != null && !card.isTrouble)
      beads.push({
        slot: LOOK,
        icon: 'home',
        words: `House ${visit.run!.state.structures[house]!.number}`,
        hint: 'Where this person lives.',
        act: () => context.chooseHouse(house),
      });
    if (!visit.other)
      beads.push({
        slot: HELP,
        icon: 'follow',
        words: 'Follow',
        hint: 'This life, from its first day here to its last.',
        act: () => visit.followPerson(thing.person),
      });
  }
  const purpose = card.rows.find(([label]) => label === 'For')?.[1];
  const sentences = card.text
    .replace(`${card.title}. `, '')
    .split(/(?<=\.) /)
    .filter((sentence) => !isCount(sentence));
  return {
    key: `${play.future} ${key}`,
    title: card.title,
    state: card.state,
    isTrouble: card.isTrouble,
    text: [purpose && `For ${purpose}.`, ...sentences].filter(Boolean).join(' '),
    aside: '',
    beads,
  };
}

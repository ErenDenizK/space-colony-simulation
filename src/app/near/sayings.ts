/**
 * What the corner has to say now: what the visitor holds or has switched on, why a reading is as it
 * is, what has just happened, and how it ended. Each of these holds for days of the colony and not
 * for seconds, so nothing goes away while somebody still reads it.
 */

import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import type { Beat } from '../beats.ts';
import type { Measure } from '../play/measures.ts';
import type { Play } from '../play/play.ts';
import { DEED_TOOLS, SIGHTS } from '../play/tools.ts';
import type { Offer, OfferName, Visit } from '../visit.ts';
import type { Saying, SayingKey } from './corner.ts';
import type { Chapter } from './record.ts';
import { iconOf } from './subjects.ts';
import { childrenOn, housesOn } from './town.ts';

/** Days for which a deed of the visitor is still what matters most. */
const FRESH_DAYS = 3 * DAYS_PER_YEAR;
/** Least days for which a moment is still news. */
const NEWS_DAYS = DAYS_PER_YEAR / 2;

export interface Talk {
  readonly visit: Visit;
  readonly play: Play;
  /** What went wrong, if something did. */
  readonly trouble: string;
  /** The reading that somebody has asked about. */
  readonly asked: Measure | null;
  /** The moment on the line of years that the pointer rests on. */
  readonly pointed: { readonly day: number; readonly text: string } | null;
  /** What has been told last. */
  readonly latest: Beat | null;
  /** Whether the whole story is open, which says all of this already. */
  readonly isReading: boolean;
  /** Whether nobody has touched the land yet. */
  readonly needsHint: boolean;
  readonly hasRing: boolean;
  /** Opens the record out of a key of the corner. */
  readonly showRecord: (chapter: Chapter, from: string) => void;
  readonly showWorlds: () => void;
  readonly lead: (beat: Beat) => void;
}

const yearOf = (day: number): string => `Year ${Math.floor(day / DAYS_PER_YEAR)}`;
const capital = (words: string): string => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;

/** The keys for some of the offers of a visit, as they are worded there. */
const keysFor = ({ offers }: Visit, ...names: OfferName[]): SayingKey[] =>
  offers
    .filter(({ name }) => names.includes(name))
    .map(({ text, act }: Offer) => ({ words: text, act }));

/** What a reading means, when it holds, and why it is so. */
function aboutReading({ visit, showRecord }: Talk, measure: Measure): Saying {
  const { name, value, unit, when, why } = measure;
  const { state } = visit.run!;
  const { day } = visit;
  const words =
    name === 'people'
      ? `${childrenOn(state, day)} under 16, in ${housesOn(state, day)}.`
      : when.startsWith('if')
        ? `It would last that long ${when}.`
        : unit.includes(' ')
          ? `${value} ${unit}, ${when}.`
          : when === 'now'
            ? ''
            : `${when.startsWith('mean') ? 'The ' : ''}${when}.`;
  return {
    id: 'reading',
    text: '',
    after: [capital(words), why].filter(Boolean).join(' '),
    keys: [
      {
        words: 'All readings',
        open: 'readings',
        act: () => showRecord('readings', '[data-open="readings"]'),
      },
    ],
  };
}

/** What the visitor has done last, as long as it is fresh, with the ways to undo it. */
function aboutDeed({ visit }: Talk): Saying | null {
  const { run, day, other, followed } = visit;
  const deed = run!.deeds.at(-1);
  if (!deed || other || followed || day < deed.day || day >= deed.day + FRESH_DAYS) return null;
  return {
    id: 'deed',
    when: yearOf(deed.day),
    text: `${deed.label}.`,
    keys: keysFor(visit, 'see without', 'take back'),
  };
}

/** What has just happened. What came of it stands in the record: here it would be too much. */
function news({ visit, latest, lead }: Talk): Saying | null {
  if (!latest || visit.day > latest.day + Math.max(latest.span, NEWS_DAYS)) return null;
  return { id: 'told', text: latest.text, go: () => lead(latest) };
}

/** How it ended, with everything that somebody wants to do next. */
function theEnd({ visit, showRecord, showWorlds }: Talk): Saying | null {
  if (!visit.isOver || visit.other || visit.followed) return null;
  const { report } = visit.run!;
  return {
    id: 'end',
    text: report.headline,
    keys: [
      {
        words: report.outcome === 'alive' ? 'The whole story' : 'Why it ended',
        act: () => showRecord('story', '.saying-keys .word-key'),
      },
      ...keysFor(visit, 'other luck'),
      { words: 'Worlds', act: showWorlds },
    ],
  };
}

/** Who lives behind the window that the eye has come to. */
function resident({ visit, play, hasRing }: Talk): Saying | null {
  if (play.eye.scale !== 'window' || !visit.resident || hasRing) return null;
  const { name, text } = visit.resident;
  return {
    id: 'resident',
    text: `${name}.`,
    after: typeof text === 'string' ? text : text[0]!.text,
  };
}

/** What the visitor holds or has switched on, each with the key that ends it. */
function whatIsOn({ visit, play }: Talk): Saying[] {
  const on: Saying[] = [];
  const add = (saying: Omit<Saying, 'isLit' | 'keys'>, words: string, act: () => void): void => {
    on.push({ ...saying, isLit: true, keys: [{ words, act }] });
  };
  const sight = play.sight && SIGHTS.find(({ eye }) => eye === play.sight);
  if (sight)
    add({ id: 'sight', icon: sight.eye ?? 'day', text: sight.name }, 'Daylight', () =>
      play.see(null),
    );
  const tool = play.tool && DEED_TOOLS.find(({ name }) => name === play.tool);
  if (tool)
    add({ id: 'tool', icon: iconOf(tool.name), text: tool.words }, 'Put back', () =>
      play.hold(null),
    );
  const { followed } = visit;
  if (followed)
    add({ id: 'followed', icon: 'follow', text: followed.life.name }, 'Let go', () =>
      visit.letGo(),
    );
  return on;
}

/** Everything that there is to say, the first thing first. */
export function sayingsOf(talk: Talk): Saying[] {
  const { visit, trouble, asked, pointed, isReading, needsHint } = talk;
  if (!visit.run) return [];
  const said: Saying[] = [];
  if (trouble) said.push({ id: 'trouble', text: trouble });
  if (visit.running) said.push({ id: 'running', text: visit.mainWords, isRunning: true });
  said.push(...whatIsOn(talk));
  if (pointed) said.push({ id: 'told', when: yearOf(pointed.day), text: pointed.text });
  else if (asked) said.push(aboutReading(talk, asked));
  else if (!isReading) {
    const told = aboutDeed(talk) ?? theEnd(talk) ?? news(talk) ?? resident(talk);
    if (told) said.push(told);
    else if (said.length === 0 && needsHint)
      said.push({ id: 'hint', text: '', after: 'Click on a house, the ground, or the sky.' });
  }
  return said;
}

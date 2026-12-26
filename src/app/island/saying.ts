/**
 * What the island says without being asked: where somebody new has come to, whose window this is,
 * news, the word after a deed, and an end. It is always one thing, and each of them leads somewhere.
 */

import { writeChanges } from '../../core/changes.ts';
import type { Beat } from '../beats.ts';
import { yearOf } from '../entries.ts';
import type { IconName } from '../frost/icons.ts';
import type { Play } from '../play/play.ts';
import type { OfferName, Visit } from '../visit.ts';
import type { Idea } from './idea.ts';
import type { Act, Words } from './told.ts';

/** Milliseconds for a look at news, and for each word of them. */
const LOOK = 2200;
const PER_WORD = 200;
/** How near to a window the eye has to be, from 0 to 1, until the island says whose it is. */
const AT_WINDOW = 0.6;

/** What it needs from the page. */
export interface Doings {
  /** What is offered under a name, as something that can stand in the island. */
  act(name: OfferName, sign: IconName): Act[];
  show(idea: Idea): void;
  goToNews(beat: Beat): void;
  /** Lets the page write itself anew. */
  touch(): void;
}

export class Saying {
  private readonly visit: Visit;
  private readonly play: Play;
  private readonly doings: Doings;
  /** The last moment that was told. */
  heard: Beat | null = null;
  /** When the news have been read, on the clock of the page. 0 while there are none. */
  private readUntil = 0;
  private fault = '';
  private readonly putAway = new Set<string>();
  private deeds = 0;

  constructor(visit: Visit, play: Play, doings: Doings) {
    this.visit = visit;
    this.play = play;
    this.doings = doings;
  }

  /** Whether there are news that somebody may still be reading. */
  get hasNews(): boolean {
    return this.readUntil > 0;
  }

  /** Says a message of the page until somebody puts it away. */
  warn(words: string): void {
    this.fault = words;
    this.doings.touch();
  }

  /** Notices news and deeds, and lets each be read for a while. */
  hear(latest: Beat | null): void {
    const { visit, heard, putAway } = this;
    const deeds = visit.run?.deeds.length ?? 0;
    if (deeds > this.deeds) putAway.delete('deed');
    this.deeds = deeds;
    const isSame = latest?.day === heard?.day && latest?.text === heard?.text;
    // Years that begin to pass first look back at the last moment. That is no news.
    if (isSame || (visit.playing && heard && (latest?.day ?? 0) < heard.day)) return;
    this.heard = latest;
    // News take the place of the word about the last deed.
    if (visit.playing) putAway.add('deed');
    this.readUntil = latest
      ? performance.now() + LOOK + latest.text.split(' ').length * PER_WORD
      : 0;
  }

  /** Lets the news go once they have been read, or at once. */
  pass(now = Infinity): void {
    if (this.readUntil === 0 || now <= this.readUntil) return;
    this.readUntil = 0;
    this.doings.touch();
  }

  /** What there is to say now, or null. Whoever holds a thing or a tool is left alone. */
  get words(): Words | null {
    const { visit, play, fault } = this;
    if (fault) return { about: 'fault', text: fault, close: () => this.warn('') };
    if (visit.running) return null;
    if (!visit.run) return this.world();
    if (play.thing || play.tool) return null;
    if (visit.followed) return this.life();
    return this.window() ?? this.end() ?? this.deed() ?? this.news();
  }

  /** Words that can be put away, or null if somebody has done so. */
  private once(about: string, words: Omit<Words, 'about' | 'close'>): Words | null {
    if (this.putAway.has(about)) return null;
    const close = (): void => {
      this.putAway.add(about);
      this.doings.touch();
    };
    return { ...words, about, close };
  }

  private world(): Words {
    const { base, planet, colony, untouched, isHopeless } = this.visit;
    const isChanged = writeChanges(untouched, { parameters: planet.parameters, colony }) !== '';
    return {
      about: `world ${base.id} ${isChanged}`,
      title: `${base.name}${isChanged ? ', changed' : ''}`,
      text: isHopeless ? 'Nobody could live here for a day.' : base.summary,
      acts: this.doings.act('undo', 'undo'),
    };
  }

  private life(): Words | null {
    const { resident } = this.visit;
    if (!resident) return null;
    const { name } = resident;
    const acts = this.doings.act('let go', 'back');
    return { about: `life ${name}`, title: name, text: this.residentWords, acts };
  }

  private window(): Words | null {
    const { visit, play, doings } = this;
    const { resident, nearness } = visit;
    if (!resident || play.eye.scale !== 'window' || nearness < AT_WINDOW) return null;
    const acts = [...doings.act('follow', 'follow'), ...doings.act('another window', 'onward')];
    return this.once(`window ${resident.name}`, {
      ...{ title: resident.name, text: this.residentWords, acts },
    });
  }

  private get residentWords(): string {
    const text = this.visit.resident?.text ?? '';
    return typeof text === 'string' ? text : text.map((one) => one.text).join(' ');
  }

  private end(): Words | null {
    const { visit, doings } = this;
    const { run, other } = visit;
    if (!run || !visit.isOver || visit.shared) return null;
    if (other)
      return this.once(`end with ${other.question.label}`, {
        when: other.question.label,
        text: 'Both futures are over.',
        acts: [
          { words: 'What came of it', sign: 'compare', run: () => doings.show('asks') },
          ...doings.act('live on', 'onward'),
        ],
      });
    const { headline, outcome } = run.report;
    return this.once(`end ${headline} ${run.deeds.length}`, {
      text: headline,
      acts: [
        {
          words: outcome === 'alive' ? 'What happened' : 'Why it ended',
          sign: 'story',
          run: () => doings.show('tale'),
        },
        ...doings.act('other luck', 'luck'),
        ...doings.act('new planet', 'system'),
      ],
    });
  }

  private deed(): Words | null {
    const { run, other } = this.visit;
    const deed = run?.deeds.at(-1);
    if (!deed || other) return null;
    const { doings } = this;
    return this.once('deed', {
      when: `From year ${yearOf(deed.day)} on`,
      text: `${deed.label}.`,
      acts: [...doings.act('see without', 'compare'), ...doings.act('take back', 'undo')],
    });
  }

  private news(): Words | null {
    const { heard } = this;
    if (!this.hasNews || !heard) return null;
    return {
      about: `news ${heard.day} ${heard.text}`,
      when: `Year ${yearOf(heard.day)}`,
      text: heard.text,
      go: () => this.doings.goToNews(heard),
    };
  }
}

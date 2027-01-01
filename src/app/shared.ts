/**
 * The colony that lives by the real calendar, as the page needs it: what day and hour it is there,
 * what has become of it, and what somebody who comes back is told.
 *
 * Nothing in here can ask for a day that has not come, and nothing can change what happens there.
 */

import file from '../../shared/colony.json';
import type { Report } from '../core/colony/report.ts';
import { RULES_VERSION } from '../core/colony/engine.ts';
import { STEP_DAYS, type ColonyState, type Experiment } from '../core/colony/types.ts';
import { derivePlanet } from '../core/planet/physics.ts';
import {
  COLONY_DAYS_PER_DAY,
  landingMillis,
  lastStepDay,
  millisOfDay,
  rehearsalOf,
  sharedDay,
  sharedExperiment,
  FOUNDING_TRIAL,
  TRIAL,
  type SharedIndex,
  type SharedPlan,
} from '../core/shared.ts';
import type { Survey } from '../view/survey/survey.ts';
import { make } from './dom.ts';
import { endOf } from './timeline.ts';
import {
  catchingUp,
  greet,
  greetBeforeLanding,
  whenItWas,
  whoToVisit,
  type Greeting,
  type Visit,
} from './visit-words.ts';
import type { Packed, SharedSource } from './worker.ts';

/** Where a browser keeps the last visit. */
const VISIT_KEY = 'shared-visit';

/** Where a visit to a colony is kept. One that only tries things out may not erase the real one. */
const keyOf = ({ begins, rehearsal }: SharedPlan): string =>
  rehearsal === undefined ? VISIT_KEY : `${VISIT_KEY}/${begins}`;
/** Folder of the stored colony, beside the page. */
const FOLDER = 'shared/';
/** They landed at noon. From then on, the real clock says what hour it is there. */
const LANDING_CLOCK = 0.5;
/** Pause after a question that nobody has answered, in milliseconds. It doubles each time. */
const FIRST_PAUSE = 4000;
const LONGEST_PAUSE = 60_000;
/** The words of a page that has nothing to show yet. */
const NOTHING: Greeting = { opening: '', lines: [] };

/** The last visit, and the one before it for as long as there is nothing newer to tell. */
export interface Remembered extends Visit {
  earlier: Visit | null;
}

/** The colony as it has been lived so far. */
export interface LivedSoFar {
  state: ColonyState;
  report: Report;
  /** A colony of one's own as the browser has to keep it. */
  kept?: Packed | undefined;
}

/** One's own colony after a part of a long absence. Whoever asks again gets the next part. */
export interface OnItsWay {
  isOnItsWay: true;
  kept: Packed;
}

/**
 * Why a page cannot go on with a colony: newer code has taken over, nothing is published, somebody
 * has let it go in another window, or these rules cannot go on with it.
 */
export type Halt = 'changed' | 'missing' | 'gone' | 'stuck';

/** What a colony of one's own needs beside that, because the browser keeps it. */
export interface Own {
  source: () => Promise<SharedSource | Halt>;
  /** The day that has been lived and kept already, also by a visitor who did not wait for the end. */
  reached: number;
  /** Keeps what has been lived, or says why nobody may see it. */
  keep: (kept: Packed) => Promise<Halt | null>;
  /** What there is to say about how it is kept, or null. */
  note: () => string | null;
}

const HALTED: Record<Halt, string> = {
  changed: 'This page has changed since you opened it. Load it again to see what happens next.',
  missing: 'The page cannot find them now. Try again in a while.',
  gone: 'This colony has been let go in another window.',
  stuck:
    'The rules of this page have changed, and your colony cannot live on by them. It is kept as you left it.',
};

/** What the shared colony needs from the page around it. */
export interface Means {
  /** The colony on a day, or null if somebody asked again in the meantime. */
  live: (source: SharedSource, day: number) => Promise<LivedSoFar | OnItsWay | 'stuck' | null>;
  /** What is published beside the page now, or null if there is nothing. */
  readIndex: () => Promise<SharedIndex | null>;
  now: () => number;
  /** Null where the browser refuses to keep anything. */
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** The commit that this page was built from. */
  commit: string;
  /** Only for a colony of one's own. */
  own?: Own;
}

/**
 * Where to take the colony from. A real one is only ever continued by the code that it belongs to
 * at this moment, or two visitors could see two pasts.
 */
export function sourceOf(
  plan: SharedPlan,
  index: SharedIndex | null,
  commit: string,
): SharedSource | 'changed' | 'missing' {
  if (plan.rehearsal !== undefined) return { plan };
  if (index?.plan.begins !== plan.begins) return 'missing';
  if (index.rules !== RULES_VERSION || index.commit !== commit) return 'changed';
  return index.file === null ? { plan } : { file: `${FOLDER}${index.file}` };
}

function isVisit(value: unknown): value is Visit {
  const { begins, day, person } = (value ?? {}) as Partial<Visit>;
  return (
    typeof begins === 'string' &&
    Number.isFinite(day) &&
    (person === null || Number.isInteger(person))
  );
}

/**
 * The visit that the news are told against. As long as no step has passed since the last visit,
 * the page says the same as it did then, so that nobody loses the news by loading it again.
 */
export function lastVisit(text: string | null, begins: string, day: number): Visit | null {
  let kept: unknown;
  try {
    kept = JSON.parse(text ?? 'null');
  } catch {
    return null;
  }
  if (!isVisit(kept) || kept.begins !== begins || kept.day > day) return null;
  const { earlier } = kept as Partial<Remembered>;
  const isSame = lastStepDay(kept.day) === lastStepDay(day);
  return isSame && isVisit(earlier) && earlier.begins === begins && earlier.day <= kept.day
    ? earlier
    : { begins, day: kept.day, person: kept.person };
}

/** The shared colony during one visit. */
export class SharedColony {
  readonly experiment: Experiment;
  /** Whose window the way down leads to. */
  person: number | null = null;
  /** What the page says on top. It is another object whenever the words have changed. */
  greeting: Greeting;
  /** Hears that the greeting says something else, although nothing else is to be shown yet. */
  onWay: () => void = () => {};
  /** The last day that can be looked at: today, as of the shown state, even if nobody is left. */
  lastDay = 0;
  /** Whether a question to the worker is open. */
  private isBusy = false;
  private readonly plan: SharedPlan;
  private readonly means: Means;
  private before: Visit | null;
  private readonly dayHours: number;
  /** The latest moment that this visit has seen. Whoever sets the clock back stays there. */
  private latest = 0;
  /**
   * The last moment at which somebody saw the colony as it was then, or null at first. A page that
   * nobody sees draws nothing.
   */
  private seen: number | null = null;
  /** What the page shows. */
  private state: ColonyState | null = null;
  /** What has been lived since, and waits until the visitor looks at the colony of today. */
  private news: LivedSoFar | null = null;
  /** What is told of the people. A word about the page itself may stand below it. */
  private told: Greeting;
  /** Why this page cannot go on, or null while it can. */
  private halt: Halt | null = null;
  /** Questions in a row that nobody has answered, and when to ask again. */
  private failures = 0;
  private askAgainAt = 0;

  constructor(plan: SharedPlan, means: Means) {
    this.plan = plan;
    this.means = means;
    this.experiment = sharedExperiment(plan);
    this.dayHours = derivePlanet(this.experiment.planet.parameters).site.dayHours;
    let kept: string | null = null;
    try {
      kept = means.storage?.getItem(keyOf(plan)) ?? null;
    } catch {
      // Without a memory, every visit is the first one.
    }
    this.before = lastVisit(kept, plan.begins, this.day);
    this.told = this.hasLanded
      ? catchingUp(this.day - Math.max(this.before?.day ?? 0, means.own?.reached ?? 0))
      : greetBeforeLanding(this.world, plan, plan.daysPerDay);
    this.greeting = this.told;
  }

  /**
   * Where everything goes in a town that its people build themselves, or null for any other. Only
   * the trial has one, and a page that shows another colony does not load it.
   */
  async survey(): Promise<Survey | null> {
    if (this.plan.founding !== 'gradual') return null;
    const { default: drawn } = await import('../../shared/founding-trial.json');
    return drawn as unknown as Survey;
  }

  private get world(): string {
    return this.experiment.planet.name.replace(/^The /, 'the ');
  }

  private get now(): number {
    this.latest = Math.max(this.latest, this.means.now());
    return this.latest;
  }

  /** The day of the visit that the news are told against, or null on a first visit. */
  get since(): number | null {
    return this.before?.day ?? null;
  }

  /** The day there at this moment, with its fraction. */
  get day(): number {
    return sharedDay(this.plan, this.now, this.plan.daysPerDay);
  }

  /** The plan of a colony that belongs to whoever looks at it, or null for any other. */
  get ownPlan(): SharedPlan | null {
    return this.means.own ? this.plan : null;
  }

  get hasLanded(): boolean {
    return this.now >= landingMillis(this.plan);
  }

  /** Days that pass there in one real day. */
  get daysPerDay(): number {
    return this.plan.daysPerDay ?? COLONY_DAYS_PER_DAY;
  }

  /** The hour there at this moment, from 0 at midnight to 1. */
  get clock(): number {
    return this.clockIn(0);
  }

  /** The hour there some real seconds from now. */
  clockIn(seconds: number): number {
    if (this.dayHours <= 0) return LANDING_CLOCK;
    const day = this.day + (seconds * this.daysPerDay) / 86_400;
    return (LANDING_CLOCK + (24 * day) / this.dayHours) % 1;
  }

  /** Whether a step is over there that a state does not know of. */
  private isOld(state: ColonyState | null): boolean {
    return !state || (!state.outcome && lastStepDay(this.day) > state.clock.day);
  }

  /** Whether this page can ask for more than it knows. */
  private get isBehind(): boolean {
    return this.hasLanded && !this.halt && this.isOld(this.news?.state ?? this.state);
  }

  /** Whether `catchUp` could bring something new just now. */
  get hasNews(): boolean {
    if (this.isBusy) return false;
    return this.news !== null || (this.isBehind && this.now >= this.askAgainAt);
  }

  /**
   * Lets the colony live up to now, and returns what the page has to show from now on, or null if
   * that has not changed. If the visitor has begun something else while the answer was on its way,
   * it is no longer `wanted`, and waits for the next call.
   */
  async catchUp(isWanted: () => boolean = () => true): Promise<LivedSoFar | null> {
    if (this.isBehind) await this.ask();
    const { news, before } = this;
    if (!news || !isWanted()) return null;
    this.news = null;
    const { state } = news;
    // Whoever comes back to a page that they had left open is a returning visitor as well.
    const last = this.hasLeft
      ? { begins: this.plan.begins, day: this.seen!, person: this.person }
      : before;
    this.before = last;
    if (!this.state) this.person = whoToVisit(state, last, this.day);
    this.state = state;
    const { day } = state.clock;
    this.lastDay = endOf(state) === null ? day : Math.max(day, lastStepDay(this.day));
    const { plan, world, daysPerDay } = this;
    const now = millisOfDay(plan, this.day, daysPerDay);
    this.told = greet({ ...plan, state, world, now, before: last, daysPerDay });
    this.speak();
    return news;
  }

  /** Whether nobody has looked for so long that a step may have passed. */
  private get hasLeft(): boolean {
    return this.seen !== null && this.day - this.seen > STEP_DAYS;
  }

  /** Asks for the colony of today. Without an answer, the page asks again after a while. */
  private async ask(): Promise<void> {
    this.isBusy = true;
    try {
      const { means } = this;
      const source = await (means.own ? means.own.source() : this.published());
      if (typeof source === 'string') this.stop(source);
      else while (await this.liveOn(source));
      this.failures = 0;
    } catch (error) {
      if (this.failures === 0) console.error(error);
      const pause = FIRST_PAUSE * 2 ** this.failures;
      this.failures += 1;
      this.askAgainAt = this.now + Math.min(LONGEST_PAUSE, pause);
    } finally {
      this.isBusy = false;
    }
    this.speak();
  }

  /** Asks for one answer, and returns whether the colony is still on its way to today. */
  private async liveOn(source: SharedSource): Promise<boolean> {
    const { means } = this;
    const lived = await means.live(source, this.day);
    const kept = lived === 'stuck' ? null : lived?.kept;
    const halt = lived === 'stuck' ? lived : kept && (await means.own?.keep(kept));
    if (halt) this.stop(halt);
    if (halt || !lived || lived === 'stuck') return false;
    if (!('isOnItsWay' in lived)) {
      this.news = lived;
      return false;
    }
    if (!this.state) {
      this.greeting = this.told = catchingUp(this.day - lived.kept.day);
      this.onWay();
    }
    return true;
  }

  private async published(): Promise<SharedSource | Halt> {
    const { plan, means } = this;
    const index = plan.rehearsal === undefined ? await means.readIndex() : null;
    return sourceOf(plan, index, means.commit);
  }

  /** This page cannot know what has happened since, so it only says when the visitor was here. */
  private stop(halt: Halt): void {
    this.halt = halt;
    const { plan, daysPerDay } = this;
    const last = this.hasLeft ? this.seen : (this.before?.day ?? null);
    if (last !== null)
      this.told = {
        opening: whenItWas(
          millisOfDay(plan, last, daysPerDay),
          millisOfDay(plan, this.day, daysPerDay),
        ),
        lines: [],
      };
    else if (!this.state) this.told = NOTHING;
  }

  private speak(): void {
    const { halt, failures, state, told } = this;
    // A computer that wakes up may need a moment to find its network.
    const isLost = failures > (state ? 1 : 0);
    const note = halt
      ? HALTED[halt]
      : isLost
        ? 'The page cannot reach them now. It goes on trying.'
        : (this.means.own?.note() ?? null);
    const words = !state && isLost ? NOTHING : told;
    this.greeting = note ? { ...words, lines: [...words.lines, note], note } : told;
  }

  /**
   * Keeps this moment for the next visit, with the window that the eye is at, if it is at one. Only
   * a page that shows the colony of this moment may call it. What such a page does not know yet
   * stays news.
   */
  remember(person: number | null): void {
    if (person !== null) this.person = person;
    if (this.isOld(this.state)) return;
    this.seen = this.day;
    const visit: Remembered = {
      begins: this.plan.begins,
      day: this.day,
      person: this.person ?? this.before?.person ?? null,
      earlier: this.before,
    };
    try {
      this.means.storage?.setItem(keyOf(this.plan), JSON.stringify(visit));
    } catch {
      // Full or refused. The next visit is then told like a first one.
    }
  }
}

/** A greeting as something that can be put on the page, one line below the other. */
export function written({ opening, lines }: Greeting): HTMLElement {
  return make(
    'span',
    {},
    ...[opening, ...lines]
      .filter((text) => text !== '')
      .map((text) => make('span', { class: 'news', text })),
  );
}

/** What the colony file says, before anybody has chosen a date. */
type Planned = Omit<SharedPlan, 'begins'> & { begins: string | null };

/** The words that lead to the shared colony, or null while nobody has landed there. */
export function wayIn(planned = file as Planned, now = Date.now()): string | null {
  const { begins, ...place } = planned;
  if (begins === null || now < landingMillis({ begins, ...place })) return null;
  return `${sharedExperiment({ begins, ...place }).colony.name}, as it is today`;
}

function storageOf(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/** What is published beside the page. It is asked for anew each time. */
async function readIndex(): Promise<SharedIndex | null> {
  const answer = await fetch(`${FOLDER}index.json`, { cache: 'no-store' });
  if (answer.status === 404) return null;
  if (!answer.ok) throw new Error(`The index could not be fetched: ${answer.status}.`);
  const index = (await answer.json()) as SharedIndex;
  return index.format === 1 ? index : null;
}

/**
 * The shared colony that the address asks for, or null. `?shared=rehearsal` opens one that only
 * tries things out, also with another luck (`luck=3`) and at another moment (`now=2026-12-24T18:00Z`).
 * The small window (`?ui=window`) shows a colony of its own, which lives faster. `shared=founding`
 * is the one that takes its place later, whose people build their town themselves.
 */
export function openShared(options: URLSearchParams, live: Means['live']): SharedColony | null {
  const wish = options.get('shared') ?? (options.get('ui') === 'window' ? 'trial' : null);
  // One's own colony is opened by `own.ts`, and where there is none, nobody meant this one.
  if (wish === null || wish === 'own') return null;
  const { begins, ...place } = file as Planned;
  const means: Means = {
    live,
    readIndex,
    now: Date.now,
    storage: storageOf(),
    commit: (import.meta.env['VITE_COMMIT'] as string | undefined) ?? '',
  };
  const trial = { trial: TRIAL, founding: FOUNDING_TRIAL }[wish];
  if (wish === 'rehearsal' || trial) {
    const asked = Date.parse(options.get('now') ?? '');
    const ahead = Number.isFinite(asked) ? asked - Date.now() : 0;
    const luck = Math.max(0, Math.round(Number(options.get('luck')) || 0));
    return new SharedColony(trial ?? rehearsalOf(place, luck), {
      ...means,
      now: () => Date.now() + ahead,
    });
  }
  return begins === null ? null : new SharedColony({ begins, ...place }, means);
}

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
  landingMillis,
  lastStepDay,
  millisOfDay,
  rehearsalOf,
  sharedDay,
  sharedExperiment,
  type SharedIndex,
  type SharedPlan,
} from '../core/shared.ts';
import { make } from './dom.ts';
import { endOf } from './timeline.ts';
import {
  catchingUp,
  greet,
  greetBeforeLanding,
  whoToVisit,
  type Greeting,
  type Visit,
} from './visit-words.ts';
import type { SharedSource } from './worker.ts';

/** Where a browser keeps the last visit. */
const VISIT_KEY = 'shared-visit';
/** Folder of the stored colony, beside the page. */
const FOLDER = 'shared/';
/** They landed at noon. From then on, the real clock says what hour it is there. */
const LANDING_CLOCK = 0.5;

/** The last visit, and the one before it for as long as there is nothing newer to tell. */
export interface Remembered extends Visit {
  earlier: Visit | null;
}

/** What the shared colony needs from the page around it. */
export interface Means {
  /** The colony on a day, or null if somebody asked again in the meantime. */
  live: (
    source: SharedSource,
    day: number,
  ) => Promise<{ state: ColonyState; report: Report } | null>;
  /** What is published beside the page now, or null if there is nothing. */
  readIndex: () => Promise<SharedIndex | null>;
  now: () => number;
  /** Null where the browser refuses to keep anything. */
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** The commit that this page was built from. */
  commit: string;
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
  /** What the page says on top. Each new state brings a new one. */
  greeting: Greeting;
  /** The last day that can be looked at: today, as of the last question, even if nobody is left. */
  lastDay = 0;
  /** Whether a question to the worker is open. */
  isBusy = false;
  private readonly plan: SharedPlan;
  private readonly means: Means;
  private before: Visit | null;
  private readonly dayHours: number;
  /** The latest moment that this visit has seen. Whoever sets the clock back stays there. */
  private latest = 0;
  /** The day on which somebody last looked, or null at first. A page that nobody sees draws nothing. */
  private seen: number | null = null;
  private state: ColonyState | null = null;
  /** Why this page cannot go on, or null while it can. */
  private halt: 'changed' | 'missing' | null = null;

  constructor(plan: SharedPlan, means: Means) {
    this.plan = plan;
    this.means = means;
    this.experiment = sharedExperiment(plan);
    this.dayHours = derivePlanet(this.experiment.planet.parameters).site.dayHours;
    let kept: string | null = null;
    try {
      kept = means.storage?.getItem(VISIT_KEY) ?? null;
    } catch {
      // Without a memory, every visit is the first one.
    }
    this.before = lastVisit(kept, plan.begins, this.day);
    this.greeting = this.hasLanded
      ? catchingUp(this.day - (this.before?.day ?? 0))
      : this.greetNow();
  }

  private get now(): number {
    this.latest = Math.max(this.latest, this.means.now());
    return this.latest;
  }

  /** The day there at this moment, with its fraction. */
  get day(): number {
    return sharedDay(this.plan.begins, this.now);
  }

  get hasLanded(): boolean {
    return this.now >= landingMillis(this.plan.begins);
  }

  /** The hour there at this moment, from 0 at midnight to 1. */
  get clock(): number {
    if (this.dayHours <= 0) return LANDING_CLOCK;
    return (LANDING_CLOCK + (24 * this.day) / this.dayHours) % 1;
  }

  /** Whether something has happened there that this page does not show yet. */
  get isBehind(): boolean {
    if (this.halt || this.isBusy || !this.hasLanded) return false;
    return !this.state || (!this.state.outcome && lastStepDay(this.day) > this.state.clock.day);
  }

  /** Lets the colony live up to now. Null if this page cannot, and then the greeting says why. */
  async catchUp(): Promise<{ state: ColonyState; report: Report } | null> {
    this.isBusy = true;
    const { begins } = this.plan;
    // Whoever comes back to a page that they had left open is a returning visitor as well.
    if (this.seen !== null && this.day - this.seen > STEP_DAYS)
      this.before = { begins, day: this.seen, person: this.person };
    try {
      const { plan, means } = this;
      const index = plan.rehearsal === undefined ? await means.readIndex() : null;
      const source = sourceOf(plan, index, means.commit);
      if (source === 'changed' || source === 'missing') {
        this.halt = source;
        this.greeting = this.greetNow();
        return null;
      }
      const lived = await means.live(source, this.day);
      if (!lived) return null;
      if (!this.state) this.person = whoToVisit(lived.state, this.before, this.day);
      this.state = lived.state;
      const { day } = lived.state.clock;
      this.lastDay = endOf(lived.state) === null ? day : Math.max(day, lastStepDay(this.day));
      this.greeting = this.greetNow();
      return lived;
    } finally {
      this.isBusy = false;
    }
  }

  private greetNow(): Greeting {
    const { plan, state, halt, experiment } = this;
    const world = experiment.planet.name.replace(/^The /, 'the ');
    const { begins } = plan;
    const note =
      halt === 'changed'
        ? 'This page has changed since you opened it. Load it again to see what happens next.'
        : halt === 'missing'
          ? 'The page cannot find them now. Try again in a while.'
          : null;
    const greeting = !this.hasLanded
      ? greetBeforeLanding(world, begins)
      : state
        ? greet({
            state,
            world,
            begins,
            now: millisOfDay(begins, this.day),
            before: this.before,
          })
        : { opening: '', lines: [] };
    return note ? { ...greeting, lines: [...greeting.lines, note] } : greeting;
  }

  /** Keeps this moment for the next visit, with the window that the eye is at, if it is at one. */
  remember(person: number | null): void {
    if (person !== null) this.person = person;
    if (!this.state) return;
    this.seen = this.day;
    const visit: Remembered = {
      begins: this.plan.begins,
      day: this.day,
      person: this.person ?? this.before?.person ?? null,
      earlier: this.before,
    };
    try {
      this.means.storage?.setItem(VISIT_KEY, JSON.stringify(visit));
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
  if (begins === null || now < landingMillis(begins)) return null;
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
 */
export function openShared(options: URLSearchParams, live: Means['live']): SharedColony | null {
  const wish = options.get('shared');
  if (wish === null) return null;
  const { begins, ...place } = file as Planned;
  const means: Means = {
    live,
    readIndex,
    now: Date.now,
    storage: storageOf(),
    commit: (import.meta.env['VITE_COMMIT'] as string | undefined) ?? '',
  };
  if (wish === 'rehearsal') {
    const asked = Date.parse(options.get('now') ?? '');
    const ahead = Number.isFinite(asked) ? asked - Date.now() : 0;
    const luck = Math.max(0, Math.round(Number(options.get('luck')) || 0));
    return new SharedColony(rehearsalOf(place, luck), {
      ...means,
      now: () => Date.now() + ahead,
    });
  }
  return begins === null ? null : new SharedColony({ begins, ...place }, means);
}

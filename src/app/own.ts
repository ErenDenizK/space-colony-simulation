/**
 * The one colony of one's own that a browser keeps: its plan, how it was after its last step, and
 * the last visit. All of it stays on this device.
 *
 * Several windows may show it at once. Each of them only ever writes what goes on from what lies
 * there, so none can change a past that another one has shown, and none can bring back a colony that
 * somebody has let go.
 */

import { RULES_VERSION } from '../core/colony/engine.ts';
import { ownPlan, type Beginning, type Kept } from '../core/own.ts';
import { millisOfDay, sharedDay, type Era, type Landing, type SharedPlan } from '../core/shared.ts';
import { lastVisit, SharedColony, type Halt, type Means, type Own } from './shared.ts';
import type { Visit } from './visit-words.ts';

const PLAN = 'own-colony';
const STATE = 'own-colony/state';
const VISIT = 'own-colony/visit';
/** What the address says while one's own colony is shown. */
export const OWN = 'own';
/** A clock may be a little late without anybody having set it back. */
const HOUR_MILLIS = 3_600_000;
/** The luck comes from numbers that no address and no line of the world can ask for. */
const FIRST_LUCK = 1001;
const LUCKS = 2 ** 32 - FIRST_LUCK;

type Shelf = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const FULL = 'This browser has no room left, so it cannot keep what happens here from now on.';
const LATE =
  'The clock of this device is behind your last visit. Nothing happens here until it has caught up.';

/** Tells two colonies apart, also those that landed in the same minute. */
const idOf = ({ begins, landsAtHour, experiment }: SharedPlan): string =>
  [begins, landsAtHour, experiment?.seed].join('/');

/** Two stretches under the same rules are the same past. */
const erasIn = (eras: readonly Era[]): string =>
  eras.map(({ from, rules }) => `${from}:${rules}`).join();

/** What stands in the first line, so that nobody has to read the whole colony to know whose it is. */
interface Label {
  id: string;
  day: number;
  eras: Era[];
}

/** Where the browser keeps the colony. Every part of it may be refused. */
export class OwnStore {
  private readonly shelf: Shelf | null;

  constructor(shelf: Shelf | null) {
    this.shelf = shelf;
  }

  private read(name: string): string | null {
    try {
      return this.shelf?.getItem(name) ?? null;
    } catch {
      return null;
    }
  }

  private write(name: string, text: string): boolean {
    try {
      this.shelf?.setItem(name, text);
      return this.shelf !== null;
    } catch {
      return false;
    }
  }

  private drop(name: string): void {
    try {
      this.shelf?.removeItem(name);
    } catch {
      // What cannot be removed belongs to no colony any more, and is not read.
    }
  }

  /** The colony that is kept, or null. */
  get plan(): SharedPlan | null {
    try {
      const kept = JSON.parse(this.read(PLAN) ?? 'null') as {
        format?: number;
        plan?: SharedPlan;
      } | null;
      const plan = kept?.format === 1 ? kept.plan : undefined;
      if (!plan?.experiment) return null;
      // Fails for a date that is none.
      return Number.isFinite(sharedDay(plan, 0, plan.daysPerDay)) ? plan : null;
    } catch {
      return null;
    }
  }

  holds(plan: SharedPlan): boolean {
    const own = this.plan;
    return own !== null && idOf(own) === idOf(plan);
  }

  /** Puts a new colony in the place of any other. Returns whether the browser takes it. */
  found(plan: SharedPlan): boolean {
    if (!this.write(PLAN, JSON.stringify({ format: 1, plan }))) return false;
    this.drop(STATE);
    this.drop(VISIT);
    return true;
  }

  /** Lets a colony go for good, unless another one has taken its place already. */
  letGo(plan: SharedPlan): void {
    if (!this.holds(plan)) return;
    for (const name of [PLAN, STATE, VISIT]) this.drop(name);
  }

  private stored(plan: SharedPlan): { label: Label; line: string; text: string } | null {
    const all = this.read(STATE);
    const end = all?.indexOf('\n') ?? -1;
    if (!all || end < 0) return null;
    const line = all.slice(0, end);
    try {
      const label = JSON.parse(line) as Label;
      return label.id === idOf(plan) ? { label, line, text: all.slice(end + 1) } : null;
    } catch {
      return null;
    }
  }

  /** The last checkpoint of a colony. */
  checkpoint(plan: SharedPlan): (Label & { text: string }) | null {
    const stored = this.stored(plan);
    return stored && { ...stored.label, text: stored.text };
  }

  /**
   * Keeps a colony after a step. `begun` is the day of the checkpoint that it was taken from, or null
   * where there was none.
   */
  keep(plan: SharedPlan, kept: Kept, begun: Label | null): 'kept' | 'full' | Halt {
    if (!this.holds(plan)) return 'gone';
    const there = this.stored(plan)?.label ?? null;
    if (there && erasIn(there.eras) !== erasIn(kept.eras)) {
      // Another window has gone on with it by other rules, and somebody may have read that.
      const isOurs = begun?.day === there.day && erasIn(begun.eras) === erasIn(there.eras);
      if (!isOurs) return 'changed';
    } else if (there && there.day >= kept.day) return 'kept';
    const label: Label = { id: idOf(plan), day: kept.day, eras: kept.eras };
    return this.write(STATE, `${JSON.stringify(label)}\n${kept.text}`) ? 'kept' : 'full';
  }

  /** Where the last visit to a colony is kept. */
  visits(plan: SharedPlan): NonNullable<Means['storage']> {
    return {
      getItem: () => (this.holds(plan) ? this.read(VISIT) : null),
      setItem: (_name, text) => {
        if (this.holds(plan)) this.write(VISIT, text);
      },
    };
  }

  /** The last day on which somebody was there, as far as anybody knows. */
  lastSeen(plan: SharedPlan): Visit | null {
    return lastVisit(this.visits(plan).getItem(VISIT), plan.begins, Infinity);
  }
}

function shelfHere(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/** The colony that this browser keeps. */
export const ownStore = (): OwnStore => new OwnStore(shelfHere());

/** One's own colony for the page that shows it. */
export function ownColony(
  plan: SharedPlan,
  store: OwnStore,
  live: Means['live'],
  clock: () => number = Date.now,
): SharedColony {
  const readUntil = (): number => store.lastSeen(plan)?.day ?? 0;
  const known = Math.max(readUntil(), store.checkpoint(plan)?.day ?? 0);
  // What has been lived has passed, whatever a clock may say.
  const earliest = millisOfDay(plan, known, plan.daysPerDay);
  let begun: Label | null = null;
  let isFull = false;
  const own: Own = {
    source: () => {
      if (!store.holds(plan)) return 'gone';
      const checkpoint = store.checkpoint(plan);
      begun = checkpoint;
      const rules = checkpoint?.eras.at(-1)?.rules ?? plan.experiment?.version ?? 0;
      // A newer page has lived it already, and this one is only still open or still kept.
      if (rules > RULES_VERSION) return 'changed';
      return { own: plan, stored: checkpoint?.text ?? null, readUntil: readUntil() };
    },
    keep: (kept) => {
      const answer = store.keep(plan, kept, begun);
      isFull = answer === 'full';
      return answer === 'changed' || answer === 'gone' ? answer : null;
    },
    note: () => (clock() < earliest - HOUR_MILLIS ? LATE : isFull ? FULL : null),
  };
  return new SharedColony(plan, {
    live,
    readIndex: () => Promise.resolve(null),
    now: () => Math.max(clock(), earliest),
    storage: store.visits(plan),
    commit: '',
    own,
  });
}

/** One's own colony, if the address asks for it and there is one. */
export function openOwn(options: URLSearchParams, live: Means['live']): SharedColony | null {
  if (options.get('ui') !== 'edges' || options.get('shared') !== OWN) return null;
  return keptOwn(live);
}

/** A landing in this very minute, and never later than now, or the ship would still be on its way. */
export function landingAt(millis: number): Landing {
  const moment = new Date(millis);
  return {
    begins: moment.toISOString().slice(0, 10),
    landsAtHour: moment.getUTCHours() + moment.getUTCMinutes() / 60,
  };
}

/** The colony of one's own that lives already, or null. */
export function keptOwn(live: Means['live']): SharedColony | null {
  const store = ownStore();
  const { plan } = store;
  return plan && ownColony(plan, store, live);
}

/**
 * Founds a colony of one's own at this very moment, in the place of any other. Null where the
 * browser keeps nothing. Its luck is a new one, so that no century that somebody has seen on this
 * planet tells how it goes on.
 */
export function foundOwn(
  { planet, colony }: Omit<Beginning, 'seed'>,
  live: Means['live'],
): SharedColony | null {
  const [chance = 0] = crypto.getRandomValues(new Uint32Array(1));
  const seed = FIRST_LUCK + (chance % LUCKS);
  const plan = ownPlan({ planet, colony, seed }, landingAt(Date.now()));
  const store = ownStore();
  return store.found(plan) ? ownColony(plan, store, live) : null;
}

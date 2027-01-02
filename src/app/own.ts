/**
 * The one colony of one's own that a browser keeps: its plan, how it was after its last step, and
 * the last visit. All of it stays on this device.
 *
 * The plan, the visit, and a label that says how far it has come are small and lie in `localStorage`,
 * where the page finds them at once. The colony itself grows with its town and its past, so it is
 * packed and lies in the vault. Where a browser refuses that, it lies behind its label for as long as
 * there is room. That is also how the first colonies were kept, without being packed.
 *
 * Several windows may show it at once. Each of them only ever writes what goes on from what lies
 * there, so none can change a past that another one has shown, and none can bring back a colony that
 * somebody has let go.
 */

import { RULES_VERSION } from '../core/colony/engine.ts';
import { ownPlan, type Beginning } from '../core/own.ts';
import { millisOfDay, sharedDay, type Era, type Landing, type SharedPlan } from '../core/shared.ts';
import { faceIn } from './faces.ts';
import { asText, fromText } from './packed.ts';
import { lastVisit, SharedColony, type Halt, type Means, type Own } from './shared.ts';
import { vaultHere, type Vault } from './vault.ts';
import type { Visit } from './visit-words.ts';
import type { Packed, Stored } from './worker.ts';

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

/** Whose colony it is and how far it has come, for whoever does not need the whole of it. */
interface Label {
  id: string;
  day: number;
  eras: Era[];
  /** The day of its end, if it has one. The first colonies did not say. */
  ended?: number | null;
}

/** What lies in the vault. */
export type Deep = Label & { bytes: Uint8Array<ArrayBuffer> };

const rulesOf = ({ eras }: Label): number => eras.at(-1)?.rules ?? 0;

/** Whether one state of the same colony goes on from another. */
const isFurther = (one: Label, other: Label): boolean =>
  (rulesOf(one) - rulesOf(other) || one.day - other.day) > 0;

/** Whether the colony may take the place of what is there, or what there is to do instead. */
function answerTo(
  there: Label | null,
  next: Label,
  begun: Label | null,
): 'write' | 'kept' | 'changed' {
  if (!there) return 'write';
  if (erasIn(there.eras) === erasIn(next.eras)) return there.day >= next.day ? 'kept' : 'write';
  // Another window has gone on with it by other rules, and somebody may have read that.
  const isOurs = begun?.day === there.day && erasIn(begun.eras) === erasIn(there.eras);
  return isOurs ? 'write' : 'changed';
}

/** Where the browser keeps the colony. Every part of it may be refused. */
export class OwnStore {
  private readonly shelf: Shelf | null;
  private readonly vault: Vault<Deep>;

  constructor(shelf: Shelf | null, vault: Vault<Deep>) {
    this.shelf = shelf;
    this.vault = vault;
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
    void this.sweep();
    return true;
  }

  /** Lets a colony go for good, unless another one has taken its place already. */
  async letGo(plan: SharedPlan): Promise<void> {
    if (!this.holds(plan)) return;
    for (const name of [PLAN, STATE, VISIT]) this.drop(name);
    await this.sweep();
  }

  /** Empties the vault of a colony that nobody has any more. */
  private async sweep(): Promise<void> {
    try {
      await this.vault.change((there) => {
        const { plan } = this;
        return there && !(plan && there.id === idOf(plan)) ? null : undefined;
      });
    } catch {
      // What cannot be removed belongs to no colony any more, and is not read.
    }
  }

  /** The label of a colony and what lies behind it, which is nothing if that is in the vault. */
  private shelved(plan: SharedPlan): { label: Label; text: string } | null {
    const all = this.read(STATE);
    const end = all?.indexOf('\n') ?? -1;
    if (!all || end < 0) return null;
    try {
      const label = JSON.parse(all.slice(0, end)) as Label;
      return label.id === idOf(plan) ? { label, text: all.slice(end + 1) } : null;
    } catch {
      return null;
    }
  }

  /** How far a colony has come, as far as this browser knows. */
  label(plan: SharedPlan): Label | null {
    return this.shelved(plan)?.label ?? null;
  }

  /** Which colony it is that lies behind its label, or null if none does. */
  private onShelf(plan: SharedPlan): Label | null {
    const shelved = this.shelved(plan);
    return shelved?.text ? shelved.label : null;
  }

  /** The last checkpoint of a colony. Fails if it is in the vault, and that does not open now. */
  async checkpoint(plan: SharedPlan): Promise<(Label & { stored: Stored }) | null> {
    const shelved = this.shelved(plan);
    let deep: Deep | null = null;
    try {
      deep = await this.vault.read();
    } catch (error) {
      if (shelved?.text === '') throw error;
    }
    if (deep?.id !== idOf(plan)) deep = null;
    if (shelved?.text && !(deep && !isFurther(shelved.label, deep))) {
      const { label, text } = shelved;
      try {
        return { ...label, stored: text.startsWith('{') ? text : fromText(text) };
      } catch {
        // Somebody has changed it. The rules say that this is no colony.
        return { ...label, stored: text };
      }
    }
    if (!deep) return null;
    const { bytes, ...label } = deep;
    return { ...label, stored: bytes };
  }

  /**
   * Keeps a colony after a step. `begun` is the checkpoint that it was taken from, or null where
   * there was none.
   */
  async keep(plan: SharedPlan, kept: Packed, begun: Label | null): Promise<'kept' | 'full' | Halt> {
    const { bytes, day, eras, ended } = kept;
    const next: Label = { id: idOf(plan), day, eras, ended };
    let answer: 'kept' | Halt = 'kept';
    try {
      await this.vault.change((there) => {
        // Somebody may have let it go while it lived these days.
        if (!this.holds(plan)) {
          answer = 'gone';
          return undefined;
        }
        const deep = there?.id === next.id ? there : null;
        const shelved = this.onShelf(plan);
        const last = shelved && !(deep && !isFurther(shelved, deep)) ? shelved : deep;
        const may = answerTo(last, next, begun);
        // What lies on the shelf moves into the vault, unless it is further than this.
        const isToMove = may === 'kept' && last !== deep && last?.day === day;
        if (may === 'changed') answer = may;
        return may === 'write' || isToMove ? { ...next, bytes } : undefined;
      });
    } catch {
      return this.keepOnShelf(plan, kept, begun);
    }
    if (answer !== 'kept') return answer;
    if (!this.holds(plan)) {
      await this.sweep();
      return 'gone';
    }
    const label = this.label(plan);
    const isNews = !label || !isFurther(label, next);
    if (isNews) this.write(STATE, `${JSON.stringify(next)}\n`);
    return 'kept';
  }

  /** Keeps a colony behind its label, where the vault takes nothing. */
  private keepOnShelf(plan: SharedPlan, kept: Packed, begun: Label | null): 'kept' | 'full' | Halt {
    if (!this.holds(plan)) return 'gone';
    const { bytes, ...rest } = kept;
    const next: Label = { id: idOf(plan), ...rest };
    const may = answerTo(this.onShelf(plan), next, begun);
    if (may !== 'write') return may;
    return this.write(STATE, `${JSON.stringify(next)}\n${asText(bytes)}`) ? 'kept' : 'full';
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
export const ownStore = (): OwnStore => new OwnStore(shelfHere(), vaultHere());

/** One's own colony for the page that shows it. */
export function ownColony(
  plan: SharedPlan,
  store: OwnStore,
  live: Means['live'],
  clock: () => number = Date.now,
): SharedColony {
  const readUntil = (): number => store.lastSeen(plan)?.day ?? 0;
  const known = Math.max(readUntil(), store.label(plan)?.day ?? 0);
  // What has been lived has passed, whatever a clock may say.
  const earliest = millisOfDay(plan, known, plan.daysPerDay);
  let begun: Label | null = null;
  let isFull = false;
  const own: Own = {
    reached: known,
    source: async () => {
      if (!store.holds(plan)) return 'gone';
      const checkpoint = await store.checkpoint(plan);
      begun = checkpoint;
      const label = checkpoint ?? store.label(plan);
      const rules = label ? rulesOf(label) : (plan.experiment?.version ?? 0);
      // A newer page has lived it already, and this one is only still open or still kept.
      if (rules > RULES_VERSION) return 'changed';
      return { own: plan, stored: checkpoint?.stored ?? null, readUntil: readUntil() };
    },
    keep: async (kept) => {
      const answer = await store.keep(plan, kept, begun);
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
  if (faceIn(options) !== 'edges' || options.get('shared') !== OWN) return null;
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

/**
 * Lives the past of a colony again on several cores, until a question about its end is answered.
 *
 * An `Inquiry` says which lives are worth living, and workers live them. The answer does not depend
 * on how many there are. The picture comes first: two cores stay free, and all work stops while
 * nobody can see the answer.
 */

import type { Findings, TriedCause } from '../core/colony/causes.ts';
import { Inquiry, type Phase } from '../core/colony/inquiry.ts';
import type { Errand, Life } from '../core/colony/second-lives.ts';
import { DAYS_PER_YEAR, type ColonyContext, type ColonyEvent } from '../core/colony/types.ts';
import type { Undoing } from '../core/colony/undo.ts';
import { clamp } from '../core/math.ts';
import type { Order, Reply } from './second-life-worker.ts';

/** Cores that stay with the picture and with whatever else the visitor does. */
const FREE = 2;
/** More hands wait for each other, and each holds a few moments of the town in its memory. */
const MOST_HANDS = 6;
/** Errands that a hand has got at once, so that it does not wait while a picture is drawn. */
const AT_ONCE = 3;
/** Pairs of lives that one question may cost here. Beyond them, a visitor would only wait. */
export const PAIRS = 40;
/**
 * Lives after which the open search tries nothing new. Most answers take 50 to 350. A town of
 * many people over many years takes seconds for each life, so it gets fewer of them.
 */
const PATIENCE = { least: 120, most: 400 };
/** So many years of one person's life may be lived for one answer, roughly. */
const LIVED_YEARS = 1_500_000;

/** The same for everybody who opens a link, however fast their computer is. */
export function patienceFor({ state }: ColonyContext): number {
  const { history, clock } = state;
  const people = history.reduce((sum, { population }) => sum + population, 0) / history.length;
  const years = Math.max(1, (people * clock.day) / DAYS_PER_YEAR);
  return Math.round(clamp(LIVED_YEARS / years, PATIENCE.least, PATIENCE.most));
}

export function handsFor(cores: number | undefined): number {
  return clamp((cores ?? 4) - FREE, 1, MOST_HANDS);
}

interface Hand {
  readonly worker: Worker;
  busy: number;
}

/** How far an answer is. */
export type Progress = 'growing' | 'done' | 'failed';

/** What somebody wants to know, and whom to tell after each life. */
interface Asked {
  /** One event, or null for whatever decided the end. */
  readonly event: ColonyEvent | null;
  readonly tell: (progress: Progress) => void;
}

const nameOf = ({ day, goal, luck, without, landing }: Errand): string =>
  [day, goal, luck, without, landing].join();

export class Search {
  private readonly town: ColonyContext;
  /**
   * The open search and the questions about single steps share their lives, but nothing else. A
   * step costs lives, and if they counted, the open search would give up sooner and say less.
   */
  private readonly whole: Inquiry;
  private readonly steps: Inquiry;
  private readonly lives = new Map<string, Life>();
  private readonly startWorker: () => Worker;
  private readonly hands: Hand[] = [];
  /** Errands that nobody has begun yet. */
  private open: Errand[] = [];
  private asked: Asked | null = null;
  private isResting = false;

  /** `town` is the colony on the day of its end. */
  constructor(town: ColonyContext, startWorker: () => Worker) {
    this.town = town;
    this.whole = new Inquiry(town, { most: PAIRS, patience: patienceFor(town) });
    this.steps = new Inquiry(town, { most: PAIRS });
    this.startWorker = startWorker;
  }

  /** Asks something else. What has been found stays, so the next answer is quicker. */
  ask(event: ColonyEvent | null, tell: (progress: Progress) => void): void {
    // Whoever is deep in a life hears nothing, so the workers go, and new ones come.
    if (this.isBusy) this.dismiss();
    this.asked = { event, tell };
    this.goOn();
  }

  /** Stops at once while nobody looks, and goes on when somebody does. */
  rest(isResting: boolean): void {
    if (this.isResting === isResting) return;
    this.isResting = isResting;
    if (isResting) this.dismiss();
    else this.goOn();
  }

  stop(): void {
    this.asked = null;
    this.dismiss();
  }

  findings(): Findings {
    return this.whole.findings();
  }

  get phase(): Phase {
    return this.whole.phase;
  }

  causeOf(event: ColonyEvent): TriedCause | null {
    return this.steps.causeOf(event) ?? this.whole.causeOf(event);
  }

  /** The best question that nobody has asked yet, or null if none is worth it. */
  suggest(): Undoing | null {
    return this.steps.likeliest();
  }

  private get isBusy(): boolean {
    return this.hands.some(({ busy }) => busy > 0);
  }

  /** They would hold megabytes of memory for nothing. */
  private dismiss(): void {
    for (const { worker } of this.hands) worker.terminate();
    this.hands.length = 0;
    this.open = [];
  }

  /** Begins the next group of errands. The one before it is over, or nobody has begun any. */
  private goOn(): void {
    const { asked } = this;
    if (!asked || this.isResting) return;
    this.open = this.missing(asked);
    if (this.open.length === 0) {
      this.asked = null;
      asked.tell('done');
      return;
    }
    asked.tell('growing');
    if (this.hands.length === 0) this.callHands();
    this.handOut();
  }

  /** The next errands that nobody has run for any question. Empty when the answer is known. */
  private missing({ event }: Asked): Errand[] {
    const { whole, steps, lives } = this;
    const inquiry = event ? steps : whole;
    for (;;) {
      const wanted = event ? steps.wantedFor(event) : whole.wanted();
      const missing = wanted.filter((errand) => {
        const life = lives.get(nameOf(errand));
        if (life) inquiry.learn(errand, life);
        return !life;
      });
      if (missing.length > 0 || wanted.length === 0) return missing;
    }
  }

  private callHands(): void {
    const { experiment } = this.town;
    for (let i = 0; i < handsFor(navigator.hardwareConcurrency); i += 1) {
      const worker = this.startWorker();
      const hand: Hand = { worker, busy: 0 };
      worker.onmessage = ({ data }: MessageEvent<Reply>) => this.take(hand, data);
      worker.onerror = ({ message }) => this.fail(message || 'The worker did not start.');
      worker.postMessage({ kind: 'past', experiment } satisfies Order);
      this.hands.push(hand);
    }
  }

  /** Gives the next errands to whoever has the least to do. */
  private handOut(): void {
    while (this.open.length > 0) {
      const idle = this.hands.reduce((best, hand) => (hand.busy < best.busy ? hand : best));
      if (idle.busy >= AT_ONCE) return;
      idle.busy += 1;
      const errand = this.open.shift()!;
      idle.worker.postMessage({ kind: 'errand', errand } satisfies Order);
    }
  }

  private take(hand: Hand, data: Reply): void {
    if (data.kind === 'error') {
      this.fail(data.message);
      return;
    }
    hand.busy -= 1;
    this.lives.set(nameOf(data.errand), data.life);
    (this.asked?.event ? this.steps : this.whole).learn(data.errand, data.life);
    this.handOut();
    if (this.isBusy) this.asked?.tell('growing');
    else this.goOn();
  }

  private fail(message: string): void {
    console.error(message);
    const { asked } = this;
    this.stop();
    asked?.tell('failed');
  }
}

/**
 * The one place for work that takes longer than a moment.
 *
 * Laying out a town takes seconds, and a picture that waits for it stands still. So such work is
 * written as a generator that stops after every little piece, and between two pictures there is a
 * budget for some of them. What somebody waits for comes first. What may only be needed later waits
 * until nothing else goes on. See `docs/decisions/0082-nothing-freezes.md`.
 *
 * A piece should end within four milliseconds, because nobody can stop it halfway.
 */

/**
 * What somebody waits for, what will be seen within seconds, and what may be needed at some time.
 */
export type Rank = 'now' | 'soon' | 'idle';
const RANKS: readonly Rank[] = ['now', 'soon', 'idle'];

/**
 * How long all work of a picture may take before a rank gets no more of it: milliseconds, or a share
 * of the picture if that is more. Where the card needs long for each picture, the milliseconds alone
 * would add up to next to nothing in a second.
 */
const BUDGET: Readonly<Record<Rank, { least: number; share: number }>> = {
  now: { least: 8, share: 1 / 3 },
  soon: { least: 4, share: 1 / 6 },
  idle: { least: 6, share: 1 / 6 },
};
/** The same for what somebody waits for while a still picture covers the page. */
const COVERED = 24;
/** Longer pictures are stops, and a stop may not ask for a longer one. In milliseconds. */
const LONGEST_PICTURE = 100;

/** Nothing else goes on once nobody has touched anything for so many milliseconds, */
const UNTOUCHED = 500;
/** and so many pictures have come evenly: none took so many times as long as they usually do. */
const EVEN = { pictures: 20, most: 1.5 };

/** Pieces that take longer than this are written down, in milliseconds. */
const TOO_LONG = 8;

export interface Task<T> {
  /** What a measurement calls it. */
  name: string;
  rank: Rank;
  does: Generator<void, T>;
}

/** Work that somebody has asked for. */
export interface Job<T> {
  /** Can change at any time, such as when somebody clicks on what was only prepared. */
  rank: Rank;
  /** The result, or null if the work was called off. */
  readonly done: Promise<T | null>;
  /** Calls the work off, because nobody needs it any more. */
  stop(): void;
}

interface Running extends Job<unknown> {
  /** Does one piece. Returns whether that was the last one. */
  step(): boolean;
  readonly name: string;
}

/** Does all pieces in a row, for tools, for tests, and for whatever cannot wait. */
export function atOnce<T>(work: Generator<void, T>): T {
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
}

/** Work that cannot be cut, for whoever wants it to take its turn. */
// eslint-disable-next-line require-yield -- It is a single piece.
export function* inOnePiece<T>(does: () => T): Generator<void, T> {
  return does();
}

export class Work {
  /** Whether a still picture covers the page. Nobody sees then whether pictures come evenly. */
  isCovered = false;
  /** Pieces that took too long, by the name of their work: how many, and the longest. */
  readonly tooLong = new Map<string, { pieces: number; milliseconds: number }>();
  private readonly jobs: Running[] = [];
  private readonly clock: () => number;
  /** What the work of the last picture took. It is part of the time until the next one. */
  private spent = 0;
  private touchedAt = -Infinity;
  /** Lengths of the last pictures, without the work between them. */
  private readonly pictures: number[] = [];

  constructor(clock: () => number = () => performance.now()) {
    this.clock = clock;
  }

  /** Asks for some work. Within a rank, whoever asks first is served first. */
  add<T>({ name, rank, does }: Task<T>): Job<T> {
    let resolve!: (result: T | null) => void;
    let reject!: (reason: unknown) => void;
    const done = new Promise<T | null>((well, badly) => ([resolve, reject] = [well, badly]));
    const job: Running & Job<T> = {
      name,
      rank,
      done,
      step: () => {
        try {
          const step = does.next();
          if (step.done) resolve(step.value);
          return step.done ?? false;
        } catch (error) {
          reject(error);
          return true;
        }
      },
      stop: () => {
        if (!this.remove(job)) return;
        does.return(undefined as never);
        resolve(null);
      },
    };
    this.jobs.push(job);
    return job;
  }

  /** Whether somebody still waits for work of a rank, or of any. */
  has(rank?: Rank): boolean {
    return this.jobs.some((job) => rank === undefined || job.rank === rank);
  }

  /** Tells that a hand has moved something. What may only be needed later then waits. */
  touch(): void {
    this.touchedAt = this.clock();
  }

  /** Does some work after a picture. `picture` is the time since the one before, in milliseconds. */
  spend(picture: number): void {
    const own = Math.min(Math.max(picture - this.spent, 0), LONGEST_PICTURE);
    this.pictures.push(own);
    if (this.pictures.length > EVEN.pictures) this.pictures.shift();
    const start = this.clock();
    for (const rank of RANKS) {
      if (rank === 'idle' && !this.isCalm(start)) break;
      const { least, share } = BUDGET[rank];
      const most = rank === 'now' && this.isCovered ? COVERED : least;
      const until = start + Math.max(most, own * share);
      while (this.clock() < until) if (!this.piece(rank)) break;
    }
    this.spent = this.clock() - start;
  }

  /** Does everything that anybody has asked for, for tools that draw single pictures. */
  finish(): void {
    for (const rank of RANKS) while (this.piece(rank));
  }

  /** Whether nobody has touched anything for so many milliseconds. */
  isUntouched(milliseconds: number, now = this.clock()): boolean {
    return now - this.touchedAt >= milliseconds;
  }

  /** Whether nobody has touched anything for a while, and pictures come evenly. */
  isCalm(now = this.clock()): boolean {
    const { pictures } = this;
    if (!this.isUntouched(UNTOUCHED, now) || pictures.length < EVEN.pictures) return false;
    const usual = pictures.toSorted((a, b) => a - b)[pictures.length >> 1]!;
    return Math.max(...pictures) <= EVEN.most * usual;
  }

  /** Does one piece of the first work of a rank. Returns false if there is none. */
  private piece(rank: Rank): boolean {
    const job = this.jobs.find((one) => one.rank === rank);
    if (!job) return false;
    const start = this.clock();
    if (job.step()) this.remove(job);
    const took = this.clock() - start;
    if (took > TOO_LONG) {
      const { pieces, milliseconds } = this.tooLong.get(job.name) ?? { pieces: 0, milliseconds: 0 };
      const longest = Math.max(milliseconds, took);
      this.tooLong.set(job.name, { pieces: pieces + 1, milliseconds: longest });
    }
    return true;
  }

  private remove(job: Running): boolean {
    const at = this.jobs.indexOf(job);
    if (at >= 0) this.jobs.splice(at, 1);
    return at >= 0;
  }
}

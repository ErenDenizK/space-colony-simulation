/**
 * Holds the pace: finds the finest pictures that the graphics card can draw sixty times a second.
 *
 * All that a page can see is the time between two pictures, and a screen rounds that up to its own
 * beat. So a card that could do more looks just like one that is busy. The pace therefore gives way
 * at once when pictures come late, tries a finer step only now and then, and remembers that one was
 * too much, longer each time. It also notices when smaller pictures do not come any faster, because
 * the processor is what they wait for, or the screen itself. Then it goes back, and takes that time
 * for the goal for a while.
 */

/** Milliseconds between two pictures that the pace holds. */
export const GOAL = 1000 / 60;
/** Widths of a picture, as shares of the width of the canvas. Each has a sixth fewer pixels. */
export const SCALES: readonly number[] = [1, 0.91, 0.83, 0.76, 0.69, 0.63, 0.57, 0.5];
const SMALLEST = SCALES.length - 1;
/** Where a visit begins. Nobody knows the machine yet, and from the middle both ends are near. */
const FIRST = 3;
/** From this many times the goal on, too many pictures have missed their place on the screen. */
const LATE = 1.05;
/** So late that nobody has to look twice. */
const VERY_LATE = 1.3;
/** What a picture may take of the goal by reckoning, so that small troubles fit in. */
const ROOM = 0.9;
/** Longer gaps are no pictures: the page was hidden, or made something large. */
const GAP = 400;
/** Unless so many of them follow each other. Then every picture takes that long. */
const GAPS = 3;
/** Pictures after a gap or a new size that say nothing, because the card has yet to get going. */
const UNSURE = 4;
/** Pictures that are judged together: fewer when each takes long. */
const JUDGED = { most: 20, least: 6, milliseconds: 350 };
/** Among this many, the slowest may take as long as it likes: a program is made ready, for example. */
const FORGIVES = 12;
/** Milliseconds without delay before a finer step is tried, and how long the wait can become. */
const PATIENCE = { first: 1500, most: 120_000 };
/** A finer step that does not hold for so long was too much. */
const HOLDS = 15_000;
/** Milliseconds for which another goal holds, and how long that can become. */
const TRUST = { first: 8000, most: 120_000 };
/** Smaller pictures have to bring at least this share of what their pixels promise. */
const WORTH = 0.25;

/** Mean time of a picture. Nearly all of them can fit between two beats, so a middle would not do. */
function usual(times: readonly number[]): number {
  const sum = times.reduce((all, time) => all + time, 0);
  return times.length < FORGIVES
    ? sum / times.length
    : (sum - Math.max(...times)) / (times.length - 1);
}

const longer = (now: number, { most }: { most: number }): number => Math.min(most, now * 3);

export class Pace {
  private step = FIRST;
  private times: number[] = [];
  private unsure = 2 * UNSURE;
  /** Gaps in a row. */
  private gaps = 0;
  /** Milliseconds since pictures were late. */
  private calm = 0;
  /** Whether the last few pictures were a little late. Only twice in a row counts. */
  private isDoubtful = false;
  /** The last step that was too much, and how long to wait before it is tried again. */
  private tooMuch = -1;
  private patience: number = PATIENCE.first;
  /** Milliseconds since a finer step was tried, or infinite if none was. */
  private sinceFiner = Infinity;
  /** The last step and its time, if the present one was meant to be faster. */
  private slower: { step: number; took: number } | null = null;
  private goal = GOAL;
  /** Milliseconds for which that goal still holds, and for which the next one will. */
  private goalLeft = 0;
  private trust: number = TRUST.first;

  /** Width of a picture as a share of the width of the canvas. */
  get scale(): number {
    return SCALES[this.step]!;
  }

  /** Forgets what was too much, because something else is in the picture now. */
  forget(): void {
    this.tooMuch = -1;
    this.sinceFiner = Infinity;
    this.trust = TRUST.first;
    this.goal = GOAL;
    this.pause();
  }

  /** The next pictures say nothing about the pace, because the ones before did not follow closely. */
  pause(): void {
    this.times = [];
    this.unsure = UNSURE;
  }

  /**
   * Takes the time since the last picture, in milliseconds, if both belong to one movement. Returns
   * whether `scale` has changed.
   */
  take(milliseconds: number): boolean {
    if (!(milliseconds > 0) || milliseconds > GAP) {
      this.pause();
      this.gaps += 1;
      if (this.gaps < GAPS || this.step === SMALLEST) return false;
      this.step = SMALLEST;
      return true;
    }
    this.gaps = 0;
    if (this.unsure > 0) {
      this.unsure -= 1;
      return false;
    }
    this.times.push(milliseconds);
    const spent = this.times.reduce((sum, time) => sum + time, 0);
    if (this.times.length < JUDGED.least) return false;
    if (this.times.length < JUDGED.most && spent < JUDGED.milliseconds) return false;
    const took = usual(this.times);
    this.times = [];
    const before = this.step;
    this.judge(took, spent);
    if (this.step === before) return false;
    this.unsure = UNSURE;
    return true;
  }

  private judge(took: number, spent: number): void {
    const { slower, step } = this;
    this.slower = null;
    this.sinceFiner += spent;
    this.goalLeft -= spent;
    if (this.goalLeft <= 0) this.goal = GOAL;
    if (slower) {
      const promised = 1 - (SCALES[step]! / SCALES[slower.step]!) ** 2;
      if (took > GOAL * LATE && 1 - took / slower.took < promised * WORTH) {
        // Something else than pixels takes the time, so the picture may as well be fine.
        this.goal = Math.max(took, slower.took);
        this.goalLeft = this.trust;
        this.trust = longer(this.trust, TRUST);
        this.step = slower.step;
        return;
      }
    }
    if (took <= this.goal * LATE) {
      this.isDoubtful = false;
      this.tryFiner(took, spent);
    } else if (this.isDoubtful || took > this.goal * VERY_LATE) {
      this.isDoubtful = false;
      this.giveWay(took);
    } else {
      this.isDoubtful = true;
      this.calm = 0;
      this.slower = slower;
    }
  }

  private giveWay(took: number): void {
    const { step } = this;
    this.calm = 0;
    if (this.sinceFiner < HOLDS) {
      this.patience = step === this.tooMuch ? longer(this.patience, PATIENCE) : PATIENCE.first;
      this.tooMuch = step;
    }
    this.sinceFiner = Infinity;
    if (step === SMALLEST) return;
    this.slower = { step, took };
    // Far behind, it does not go step by step, because each of them would be late as well.
    const wanted = SCALES[step]! * Math.sqrt((this.goal * ROOM) / took);
    const fits = SCALES.findIndex((scale) => scale <= wanted);
    this.step = Math.max(step + 1, fits < 0 ? SMALLEST : Math.min(fits, step + 4));
  }

  private tryFiner(took: number, spent: number): void {
    this.calm += spent;
    if (this.step === 0) return;
    // A screen with more than 60 beats a second shows how much room there is. Others do not.
    const finer = took * (SCALES[this.step - 1]! / this.scale) ** 2;
    const isRoomy = finer < this.goal * ROOM;
    const patience = this.step - 1 === this.tooMuch ? this.patience : PATIENCE.first;
    if (this.calm < (isRoomy ? PATIENCE.first / 3 : patience)) return;
    this.calm = 0;
    this.sinceFiner = 0;
    this.step -= 1;
  }
}

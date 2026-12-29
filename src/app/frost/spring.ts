/**
 * Motion that can be interrupted. A spring always knows where it is and how fast it moves, so a new
 * goal bends the way that it is on. Nobody has to wait for an animation to end, and nothing jumps
 * when somebody clicks three times in a row.
 */

export interface Feel {
  /** Seconds for most of the way. */
  readonly seconds: number;
  /** 1 comes to rest without passing its goal. Less swings over it a little. */
  readonly damping: number;
}

/** What opens: quick, with a breath of life at the end. */
export const OPENING: Feel = { seconds: 0.42, damping: 0.82 };
/** Glass is wide before it is high. So lines come up one after another, and each of them whole. */
export const WIDENING: Feel = { seconds: 0.24, damping: 0.88 };
/** What closes: quicker, and straight. */
export const CLOSING: Feel = { seconds: 0.28, damping: 1 };
/** What answers a finger. */
export const TOUCH: Feel = { seconds: 0.18, damping: 0.9 };

/** Longest step of time that is worked out at once, in seconds. */
const STEP = 1 / 120;

export class Spring {
  value: number;
  goal: number;
  speed = 0;
  private feel: Feel;

  constructor(value: number, feel: Feel = OPENING) {
    this.value = value;
    this.goal = value;
    this.feel = feel;
  }

  aim(goal: number, feel?: Feel): void {
    this.goal = goal;
    if (feel) this.feel = feel;
  }

  /** Is there at once, without a way. */
  jump(value: number): void {
    this.value = value;
    this.goal = value;
    this.speed = 0;
  }

  /** Counts from another point from now on. Its way and its speed stay the same. */
  shift(by: number, speed = 0): void {
    this.value += by;
    this.goal += by;
    this.speed += speed;
  }

  get rests(): boolean {
    return this.speed === 0 && this.value === this.goal;
  }

  /** Lets time pass. Returns whether it still moves. `near` is a distance that nobody sees. */
  advance(seconds: number, near = 0.01): boolean {
    if (this.rests) return false;
    const stiffness = (2 * Math.PI) / this.feel.seconds;
    const drag = 2 * this.feel.damping * stiffness;
    for (let left = Math.min(seconds, 0.1); left > 0; left -= STEP) {
      const step = Math.min(left, STEP);
      const pull = (this.goal - this.value) * stiffness * stiffness;
      this.speed += (pull - this.speed * drag) * step;
      this.value += this.speed * step;
    }
    if (Math.abs(this.goal - this.value) < near && Math.abs(this.speed) < near * 20)
      this.jump(this.goal);
    return true;
  }
}

/**
 * While the years pass and nobody touches anything, somebody is watching the land. Then the pieces
 * draw back. The first movement of a hand brings them again.
 */

/** Milliseconds without a hand after which the pieces draw back. */
const PATIENCE = 6000;
const HANDS = ['pointermove', 'pointerdown', 'wheel', 'gesturechange', 'keydown'] as const;

export class Quiet {
  private touched = performance.now();
  private isQuiet = false;

  constructor() {
    for (const hand of HANDS)
      addEventListener(hand, () => this.wake(), { capture: true, passive: true });
  }

  private wake(): void {
    this.touched = performance.now();
    this.turn(false);
  }

  private turn(isQuiet: boolean): void {
    if (isQuiet === this.isQuiet) return;
    this.isQuiet = isQuiet;
    document.documentElement.classList.toggle('quietly', isQuiet);
  }

  /** `mayRest` is false while something is open or waits for an answer. */
  advance(now: number, mayRest: boolean): void {
    if (!mayRest) this.touched = Math.max(this.touched, now - PATIENCE / 2);
    this.turn(mayRest && now - this.touched > PATIENCE);
  }
}

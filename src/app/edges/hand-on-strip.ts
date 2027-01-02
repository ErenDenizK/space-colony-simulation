/**
 * A hand on a strip of years. It means a day, a told moment, or somebody's light. A press goes to
 * the day, and pulling goes through time. A press on a light waits until the hand lets go, because
 * it could be the beginning of a pull.
 */

import type { Light } from '../lights/lamps.ts';
import type { Meant, Strip } from './strip.ts';

/** Pixels that a hand can tremble on a light before it pulls. */
const TREMBLE = 3;

export interface Doing {
  /** Whether the years unfold or have unfolded. A finger that comes before only unfolds them. */
  readonly isOpen: () => boolean;
  /** Whether a point of the surface belongs to the years. */
  readonly isOver: (event: PointerEvent) => boolean;
  /** Whether a point only names the shown year. Whoever presses it asks for nothing else. */
  readonly isOnName?: (event: PointerEvent) => boolean;
  /** Runs whenever the hand means something else, or nothing. */
  readonly mean: (meant: Meant | null) => void;
  readonly goTo: (day: number) => void;
  readonly pick: (light: Light, day: number) => void;
}

export class HandOnStrip {
  private readonly strip: Strip;
  private readonly doing: Doing;
  /** Whether the hand holds the years, wherever it is. */
  pulls = false;
  /** The light under the press, as long as it can still be a click. */
  private pressed: { light: Light; day: number; x: number; y: number } | null = null;
  /** Where the hand was last, because years and lights move under it. */
  private at: { x: number; y: number } | null = null;

  constructor(surface: HTMLElement, strip: Strip, doing: Doing) {
    this.strip = strip;
    this.doing = doing;
    surface.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !doing.isOver(event)) return;
      event.preventDefault();
      const { clientX: x, clientY: y } = event;
      if ((event.pointerType === 'touch' && !doing.isOpen()) || doing.isOnName?.(event)) {
        this.look(x, y);
        return;
      }
      surface.setPointerCapture(event.pointerId);
      const { light, day } = this.look(x, y);
      this.pulls = true;
      this.pressed = light && { light, day, x, y };
      if (!light) doing.goTo(day);
    });
    surface.addEventListener('pointermove', (event) => {
      const { clientX: x, clientY: y } = event;
      if (!this.pulls && !doing.isOver(event)) {
        this.leave();
        return;
      }
      const { pressed } = this;
      if (pressed && Math.hypot(x - pressed.x, y - pressed.y) <= TREMBLE) return;
      this.pressed = null;
      // Whoever pulls means the years, and not everybody on the way.
      const { day } = this.look(x, this.pulls ? this.heightOfLine : y);
      if (this.pulls) doing.goTo(day);
    });
    surface.addEventListener('pointerup', () => {
      const { pressed } = this;
      this.letGo();
      if (pressed) doing.pick(pressed.light, pressed.day);
    });
    surface.addEventListener('pointercancel', () => this.letGo());
    // A finger that is lifted has not gone elsewhere. The next touch says where it is.
    surface.addEventListener('pointerleave', ({ pointerType }) => {
      if (!this.pulls && pointerType !== 'touch') this.leave();
    });
  }

  /** Looks again at the same place, because something else is there now. */
  lookAgain(): void {
    if (this.at && !this.pressed) this.look(this.at.x, this.at.y);
  }

  /** Forgets the hand, because it is somewhere else now. */
  leave(): void {
    if (!this.at) return;
    this.at = null;
    this.doing.mean(null);
  }

  private letGo(): void {
    this.pulls = false;
    this.pressed = null;
  }

  private get heightOfLine(): number {
    return this.strip.node.getBoundingClientRect().bottom - this.strip.placed.frame.line;
  }

  private look(x: number, y: number): Meant {
    const { left, bottom } = this.strip.node.getBoundingClientRect();
    this.at = { x, y };
    const meant = this.strip.meaningOf(x - left, bottom - y, this.doing.isOpen());
    this.doing.mean(meant);
    return meant;
  }
}

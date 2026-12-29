/**
 * A small planet on its way to the corner in which the shown one stands. Up there, the world that
 * was shown before keeps its place and its name until the new one covers it.
 */

import { make } from '../dom.ts';
import { Spring } from '../frost/spring.ts';

/** It rises first and comes in from the side, so its way is a bow. */
const UP = { seconds: 0.5, damping: 0.95 };
const ASIDE = { seconds: 0.66, damping: 0.92 };

/** Distance in pixels at which the old world fades up there, and at which the new one is there. */
const NEAR = 60;
const THERE = 1.5;

const { classList } = document.documentElement;
/** Not `arriving`: that one belongs to the still picture of the next world, and it takes the live picture away. */
const HELD = 'holds-corner';

export const cornerGlobe = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('.world-key .globe');

/** Whether the corner still tells of the world that was shown before. */
export const isCornerHeld = (): boolean => classList.contains(HELD);
export const holdCorner = (): void => classList.add(HELD);

export class Flight {
  private readonly node: HTMLCanvasElement;
  private readonly from: HTMLCanvasElement;
  private readonly goal: HTMLElement;
  private readonly whenThere: () => void;
  private readonly x = new Spring(0, ASIDE);
  private readonly y = new Spring(0, UP);
  private readonly size = new Spring(0, ASIDE);
  /** Seconds before it leaves, for a planet that has only just come into being. */
  private waits: number;
  private hasLeft = false;
  private isThere = false;

  constructor(from: HTMLCanvasElement, goal: HTMLElement, waits: number, whenThere: () => void) {
    this.from = from;
    this.goal = goal;
    this.waits = waits;
    this.whenThere = whenThere;
    this.node = make('canvas', { class: 'globe flying', attributes: { 'aria-hidden': 'true' } });
  }

  /** Lets time pass. Returns whether it is still needed. */
  advance(seconds: number): boolean {
    if (this.isThere) {
      // The corner has drawn the same planet by now, so nobody sees that this one goes.
      this.node.remove();
      return false;
    }
    this.waits -= seconds;
    if (this.waits > 0) return true;
    if (!this.hasLeft) this.leave();
    const { x, y, size, goal } = this;
    // The corner stays where it is, but a window can change while something flies.
    const { left, top, width } = goal.getBoundingClientRect();
    x.aim(left + width / 2);
    y.aim(top + width / 2);
    size.aim(width);
    for (const one of [x, y, size]) one.advance(seconds, 0.6);
    const away = Math.hypot(x.goal - x.value, y.goal - y.value);
    if (away < NEAR) classList.add('here-soon');
    if (away < THERE && Math.abs(size.value - width) < THERE) {
      for (const one of [x, y, size]) one.jump(one.goal);
      this.isThere = true;
      this.letGo();
    }
    this.draw();
    return true;
  }

  private leave(): void {
    const { from, node, x, y, size } = this;
    this.hasLeft = true;
    const { left, top, width } = from.getBoundingClientRect();
    x.jump(left + width / 2);
    y.jump(top + width / 2);
    size.jump(width);
    node.width = from.width;
    node.height = from.height;
    // Off the graphics card, or it would wait until that is done with the large picture.
    node.getContext('2d', { willReadFrequently: true })!.drawImage(from, 0, 0);
    node.style.width = node.style.height = from.style.width;
    this.draw();
    document.body.append(node);
  }

  private draw(): void {
    const { node, x, y, size } = this;
    const whole = Number.parseFloat(node.style.width);
    const [left, top] = [x.value - whole / 2, y.value - whole / 2];
    node.style.transform = `translate(${left.toFixed(2)}px, ${top.toFixed(2)}px) scale(${(size.value / whole).toFixed(4)})`;
  }

  /** The corner may tell of the new world now. */
  private letGo(): void {
    classList.remove(HELD, 'here-soon');
    this.whenThere();
  }

  /** Is over at once, because another world has been chosen meanwhile. */
  end(): void {
    this.node.remove();
    this.letGo();
  }
}

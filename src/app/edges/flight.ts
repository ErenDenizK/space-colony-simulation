/** A small planet on its way to the corner in which the shown one stands. */

import { make } from '../dom.ts';
import { Spring } from '../frost/spring.ts';

/** It rises first and comes in from the side, so its way is a bow. */
const UP = { seconds: 0.56, damping: 0.95 };
const ASIDE = { seconds: 0.74, damping: 0.95 };

/** Distance in pixels at which it counts as there, so that nobody waits for the words. */
const CLOSE = 14;

/** Up in the corner, the name of the new planet and what it is like may be read now. */
const letWordsCome = (): void => document.documentElement.classList.remove('arriving');

export class Flight {
  private readonly node: HTMLCanvasElement;
  private readonly from: HTMLCanvasElement;
  private readonly goal: HTMLElement;
  private readonly x = new Spring(0, ASIDE);
  private readonly y = new Spring(0, UP);
  private readonly size = new Spring(0, ASIDE);
  /** Seconds before it leaves, for a planet that has only just come into being. */
  private waits: number;
  private hasLeft = false;

  constructor(from: HTMLCanvasElement, goal: HTMLElement, waits: number) {
    this.from = from;
    this.goal = goal;
    this.waits = waits;
    this.node = make('canvas', { class: 'globe flying', attributes: { 'aria-hidden': 'true' } });
    // Up there is nothing until it arrives, not even its name. Then the words come after it.
    goal.style.opacity = '0';
    document.documentElement.classList.add('arriving');
  }

  /** Lets time pass. Returns whether it is still on its way. */
  advance(seconds: number): boolean {
    this.waits -= seconds;
    if (this.waits > 0) return true;
    if (!this.hasLeft) this.leave();
    const { x, y, size, goal } = this;
    // The corner stays where it is, but a window can change while something flies.
    const { left, top, width } = goal.getBoundingClientRect();
    x.aim(left + width / 2);
    y.aim(top + width / 2);
    size.aim(width);
    const moves = [x, y, size].map((one) => one.advance(seconds, 0.6)).includes(true);
    if (Math.hypot(x.goal - x.value, y.goal - y.value) < CLOSE) letWordsCome();
    if (moves) this.draw();
    else this.end();
    return moves;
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
    node.getContext('2d')!.drawImage(from, 0, 0);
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

  /** Is there at once. */
  end(): void {
    this.goal.style.opacity = '';
    letWordsCome();
    this.node.remove();
  }
}

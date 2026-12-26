/**
 * A part that makes room for itself. It opens along one side, everything after it gives way, and it
 * closes the same way. The glass around it needs no motion of its own, and turning back halfway
 * bends the motion that is already on its way.
 */

import { make } from '../dom.ts';
import { OPENING, Spring, type Feel } from '../frost/spring.ts';

/** What folds away goes at the pace of what unfolds, so that both together keep the glass calm. */
const FOLDING: Feel = { seconds: OPENING.seconds, damping: 1 };

export class Fold {
  readonly node: HTMLElement;
  private readonly inner: HTMLElement;
  private readonly side: 'width' | 'height';
  private readonly spring = new Spring(0);
  private readonly calm: boolean;
  private size = 0;
  private isOpen = false;
  /** Whether its content moves by itself, so that it only has to follow once it is open. */
  private readonly follows: boolean;

  constructor(
    inner: HTMLElement,
    calm: boolean,
    side: 'width' | 'height' = 'height',
    follows = false,
  ) {
    this.follows = follows;
    this.inner = inner;
    this.calm = calm;
    this.side = side;
    this.node = make('div', { class: `fold fold-${side}` }, inner);
    this.node.inert = true;
    new ResizeObserver(() => this.measure()).observe(inner);
    this.draw();
  }

  open(isOpen: boolean): void {
    if (isOpen === this.isOpen) return;
    if (this.follows && this.spring.rests) this.spring.jump(isOpen ? 0 : this.size);
    this.isOpen = isOpen;
    this.node.inert = !isOpen;
    this.node.hidden = false;
    this.measure();
    this.aim();
  }

  private measure(): void {
    if (this.node.hidden) return;
    const size = this.side === 'width' ? this.inner.offsetWidth : this.inner.offsetHeight;
    if (size === this.size) return;
    this.size = size;
    if (this.follows && this.isOpen && this.spring.rests) this.spring.jump(size);
    else this.aim();
  }

  private aim(): void {
    this.spring.aim(this.isOpen ? this.size : 0, this.isOpen ? OPENING : FOLDING);
    if (this.calm) this.spring.jump(this.spring.goal);
    this.draw();
  }

  get isGone(): boolean {
    return !this.isOpen && this.spring.rests;
  }

  advance(seconds: number): boolean {
    if (!this.spring.advance(seconds, 0.2)) return false;
    this.draw();
    return true;
  }

  private draw(): void {
    const { style } = this.node;
    const value = Math.max(0, this.spring.value);
    // Once it is closed, it takes no room along the other side either.
    this.node.hidden = value === 0 && !this.isOpen;
    const isFree = this.follows && this.isOpen && this.spring.rests;
    style[this.side] = isFree ? 'auto' : `${value.toFixed(1)}px`;
    style.opacity = this.size > 0 ? Math.min(1, value / this.size).toFixed(3) : '0';
  }
}

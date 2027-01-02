/**
 * A pane that a key calls. It grows out of the key, and goes back into it. Where several keys share
 * one, it flows from key to key and changes what it holds on the way.
 */

import type { Pane, Place } from '../frost/pane.ts';
import { mark, originOf } from './parts.ts';
import type { Room } from './room.ts';

export class Flyout {
  readonly pane: Pane;
  private readonly room: Room;
  /** Finds its place beside the key that has called it. */
  private readonly beside: (key: DOMRect) => Place;
  private key: HTMLElement | null = null;
  /** Runs whenever it has been closed, by whomever. */
  onClose: () => void = () => undefined;

  constructor(room: Room, className: string, beside: (key: DOMRect) => Place) {
    this.room = room;
    this.beside = beside;
    this.pane = room.flyout(className);
  }

  get isOpen(): boolean {
    return this.pane.isOpen;
  }

  /** Whether it has been opened by a certain key. */
  isOf(key: HTMLElement): boolean {
    return this.isOpen && this.key === key;
  }

  /** Opens out of a key, or goes back if it is open there already. */
  toggle(key: HTMLElement, content: HTMLElement): void {
    if (this.isOf(key)) this.close();
    else this.open(key, content);
  }

  open(key: HTMLElement, content: HTMLElement): void {
    if (this.key && this.key !== key) mark(this.key, 'aria-expanded', 'false');
    // Whoever came with the keyboard goes on inside.
    const isByKeyboard = document.activeElement === key && key.matches(':focus-visible');
    this.room.call(this);
    this.key = key;
    mark(key, 'aria-expanded', 'true');
    this.pane.fill(content);
    this.pane.open(originOf(key), this.beside(key.getBoundingClientRect()));
    if (isByKeyboard)
      this.room.afterwards(() => {
        content.querySelector<HTMLElement>('button, input, a')?.focus({ preventScroll: true });
      });
  }

  close(): void {
    const { key, pane } = this;
    if (!pane.isOpen || !key) return;
    if (pane.node.contains(document.activeElement)) key.focus({ preventScroll: true });
    mark(key, 'aria-expanded', 'false');
    this.key = null;
    pane.close(key.isConnected && key.offsetWidth > 0 ? originOf(key) : undefined);
    this.onClose();
  }

  /** Finds its place anew, because the window or the key has moved. */
  settle(): void {
    if (this.isOpen && this.key) this.pane.follow(this.beside(this.key.getBoundingClientRect()));
  }
}

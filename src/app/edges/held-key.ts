/**
 * A key for what nobody can make good, such as burning all stores. It asks no question. It has to
 * be held, and it fills meanwhile. Whoever lets go too early sees it empty itself, and nothing has
 * happened. The page calls `advanceHeld` once for every picture.
 */

import { key, type KeyLook } from './parts.ts';

/** Seconds that it takes to fill, and to empty itself. */
const FILLS = 0.8;
const EMPTIES = 0.22;

interface Held {
  isDown: boolean;
  /** How full it is, from 0 to 1. */
  share: number;
  readonly act: () => void;
}

const moving = new Map<HTMLElement, Held>();

/** `look.name` says what it does as an order, because it goes on after "Hold to". */
export function heldKey(look: KeyLook & { readonly name: string }): HTMLButtonElement {
  let isByHand = false;
  const node = key({
    ...look,
    class: `held-key ${look.class ?? ''}`.trim(),
    name: `Hold to ${look.name}`,
    // Whoever has no way to hold a key, such as a screen reader, clicks without a hand on it.
    act: () => {
      if (!isByHand) look.act(node);
      isByHand = false;
    },
  });
  const press = (): void => {
    isByHand = true;
    if (node.disabled) return;
    const share = moving.get(node)?.share ?? 0;
    moving.set(node, { isDown: true, share, act: () => look.act(node) });
  };
  const release = (): void => {
    const held = moving.get(node);
    if (held) held.isDown = false;
  };
  node.addEventListener('pointerdown', press);
  for (const end of ['pointerup', 'pointerleave', 'pointercancel', 'blur'] as const)
    node.addEventListener(end, release);
  node.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (!event.repeat) press();
  });
  node.addEventListener('keyup', (event) => {
    if (event.key === ' ') event.preventDefault();
    release();
    isByHand = false;
  });
  return node;
}

/** Whether a hand holds a key inside of an element, so that nothing may be written anew there. */
export function isHeldIn(node: HTMLElement): boolean {
  return [...moving].some(([own, { isDown }]) => isDown && node.contains(own));
}

/** Lets time pass for every key that fills or empties itself. */
export function advanceHeld(seconds: number): void {
  for (const [node, held] of moving) {
    held.share += held.isDown ? seconds / FILLS : -seconds / EMPTIES;
    if (held.share >= 1) {
      // It stays full. What it has done will put something else in its place.
      node.style.setProperty('--held', '1');
      moving.delete(node);
      held.act();
      continue;
    }
    node.style.setProperty('--held', Math.max(0, held.share).toFixed(3));
    if (held.share <= 0) moving.delete(node);
  }
}

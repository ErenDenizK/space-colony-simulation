/**
 * What a key does under a finger: it gives way at once, and comes back with the spring. The page
 * calls `advancePresses` once for every picture, so nothing runs by itself.
 */

import { Spring, TOUCH } from './spring.ts';

/** How much smaller a pressed key is. */
const DEPTH = 0.07;

const presses = new Map<HTMLElement, Spring>();

/** Lets an element give way while it is pressed. */
export function givesWay(node: HTMLElement): void {
  const aim = (goal: number): void => {
    let spring = presses.get(node);
    if (!spring) presses.set(node, (spring = new Spring(0, TOUCH)));
    spring.aim(goal);
  };
  node.addEventListener('pointerdown', () => aim(1));
  for (const end of ['pointerup', 'pointerleave', 'pointercancel'] as const)
    node.addEventListener(end, () => presses.has(node) && aim(0));
}

/** Lets time pass for every key that is moving. Returns whether one is. */
export function advancePresses(seconds: number): boolean {
  for (const [node, spring] of presses) {
    spring.advance(seconds, 0.002);
    node.style.scale = String(1 - DEPTH * spring.value);
    if (spring.rests && spring.goal === 0) presses.delete(node);
  }
  return presses.size > 0;
}

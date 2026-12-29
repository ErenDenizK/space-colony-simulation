/** Works out sounds away from the main thread, so that no picture waits for them. */

import { VERSIONS, hitOf, loopOf, type HitName, type LoopName, type Sample } from './samples.ts';

/** What the player asks for: a number of its own, and which sound. */
export interface Order {
  id: number;
  name: LoopName | HitName;
  version: number;
}
export type Made = Sample & { id: number };

const isHit = (name: string): name is HitName => name in VERSIONS;

export const make = (name: LoopName | HitName, version: number): Sample =>
  isHit(name) ? hitOf(name, version) : loopOf(name);

/** The part of a worker that this file needs. It is typed here, because the page has other types. */
interface Bench {
  onmessage: ((message: MessageEvent<Order>) => void) | null;
  postMessage: (made: Made, transfer: Transferable[]) => void;
}

// Only a worker has no page.
if (typeof document === 'undefined' && typeof postMessage === 'function') {
  const bench = globalThis as unknown as Bench;
  bench.onmessage = ({ data: { id, name, version } }) => {
    const made = make(name, version);
    bench.postMessage(
      { id, ...made },
      made.channels.map(({ buffer }) => buffer),
    );
  };
}

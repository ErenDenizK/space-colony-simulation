/** Several workers live the past of one colony again, and the page never waits for them. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Order, Reply } from '../../src/app/second-life-worker.ts';
import { handsFor, patienceFor, Search, type Progress } from '../../src/app/search.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { undoingOf } from '../../src/core/colony/undo.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const town = runColony(createExperiment(findPreset('mars'), 1));
const vote = town.state.log.find(({ text }) => text.startsWith('The colony votes to go home'))!;

/** A worker that waits until the test lets it live. */
class Hand {
  onmessage: ((event: { data: Reply }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  isGone = false;
  readonly orders: Order[] = [];
  private done = 0;

  postMessage(order: Order): void {
    this.orders.push(order);
  }

  terminate(): void {
    this.isGone = true;
  }

  get open(): number {
    return this.orders.length - Math.max(1, this.done);
  }

  /** Lives one life, if anybody has asked for one. Whoever stays there without a vote holds on. */
  live(): boolean {
    this.done = Math.max(1, this.done);
    const order = this.orders[this.done];
    if (this.isGone || order?.kind !== 'errand') return false;
    this.done += 1;
    const { errand } = order;
    const livesOn = errand.without !== null;
    const life = { livesOn, day: livesOn ? errand.goal : errand.day + 200, end: null };
    this.onmessage!({ data: { kind: 'life', errand, life } });
    return true;
  }
}

let hands: Hand[] = [];
const begin = (): Search =>
  new Search(town, () => {
    const hand = new Hand();
    hands.push(hand);
    return hand as unknown as Worker;
  });
const working = (): Hand[] => hands.filter(({ isGone }) => !isGone);
/** Lets everybody live until nobody has anything to do. */
function finish(order = (all: Hand[]): Hand[] => all): void {
  while (order(working()).some((hand) => hand.live()));
}

beforeEach(() => {
  hands = [];
  vi.stubGlobal('navigator', { hardwareConcurrency: 6 });
});
afterEach(() => void vi.unstubAllGlobals());

describe('the search on the page', () => {
  it('leaves two cores to the picture', () => {
    expect([undefined, 1, 2, 4, 6, 8, 16].map(handsFor)).toEqual([2, 1, 1, 2, 4, 6, 6]);
    begin().ask(vote, () => {});
    expect(working()).toHaveLength(4);
    expect(hands.every(({ orders }) => orders[0]!.kind === 'past')).toBe(true);
    // Nobody holds more than it can soon live, so that a quick one takes over from a slow one.
    expect(hands.every(({ open }) => open === 3)).toBe(true);
  });

  it('tries less in a town whose lives take long', () => {
    expect(patienceFor(town)).toBe(400);
    const history = [{ ...town.state.history[0]!, population: 200 }];
    const large = { ...town.state, history, clock: { ...town.state.clock, day: 90 * 365 } };
    expect(patienceFor({ ...town, state: large })).toBe(120);
  });

  it('answers once, after enough lives, whoever is quicker', () => {
    const answers = [(all: Hand[]) => all, (all: Hand[]) => all.toReversed()].map((order) => {
      hands = [];
      const told: Progress[] = [];
      const search = begin();
      search.ask(vote, (progress) => told.push(progress));
      finish(order);
      expect(told.filter((one) => one === 'done')).toHaveLength(1);
      expect(told.at(-1)).toBe('done');
      return search.causeOf(vote);
    });
    expect(answers[0]!.pairs).toEqual({ of: 20, saved: 20, spoiled: 0 });
    expect(answers[1]).toEqual(answers[0]);
  });

  it('gives the same answer to whoever has asked about a step before', () => {
    const [alone, after] = [begin(), begin()];
    alone.ask(null, () => {});
    finish();
    const steps = town.state.log.filter(
      (event) => undoingOf(town.state, event)?.event === event.id,
    );
    // Each of them costs 40 lives, so together they cost more than the open search may.
    for (const step of steps.slice(-14)) {
      after.ask(step, () => {});
      finish();
    }
    after.ask(null, () => {});
    finish();
    expect(after.findings()).toEqual(alone.findings());
  });

  it('lives nothing twice', () => {
    const search = begin();
    const asked: string[] = [];
    for (const event of [vote, null, vote]) {
      hands = [];
      search.ask(event, () => {});
      finish();
      for (const { orders } of hands)
        for (const order of orders)
          if (order.kind === 'errand') asked.push(JSON.stringify(order.errand));
      search.stop();
    }
    expect(new Set(asked).size).toBe(asked.length);
  });

  it('stops while nobody can see it, and goes on where it was', () => {
    const search = begin();
    let last: Progress | undefined;
    search.ask(vote, (progress) => (last = progress));
    hands[0]!.live();
    hands[1]!.live();
    search.rest(true);
    expect(working()).toHaveLength(0);
    search.rest(false);
    const errands = 40 - 2;
    finish();
    expect(last).toBe('done');
    expect(working().reduce((sum, { orders }) => sum + orders.length - 1, 0)).toBe(errands);
  });

  it('lets go of everybody when the page asks for something else, or closes', () => {
    const search = begin();
    const first = vi.fn();
    search.ask(vote, first);
    const before = first.mock.calls.length;
    search.ask(null, () => {});
    expect(hands.slice(0, 4).every(({ isGone }) => isGone)).toBe(true);
    working()[0]!.live();
    expect(first.mock.calls).toHaveLength(before);
    search.stop();
    expect(working()).toHaveLength(0);
  });

  it('says so when a worker breaks', () => {
    const complain = vi.spyOn(console, 'error').mockImplementation(() => {});
    const tell = vi.fn();
    begin().ask(vote, tell);
    hands[0]!.onerror!({ message: 'no memory' });
    expect(tell).toHaveBeenLastCalledWith('failed');
    expect(working()).toHaveLength(0);
    expect(complain).toHaveBeenCalledWith('no memory');
    complain.mockRestore();
  });
});

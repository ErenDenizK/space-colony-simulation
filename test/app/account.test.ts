import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { accountOf, type Account } from '../../src/app/account.ts';
import { whileAway } from '../../src/app/edges/while-away.ts';
import { greet, type Moment } from '../../src/app/visit-words.ts';
import { writeReport } from '../../src/core/colony/report.ts';
import type { ColonyState } from '../../src/core/colony/types.ts';
import { lastStepDay, millisOfDay, rehearsalOf, SharedLife } from '../../src/core/shared.ts';
import { buttonsIn, press, standIn } from './stand-in.ts';

beforeAll(() => void vi.stubGlobal('document', standIn()));
afterAll(() => void vi.unstubAllGlobals());

const plan = { ...rehearsalOf({ world: 'maren', crew: 80, cargoTonnes: 900 }), daysPerDay: 168 };
const life = new SharedLife(plan);

interface Return {
  readonly state: ColonyState;
  readonly from: number;
  readonly to: number;
  readonly account: Account;
}

/** What somebody reads who was there on one day, perhaps at a window, and comes back on another. */
function comeBack(from: number, to: number, person: number | null = null): Return {
  const context = life.on(to);
  const state = structuredClone(context.state);
  const now = millisOfDay(plan, to, plan.daysPerDay);
  const before = { begins: plan.begins, day: from, person };
  const greeting = greet({ ...plan, state, world: 'the moon', now, before });
  return { state, from, to, account: accountOf(greeting, state, writeReport(context).chain) };
}

/** Somebody who comes back each day, for the first three months. */
const days = Array.from({ length: 90 }, (_, day) => 200 + day * plan.daysPerDay);
const returns = days.map((day, i) => comeBack(day, day + plan.daysPerDay, i % 2 ? 20 : null));
const linesOf = ({ outcome, chain, also }: Account) => [
  ...(outcome ? [outcome] : []),
  ...chain,
  ...also,
];

describe('the account of what happened meanwhile', () => {
  it('always begins with an outcome, and says nothing twice', () => {
    for (const { account } of returns) {
      const texts = linesOf(account).map(({ text }) => text);
      expect(account.outcome?.text).toBeTruthy();
      expect(account.chain.length).toBeLessThanOrEqual(4);
      expect(new Set(texts).size).toBe(texts.length);
      // How many live there is a number that one line is enough for.
      expect(texts.join(' ').match(/\d+ people live/g)?.length ?? 0).toBeLessThanOrEqual(1);
      expect(texts.join(' ')).not.toMatch(/undefined|NaN|null/);
    }
  });

  it('puts what weighs most first, and then only what led to it', () => {
    const weigh = (state: ColonyState, moment: Moment | null): number =>
      state.log[moment?.event ?? -1]?.weight ?? -1;
    let serious = 0;
    for (const { state, account } of returns) {
      const { outcome, chain, also } = account;
      for (const { moment } of also)
        expect(weigh(state, moment)).toBeLessThanOrEqual(weigh(state, outcome!.moment));
      const events = chain.flatMap(({ moment }) => moment?.event ?? []);
      for (const [i, event] of events.entries())
        expect(state.log[event]!.day).toBeLessThanOrEqual(
          state.log[events[i - 1] ?? outcome!.moment!.event!]!.day,
        );
      if (weigh(state, outcome!.moment) >= 2) {
        serious += 1;
        expect(chain.length).toBeGreaterThan(0);
      }
    }
    expect(serious).toBeGreaterThan(0);
  });

  it('leads to days that have been lived, and the outcome to one since the last visit', () => {
    let led = 0;
    for (const { state, from, to, account } of returns)
      for (const line of linesOf(account)) {
        const { moment } = line;
        if (!moment) continue;
        led += 1;
        expect(moment.day).toBeLessThanOrEqual(lastStepDay(to));
        if (moment.event !== null) expect(state.log[moment.event]!.day).toBe(moment.day);
        if (line === account.outcome && moment.event !== null)
          expect(moment.day).toBeGreaterThan(lastStepDay(from));
      }
    expect(led).toBeGreaterThan(returns.length);
  });

  it('keeps a word about the page apart from what happened', () => {
    const { state } = returns[0]!;
    const greeting = { opening: 'You were here today.', lines: ['Load it again.'] };
    const account = accountOf({ ...greeting, note: 'Load it again.' }, state, []);
    expect(account).toEqual({ ...account, outcome: null, chain: [], also: [] });
    expect(account.note).toBe('Load it again.');
  });
});

describe('what stands in the corner', () => {
  const { account } = returns.find(
    (one) => one.account.chain.length > 0 && one.account.also.length > 0,
  )!;

  it('leads from each line to its moment', () => {
    const gone: Moment[] = [];
    const node = whileAway(account, {
      goTo: (moment) => gone.push(moment),
      recall: null,
      close: () => undefined,
    });
    const moments = linesOf(account).flatMap(({ moment }) => moment ?? []);
    const buttons = buttonsIn(node);
    // The last one closes it.
    expect(buttons).toHaveLength(moments.length + 1);
    for (const text of buttons.slice(0, -1)) press(node, text);
    expect(gone).toEqual(moments);
  });
});

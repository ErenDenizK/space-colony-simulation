/** A colony of one's own that has ended stays readable after the rules have changed. */

import { expect, it } from 'vitest';
import { RULES_VERSION } from '../../src/core/colony/engine.ts';
import { writeReport } from '../../src/core/colony/report.ts';
import { defaultColony } from '../../src/core/experiment.ts';
import { CannotGoOn, OwnLife, ownPlan } from '../../src/core/own.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { withWorkUnderWay } from '../../src/core/shared.ts';
import { landingAt, OwnStore, ownColony, type Deep } from '../../src/app/own.ts';
import { packed, unpacked } from '../../src/app/packed.ts';
import type { Means } from '../../src/app/shared.ts';

const HOUR = 3_600_000;
const FOUNDED = Date.parse('2027-01-04T15:42:31.700Z');
const OLD = RULES_VERSION - 1;
const ways = { [OLD]: () => undefined };
const colony = { ...defaultColony(findPreset('maren'), 7), crew: 4, cargoTonnes: 20 };
const poor = ownPlan({ planet: findPreset('mars'), colony, seed: 1 }, landingAt(FOUNDED));

function browser() {
  const kept = new Map<string, string>();
  const shelf = {
    getItem: (name: string) => kept.get(name) ?? null,
    setItem: (name: string, text: string) => void kept.set(name, text),
    removeItem: (name: string) => void kept.delete(name),
  };
  const deep: { last: Deep | null } = { last: null };
  const vault = {
    read: () => Promise.resolve(deep.last),
    change: (next: (there: Deep | null) => Deep | null | undefined) => {
      const wanted = next(deep.last);
      if (wanted !== undefined) deep.last = wanted;
      return Promise.resolve();
    },
  };
  return { kept, deep, store: new OwnStore(shelf, vault) };
}

/** What the worker does, also where it answers that the rules cannot go on. */
function liveHere(): Means['live'] {
  let life: OwnLife | null = null;
  return async (source, day) => {
    if (!('own' in source)) throw new Error('This is not a colony of its own.');
    const { stored } = source;
    const text = stored === null || typeof stored === 'string' ? stored : await unpacked(stored);
    try {
      life ??= new OwnLife(source.own, text, source.readUntil, ways);
    } catch (error) {
      if (error instanceof CannotGoOn) return 'stuck';
      throw error;
    }
    const context = life.on(day);
    const { text: whole, ...label } = life.keep(context);
    const state = structuredClone(withWorkUnderWay(context));
    const kept = { ...label, bytes: await packed(whole) };
    return { state, report: writeReport(context), kept };
  };
}

/** Lives it to its end, visits it `hours` after the founding, and then a page with new rules comes. */
async function afterNewRules(hours: number) {
  const { kept, deep, store } = browser();
  store.found(poor);
  const at = (moment: number) => ownColony(poor, store, liveHere(), () => moment);
  const back = at(FOUNDED + hours * HOUR);
  const before = (await back.catchUp())!;
  back.remember(null);

  // The same checkpoint and label, as the rules before would have written them.
  const eras = [{ from: 0, rules: OLD, commit: '' }];
  const state = JSON.parse(await unpacked(deep.last!.bytes)) as object;
  deep.last = { ...deep.last!, eras, bytes: await packed(JSON.stringify({ ...state, eras })) };
  const [line = ''] = kept.get('own-colony/state')!.split('\n');
  kept.set('own-colony/state', `${JSON.stringify({ ...(JSON.parse(line) as object), eras })}\n`);

  const next = at(FOUNDED + (hours + 24) * HOUR);
  return { before, after: await next.catchUp(), greeting: next.greeting, store };
}

// It ends on day 70, which is ten real hours after the landing. A day there takes 1/7 hour.
it.each([10.1, 11, 12, 24, 60 * 24])(
  'an ended colony that was seen %d hours after its founding opens under new rules',
  async (hours) => {
    const { before, after, greeting } = await afterNewRules(hours);
    expect(before.state.outcome?.day).toBe(70);
    expect(greeting.note).toBeUndefined();
    expect(after!.state.log).toEqual(before.state.log);
    expect(after!.report.chain.length).toBe(before.report.chain.length);
  },
);

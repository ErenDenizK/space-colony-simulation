import { describe, expect, it, vi } from 'vitest';
import { RULES_VERSION } from '../../src/core/colony/engine.ts';
import { writeReport } from '../../src/core/colony/report.ts';
import { defaultColony } from '../../src/core/experiment.ts';
import { CannotGoOn, OWN_DAYS_PER_DAY, OwnLife, ownPlan } from '../../src/core/own.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { landingMillis, sharedDay, withWorkUnderWay } from '../../src/core/shared.ts';
import { landingAt, OwnStore, ownColony, type Deep } from '../../src/app/own.ts';
import { asText, fromText, packed, unpacked } from '../../src/app/packed.ts';
import { endedWords } from '../../src/app/visit-words.ts';
import type { Means, SharedColony } from '../../src/app/shared.ts';
import type { Packed, Stored } from '../../src/app/worker.ts';

const DAY = 86_400_000;
const FOUNDED = Date.parse('2027-01-04T15:42:31.700Z');
const planet = findPreset('maren');
const planOf = (seed: number, at = FOUNDED) =>
  ownPlan({ planet, colony: defaultColony(planet, 7), seed }, landingAt(at));
const plan = planOf(4242);

/** A browser that keeps things, and can be told to refuse. */
function browser() {
  const kept = new Map<string, string>();
  const room = { characters: Infinity, bytes: Infinity };
  const shelf = {
    getItem: (name: string) => kept.get(name) ?? null,
    setItem: (name: string, text: string) => {
      if (text.length > room.characters) throw new Error('QuotaExceededError');
      kept.set(name, text);
    },
    removeItem: (name: string) => void kept.delete(name),
  };
  const deep: { last: Deep | null } = { last: null };
  const opened = async (): Promise<void> => {
    await Promise.resolve();
    if (room.bytes === 0) throw new Error('SecurityError');
  };
  const vault = {
    read: () => opened().then(() => deep.last),
    change: async (next: (there: Deep | null) => Deep | null | undefined) => {
      await opened();
      const wanted = next(deep.last);
      if (wanted && wanted.bytes.length > room.bytes) throw new Error('QuotaExceededError');
      if (wanted !== undefined) deep.last = wanted;
    },
  };
  return { kept, room, deep, vault, store: new OwnStore(shelf, vault) };
}

const textIn = async (stored: Stored | null): Promise<string | null> =>
  stored === null || typeof stored === 'string' ? stored : unpacked(stored);

async function keptOn(life: OwnLife, day: number): Promise<Packed> {
  const { text, ...label } = life.keep(life.on(day));
  return { ...label, bytes: await packed(text) };
}

/** What the worker does, in this very thread. */
function liveHere(): Means['live'] {
  let life: OwnLife | null = null;
  return async (source, day) => {
    if (!('own' in source)) throw new Error('This is not a colony of its own.');
    life ??= new OwnLife(source.own, await textIn(source.stored), source.readUntil);
    const context = life.on(day);
    const state = structuredClone(withWorkUnderWay(context));
    return { state, report: writeReport(context), kept: await keptOn(life, day) };
  };
}

/** Opens the page at a moment, and looks at the colony as it is then. */
async function visit(store: OwnStore, at: number): Promise<SharedColony> {
  const colony = ownColony(plan, store, liveHere(), () => at);
  await colony.catchUp();
  colony.remember(null);
  return colony;
}

const textOf = ({ greeting }: SharedColony): string =>
  [greeting.opening, ...greeting.lines].join(' ');

describe('the plan of a colony of one’s own', () => {
  it('lands at the minute at which somebody founds it', () => {
    expect(landingMillis(plan)).toBeLessThanOrEqual(FOUNDED);
    expect(FOUNDED - landingMillis(plan)).toBeLessThan(60_000);
    expect(sharedDay(plan, FOUNDED + DAY, plan.daysPerDay)).toBeCloseTo(OWN_DAYS_PER_DAY, 0);
  });

  it('keeps the planet as it was shaped, and the luck that it was given', () => {
    const shaped = { ...planet, parameters: { ...planet.parameters, pressureBar: 0.7 } };
    const own = ownPlan(
      { planet: shaped, colony: defaultColony(planet, 7), seed: 99 },
      landingAt(FOUNDED),
    );
    const { experiment } = ownColony(own, browser().store, liveHere());
    expect(experiment.planet.parameters.pressureBar).toBe(0.7);
    expect(experiment.seed).toBe(99);
  });
});

describe('a colony of one’s own', () => {
  it('has lived on when somebody comes back, and says what happened', async () => {
    const { store } = browser();
    expect(store.found(plan)).toBe(true);
    const first = await visit(store, FOUNDED + 1000);
    expect(first.hasLanded).toBe(true);
    expect(first.lastDay).toBe(0);
    expect(textOf(first)).toMatch(/^People have just landed on Maren\./);
    const back = await visit(store, FOUNDED + 3 * DAY);
    expect(back.lastDay).toBe(500);
    expect(textOf(back)).toMatch(/^You were here three days ago\. A year has passed there\./);
    // Loading the page again tells the same.
    expect(textOf(await visit(store, FOUNDED + 3 * DAY + 60_000))).toBe(textOf(back));
  });

  it('goes on from what was kept, as if the page had never been closed', async () => {
    const { store } = browser();
    store.found(plan);
    await visit(store, FOUNDED + 2 * DAY);
    const { day, stored } = (await store.checkpoint(plan))!;
    expect(day).toBe(330);
    const text = await textIn(stored);
    const whole = new OwnLife(plan, null, 0).on(500).state;
    expect(new OwnLife(plan, text, day).on(500).state).toEqual(whole);
  });

  it('keeps what it has lived of a long absence, and says how much is left', async () => {
    const { store } = browser();
    store.found(plan);
    await visit(store, FOUNDED + 1000);
    const life = new OwnLife(plan, null, 0);
    const words: string[] = [];
    const kept: number[] = [];
    const live: Means['live'] = async (source, day) => {
      words.push(textOf(back));
      kept.push((await store.checkpoint(plan))!.day);
      let steps = 0;
      const context = life.on(day, () => (steps += 1) === 100);
      if (context.state.clock.day + 10 <= day)
        return { isOnItsWay: true, kept: await keptOn(life, context.state.clock.day) };
      return liveHere()(source, day);
    };
    const back = ownColony(plan, store, live, () => FOUNDED + 15 * DAY);
    const told = vi.fn();
    back.onWay = told;
    expect((await back.catchUp())!.state.clock.day).toBe(2520);
    expect(told).toHaveBeenCalledTimes(2);
    expect(kept).toEqual([0, 1000, 2000]);
    expect(words).toEqual([
      'Seven years are being caught up.',
      'Four years are being caught up.',
      'A year is being caught up.',
    ]);
    // Whoever closes the page on the way hears next time only of what is left.
    const again = ownColony(plan, store, live, () => FOUNDED + 15 * DAY);
    expect(textOf(again)).toBe('A day is being caught up.');
    // The news are still told against the last visit, and not against what was kept on the way.
    expect(back.since).toBeLessThan(10);
    expect(textOf(back)).toMatch(/^You were here/);
  });

  it('may end while nobody looks, and is still there to be asked why', async () => {
    const { store } = browser();
    const colony = { ...defaultColony(planet, 7), crew: 4, cargoTonnes: 20 };
    const poor = ownPlan({ planet: findPreset('mars'), colony, seed: 1 }, landingAt(FOUNDED));
    store.found(poor);
    const at = (moment: number) => ownColony(poor, store, liveHere(), () => moment);
    const first = at(FOUNDED + 1000);
    await first.catchUp();
    first.remember(null);
    const back = at(FOUNDED + 60 * DAY);
    const { state, report } = (await back.catchUp())!;
    expect(state.outcome).not.toBeNull();
    expect(textOf(back)).toContain('Nobody lives here now.');
    expect(report.chain.length).toBeGreaterThan(1);
    back.remember(null);
    const later = at(FOUNDED + 90 * DAY);
    expect((await later.catchUp())!.state.log).toEqual(state.log);
    expect(later.hasNews).toBe(false);
    expect(store.label(poor)!.ended).toBe(state.outcome!.day);
    expect(endedWords(state.outcome!.day)).toMatch(
      /^Nobody lives there now\. .* years? of theirs\.$/,
    );
    expect(store.holds(poor)).toBe(true);
  });

  it('stands still while the clock is set back', async () => {
    const { store } = browser();
    store.found(plan);
    await visit(store, FOUNDED + 3 * DAY);
    const back = await visit(store, FOUNDED - DAY);
    expect(back.hasLanded).toBe(true);
    expect(back.lastDay).toBe(500);
    expect(back.greeting.note).toContain('The clock of this device is behind');
  });
});

describe('the rules of a colony of one’s own', () => {
  /** What a page of the version before has kept. */
  async function keptByOlderRules(seen: number) {
    const { kept, deep, store } = browser();
    store.found(plan);
    const life = new OwnLife(plan, null, 0);
    const now = life.keep(life.on(300));
    const eras = [{ from: 0, rules: RULES_VERSION - 1, commit: '' }];
    const text = JSON.stringify({ ...(JSON.parse(now.text) as object), eras });
    await store.keep(plan, { day: 300, eras, ended: null, bytes: await packed(text) }, null);
    store
      .visits(plan)
      .setItem('', JSON.stringify({ begins: plan.begins, day: seen, person: null }));
    return { kept, deep, store, text };
  }

  it('may change without changing what somebody has read', async () => {
    const { text } = await keptByOlderRules(305);
    const life = new OwnLife(plan, text, 305, { [RULES_VERSION - 1]: () => undefined });
    const { state } = life.on(400);
    const before = new OwnLife(plan, null, 0).on(300).state;
    expect(state.log.slice(0, before.log.length)).toEqual(before.log);
    expect(life.keep(life.on(400)).eras.map(({ from, rules }) => [from, rules])).toEqual([
      [0, RULES_VERSION - 1],
      [300, RULES_VERSION],
    ]);
  });

  it('never tell days anew that somebody has read, and no browser has kept', async () => {
    const { text } = await keptByOlderRules(305);
    const ways = { [RULES_VERSION - 1]: () => undefined };
    expect(() => new OwnLife(plan, text, 320, ways)).toThrow(CannotGoOn);
    const older = { ...plan, experiment: { ...plan.experiment!, version: RULES_VERSION - 1 } };
    expect(() => new OwnLife(older, null, 320)).toThrow(CannotGoOn);
    expect(() => new OwnLife(older, null, 5)).not.toThrow();
  });

  it('leave what was kept alone where no way leads on, and say so', async () => {
    const { kept, deep, store, text } = await keptByOlderRules(305);
    const before = [...kept];
    const { last } = deep;
    expect(() => new OwnLife(plan, text, 305, {})).toThrow(CannotGoOn);
    expect(() => new OwnLife(plan, text.slice(0, 900), 305)).toThrow(CannotGoOn);
    const stuck = ownColony(
      plan,
      store,
      () => Promise.resolve('stuck'),
      () => FOUNDED + 3 * DAY,
    );
    expect(await stuck.catchUp()).toBeNull();
    expect(stuck.greeting.note).toContain('cannot live on');
    expect(stuck.hasNews).toBe(false);
    expect([...kept]).toEqual(before);
    expect(deep.last).toBe(last);
  });

  it('stop an old page that is still open beside a newer one', async () => {
    const { store } = browser();
    store.found(plan);
    const live = vi.fn(liveHere());
    const old = ownColony(plan, store, live, () => FOUNDED + 3 * DAY);
    const eras = [{ from: 0, rules: RULES_VERSION + 1, commit: '' }];
    await store.keep(plan, { day: 400, eras, ended: null, bytes: fromText('e30=') }, null);
    expect(await old.catchUp()).toBeNull();
    expect(live).not.toHaveBeenCalled();
    expect(old.greeting.note).toContain('Load it again');
    expect(await textIn((await store.checkpoint(plan))!.stored)).toBe('{}');
  });
});

describe('the place where a browser keeps it', () => {
  it('may refuse, and then nothing that was there is lost', () => {
    const { store, room } = browser();
    store.found(plan);
    room.characters = 10;
    expect(store.found(planOf(5))).toBe(false);
    expect(store.holds(plan)).toBe(true);
    expect(new OwnStore(null, browser().vault).found(plan)).toBe(false);
  });

  it('may be too small for the whole colony, and the page says so once it is', async () => {
    const { store, room } = browser();
    store.found(plan);
    room.characters = 5000;
    room.bytes = 5000;
    const colony = await visit(store, FOUNDED + 3 * DAY);
    expect(colony.lastDay).toBe(500);
    expect(colony.greeting.note).toContain('no room left');
    // The next visit begins at the landing again, and finds the same colony.
    const again = await visit(store, FOUNDED + 4 * DAY);
    expect(again.lastDay).toBe(670);
    expect(textOf(again)).toContain('You were here yesterday.');
  });

  it('holds one colony, and no open window brings back another', async () => {
    const { store } = browser();
    store.found(plan);
    const open = ownColony(plan, store, liveHere(), () => FOUNDED + DAY);
    const next = planOf(5);
    store.found(next);
    expect(await open.catchUp()).toBeNull();
    expect(open.greeting.note).toContain('let go in another window');
    open.remember(3);
    await store.letGo(plan);
    expect(store.holds(next)).toBe(true);
    expect(store.lastSeen(next)).toBeNull();
    await store.letGo(next);
    expect(store.plan).toBeNull();
  });

  it('is kept by two windows that are open at once', async () => {
    const { store } = browser();
    store.found(plan);
    let now = FOUNDED + DAY;
    const [here, there] = [1, 2].map(() => ownColony(plan, store, liveHere(), () => now));
    await here!.catchUp();
    await there!.catchUp();
    now += DAY;
    expect((await there!.catchUp())?.state.clock.day).toBe(330);
    expect((await here!.catchUp())?.state.clock.day).toBe(330);
    expect((await store.checkpoint(plan))?.day).toBe(330);
  });

  /** How a page kept it before there was a vault. */
  async function keptTheOldWay(day: number) {
    const here = browser();
    here.store.found(plan);
    const life = new OwnLife(plan, null, 0);
    const { text, eras } = life.keep(life.on(day));
    const id = [plan.begins, plan.landsAtHour, plan.experiment?.seed].join('/');
    here.kept.set('own-colony/state', `${JSON.stringify({ id, day, eras })}\n${text}`);
    return { ...here, text };
  }

  it('holds what was kept before it had a vault, and moves it there', async () => {
    const { kept, deep, store, text } = await keptTheOldWay(330);
    expect(await textIn((await store.checkpoint(plan))!.stored)).toBe(text);
    // Even if no step has passed since.
    await visit(store, FOUNDED + 2 * DAY);
    expect(deep.last?.day).toBe(330);
    expect(await unpacked(deep.last!.bytes)).toBe(text);
    expect(kept.get('own-colony/state')!.length).toBeLessThan(200);
    expect(store.label(plan)).toMatchObject({ day: 330, ended: null });
    expect((await visit(store, FOUNDED + 3 * DAY)).lastDay).toBe(500);
  });

  it('follows an old page that has gone on beside a new one', async () => {
    const { kept } = await keptTheOldWay(500);
    const { kept: shelf, store, deep } = browser();
    store.found(plan);
    await visit(store, FOUNDED + 2 * DAY);
    shelf.set('own-colony/state', kept.get('own-colony/state')!);
    expect((await store.checkpoint(plan))!.day).toBe(500);
    await visit(store, FOUNDED + 4 * DAY);
    expect(deep.last?.day).toBe(670);
  });

  it('may refuse the vault, and then keeps it beside the plan', async () => {
    const { kept, room, deep, store } = browser();
    store.found(plan);
    room.bytes = 0;
    const colony = await visit(store, FOUNDED + 2 * DAY);
    expect(colony.greeting.note).toBeUndefined();
    const { day, stored } = (await store.checkpoint(plan))!;
    expect(day).toBe(330);
    expect(JSON.parse((await textIn(stored))!)).toMatchObject({ day });
    expect(kept.get('own-colony/state')!.length).toBeLessThan(60_000);
    // Once it opens, all goes there.
    room.bytes = Infinity;
    await visit(store, FOUNDED + 3 * DAY);
    expect(deep.last?.day).toBe(500);
    expect(kept.get('own-colony/state')!.length).toBeLessThan(200);
  });

  it('asks again while the vault does not open, and lives nothing anew', async () => {
    const { room, store } = browser();
    store.found(plan);
    await visit(store, FOUNDED + 2 * DAY);
    room.bytes = 0;
    const live = vi.fn(liveHere());
    const told = vi.spyOn(console, 'error').mockImplementation(() => {});
    const colony = ownColony(plan, store, live, () => FOUNDED + 3 * DAY);
    expect(await colony.catchUp()).toBeNull();
    expect(live).not.toHaveBeenCalled();
    expect(colony.greeting.note).toContain('goes on trying');
    told.mockRestore();
  });

  it('is empty after a colony that was let go while it lived on', async () => {
    const { kept, deep, store } = browser();
    store.found(plan);
    await visit(store, FOUNDED + 2 * DAY);
    const life = new OwnLife(plan, null, 0);
    const next = await keptOn(life, 500);
    await store.letGo(plan);
    expect(deep.last).toBeNull();
    expect(await store.keep(plan, next, null)).toBe('gone');
    expect(deep.last).toBeNull();
    expect(kept.size).toBe(0);
  });

  it('packs bytes of any length as a text, and gives them back', () => {
    for (const length of [0, 1, 2, 3, 100_001]) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 7) % 256);
      expect(fromText(asText(bytes))).toEqual(bytes);
    }
  });

  it('forgives whatever somebody has left there', () => {
    const { kept, store } = browser();
    for (const text of ['', '{', '7', '{"format":2}', '{"format":1,"plan":{"begins":"never"}}']) {
      kept.set('own-colony', text);
      expect(store.plan, text).toBeNull();
    }
  });
});

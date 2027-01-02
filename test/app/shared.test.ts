import { afterEach, describe, expect, it, vi } from 'vitest';
import { RULES_VERSION } from '../../src/core/colony/engine.ts';
import { writeReport } from '../../src/core/colony/report.ts';
import {
  lastStepDay,
  millisOfDay,
  rehearsalOf,
  SharedLife,
  type SharedIndex,
  type SharedPlan,
} from '../../src/core/shared.ts';
import {
  lastVisit,
  openShared,
  SharedColony,
  sourceOf,
  wayIn,
  type Means,
} from '../../src/app/shared.ts';

const place = { world: 'maren', crew: 80, cargoTonnes: 900 };
const rehearsal = rehearsalOf(place);
const { begins } = rehearsal;
const real: SharedPlan = { begins: '2026-06-08', ...place };
const index: SharedIndex = {
  format: 1,
  plan: real,
  rules: RULES_VERSION,
  commit: 'abc',
  day: 600,
  file: '600-abc.json.gz',
};

/** A page around the colony, with a clock that a test can set and every question written down. */
function pageAt(day: number, plan = rehearsal, published: () => SharedIndex | null = () => null) {
  const life = new SharedLife(plan);
  const kept = new Map<string, string>();
  const page = { day, asked: [] as number[], kept };
  const means: Means = {
    live: (_source, wanted) => {
      page.asked.push(wanted);
      const context = life.on(wanted);
      return Promise.resolve({
        state: structuredClone(context.state),
        report: writeReport(context),
      });
    },
    readIndex: () => Promise.resolve(published()),
    now: () => millisOfDay(plan.begins, page.day),
    storage: {
      getItem: (key) => kept.get(key) ?? null,
      setItem: (key, value) => void kept.set(key, value),
    },
    commit: 'abc',
  };
  return { page, means };
}

const textOf = ({ greeting }: SharedColony): string =>
  [greeting.opening, ...greeting.lines].join(' ');

describe('the source of the shared colony', () => {
  it('is only ever the checkpoint of the code that this page is built from', () => {
    expect(sourceOf(real, index, 'abc')).toEqual({ file: 'shared/600-abc.json.gz' });
    expect(sourceOf(real, { ...index, file: null }, 'abc')).toEqual({ plan: real });
    expect(sourceOf(real, index, 'def')).toBe('changed');
    expect(sourceOf(real, { ...index, rules: RULES_VERSION + 1 }, 'abc')).toBe('changed');
  });

  it('is never made up when the stored one cannot be found', () => {
    expect(sourceOf(real, null, 'abc')).toBe('missing');
    expect(sourceOf({ ...real, begins: '2027-03-20' }, index, 'abc')).toBe('missing');
    expect(sourceOf(rehearsal, null, 'abc')).toEqual({ plan: rehearsal });
  });

  it('is nowhere on the page until a date is set', () => {
    const never = (): never => {
      throw new Error('Nobody may ask.');
    };
    expect(openShared(new URLSearchParams(''), never)).toBeNull();
    expect(openShared(new URLSearchParams('shared'), never)).toBeNull();
    expect(openShared(new URLSearchParams('shared=rehearsal'), never)).not.toBeNull();
  });
});

describe('the memory of a visit', () => {
  const earlier = { begins, day: 100, person: 4 };

  it('tells the same news again until something new has happened', () => {
    const kept = JSON.stringify({ begins, day: 312, person: 7, earlier });
    expect(lastVisit(kept, begins, 319)).toEqual(earlier);
    expect(lastVisit(kept, begins, 320)).toEqual({ begins, day: 312, person: 7 });
    const first = JSON.stringify({ begins, day: 312, person: 7, earlier: null });
    expect(lastVisit(first, begins, 319)).toEqual({ begins, day: 312, person: 7 });
  });

  it('forgives whatever stands in its place', () => {
    for (const kept of [null, '', '{', '3', '[]', '{"day":"x"}', '{"begins":1,"day":2}'])
      expect(lastVisit(kept, begins, 400)).toBeNull();
    const visit = { begins, day: 312, person: 7 };
    expect(lastVisit(JSON.stringify(visit), '2027-03-20', 400)).toBeNull();
    expect(lastVisit(JSON.stringify(visit), begins, 300)).toBeNull();
  });
});

describe('a colony that only tries things out', () => {
  const fast: SharedPlan = { ...rehearsal, daysPerDay: 24 * 7 };

  it('leaves the memory of the real one alone', async () => {
    const { page, means } = pageAt(303, rehearsal);
    const colony = new SharedColony(rehearsal, means);
    await colony.catchUp();
    colony.remember(null);
    expect([...page.kept.keys()]).toEqual([`shared-visit/${begins}`]);
  });

  it('counts the days of an absence at its own pace', async () => {
    const { page, means } = pageAt(303, fast);
    means.now = () => millisOfDay(fast.begins, page.day, fast.daysPerDay);
    const first = new SharedColony(fast, means);
    await first.catchUp();
    expect(first.day).toBeCloseTo(303, 6);
    expect(textOf(first)).toContain('One day for us is six months for them.');
    first.remember(null);
    page.day = 306;
    const again = new SharedColony(fast, means);
    await again.catchUp();
    expect(textOf(again)).toContain('Nothing has changed but the light.');
  });

  it('knows the hour that it will be in some seconds', () => {
    const { page, means } = pageAt(303, fast);
    means.now = () => millisOfDay(fast.begins, page.day, fast.daysPerDay);
    const colony = new SharedColony(fast, means);
    const later = colony.clockIn(600);
    page.day += (600 * 24 * 7) / 86_400;
    expect(colony.clock).toBeCloseTo(later, 6);
  });
});

describe('one visit', () => {
  afterEach(() => void vi.unstubAllEnvs());

  it('never asks for a day that has not come', async () => {
    const { page, means } = pageAt(303.4);
    const colony = new SharedColony(rehearsal, means);
    const first = (await colony.catchUp())!;
    expect(first.state.clock.day).toBe(300);
    expect(colony.lastDay).toBe(300);
    expect(colony.hasNews).toBe(false);
    page.day = 309.9;
    expect(colony.hasNews).toBe(false);
    page.day = 310.1;
    expect(colony.hasNews).toBe(true);
    expect((await colony.catchUp())!.state.clock.day).toBe(310);
    // A clock that is set back takes nothing back that has been seen.
    page.day = 200;
    expect(colony.day).toBeCloseTo(310.1);
    expect(colony.hasNews).toBe(false);
    expect(page.asked.every((day, i) => day <= [303.5, 310.2][i]!)).toBe(true);
  });

  it('tells a returning visitor of the person behind the last window', async () => {
    vi.stubEnv('TZ', 'UTC');
    const { page, means } = pageAt(303.4);
    const first = new SharedColony(rehearsal, means);
    const { state } = (await first.catchUp())!;
    expect(textOf(first)).toContain('People landed on Maren on');
    const person = state.people.find(({ end, homes }) => !end && homes.length > 0)!;
    first.remember(person.id);

    page.day = 304;
    const again = new SharedColony(rehearsal, means);
    await again.catchUp();
    expect(textOf(again)).toBe('You were here today. Nothing has changed but the light.');
    again.remember(null);

    page.day = 304 + 210;
    const later = new SharedColony(rehearsal, means);
    await later.catchUp();
    expect(later.greeting.opening).toBe(
      'You were here seven days ago. Seven months have passed there.',
    );
    expect(later.greeting.lines[0]).toContain(person.name);
    const told = textOf(later);
    later.remember(null);
    // Whoever loads the page again reads the same news.
    const reloaded = new SharedColony(rehearsal, means);
    await reloaded.catchUp();
    expect(textOf(reloaded)).toBe(told);
  });

  it.each([
    ['UTC', 'You were here today. Nothing has changed but the light.'],
    // The half hour between the two visits holds a midnight there.
    ['Europe/Istanbul', 'You were here yesterday. Nothing has changed but the light.'],
  ])('counts days by the calendar of a visitor in %s', async (zone, opening) => {
    vi.stubEnv('TZ', zone);
    const { page, means } = pageAt(303.4);
    const first = new SharedColony(rehearsal, means);
    await first.catchUp();
    first.remember(null);
    page.day = 304;
    const again = new SharedColony(rehearsal, means);
    await again.catchUp();
    expect(textOf(again)).toBe(opening);
  });

  it('greets whoever comes back to a page that was left open', async () => {
    const { page, means } = pageAt(303.4);
    const colony = new SharedColony(rehearsal, means);
    await colony.catchUp();
    colony.remember(null);
    // Somebody who stays sees the steps go by, and is not told that they had left.
    page.day = 309;
    colony.remember(null);
    page.day = 310.1;
    await colony.catchUp();
    colony.remember(null);
    expect(textOf(colony)).toContain('People landed on Maren on');
    page.day = 310.1 + 90;
    await colony.catchUp();
    expect(colony.greeting.opening).toBe(
      'You were here three days ago. Three months have passed there.',
    );
  });

  it('waits for the landing without living anything', async () => {
    const { page, means } = pageAt(-2);
    const colony = new SharedColony(rehearsal, means);
    expect(colony.hasNews).toBe(false);
    expect(textOf(colony)).toContain('A ship is on its way');
    colony.remember(null);
    expect(page.kept.size).toBe(0);
    page.day = 0.01;
    expect(colony.hasNews).toBe(true);
    expect((await colony.catchUp())!.state.clock.day).toBe(0);
  });

  it('stops where newer code has taken over, and keeps what it showed', async () => {
    let published = { ...index, file: null };
    const { page, means } = pageAt(303, real, () => published);
    const colony = new SharedColony(real, means);
    await colony.catchUp();
    published = { ...published, commit: 'def' };
    page.day = 313;
    expect(await colony.catchUp()).toBeNull();
    expect(page.asked).toHaveLength(1);
    expect(colony.hasNews).toBe(false);
    expect(textOf(colony)).toContain('Load it again');
  });

  it('does not say that nothing has changed when it cannot know', async () => {
    let published = { ...index, file: null };
    const { page, means } = pageAt(303, real, () => published);
    const colony = new SharedColony(real, means);
    await colony.catchUp();
    colony.remember(null);
    published = { ...published, commit: 'def' };
    page.day = 303 + 60;
    await colony.catchUp();
    expect(colony.greeting.opening).toBe('You were here two days ago.');
    expect(colony.greeting.lines).toHaveLength(1);
    // The page that takes over tells the same visitor what has happened.
    colony.remember(null);
    const next = new SharedColony(real, { ...means, commit: 'def' });
    await next.catchUp();
    expect(next.greeting.opening).toBe('You were here two days ago. Two months have passed there.');
  });

  it('keeps the news of a night until they have been told', async () => {
    const { page, means } = pageAt(303);
    const colony = new SharedColony(rehearsal, means);
    await colony.catchUp();
    colony.remember(null);
    // Two days later, the page still shows the old colony, whatever the visitor does with it.
    page.day = 303 + 60;
    colony.remember(null);
    const loaded = new SharedColony(rehearsal, means);
    await loaded.catchUp();
    await colony.catchUp();
    for (const { greeting } of [loaded, colony])
      expect(greeting.opening).toBe('You were here two days ago. Two months have passed there.');
  });

  it('lets news wait while the visitor looks at something else', async () => {
    const { page, means } = pageAt(303);
    const colony = new SharedColony(rehearsal, means);
    await colony.catchUp();
    colony.remember(null);
    const { greeting } = colony;
    page.day = 303 + 60;
    // They press "From the landing on" while the answer is on its way.
    expect(await colony.catchUp(() => false)).toBeNull();
    expect(colony.lastDay).toBe(300);
    expect(colony.greeting).toBe(greeting);
    expect(colony.hasNews).toBe(true);
    expect((await colony.catchUp())!.state.clock.day).toBe(360);
    expect(page.asked).toHaveLength(2);
    expect(colony.lastDay).toBe(360);
    expect(colony.hasNews).toBe(false);
  });

  it('asks again when the network has been away, and then says nothing of it', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    let isAway = false;
    const { page, means } = pageAt(303, real, () => {
      if (isAway) throw new TypeError('Failed to fetch');
      return { ...index, file: null };
    });
    const second = 1000 / 2_880_000;
    const colony = new SharedColony(real, means);
    await colony.catchUp();
    colony.remember(null);
    isAway = true;
    page.day = 303 + 30;
    const pauses: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      expect(await colony.catchUp()).toBeNull();
      // One failure right after waking up is not worth a word.
      expect(textOf(colony).includes('It goes on trying.')).toBe(i > 0);
      let waited = 0;
      for (; !colony.hasNews; waited += 1) page.day += second;
      pauses.push(waited);
    }
    expect(pauses.map((pause) => Math.round(pause / 4) * 4)).toEqual([4, 8, 16, 32, 60, 60]);
    expect(quiet).toHaveBeenCalledTimes(1);
    isAway = false;
    expect(await colony.catchUp()).not.toBeNull();
    expect(colony.greeting.opening).toContain('A month has passed there.');
    expect(textOf(colony)).not.toContain('trying');
    quiet.mockRestore();
  });

  it('shows the empty town for as long as somebody comes', async () => {
    // With 24 people, this luck ends in its seventh year.
    const small = rehearsalOf({ world: 'maren', crew: 24, cargoTonnes: 260 }, 10);
    const { page, means } = pageAt(2000, small);
    const colony = new SharedColony(small, means);
    await colony.catchUp();
    colony.remember(null);
    page.day = 6000;
    const later = new SharedColony(small, means);
    const { state } = (await later.catchUp())!;
    expect(state.clock.day).toBeLessThan(4000);
    expect(later.lastDay).toBe(6000);
    expect(later.greeting.lines).toHaveLength(1);
    expect(textOf(later)).toMatch(/people lived here then\. Nobody lives here now\./);
    page.day = 6400;
    expect(later.hasNews).toBe(false);
  });

  it('works without a memory', async () => {
    const { means } = pageAt(303);
    const refuse = (): never => {
      throw new Error('Refused.');
    };
    for (const storage of [null, { getItem: refuse, setItem: refuse }]) {
      const colony = new SharedColony(rehearsal, { ...means, storage });
      await colony.catchUp();
      colony.remember(3);
      expect(textOf(colony)).toContain('People landed on Maren on');
    }
  });

  it('lets the sun move with the real clock', () => {
    const { page, means } = pageAt(300);
    const colony = new SharedColony(rehearsal, means);
    const hours = Array.from({ length: 200 }, (_, i) => {
      // Four seconds of real time each.
      page.day = 300 + (i * 4000) / 2_880_000;
      return colony.clock;
    });
    for (const [i, hour] of hours.entries()) {
      expect(hour).toBeGreaterThanOrEqual(0);
      expect(hour).toBeLessThan(1);
      if (i > 0) expect((hour - hours[i - 1]! + 1) % 1).toBeLessThan(0.001);
    }
    expect(lastStepDay(colony.day)).toBe(300);
  });

  it('is offered beside the other worlds only once people have landed', () => {
    const place = { world: 'maren', crew: 80, cargoTonnes: 900 };
    const landing = Date.parse('2027-01-01T18:00:00Z');
    expect(wayIn({ begins: null, ...place }, landing)).toBeNull();
    expect(wayIn({ begins: '2027-01-01', ...place }, landing - 1)).toBeNull();
    expect(wayIn({ begins: '2027-01-01', ...place }, landing)).toMatch(/^\S.*, as it is today$/);
  });
});

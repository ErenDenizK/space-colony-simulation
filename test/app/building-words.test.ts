/** What a visitor reads about who built what, and about the ship as a home. */

import { describe, expect, it } from 'vitest';
import {
  aboardOn,
  aboutSite,
  builtBetween,
  howItBegan,
  nightsLeft,
  newestWork,
  proudOf,
  sharesOf,
  whyItIsBuilt,
} from '../../src/app/building-words.ts';
import { answerTo } from '../../src/app/answers.ts';
import { greet, inThePast } from '../../src/app/visit-words.ts';
import { openSites } from '../../src/core/colony/sites.ts';
import type { Structure } from '../../src/core/colony/types.ts';
import {
  landingMillis,
  rehearsalOf,
  sharedExperiment,
  SharedLife,
  FOUNDING_REHEARSAL,
} from '../../src/core/shared.ts';

/** A work crew. Families of the trial lead other lives, and nobody is to read them here. */
const TRIAL_CREW = { ...FOUNDING_REHEARSAL, party: 'crew' } as const;
const life = new SharedLife(TRIAL_CREW);
const HOUR = 3_600_000;
const begins = landingMillis(TRIAL_CREW);

describe('words for a town that people build themselves', () => {
  it('say who led the work, and what robots left', () => {
    const { state } = life.on(400);
    const told = state.structures.map((one) => howItBegan(state, one));
    expect(told.filter((text) => text === 'Robots set it up before anybody came.')).toHaveLength(3);
    expect(told.filter((text) => text.startsWith('Robots cast 241 tonnes'))).toHaveLength(1);
    const house = state.structures.find(({ kind }) => kind === 'house')!;
    const lead = state.people[house.lead!]!.name;
    expect(howItBegan(state, house)).toBe(
      `Built in year 0. ${lead} led the work of ${house.crew} people.`,
    );
    expect(answerTo(state, { kind: 'structure', structure: house.id }, 400)!.text).toContain(lead);
    const foundry = state.structures.find(({ kind }) => kind === 'foundry')!;
    expect(answerTo(state, { kind: 'structure', structure: foundry.id }, 400)!.text).toBe(
      'Foundry 1 stands still. Robots cast 241 tonnes of wall panels with it, and then it was worn out.',
    );
  });

  it('leave a town as it was that stood on the day of the landing', () => {
    const { state } = new SharedLife(
      rehearsalOf({ world: 'maren', crew: 80, cargoTonnes: 900 }),
    ).on(0);
    for (const one of state.structures)
      expect(howItBegan(state, one)).toBe('It came with the first ship.');
    expect(aboardOn(state, 0)).toBe(0);
  });

  it('tell of a site how far it is, who works there, and why', () => {
    const { state } = life.on(40);
    const open = openSites(state, 35);
    expect(open.length).toBeGreaterThan(2);
    for (const site of open) {
      const { title, lines } = aboutSite(state, site, 35);
      expect(title).toMatch(/^[A-Z][a-z ]+ \d+$/);
      expect(lines[0]).toMatch(
        /^(It is \d+% finished|It is nearly finished|Nobody has begun yet)\.$/,
      );
      if (lines[0]!.startsWith('It is'))
        expect(lines[1]).toMatch(/ leads the work\. \d+ others? works? here now\.$/);
      expect(whyItIsBuilt(state, site).length).toBeGreaterThan(0);
      expect(lines.slice(-1)).toEqual(whyItIsBuilt(state, site).slice(-1));
    }
  });

  it('do not count the crew of a finished building by the names that are left', () => {
    const { state } = life.on(400);
    // The first houses never forget anybody.
    const large = state.structures.find(({ kind, crew }) => kind !== 'house' && crew > 30)!;
    const { lines } = aboutSite(state, large, large.doneDay - 1);
    expect(lines[1]).toBe(
      `${state.people[large.lead!]!.name} led the work of ${large.crew} people.`,
    );
  });

  it('name few new buildings and count many', () => {
    const { state } = life.on(400);
    expect(builtBetween(state, 0, 30)).toBeNull();
    expect(builtBetween(state, 0, 60)).toContain('House 1');
    expect(builtBetween(state, 0, 400)).toMatch(/^\d+ buildings, \d+ of them houses$/);
  });
});

describe('the greeting while people still sleep in the ship', () => {
  const at = (hours: number, before: number | null): string => {
    const now = begins + hours * HOUR;
    const { state } = life.on(hours * 7);
    const visit =
      before === null ? null : { begins: TRIAL_CREW.begins, day: before * 7, person: null };
    const { opening, lines } = greet({
      ...TRIAL_CREW,
      state,
      world: 'Maren',
      now,
      before: visit,
    });
    return [opening, ...lines].join(' ');
  };

  it('tells a stranger how they live', () => {
    expect(at(3, null)).toContain(
      'They are building their town now. 80 of them sleep in the ship.',
    );
  });

  it('tells after a night what they have finished', () => {
    const { state } = life.on(161);
    const words = at(23, 9);
    expect(words).toContain(`They have finished ${builtBetween(state, 60, 160)}.`);
    // The stored warning gives the time that was left when it was written, so it is not used.
    const aboard = aboardOn(state, 160);
    const months = Math.round(nightsLeft(state, 160)! / 30.4);
    expect(words).toMatch(
      new RegExp(
        `${aboard} people still sleep aboard the ship, and the air filters there last another \\w+ months\\.`,
      ),
    );
    expect(months).toBeGreaterThan(3);
    expect(words).not.toContain('will be used up');
  });

  it('says why the nights aboard ended, with the words of that day', () => {
    const { state } = life.on(700);
    const end = state.log[state.ship!.ended!]!;
    const words = at(Math.ceil(end.day / 7) + 6, Math.floor(end.day / 7) - 10);
    expect(words).toContain(inThePast(end.text));
    expect(words).not.toContain('aboard the ship, and the air');
    expect(words).not.toContain('will be used up');
  });

  it('does not say the same about somebody at every visit', () => {
    const daily = new SharedLife(TRIAL_CREW);
    const said: string[] = [];
    for (let day = 168; day <= 16 * 168; day += 168) {
      const { state } = daily.on(day);
      const person = state.people.find(({ name }) => name === 'Efua Oz')!;
      const { lines } = greet({
        ...TRIAL_CREW,
        state,
        world: 'Maren',
        now: begins + (day / 7) * HOUR,
        before: { begins: TRIAL_CREW.begins, day: day - 168, person: person.id },
      });
      said.push(lines[0]!);
    }
    const most = Math.max(...said.map((line) => said.filter((other) => other === line).length));
    expect(most, said.join('\n')).toBeLessThanOrEqual(2);
  });

  it('names what somebody has built, and that they are ill', () => {
    const { state } = life.on(700);
    const { lead } = state.structures.find(({ kind, number }) => kind === 'house' && number === 1)!;
    expect(proudOf(state, lead!, 100)[0]).toMatch(/^led the work on/);
    const share = sharesOf(state, lead!, 100).find(({ isLead }) => isLead)!;
    const structure = share.site as Structure;
    expect(share.last).toBe(structure.doneDay);
    expect(newestWork(state, lead!, 0, 100)).not.toBeNull();
    expect(newestWork(state, lead!, 699, 699)).toBeNull();
    // Before the first crew has begun, nobody has built anything.
    expect(sharesOf(state, lead!, 0)).toEqual([]);

    const sick = structuredClone(life.on(700).state);
    const [person, medic] = sick.people;
    sick.log.push({
      ...sick.log[0]!,
      id: sick.log.length,
      day: 690,
      kind: 'illness',
      people: [person!.id, medic!.id],
    });
    const now = begins + 100 * HOUR;
    const visit = { begins: TRIAL_CREW.begins, day: 90 * 7, person: person!.id };
    const { lines } = greet({ ...TRIAL_CREW, state: sick, world: 'Maren', now, before: visit });
    expect(lines[0]).toContain('is seriously ill.');
    expect(lines[0]).toContain(medic!.name);
  });

  it('goes back to its usual words once the ship is empty', () => {
    const words = at(24 * 7, 24 * 6);
    expect(words).not.toContain('aboard');
    expect(words).not.toContain('They have finished');
  });

  it('has the news of a founding in the past tense', () => {
    const { log, ship } = life.on(600).state;
    const past = log
      .filter(({ kind, weight }) => kind === 'moved' || (kind === 'milestone' && weight > 0))
      // The greeting says itself how long the air lasts, as of today.
      .filter(({ id }) => id !== ship!.warned)
      .map(({ text }) => inThePast(text));
    expect(past.length).toBeGreaterThan(5);
    for (const text of past)
      expect(text).not.toMatch(
        /\b(moves? from|leaves|begins|leads|is the last|are used up|flies|sleeps?)\b/,
      );
  });
});

it('asks for the gradual founding by its plan alone', () => {
  expect(sharedExperiment(TRIAL_CREW).founding).toBe('gradual');
});

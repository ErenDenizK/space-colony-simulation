import { afterEach, describe, expect, it, vi } from 'vitest';
import { askedOf, readQuestion } from '../../src/core/colony/questions.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { aMoment, visitAt } from './visit-stand-in.ts';

afterEach(() => void vi.unstubAllGlobals());

describe.each(['', '&still=1'])('a visit that has arrived (%s)', (moment) => {
  const arrive = async () => {
    const { visit, landed } = visitAt(`planet=mars&seed=3&settle=yes${moment}`);
    visit.open();
    await landed();
    visit.stopYears();
    return visit;
  };

  it('lets the years of two futures pass, now or as soon as the eye is there', async () => {
    const visit = await arrive();
    await visit.ask(visit.questions[0]!);
    expect(visit.other).not.toBeNull();
    expect(visit.playing || visit.awaited).toBe(true);
  });

  it('lets the years of a life that is followed pass', async () => {
    const visit = await arrive();
    visit.followPerson(0);
    expect(visit.followed).not.toBeNull();
    expect(visit.playing || visit.awaited).toBe(true);
  });
});

it('stands still at a moment that the address asks for', async () => {
  const { visit, landed } = visitAt('planet=mars&seed=3&settle=yes&still=1&life=5');
  visit.open();
  await landed();
  expect(visit.followed).not.toBeNull();
  expect(visit.playing || visit.awaited).toBe(false);
});

it('goes on with a life in the year in which the page was loaded anew', async () => {
  const { visit, landed } = visitAt('planet=mars&seed=3&settle=yes&still=2&life=5');
  visit.open();
  await landed();
  expect(visit.followed!.life.from).toBeLessThan(600);
  expect(visit.day).toBe(730);
});

describe('what the address wants done', () => {
  const WORDS = 'planet=mars&seed=3&settle=yes&did=0_people_40&life=5';

  it('is done to the colony of the address', async () => {
    const { visit, landed } = visitAt(WORDS);
    visit.open();
    await landed();
    expect(visit.run!.deeds).toHaveLength(1);
    expect(visit.followed!.life.person).toBe(5);
  });

  it.each(['luck', 'world'])('is not done after another %s was chosen', async (what) => {
    const { visit, landed, address } = visitAt(WORDS);
    visit.open();
    if (what === 'luck') visit.changeColony(visit.colony, 7);
    else void visit.showPlanet(findPreset('titan'));
    await aMoment();
    visit.act();
    await landed();
    expect(visit.run!.deeds).toEqual([]);
    expect(visit.followed).toBeNull();
    expect(address().get('did')).toBeNull();
  });

  // The plain sheet writes addresses that do not land by themselves, and an old link waits as well.
  it.each(['luck', 'world'])('is not done either if nobody had landed yet (%s)', async (what) => {
    const { visit, landed } = visitAt('planet=mars&seed=3&did=0_people_40&life=5');
    visit.open();
    await aMoment();
    expect(visit.run).toBeNull();
    if (what === 'luck') visit.changeColony(visit.colony, 7);
    else void visit.showPlanet(findPreset('titan'));
    visit.act();
    await landed();
    expect(visit.run!.deeds).toEqual([]);
    expect(visit.followed).toBeNull();
  });
});

describe('the years during the opening', () => {
  const afterPresses = async (presses: number): Promise<boolean> => {
    const { visit, landed } = visitAt('planet=mars&seed=3&settle=yes');
    visit.open();
    await landed();
    expect([visit.opening.isOn, visit.awaited, visit.playing]).toEqual([true, true, false]);
    const { view } = visit;
    view.position = 0.2;
    for (let i = 0; i < presses; i += 1) visit.togglePlay();
    // The eye goes on to the window, stays, and turns to the hill.
    view.stage = { isComplete: true, isWarm: true };
    view.isTurning = false;
    view.isRoomReady = true;
    view.outwardSeconds = () => 10;
    for (let i = 0; i < 400; i += 1) visit.passWay(0.1);
    return visit.playing;
  };

  it('begin by themselves', async () => expect(await afterPresses(0)).toBe(true));
  it('stay paused for somebody who began and paused them on the way', async () =>
    expect(await afterPresses(2)).toBe(false));
});

it('asks what if about a colony in which everything else stays as it was', async () => {
  const { visit, tried, landed, address } = visitAt(
    'planet=mars&seed=3&settle=yes&did=2000_noships',
    10,
  );
  visit.open();
  await landed();
  const question = readQuestion(visit.run!.state, '1000_spares_30')!;
  await visit.ask(question);
  const [was, now] = tried[0]!.map(({ interventions }) => interventions);
  expect(was!.map(({ kind }) => kind)).toEqual(['end-ships']);
  expect(now).toEqual(askedOf({ ...visit.experiment }, question, true, null).interventions);
  // The future that is shown is the one that the other lucks try.
  const shown = visit.other!.state;
  expect(shown.supply.nextShipDay).toBeNull();
  expect(address().get('did')).toBe('2000_noships');
});

it('keeps the town where a hand on a line comes back to the value that it took hold of', async () => {
  const { visit, landed } = visitAt('planet=mars&seed=3&settle=yes');
  visit.open();
  await landed();
  const { run, planet } = visit;
  Object.assign(visit, { standing: planet });
  const { parameters } = planet;
  visit.changeParameters({ ...parameters, systemAgeGigayears: 5 }, false);
  visit.changeParameters({ ...parameters }, true);
  expect(visit.run).toBe(run);
  expect(visit.planet).toBe(planet);
});

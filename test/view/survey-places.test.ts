import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isRobotsFoundry } from '../../src/core/colony/founding.ts';
import type { ColonyState, Structure } from '../../src/core/colony/types.ts';
import { FOUNDING_TRIAL, SharedLife } from '../../src/core/shared.ts';
import { placesOf } from '../../src/view/survey/places.ts';
import { SIZES } from '../../src/view/survey/sizes.ts';
import { lotsOf, type Lot, type Survey } from '../../src/view/survey/survey.ts';

const survey = JSON.parse(readFileSync('shared/founding-trial.json', 'utf8')) as Survey;
const nameOf = ({ kind, number }: Lot): string => `${kind} ${number}`;
const fellOn = ({ timeline }: Structure): number =>
  timeline.find(({ status }) => status === 'ruined')?.day ?? Infinity;
/** The colony of the trial with another luck. Luck 0 is the trial itself. */
const lifeOf = (luck: number): SharedLife => new SharedLife({ ...FOUNDING_TRIAL, rehearsal: luck });

describe('the lots of a colony', () => {
  /**
   * Lives through 40 years, finds the lots after every step of the first years and then every 50
   * days, and says how many buildings share a lot with a wreck in the end.
   */
  function liveOn(life: SharedLife, sheets: Pick<Survey, 'sheets'>): number {
    let before = new Map<number, string>();
    let shared = 0;
    for (let day = 0; day <= 14600; day += day < 3000 ? 10 : 50) {
      const { state } = life.on(day);
      const { lots, lacking } = placesOf(state, sheets);
      const all = [...state.structures, ...state.projects];
      if (Object.keys(lacking).length > 0) expect.fail(`Something lacks a lot on day ${day}.`);
      const now = new Map([...lots].map(([plot, lot]) => [plot, nameOf(lot)]));
      for (const [plot, name] of before) if (now.get(plot) !== name) expect.fail(`${name} moved.`);
      for (const { plot, kind } of all) if (lots.get(plot)?.kind !== kind) expect.fail(kind);
      const standing = state.structures.filter((one) => fellOn(one) === Infinity);
      const used = [...standing, ...state.projects].map(({ plot }) => now.get(plot)!);
      expect(new Set(used).size).toBe(used.length);
      shared = now.size - new Set(now.values()).size;
      before = now;
    }
    return shared;
  }

  // Of 24 lucks, luck 3 needs the most: all 48 houses, 9 heat wells, and 4 water plants.
  it.each([0, 1, 2, 3, 4, 5])('never change in 40 years (luck %i)', (luck) => {
    liveOn(lifeOf(luck), survey);
  });

  it('go from a wreck to a later building, and still never change', () => {
    // No building has ever fallen in the trial. On Mars, some do.
    const mars = new SharedLife({ ...FOUNDING_TRIAL, world: 'mars', rehearsal: 1 });
    const kinds = Object.keys(SIZES) as Lot['kind'][];
    const plenty = kinds.flatMap((kind) =>
      Array.from({ length: 200 }, (_, i) => ({ ...lotsOf(survey)[0]!, kind, number: i + 1 })),
    );
    expect(liveOn(mars, { sheets: [plenty] })).toBeGreaterThan(2);
  });

  it('leave the foundry of the robots where it is', () => {
    const { state } = lifeOf(0).on(2000);
    const { lots } = placesOf(state, survey);
    const old = state.structures.find((one) => isRobotsFoundry(state, one))!;
    expect(nameOf(lots.get(old.plot)!)).toBe('foundry 1');
    const later = [...state.structures, ...state.projects].filter(
      ({ kind, plot }) => kind === 'foundry' && plot !== old.plot,
    );
    expect(later.length).toBeGreaterThan(0);
    for (const { plot } of later) expect(nameOf(lots.get(plot)!)).not.toBe('foundry 1');
  });

  /** The colony of day 600, in which the first house fell so many days before the last got stakes. */
  function withWreck(days: number): { state: ColonyState; wreck: Structure; last: Structure } {
    const state = structuredClone(lifeOf(0).on(600).state);
    const houses = state.structures
      .filter(({ kind }) => kind === 'house')
      .sort((a, b) => a.plot - b.plot);
    const [wreck, last] = [houses[0]!, houses.at(-1)!];
    const staked = state.log[last.decision!]!.day;
    // Between the two, nobody asks for a lot.
    const kept = new Set([wreck.id, last.id]);
    state.structures = state.structures.filter(({ kind, id }) => kind !== 'house' || kept.has(id));
    state.projects = state.projects.filter(({ kind }) => kind !== 'house');
    wreck.status = 'ruined';
    wreck.timeline.push({ day: staked - days, status: 'ruined' } as Structure['timeline'][number]);
    return { state, wreck, last };
  }

  it('go to the next building once people had 100 days to clear them', () => {
    const early = withWreck(99);
    const { lots } = placesOf(early.state, survey);
    expect(nameOf(lots.get(early.wreck.plot)!)).toBe('house 1');
    expect(nameOf(lots.get(early.last.plot)!)).toBe('house 2');
    const late = withWreck(100);
    expect(nameOf(placesOf(late.state, survey).lots.get(late.last.plot)!)).toBe('house 1');
  });

  it('go by the number of a plot, and not by that of a building or its last day', () => {
    const { state } = lifeOf(1).on(1500);
    const mixed = structuredClone(state);
    mixed.structures.reverse().forEach((one, i) => {
      one.id = i;
      one.builtDay = 10 * i;
      one.doneDay = 10 * i;
    });
    // Only the ruin of the robots is known by its first day.
    const [old, same] = [state, mixed].map((one) =>
      one.structures.find(({ plot }) => plot === ruinOf(state).plot),
    ) as [Structure, Structure];
    same.builtDay = old.builtDay;
    const [one, other] = [state, mixed].map((each) => placesOf(each, survey).lots);
    for (const [plot, lot] of one!) expect(other!.get(plot)).toEqual(lot);
  });

  it('say what a survey lacks, and stay when it gets more', () => {
    const { state } = lifeOf(0).on(1500);
    const houses = [...state.structures, ...state.projects].filter(({ kind }) => kind === 'house');
    const small = lotsOf(survey).filter(({ kind, number }) => kind !== 'house' || number <= 4);
    const { lots, lacking } = placesOf(state, { sheets: [small] });
    expect(lacking).toEqual({ house: houses.length - 4 });
    const more = lotsOf(survey).filter(({ kind, number }) => kind === 'house' && number > 4);
    const full = placesOf(state, { sheets: [small, more] });
    expect(full.lacking).toEqual({});
    for (const [plot, lot] of lots) expect(full.lots.get(plot)).toBe(lot);
  });
});

const ruinOf = (state: ColonyState): Structure =>
  state.structures.find((one) => isRobotsFoundry(state, one))!;

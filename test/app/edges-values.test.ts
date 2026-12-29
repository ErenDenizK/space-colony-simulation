import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { FEWEST_WITH_FAMILIES, partyOf } from '../../src/core/colony/settlers.ts';
import type { ColonyParameters } from '../../src/core/colony/types.ts';
import { defaultColony } from '../../src/core/experiment.ts';
import { PARAMETER_DEFINITIONS } from '../../src/core/planet/parameters.ts';
import { GAS_NAMES } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { Choice } from '../../src/app/edges/choice.ts';
import { familiesOf, GROUPS, withShare } from '../../src/app/edges/values.ts';
import { boxIn, standIn } from './stand-in.ts';

const { air } = findPreset('mars').parameters;
const sum = (mix: typeof air): number => GAS_NAMES.reduce((all, gas) => all + mix[gas], 0);

describe('the panel of a world', () => {
  it('has a line for every value, and only one', () => {
    const shown = GROUPS.flatMap(({ keys }) => keys);
    expect([...shown].sort()).toEqual(PARAMETER_DEFINITIONS.map(({ key }) => key).sort());
  });
});

describe('the line of the families', () => {
  beforeAll(() => void vi.stubGlobal('document', standIn()));
  afterAll(() => void vi.unstubAllGlobals());

  /** What the line needs to know of a visit, and nothing else. */
  const visitOf = (world: string) => {
    const planet = findPreset(world);
    const visit = {
      base: planet,
      planet,
      seed: 1,
      colony: defaultColony(planet, 1),
      changeColony: (next: ColonyParameters) => void (visit.colony = next),
    };
    const land = (crew: number): void => visit.changeColony({ ...visit.colony, crew });
    return { visit, land };
  };

  it('says who lands after every change of how many people come', () => {
    const { visit, land } = visitOf('maren');
    const choice = new Choice(familiesOf(visit));
    const { box } = boxIn(choice.node);
    expect([box.checked, box.disabled]).toEqual([true, false]);
    for (const crew of [36, 4, FEWEST_WITH_FAMILIES - 1, FEWEST_WITH_FAMILIES, 5, 300]) {
      land(crew);
      // The page does this for every picture, so nobody has to leaf to another group and back.
      choice.write();
      const canCome = crew >= FEWEST_WITH_FAMILIES;
      expect(box.checked, `${crew} people`).toBe(partyOf(visit.colony) === 'families');
      expect([box.checked, box.disabled], `${crew} people`).toEqual([canCome, !canCome]);
      expect(choice.value.idle() === null).toBe(canCome);
      expect(choice.isChanged).toBe(false);
    }
  });

  it('brings them or leaves them at home, and knows whose wish that was', () => {
    for (const world of ['maren', 'mars']) {
      const { visit } = visitOf(world);
      const usual = visit.colony.party;
      const choice = new Choice(familiesOf(visit));
      const { click } = boxIn(choice.node);
      click();
      expect(visit.colony.party).not.toBe(usual);
      expect(choice.isChanged).toBe(true);
      click();
      expect(visit.colony.party).toBe(usual);
      expect(choice.isChanged).toBe(false);
    }
  });

  it('gives a reason that holds in the world as it is now', () => {
    const { visit, land } = visitOf('maren');
    const why = (): string => {
      const place = { textContent: '' };
      familiesOf(visit).source(place as HTMLElement);
      return place.textContent;
    };
    expect(why()).toMatch(/^No ship ever comes here/);
    land(4);
    expect(why()).toBe('');
    land(80);
    visit.planet = findPreset('mars');
    expect(why()).toBe('');
  });
});

describe('a gas that is pulled', () => {
  it('gets its share, and the others make room in proportion', () => {
    const mix = withShare(air, 'o2', 0.4);
    expect(mix.o2).toBe(0.4);
    expect(sum(mix)).toBeCloseTo(1, 3);
    expect(mix.co2 / mix.n2).toBeCloseTo(air.co2 / air.n2, 1);
  });

  it('leaves room to something else where it was all there is', () => {
    const only = { co2: 1, n2: 0, o2: 0, h2: 0, ch4: 0 };
    expect(withShare(only, 'co2', 0.7)).toEqual({ ...only, co2: 0.7, n2: 0.3 });
    expect(withShare({ ...only, co2: 0, n2: 1 }, 'n2', 0.5)).toEqual({
      ...only,
      co2: 0.5,
      n2: 0.5,
    });
  });
});

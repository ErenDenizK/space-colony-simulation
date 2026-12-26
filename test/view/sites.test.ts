import { describe, expect, it } from 'vitest';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { tentOver } from '../../src/view/objects/site-tent.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { siteAt, Sites, type Turn } from '../../src/view/sites.ts';
import { standing } from '../../src/view/unfolding.ts';

const at = (more: Partial<Placement>): Placement => ({
  ...{ kind: 'house', variant: 0, structure: 0, x: 0, y: 0, z: 0, heading: 0.3, scale: 1 },
  ...more,
});
const steps = Array.from({ length: 101 }, (_, i) => i / 100);
const comes = (): Turn => 'comes';

describe('a building site', () => {
  it('never shows a building that is half built', () => {
    for (const share of steps) {
      const { cover, built } = siteAt(share);
      // The hall is closed whenever something changes below it, except for the soil at the walls.
      if (built > 0 && built < 0.72) throw new Error(`${built} stands at ${share}`);
      if (share > 0.37 && share < 0.63) expect(cover).toBe(1);
    }
    expect(siteAt(0)).toEqual({ cover: 0, built: 0 });
    expect(siteAt(1)).toEqual({ cover: 0, built: 1 });
  });

  it('changes a building only below a closed hall', () => {
    const sites = new Sites([at({})]);
    let before = sites.on([0], comes, null);
    for (const share of steps) {
      const now = sites.on([share], comes, null);
      const isNew = before.shown[0] === 0 && now.shown[0]! > 0;
      if (isNew) expect(now.halls[0]!.cover).toBe(1);
      before = now;
    }
    expect(before).toEqual({ shown: [1], halls: [] });
  });

  it('keeps one hall closed from the old walls to the new ones', () => {
    const sites = new Sites([at({ until: 900 }), at({ structure: 1 })]);
    const turnOf = (row: number): Turn => (row === 0 ? 'makes room' : 'comes');
    let covers: number[] = [];
    for (const share of steps.slice(0, -1))
      covers.push(sites.on([1 - share, 0], turnOf, null).halls[0]?.cover ?? 0);
    expect(covers.slice(37).every((cover) => cover === 1)).toBe(true);
    covers = steps.map((share) => sites.on([0, share], turnOf, null).halls[0]?.cover ?? 0);
    expect(covers.slice(0, 63).every((cover) => cover === 1)).toBe(true);
    expect(covers.at(-1)).toBe(0);
  });

  it('puts what people add later in the place of what they had added before', () => {
    const house = at({});
    const first = at({ kind: 'grown', structure: null, on: 0, from: 100, until: 500 });
    const second = at({ kind: 'grown', structure: null, on: 0, from: 500, variant: 1 });
    const sites = new Sites([house, first, second]);
    for (const share of steps) {
      const { shown, halls } = sites.on([1, 1, share], comes, null);
      expect(shown[0]).toBe(1);
      // Exactly one of the two is there at any time.
      expect([shown[1]! > 0, shown[2]! > 0].filter(Boolean)).toHaveLength(1);
      expect(halls.length).toBeLessThan(2);
      expect(halls.every(({ over }) => over === 0)).toBe(true);
    }
  });

  it('leaves the view free to a house that the eye is close to', () => {
    const sites = new Sites([at({}), at({ kind: 'grown', structure: null, on: 0, from: 100 })]);
    const { shown, halls } = sites.on([1, 0.5], comes, 0);
    expect(halls).toEqual([]);
    expect(shown).toEqual([1, 1]);
  });

  it('has a hall that every building fits into', () => {
    for (const [kind, variant] of [
      ['house', 0],
      ['greenhouse', 1],
      ['reactor', 0],
      ['school', 0],
    ] as const) {
      const model = objectModel(kind, variant);
      const { variant: size, isTurned } = tentOver([model]);
      const hall = objectModel('site-tent', size);
      const [along, across] = isTurned ? [model.depth, model.width] : [model.width, model.depth];
      expect(hall.width).toBeGreaterThan(along);
      expect(hall.depth).toBeGreaterThan(across);
      expect(hall.height).toBeGreaterThan(model.height);
    }
  });
});

describe('what goes up in the open', () => {
  it('raises a turbine that lies on the ground, and squashes nothing', () => {
    expect(standing('wind-turbine', 0.3)).toEqual({ tall: 1, built: 1, lean: Math.PI / 2 });
    expect(standing('wind-turbine', 1).lean).toBe(0);
    for (const kind of ['solar-field', 'battery-bank', 'site-tent'] as const)
      expect(standing(kind, 0.5).built).toBe(1);
  });
});

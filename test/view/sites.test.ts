import { describe, expect, it } from 'vitest';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { bulkOf, type Bulk } from '../../src/view/objects/bulk.ts';
import type { ObjectMesh } from '../../src/view/objects/model.ts';
import { scaffoldAround } from '../../src/view/objects/scaffold.ts';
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
      const { scaffold, cover, built } = siteAt(share);
      // The cloth is closed whenever something changes behind it, except for the soil at the walls.
      if (built > 0 && built < 0.72) throw new Error(`${built} stands at ${share}`);
      if (share > 0.45 && share < 0.55) expect(cover).toBe(1);
      // Cloth hangs on something.
      expect(scaffold).toBeGreaterThanOrEqual(cover);
    }
    expect(siteAt(0)).toEqual({ scaffold: 0, cover: 0, built: 0 });
    expect(siteAt(1)).toEqual({ scaffold: 0, cover: 0, built: 1 });
  });

  it('changes a building only behind closed cloth', () => {
    const sites = new Sites([at({})]);
    let before = sites.on([0], comes, null);
    for (const share of steps) {
      const now = sites.on([share], comes, null);
      const isNew = before.shown[0] === 0 && now.shown[0]! > 0;
      if (isNew) expect(now.covers[0]!.cover).toBe(1);
      before = now;
    }
    expect(before).toEqual({ shown: [1], covers: [] });
  });

  it('keeps the same cloth closed from the old walls to the new ones', () => {
    const sites = new Sites([at({ until: 900 }), at({ structure: 1, variant: 9 })]);
    const turnOf = (row: number): Turn => (row === 0 ? 'makes room' : 'comes');
    const goes = steps
      .slice(0, -1)
      .map((share) => sites.on([1 - share, 0], turnOf, null).covers[0]);
    const come = steps.map((share) => sites.on([0, share], turnOf, null).covers[0]);
    expect(goes.slice(45).every((one) => one?.cover === 1)).toBe(true);
    expect(come.slice(0, 55).every((one) => one?.cover === 1)).toBe(true);
    expect(come.at(-1)).toBeUndefined();
    expect(goes.at(-1)!.at.variant).toBe(come[0]!.at.variant);
  });

  it('puts what people add later in the place of what they had added before', () => {
    const house = at({});
    const first = at({ kind: 'grown', structure: null, on: 0, from: 100, until: 500 });
    const second = at({ kind: 'grown', structure: null, on: 0, from: 500, variant: 1 });
    const sites = new Sites([house, first, second]);
    for (const share of steps) {
      const { shown, covers } = sites.on([1, 1, share], comes, null);
      expect(shown[0]).toBe(1);
      // Exactly one of the two is there at any time.
      expect([shown[1]! > 0, shown[2]! > 0].filter(Boolean)).toHaveLength(1);
      expect(covers.length).toBeLessThan(2);
      expect(covers.every(({ over }) => over === 0)).toBe(true);
    }
  });

  it('leaves the view free to a house that the eye is close to', () => {
    const sites = new Sites([at({}), at({ kind: 'grown', structure: null, on: 0, from: 100 })]);
    const { shown, covers } = sites.on([1, 0.5], comes, 0);
    expect(covers).toEqual([]);
    expect(shown).toEqual([1, 1]);
  });
});

describe('a scaffold', () => {
  /** Height of the cloth over a place, or null where there is none. */
  const clothOver = ({ geometry }: ObjectMesh, x: number, z: number): number | null => {
    const [p, index] = [geometry.getAttribute('position'), geometry.getIndex()!];
    let most: number | null = null;
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => index.getX(i + k)) as [number, number, number];
      const [ax, az, bx, bz] = [p.getX(a), p.getZ(a), p.getX(b), p.getZ(b)];
      const [cx, cz] = [p.getX(c), p.getZ(c)];
      const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(area) < 1e-6) continue;
      const s = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / area;
      const t = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / area;
      if (s < 0 || t < 0 || s + t > 1) continue;
      const y = p.getY(a) * (1 - s - t) + p.getY(b) * s + p.getY(c) * t;
      most = Math.max(most ?? -Infinity, y);
    }
    return most;
  };

  it.each([
    ['house', 0],
    ['greenhouse', 1],
    ['reactor', 0],
    ['foundry', 0],
    ['school', 0],
  ] as const)('covers all of %s %i, and no more than it needs', (kind, variant) => {
    const bulk = bulkOf(objectModel(kind, variant));
    const { levels } = objectModel('site-cloth', scaffoldAround([bulk]));
    levels[0]!.request();
    const mesh = levels[0]!.mesh!;
    bulk.heights.forEach((height, i) => {
      if (height < 0.6) return;
      const [x, z] = [
        bulk.x + (i % bulk.columns) + 0.5,
        bulk.z + Math.floor(i / bulk.columns) + 0.5,
      ];
      expect(clothOver(mesh, x, z)).toBeGreaterThan(height);
    });
    const highest = Math.max(...bulk.heights);
    mesh.geometry.computeBoundingBox();
    expect(mesh.geometry.boundingBox!.max.y).toBeLessThan(highest + 2);
  });

  it('goes only around what is new, but over the house behind it', () => {
    const flat = (x: number, height: number): Bulk => ({
      ...{ x, z: 0, columns: 4, rows: 4, heights: Array<number>(16).fill(height) },
    });
    const number = scaffoldAround([flat(4, 1)], [flat(0, 3), flat(4, 2.5)]);
    const cloth = objectModel('site-cloth', number);
    cloth.levels[0]!.request();
    const mesh = cloth.levels[0]!.mesh!;
    expect(clothOver(mesh, 1, 1)).toBeNull();
    expect(clothOver(mesh, 6, 2)).toBeGreaterThan(2.5);
  });
});

describe('what goes up in the open', () => {
  it('raises a turbine that lies on the ground, and squashes nothing', () => {
    expect(standing('wind-turbine', 0.3)).toEqual({ tall: 1, built: 1, lean: Math.PI / 2 });
    expect(standing('wind-turbine', 1).lean).toBe(0);
    for (const kind of ['solar-field', 'battery-bank'] as const)
      expect(standing(kind, 0.5).built).toBe(1);
  });
});

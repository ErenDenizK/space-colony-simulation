import { describe, expect, it } from 'vitest';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { bulkOf } from '../../src/view/objects/bulk.ts';
import { LOW } from '../../src/view/objects/frame.ts';
import type { ObjectMesh } from '../../src/view/objects/model.ts';
import { scaffoldAround } from '../../src/view/objects/scaffold.ts';
import type { Placement, SettlementPlan } from '../../src/view/settlement.ts';
import { siteAt, Sites, type Turn } from '../../src/view/sites.ts';
import { standing } from '../../src/view/unfolding.ts';

const at = (more: Partial<Placement>): Placement => ({
  ...{ kind: 'house', variant: 0, structure: 0, x: 0, y: 0, z: 0, heading: 0.3, scale: 1 },
  ...more,
});
const sitesOf = (placements: Placement[]): Sites =>
  new Sites({ placements, paths: [], front: 0, lookout: null }, () => 0);
const steps = Array.from({ length: 101 }, (_, i) => i / 100);
const comes = (): Turn => 'comes';

describe('a building site', () => {
  it('never shows a building that is half built', () => {
    for (const share of steps) {
      const { scaffold, cover, built, apron } = siteAt(share);
      // The cloth is closed whenever something changes behind it.
      expect([0, 1]).toContain(built);
      if (share > 0.47 && share < 0.53) expect(cover).toBe(1);
      // Cloth hangs on something.
      expect(scaffold).toBeGreaterThanOrEqual(cover);
      // What reaches out beyond the walls is taken in as long as there is anything of a scaffold.
      if (scaffold > 0) expect(apron).toBeLessThanOrEqual(0.5);
    }
    expect(siteAt(0)).toEqual({ scaffold: 0, cover: 0, built: 0, apron: 0 });
    expect(siteAt(1)).toEqual({ scaffold: 0, cover: 0, built: 1, apron: 1 });
  });

  it('changes a building only behind closed cloth', () => {
    const sites = sitesOf([at({})]);
    let before = sites.on([0], comes);
    for (const share of steps) {
      const now = sites.on([share], comes);
      const isNew = before.shown[0] === 0 && now.shown[0]! > 0;
      if (isNew) expect(now.covers[0]!.cover).toBe(1);
      before = now;
    }
    expect(before).toEqual({ shown: [1], apron: [1], covers: [] });
  });

  it('keeps the same cloth closed from the old walls to the new ones', () => {
    const sites = sitesOf([at({ until: 900 }), at({ structure: 1, variant: 9 })]);
    const turnOf = (row: number): Turn => (row === 0 ? 'makes room' : 'comes');
    const goes = steps.slice(0, -1).map((share) => sites.on([1 - share, 0], turnOf).covers[0]);
    const come = steps.map((share) => sites.on([0, share], turnOf).covers[0]);
    expect(goes.slice(47).every((one) => one?.cover === 1)).toBe(true);
    expect(come.slice(0, 53).every((one) => one?.cover === 1)).toBe(true);
    expect(come.at(-1)).toBeUndefined();
    expect(goes.at(-1)!.at.variant).toBe(come[0]!.at.variant);
  });

  it('changes its mind without a jump when a building makes room before it stands', () => {
    const sites = sitesOf([at({ until: 900 }), at({ structure: 1, variant: 9 })]);
    // Years fly by. The first building has hardly begun, and the next one is due already.
    const shares = [
      ...steps.slice(0, 42).map((share) => [share, 0] as const),
      ...steps.slice(0, 42).map((share) => [0.41 - share, share] as const),
      ...steps.slice(42).map((share) => [0, share] as const),
    ];
    let last = 0;
    shares.forEach((now, i) => {
      const turnOf = (row: number): Turn => (row === 0 && i > 41 ? 'makes room' : 'comes');
      const cover = sites.on(now, turnOf).covers[0]?.cover ?? 0;
      expect(Math.abs(cover - last)).toBeLessThan(0.06);
      last = cover;
    });
    expect(last).toBe(0);
  });

  it('forgets what stood there before as soon as the next building stands', () => {
    const sites = sitesOf([at({ until: 900 }), at({ structure: 1, variant: 9 })]);
    // While years fly, the share of the first one still sinks when the second one falls.
    const turnOf = (row: number): Turn => (row === 0 ? 'makes room' : 'goes');
    expect(sites.on([0.25, 1], turnOf).covers).toEqual([]);
  });

  it('is finished, or taken down again, when the house falls meanwhile', () => {
    const sites = sitesOf([at({}), at({ kind: 'grown', structure: null, on: 0, from: 100 })]);
    const before = sites.on([1, 0.3], comes).covers[0]!;
    const goes = (): Turn => 'goes';
    expect(sites.on([1, 0.29], goes).covers[0]!.scaffold).toBeCloseTo(before.scaffold, 1);
    expect(sites.on([1, 0], goes).covers).toEqual([]);
    // What had stood for long is carried off in the open.
    expect(sites.on([0.9, 0.9], goes).covers).toEqual([]);
  });

  it('leaves nothing behind when the days go back to before it was built', () => {
    const sites = sitesOf([at({})]);
    expect(sites.on([0.5], comes).covers).toHaveLength(1);
    expect(sites.on([0], comes).covers).toHaveLength(0);
  });

  it('begins with an addition only when the scaffold of the house is gone', () => {
    const house = at({ from: 100 });
    const sites = sitesOf([house, at({ kind: 'grown', structure: null, on: 0, from: 300 })]);
    expect(sites.inTurn([1, 0.4], (row) => [0.9, 0][row]!, comes)).toEqual([1, 0]);
    expect(sites.inTurn([1, 0.4], (row) => [1, 0][row]!, comes)).toEqual([1, 0.4]);
  });

  it('keeps its scaffold when the town grows right beside it', () => {
    const plan = (placements: Placement[]): SettlementPlan => ({
      ...{ placements, paths: [], front: 0, lookout: null },
    });
    const [house, next] = [at({}), at({ structure: 1, x: 7.5 })];
    const flat = (): number => 0;
    const before = new Sites(plan([house]), flat, { names: ['a'] });
    const { at: was } = before.on([0.3], comes).covers[0]!;
    // Its row is another one now.
    const [grown, names] = [plan([next, house]), ['b', 'a']];
    const [alone, later] = [
      new Sites(grown, flat, { names }),
      new Sites(grown, flat, { names, before }),
    ].map((sites) => sites.on([0, 0.3], comes).covers[0]!);
    expect(later).toMatchObject({ over: 1, at: was });
    // Whoever begins there only now builds another one, because the new house needs its room.
    expect(alone!.at.variant).not.toBe(was.variant);
  });

  it('puts what people add later in the place of what they had added before', () => {
    const house = at({});
    const first = at({ kind: 'grown', structure: null, on: 0, from: 100, until: 500 });
    const second = at({ kind: 'grown', structure: null, on: 0, from: 500, variant: 1 });
    const sites = sitesOf([house, first, second]);
    for (const share of steps) {
      const { shown, covers } = sites.on([1, 1, share], comes);
      expect(shown[0]).toBe(1);
      // Exactly one of the two is there at any time.
      expect([shown[1]! > 0, shown[2]! > 0].filter(Boolean)).toHaveLength(1);
      expect(covers.length).toBeLessThan(2);
      expect(covers.every(({ over }) => over === 0)).toBe(true);
    }
    // What was there before is gone for good, and nobody works on that. A scaffold for it would
    // stand around the house once more, for nothing.
    for (const share of steps) {
      const { shown, apron, covers } = sites.on([1, 1 - share, 1], comes);
      expect(shown).toEqual([1, 0, 1]);
      expect([apron[0], apron[2]]).toEqual([1, 1]);
      expect(covers).toEqual([]);
    }
  });

  it('keeps what people had added before until something larger can take its place', () => {
    const first = at({ kind: 'grown', structure: null, on: 0, from: 100, until: 500 });
    const second = at({ kind: 'grown', structure: null, on: 0, from: 500, variant: 1 });
    const sites = sitesOf([at({}), first, second]);
    sites.on([1, 1, 0.5], comes);
    expect(sites.inTurn([1, 0, 1], (row) => [1, 1, 0.3][row]!, comes)).toEqual([1, 1, 1]);
    expect(sites.inTurn([1, 0, 1], (row) => [1, 1, 0.6][row]!, comes)).toEqual([1, 0, 1]);
  });

  it('takes in what reaches out beyond the walls of a house before a scaffold comes', () => {
    const sites = sitesOf([at({}), at({ kind: 'grown', structure: null, on: 0, from: 100 })]);
    for (const share of steps) {
      const { apron, covers } = sites.on([1, share], comes);
      if ((covers[0]?.scaffold ?? 0) > 0) expect(apron[0]).toBe(0.5);
    }
    expect(sites.on([1, 0], comes).apron[0]).toBe(1);
    expect(sites.on([1, 1], comes).apron).toEqual([1, 1]);
  });

  it('begins with few sites from one picture to the next', () => {
    const many = Array.from({ length: 5 }, (_, i) => at({ x: 100 * i, structure: i }));
    const sites = sitesOf(many);
    expect(sites.inTurn([1, 1, 1, 1, 1], () => 0, comes)).toEqual([1, 1, 0, 0, 0]);
    // After a jump in time, all of it is there.
    expect(sites.inTurn([1, 1, 1, 1, 1], () => 1, comes)).toEqual([1, 1, 1, 1, 1]);
  });

  it('lets the work wait while somebody looks into the house', () => {
    const sites = sitesOf([at({}), at({ kind: 'grown', structure: null, on: 0, from: 100 })]);
    const next = (stands: number, wanted = 1): number =>
      sites.inTurn([1, wanted], (row) => [1, stands][row]!, comes, 0)[1]!;
    // The poles may stay. The cloth goes the way that it came, or the way that is left.
    for (const share of steps) expect(siteAt(next(share)).cover).toBe(0);
    expect(siteAt(next(0.4)).built).toBe(0);
    expect(siteAt(next(0.6)).built).toBe(1);
    expect(next(0.1, 0.12)).toBe(0.12);
    expect(next(1)).toBe(1);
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
    const { width, depth } = objectModel(kind, variant);
    const block = { bulk, scale: 1, half: [width / 2, depth / 2] as const };
    const { levels } = objectModel('site-cloth', scaffoldAround({ blocks: [block] }));
    levels[0]!.request();
    const mesh = levels[0]!.mesh!;
    bulk.heights.forEach((height, i) => {
      // What is lower is taken in, or stands behind the cloth of something higher.
      if (height <= LOW) return;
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
});

describe('the parts of a scaffold', () => {
  it('have a turn of their own, also those outside of its corners', () => {
    const bulk = bulkOf(objectModel('house', 0));
    const variant = scaffoldAround({ blocks: [{ bulk, scale: 1, half: [6, 3] }] });
    for (const kind of ['scaffold', 'site-cloth'] as const)
      for (const level of objectModel(kind, variant).levels) {
        level.request();
        // Without a number below zero, the shader raises a corner as if it belonged to a wall.
        const origin = level.mesh!.geometry.getAttribute('origin');
        const wrong = Array.from({ length: origin.count }, (_, i) => origin.getW(i)).filter(
          (turn) => !(turn < 0),
        );
        expect(wrong).toEqual([]);
      }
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

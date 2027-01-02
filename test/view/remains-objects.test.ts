import { describe, expect, it } from 'vitest';
import type { ObjectModel } from '../../src/view/objects/model.ts';
import {
  remainKind,
  remains,
  REMAINS_VARIANTS,
  remainVariant,
} from '../../src/view/objects/remains.ts';
import { REMAIN_GROUND, REMAIN_KINDS, type Who } from '../../src/view/objects/remains/kinds.ts';

const variants = Array.from({ length: REMAINS_VARIANTS }, (_, variant) => variant);
const named = variants.map((variant) => [`${variant}, ${remainKind(variant)}`, variant] as const);

/** What is higher than this stands, and has to stand in the ground. Smaller things may lie on it. */
const KNEE_METERS = 0.5;
/** What begins lower than this comes down to the ground. */
const ON_THE_GROUND_METERS = 0.03;

const meshOf = (model: ObjectModel) => model.levels[0]!.mesh!.geometry;
const trianglesOf = (variant: number): number => meshOf(remains(variant)).getIndex()!.count / 3;

/** The lowest and the highest place of every piece whose faces hang together. */
function piecesOf(model: ObjectModel): { low: number; high: number }[] {
  const at = meshOf(model).getAttribute('position');
  const index = meshOf(model).getIndex()!;
  const first = new Map<string, number>();
  // Every face has corners of its own, so those at the same place count as one.
  const parent = Array.from({ length: at.count }, (_, i) => {
    const key = [at.getX(i), at.getY(i), at.getZ(i)].map((v) => Math.round(v * 1e4)).join(' ');
    if (!first.has(key)) first.set(key, i);
    return first.get(key)!;
  });
  const rootOf = (i: number): number => {
    let root = i;
    while (parent[root] !== root) root = parent[root]!;
    parent[i] = root;
    return root;
  };
  for (let i = 0; i < index.count; i += 3)
    for (const next of [1, 2]) parent[rootOf(index.getX(i + next))] = rootOf(index.getX(i));
  const pieces = new Map<number, { low: number; high: number }>();
  for (let i = 0; i < at.count; i += 1) {
    const { low, high } = pieces.get(rootOf(i)) ?? { low: Infinity, high: -Infinity };
    pieces.set(rootOf(i), { low: Math.min(low, at.getY(i)), high: Math.max(high, at.getY(i)) });
  }
  return [...pieces.values()];
}

describe('what a blow leaves in the street', () => {
  it.each(named)('takes no more room than it says: %s', (_name, variant) => {
    const model = remains(variant);
    expect(model.width).toBeLessThanOrEqual(REMAIN_GROUND.width);
    expect(model.depth).toBeLessThanOrEqual(REMAIN_GROUND.depth);
    const at = meshOf(model).getAttribute('position');
    const reach = [0, 0, 0];
    for (let i = 0; i < at.count; i += 1)
      [at.getX(i), at.getY(i), at.getZ(i)].forEach((value, axis) => {
        reach[axis] = Math.max(reach[axis]!, axis === 1 ? value : Math.abs(value));
      });
    expect(reach[0]).toBeLessThanOrEqual(model.width / 2 + 0.05);
    expect(reach[1]).toBeLessThanOrEqual(model.height + 0.05);
    expect(reach[2]).toBeLessThanOrEqual(model.depth / 2 + 0.05);
  });

  it.each(named)('costs little to draw: %s', (_name, variant) => {
    expect(trianglesOf(variant)).toBeLessThanOrEqual(4000);
  });

  it.each(named)('stands in the ground, which is never quite flat: %s', (_name, variant) => {
    const standing = piecesOf(remains(variant)).filter(
      ({ low, high }) => low < ON_THE_GROUND_METERS && high - low > KNEE_METERS,
    );
    expect(standing.length).toBeGreaterThan(0);
    // The barrow of the council was tipped over. It lies on its side, and is as deep as it needs.
    const deep = (high: number): number =>
      remainKind(variant) === 'council' && high < 0.65 ? -0.13 : -0.25;
    for (const { low, high } of standing) expect(low).toBeLessThanOrEqual(deep(high));
  });

  it('finds the kind again that a version was asked for', () => {
    const asked = new Set<number>();
    for (const kind of REMAIN_KINDS)
      for (let grown = 0; grown <= 6; grown += 1)
        for (let small = 0; small <= 6; small += 1)
          for (const isOutdoors of [true, false]) {
            const variant = remainVariant(kind, { grown, small }, isOutdoors);
            expect(remainKind(variant)).toBe(kind);
            asked.add(variant);
          }
    expect([...asked].toSorted((a, b) => a - b)).toEqual(variants);
  });

  it('tells of one grown person unless somebody says more', () => {
    for (const kind of REMAIN_KINDS) {
      expect(remainVariant(kind)).toBe(remainVariant(kind, { grown: 1, small: 0 }));
      expect(remainVariant(kind, { grown: 0, small: 0 })).toBe(remainVariant(kind));
    }
  });

  it('puts neither plants nor made beds where nobody can live outside', () => {
    const who = { grown: 2, small: 1 };
    const changed = REMAIN_KINDS.filter(
      (kind) => remainVariant(kind, who, false) !== remainVariant(kind, who),
    );
    expect(changed).toEqual(['hunger', 'illness']);
    for (const kind of REMAIN_KINDS)
      expect(remainVariant(kind, who, true)).toBe(remainVariant(kind, who));
  });

  it('sets out one chair for everybody who lived there, and no other', () => {
    const count = (who: Who): number => trianglesOf(remainVariant('emptied', who));
    const grownChair = count({ grown: 2, small: 0 }) - count({ grown: 1, small: 0 });
    const door = count({ grown: 1, small: 0 }) - grownChair;
    const smallChair = count({ grown: 0, small: 1 }) - door;
    expect(Math.min(grownChair, smallChair, door)).toBeGreaterThan(0);
    for (let grown = 0; grown <= 4; grown += 1)
      for (let small = 0; small <= 3; small += 1)
        if (grown + small >= 1 && grown + small <= 5)
          expect(count({ grown, small })).toBe(door + grown * grownChair + small * smallChair);
    const versions = variants.filter((variant) => remainKind(variant) === 'emptied');
    expect(versions).toHaveLength(16);
  });

  it('lays down a helmet for each of up to three dead, whatever their age', () => {
    const versions = [1, 2, 3].map((grown) => remainVariant('death', { grown, small: 0 }));
    expect(new Set(versions).size).toBe(3);
    expect(remainVariant('death', { grown: 1, small: 2 })).toBe(versions[2]);
    expect(remainVariant('death', { grown: 9, small: 9 })).toBe(versions[2]);
    expect(trianglesOf(versions[2]!)).toBeGreaterThan(trianglesOf(versions[1]!));
  });
});

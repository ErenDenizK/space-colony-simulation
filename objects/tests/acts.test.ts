import { Color, MeshStandardMaterial, type SkinnedMesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { type AbedAct, COT, type HomeAct } from '../src/body/life/acts.ts';
import { looksUp } from '../src/body/life/apart.ts';
import { COVER_BONES } from '../src/body/life/cover.ts';
import { BONE_COUNT, BONE_NUMBERS, BONES } from '../src/body/life/figure.ts';
import { Household } from '../src/body/life/life.ts';
import { breathAt, sunkBy } from '../src/body/life/lying.ts';
import type { Lodger } from '../src/body/life/room.ts';
import { SurfaceKit } from '../src/kit/surfaces';
import { LivingCover } from '../src/objects/cover/index';
import { sitterOf } from '../src/objects/living/figures';
import { LivingPerson } from '../src/objects/living/person';
import { selfOf, worldOf } from '../src/objects/living/set';

const surfaces = new SurfaceKit(
  { gravity: { value: 9.81 } } as never,
  new MeshStandardMaterial({ color: new Color(0.2, 0.2, 0.2) }),
);
const ABED: AbedAct = { kind: 'asleep', bed: COT };

const lodger = (version: number, act: HomeAct | undefined, more: Partial<Lodger> = {}): Lodger => ({
  figure: sitterOf(version).life,
  self: selfOf({ key: version + 1 }),
  at: [0, 0, 0],
  heading: 0,
  scale: 1,
  ...(act && { act }),
  ...more,
});

const home = (lodgers: readonly Lodger[], gravity = 9.81, celsius = 21): Household =>
  new Household({ seed: 7, world: worldOf(gravity), celsius, eye: [0, 1.5, 4] }, lodgers);

/** Corners of a skinned mesh, moved by its bones, with the two bones of each. */
function cornersOf(root: LivingPerson | LivingCover, name: string): [Vector3, number, number][] {
  root.root.updateMatrixWorld(true);
  const mesh = root.root.getObjectByName(name) as SkinnedMesh;
  const { skinIndex, skinWeight, position } = mesh.geometry.attributes;
  return Array.from({ length: position!.count }, (_, i) => [
    mesh.getVertexPosition(i, new Vector3()),
    skinIndex!.getX(i),
    skinWeight!.getY(i) > 0.02 ? skinIndex!.getY(i) : skinIndex!.getX(i),
  ]);
}

/** Height of the blanket over a place on the bed, or nothing beside it. */
function heightsOf(cover: LivingCover): (x: number, z: number) => number | undefined {
  const corners = cornersOf(cover, 'wool').map(([p]) => p);
  const { index } = (cover.root.getObjectByName('wool') as SkinnedMesh).geometry;
  const cells = new Map<string, [Vector3, Vector3, Vector3][]>();
  const cell = (v: number): number => Math.floor(v / 0.05);
  for (let i = 0; i < index!.count; i += 3) {
    const t = [0, 1, 2].map((k) => corners[index!.getX(i + k)]!) as [Vector3, Vector3, Vector3];
    const [xs, zs] = [t.map((p) => cell(p.x)), t.map((p) => cell(p.z))];
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 1)
      for (let z = Math.min(...zs); z <= Math.max(...zs); z += 1) {
        const key = `${x},${z}`;
        cells.set(key, [...(cells.get(key) ?? []), t]);
      }
  }
  return (x, z) => {
    let highest: number | undefined;
    for (const [a, b, c] of cells.get(`${cell(x)},${cell(z)}`) ?? []) {
      const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
      if (Math.abs(area) < 1e-9) continue;
      const u = ((x - a.x) * (c.z - a.z) - (c.x - a.x) * (z - a.z)) / area;
      const v = ((b.x - a.x) * (z - a.z) - (x - a.x) * (b.z - a.z)) / area;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const height = a.y + u * (b.y - a.y) + v * (c.y - a.y);
      highest = Math.max(highest ?? height, height);
    }
    return highest;
  };
}

const UNDER = new Set(['pelvis', 'chest', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR']);

/** How far a body stands out of its blanket in the worst place, and what is there. */
function standsOut(version: number, gravity: number, moments: readonly number[], celsius = 21) {
  const [person, cover] = [new LivingPerson(surfaces, version), new LivingCover(surfaces)];
  const house = home([lodger(version, ABED)], gravity, celsius);
  const [numbers, folds] = [
    new Float32Array(BONE_COUNT * BONE_NUMBERS),
    new Float32Array(COVER_BONES * BONE_NUMBERS),
  ];
  let worst = { part: '', out: -1, time: 0, bone: '', x: 0, z: 0 };
  for (const time of moments) {
    house.at(time, numbers);
    house.cover(0, time, folds);
    person.follow(numbers);
    cover.follow(folds);
    const heightAt = heightsOf(cover);
    for (const { name } of person.root.children.filter((c) => (c as SkinnedMesh).isSkinnedMesh))
      for (const [p, bone, other] of cornersOf(person, name)) {
        // Sleeves lie on the blanket, and so do the shoulders that they hang on.
        if (!UNDER.has(BONES[bone]!) || !UNDER.has(BONES[other]!)) continue;
        const height = heightAt(p.x, p.z);
        if (height === undefined) continue;
        if (p.y - height > worst.out)
          worst = { part: name, out: p.y - height, time, bone: BONES[bone]!, x: p.x, z: p.z };
      }
  }
  return worst;
}

describe('a blanket', () => {
  it.each([
    [2, 9.81],
    [8, 3.7],
    [13, 1.6],
    [9, 18],
    [16, 9.81],
  ])('hides all that lies below it, for figure %i at %f m/s²', (version, gravity) => {
    const moments = Array.from({ length: 24 }, (_, i) => 5 + i * 37.3);
    const worst = standsOut(version, gravity, moments);
    console.log(version, gravity, JSON.stringify(worst));
    expect(worst.out).toBeLessThan(0.003);
  });
});
void breathAt;
void sunkBy;
void looksUp;

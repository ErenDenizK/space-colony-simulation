import { Color, type Group, type Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { ColonyObject, ObjectDefinition } from '../src/contract';
import { makingOf, shareAt } from '../src/kit/making';
import { SITE_TRIANGLES } from '../src/kit/making-site';
import { createRandom, hashText } from '../src/kit/random';
import { SurfaceKit } from '../src/kit/surfaces';
import { definition as coil } from '../src/objects/home-coil/index';
import { definition as strata } from '../src/objects/home-strata/index';

type Values = Record<string, number>;

/** Every plan by both hands, each weight, soil and ice, without all of their combinations. */
const cases: [string, ObjectDefinition, Values, number][] = [];
for (const hands of [0, 1])
  for (const weight of [0, 1, 2]) {
    for (const shape of [1, 2, 3]) {
      const values = { hands, weight, shape, matter: (weight + shape) % 2, frigid: weight % 2 };
      cases.push([`coil ${JSON.stringify(values)}`, coil, values, 1]);
    }
    for (const seed of [1, 2]) {
      const values = { hands, weight, matter: seed - 1 };
      cases.push([`strata ${JSON.stringify(values)}, seed ${seed}`, strata, values, seed]);
    }
  }

function build(definition: ObjectDefinition, values: Values, seed: number): ColonyObject {
  const world = { worldDust: { value: new Color(0.5, 0.3, 0.2) }, worldDustiness: { value: 1 } };
  return definition.build(
    {
      surfaces: new SurfaceKit(world, new MeshStandardMaterial()),
      random: createRandom(hashText(definition.id) + seed),
      nightness: 0,
      footing: values.matter ? 'ice' : 'soil',
    },
    values,
  ) as ColonyObject;
}

interface Corners {
  mesh: Mesh;
  place: Float64Array;
  time: ArrayLike<number>;
  from: ArrayLike<number>;
}

function cornersOf(root: Group, mesh: Mesh): Corners {
  const { position, makingTime, makingFrom } = mesh.geometry.attributes;
  const place = new Float64Array(position!.count * 3);
  const point = new Vector3();
  for (let i = 0; i < position!.count; i += 1) {
    point.set(position!.getX(i), position!.getY(i), position!.getZ(i));
    root.worldToLocal(point.applyMatrix4(mesh.matrixWorld)).toArray(place, i * 3);
  }
  return { mesh, place, time: makingTime!.array, from: makingFrom!.array };
}

function placesAt({ place, time, from }: Corners, work: number): Float64Array {
  const out = new Float64Array(place.length);
  for (let i = 0; i < out.length; i += 3) {
    const left = 1 - shareAt([time[i]!, time[i + 1]!, time[i + 2]!], work);
    for (let k = i; k < i + 3; k += 1) out[k] = place[k]! + from[k]! * left;
  }
  return out;
}

/** Area above the ground, in square meters. */
function areaOf({ mesh }: Corners, places: Float64Array): number {
  const { array } = mesh.geometry.index!;
  let sum = 0;
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < array.length; i += 3) {
    a.fromArray(places, array[i]! * 3);
    b.fromArray(places, array[i + 1]! * 3);
    c.fromArray(places, array[i + 2]! * 3);
    if (Math.max(a.y, b.y, c.y) < 0.03) continue;
    sum += b.sub(a).cross(c.sub(a)).length() / 2;
  }
  return sum;
}

function countMoved(before: Float64Array, now: Float64Array): number {
  let moved = 0;
  for (let i = 0; i < now.length; i += 3)
    if (Math.max(...[0, 1, 2].map((k) => Math.abs(now[i + k]! - before[i + k]!))) > 0.05)
      moved += 1;
  return moved;
}

describe.each(cases)('%s', (_, definition, values, seed) => {
  it('starts on bare ground, changes with every tenth, and ends as designed', () => {
    const built = build(definition, values, seed);
    const root = built.root as Group;
    const { meshes, temporary } = makingOf(built);
    const passing = (temporary.children as Mesh[]).map((mesh) => cornersOf(root, mesh));
    const lasting = meshes.map((mesh) => cornersOf(root, mesh));
    const triangles = passing.reduce((sum, { mesh }) => sum + mesh.geometry.index!.count / 3, 0);
    expect(triangles).toBeLessThanOrEqual(SITE_TRIANGLES);

    const all = [...lasting, ...passing];
    let before = all.map((one) => placesAt(one, 0));
    const early = all.filter((one, k) => areaOf(one, before[k]!) > 1e-3);
    expect(early.map(({ mesh }) => mesh.name)).toEqual([]);
    for (let tenth = 1; tenth <= 10; tenth += 1) {
      const now = all.map((one) => placesAt(one, tenth / 10));
      const moved = now.reduce((sum, places, k) => sum + countMoved(before[k]!, places), 0);
      expect(moved, `work ${tenth / 10}`).toBeGreaterThan(30);
      before = now;
    }
    // The workshop is gone, and every corner of the house is where the design put it.
    const late = passing.filter((one, k) => areaOf(one, before[lasting.length + k]!) > 1e-3);
    expect(late.map(({ mesh }) => mesh.name)).toEqual([]);
    const wrong = lasting.filter(({ place }, k) =>
      place.some((value, i) => value !== before[k]![i]),
    );
    expect(wrong.map(({ mesh }) => mesh.name)).toEqual([]);
  }, 240_000);
});

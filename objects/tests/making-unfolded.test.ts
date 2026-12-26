import {
  BoxGeometry,
  Color,
  type Group,
  Group as Root,
  type Mesh,
  Mesh as Solid,
  MeshStandardMaterial,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import type { ColonyObject, Footing, ObjectDefinition } from '../src/contract';
import { byHand, grows, makingOf, shareAt } from '../src/kit/making';
import { addCarrier, carried } from '../src/kit/making-carrier';
import { frameRaised, lyingToward } from '../src/kit/making-frame';
import { createRandom, hashText } from '../src/kit/random';
import { PartBin, stage } from '../src/kit/shapes';
import { SurfaceKit } from '../src/kit/surfaces';
import { definition as greenhouse } from '../src/objects/greenhouse/index';
import { definition as additions } from '../src/objects/grown-crate/index';
import { definition as hull } from '../src/objects/home-hull/index';
import { definition as house } from '../src/objects/house/index';

type Values = Record<string, number>;
type Case = [string, ObjectDefinition, Footing, Values];

const MOST_TRIANGLES = 2500;
const SLOW_MILLISECONDS = 120_000;
/** What a picture may show at 0, in square meters: less than a hand. */
const BARE_SQUARE_METERS = 0.01;

const cases: Case[] = [];
const add = (definition: ObjectDefinition, footing: Footing, values: Values = {}): unknown =>
  cases.push([
    `${definition.id} on ${footing} ${JSON.stringify(values)}`,
    definition,
    footing,
    values,
  ]);
for (const footing of ['soil', 'ice', 'deck'] as const) {
  add(house, footing);
  add(greenhouse, footing);
  for (const definition of [house, greenhouse])
    for (const end of ['min', 'max'] as const) add(definition, footing, extremes(definition, end));
}
for (const shape of [1, 2])
  for (const weight of [0, 1, 2])
    for (const hands of [0, 1]) add(hull, 'deck', { hands, shape, weight });
for (const world of [0, 1, 2, 3])
  for (const years of [1, 2])
    for (const bays of [4, 7])
      add(additions, world === 3 ? 'deck' : 'soil', {
        world,
        stage: years,
        bays,
        windows: bays > 5 ? 2 : 1,
      });

function extremes({ parameters = {} }: ObjectDefinition, end: 'min' | 'max'): Values {
  return Object.fromEntries(Object.entries(parameters).map(([key, range]) => [key, range[end]]));
}

async function build(definition: ObjectDefinition, footing: Footing, values: Values) {
  const world = { worldDust: { value: new Color(0.5, 0.3, 0.2) }, worldDustiness: { value: 1 } };
  const initial = Object.entries(definition.parameters ?? {}).map(([key, p]) => [key, p.initial]);
  return definition.build(
    {
      surfaces: new SurfaceKit(world, new MeshStandardMaterial()),
      random: createRandom(hashText(definition.id) + 1),
      nightness: 0,
      footing,
    },
    { ...(Object.fromEntries(initial) as Values), ...values },
  );
}

/** Where every corner is at this share of the work, in the space of the object. */
function placesAt(root: Group, mesh: Mesh, work: number): Float64Array {
  const { position, makingTime, makingFrom } = mesh.geometry.attributes;
  const out = new Float64Array(position!.count * 3);
  const point = new Vector3();
  for (let i = 0; i < position!.count; i += 1) {
    const time = [makingTime!.getX(i), makingTime!.getY(i), makingTime!.getZ(i)] as const;
    const left = 1 - shareAt(time, work);
    root.worldToLocal(point.fromBufferAttribute(position!, i).applyMatrix4(mesh.matrixWorld));
    out[i * 3] = point.x + makingFrom!.getX(i) * left;
    out[i * 3 + 1] = point.y + makingFrom!.getY(i) * left;
    out[i * 3 + 2] = point.z + makingFrom!.getZ(i) * left;
  }
  return out;
}

/** Area above the ground, in square meters. */
function areaOf(mesh: Mesh, places: Float64Array): number {
  const { array } = mesh.geometry.index!;
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  let sum = 0;
  for (let i = 0; i < array.length; i += 3) {
    a.fromArray(places, array[i]! * 3);
    b.fromArray(places, array[i + 1]! * 3);
    c.fromArray(places, array[i + 2]! * 3);
    if (Math.max(a.y, b.y, c.y) > 0.03) sum += b.sub(a).cross(c.sub(a)).length() / 2;
  }
  return sum;
}

function countMoved(before: Float64Array, now: Float64Array): number {
  let moved = 0;
  for (let i = 0; i < now.length; i += 3)
    if (Math.hypot(...[0, 1, 2].map((k) => now[i + k]! - before[i + k]!)) > 0.05) moved += 1;
  return moved;
}

describe.each(cases)('%s', { timeout: SLOW_MILLISECONDS }, (_, definition, footing, values) => {
  it('starts on bare ground, changes with every tenth, and ends as designed', async () => {
    const built = await build(definition, footing, values);
    const root = built.root as Group;
    const { meshes, temporary } = makingOf(built);
    root.updateWorldMatrix(true, true);
    const passing = temporary.children as Mesh[];
    const triangles = passing.reduce((sum, mesh) => sum + mesh.geometry.index!.count / 3, 0);
    expect(triangles).toBeLessThan(MOST_TRIANGLES);

    const all = [...meshes, ...passing];
    let before = all.map((mesh) => placesAt(root, mesh, 0));
    const early = all
      .map((mesh, k) => [mesh.name, areaOf(mesh, before[k]!)] as const)
      .filter(([, area]) => area > BARE_SQUARE_METERS);
    expect(early).toEqual([]);
    for (let tenth = 1; tenth <= 10; tenth += 1) {
      const now = all.map((mesh) => placesAt(root, mesh, tenth / 10));
      const moved = now.reduce((sum, places, k) => sum + countMoved(before[k]!, places), 0);
      expect(moved, `work ${tenth / 10}`).toBeGreaterThan(30);
      before = now;
    }
    // What stood only for a while is gone, and the rest is where the design put it.
    passing.forEach((mesh) => {
      expect(areaOf(mesh, placesAt(root, mesh, 1))).toBeLessThan(BARE_SQUARE_METERS);
    });
    const late = meshes.filter((mesh) => {
      const time = mesh.geometry.getAttribute('makingTime');
      return Array.from({ length: time.count }, (__, i) => i).some(
        (i) => time.getY(i) > 1 || time.getZ(i) !== 2,
      );
    });
    expect(late.map(({ name }) => name)).toEqual([]);
  });
});

describe('what a skin that unfolds needs from the kit', () => {
  const material = new MeshStandardMaterial();
  const PAINT = new Color(1, 1, 1);
  const cube = (y: number): BoxGeometry => new BoxGeometry(1, 1, 1).translate(0, y, 0);
  const object = (...meshes: Mesh[]): ColonyObject => ({ root: new Root().add(...meshes) });

  it('knows in which stage a part was built, and the inner name wins', () => {
    const parts = new PartBin();
    parts.add('hard', cube(0.5), PAINT);
    stage('roof', () => {
      parts.add('hard', cube(3), PAINT);
      stage('ridge', () => parts.add('hard', cube(6), PAINT));
      parts.add('hard', cube(9), PAINT);
    });
    const { report } = makingOf(object(parts.mesh('hard', material)), {
      steps: [
        grows({ stage: 'ridge' }, [0.1, 0.2]),
        grows({ stage: 'roof' }, [0.3, 0.4], { inTurn: true }),
      ],
    });
    expect(report.map((part) => part.stage).sort()).toEqual(['', 'ridge', 'roof', 'roof']);
    expect(report.find((part) => part.stage === 'ridge')!.done).toBeCloseTo(0.2);
  });

  it('lets a step name nothing only if it says so', () => {
    const plan = (maybe: boolean) => ({ steps: [grows({ mesh: 'net' }, [0, 0.5], { maybe })] });
    const make = (): ColonyObject => {
      const parts = new PartBin();
      parts.add('hard', cube(0.5), PAINT);
      return object(parts.mesh('hard', material));
    };
    expect(() => makingOf(make(), plan(true))).not.toThrow();
    expect(() => makingOf(make(), plan(false))).toThrow('names no part');
  });

  it('takes a way that is written by hand', () => {
    const mesh = new Solid(cube(0.5), material);
    mesh.name = 'skin';
    const slides = byHand(
      { mesh: 'skin' },
      [0.2, 0.4],
      (_body, [comes, done]) =>
        (_x, _y, _z, out) => {
          Object.assign(out, { comes, done, x: 0, y: -4, z: 0 });
        },
    );
    const { meshes } = makingOf(object(mesh), { steps: [slides] });
    const from = meshes[0]!.geometry.getAttribute('makingFrom');
    expect(from.getY(0)).toBeCloseTo(-4);
  });

  it('keeps a load in its slings all the way down, and takes them away', () => {
    const parts = new PartBin();
    const name = 'making-carrier';
    const hook = new Vector3(0, 3, 0);
    parts.add('hard', cube(0.5), PAINT);
    addCarrier(parts, {
      name,
      hook,
      holds: [new Vector3(0.5, 1, 0.5), new Vector3(-0.5, 1, -0.5)],
    });
    const built = object(parts.mesh('hard', material));
    const { meshes, temporary } = makingOf(built, {
      temporary: [parts.mesh(name, material)],
      steps: carried({ mesh: 'hard' }, [0.1, 0.3], { name, hook }),
    });
    const root = built.root as Group;
    const [load, lines] = [meshes[0]!, temporary.children[0] as Mesh];
    for (const work of [0.15, 0.2, 0.25, 0.3]) {
      const top = heights(placesAt(root, load, work))[1];
      expect(heights(placesAt(root, lines, work))[0]).toBeLessThan(top + 0.05);
    }
    expect(areaOf(lines, placesAt(root, lines, 1))).toBeLessThan(BARE_SQUARE_METERS);
  });

  it('raises a frame from flat below the ground', () => {
    const parts = new PartBin();
    parts.add('frame', new BoxGeometry(0.2, 4, 2, 1, 4, 1).translate(5, 2, 0), PAINT);
    parts.add('spine', new BoxGeometry(5, 0.1, 0.1, 5, 1, 1).translate(2.5, 4, 0), PAINT);
    const built = object(parts.mesh('frame', material), parts.mesh('spine', material));
    const lying = lyingToward(new Vector3(5, 0, 0), new Vector3(1, 0, 0));
    const { meshes } = makingOf(built, {
      steps: frameRaised([0.1, 0.5], {
        lying,
        frame: { mesh: 'frame' },
        pulls: [],
        spine: {
          where: { mesh: 'spine' },
          ends: () => [new Vector3(0, 4, 0), new Vector3(5, 4, 0)],
        },
      }),
    });
    const frame = meshes.find((mesh) => mesh.name === 'frame')!;
    expect(heights(placesAt(built.root as Group, frame, 0))[1]).toBeLessThan(0);
    expect(heights(placesAt(built.root as Group, frame, 0.3))[1]).toBeGreaterThan(1.5);
    expect(heights(placesAt(built.root as Group, frame, 0.5))[1]).toBeCloseTo(4);
  });

  const heights = (places: Float64Array): [number, number] => {
    const all = places.filter((_, i) => i % 3 === 1);
    return [Math.min(...all), Math.max(...all)];
  };
});

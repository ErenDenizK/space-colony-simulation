import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { ColonyObject, ObjectDefinition } from '../src/contract';
import {
  atWork,
  drawnOut,
  fits,
  grows,
  laid,
  makingEase,
  type Making,
  makingOf,
  raised,
  rises,
  setDown,
  STAYS,
} from '../src/kit/making';
import { createRandom, hashText } from '../src/kit/random';
import { SurfaceKit } from '../src/kit/surfaces';

const modules = import.meta.glob<{ definition: ObjectDefinition }>([
  '../src/objects/{antenna,battery-bank,greenhouse,home-coil}/index.ts',
  '../../buildings/{foundry,workshop}/index.ts',
]);
const SLOW_MILLISECONDS = 240_000;

async function build(definition: ObjectDefinition): Promise<ColonyObject> {
  const world = { worldDust: { value: new Color(0.5, 0.3, 0.2) }, worldDustiness: { value: 1 } };
  const values = Object.fromEntries(
    Object.entries(definition.parameters ?? {}).map(([key, { initial }]) => [key, initial]),
  );
  return definition.build(
    {
      surfaces: new SurfaceKit(world, new MeshStandardMaterial()),
      random: createRandom(hashText(definition.id) + 1),
      nightness: 0,
      footing: 'soil',
    },
    values,
  );
}

type Numbers = Float32Array;
interface Corners {
  mesh: Mesh;
  /** In the space of the object. */
  place: Numbers;
  time: Numbers;
  from: Numbers;
}

function cornersOf(root: Mesh | Group, meshes: readonly Mesh[]): Corners[] {
  root.updateWorldMatrix(true, true);
  const point = new Vector3();
  return meshes.map((mesh) => {
    const position = mesh.geometry.getAttribute('position');
    const place = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i += 1)
      root
        .worldToLocal(point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld))
        .toArray(place, i * 3);
    const read = (name: string): Numbers => mesh.geometry.getAttribute(name).array as Numbers;
    return { mesh, place, time: read('makingTime'), from: read('makingFrom') };
  });
}

const three = (list: Numbers, corner: number): [number, number, number] => [
  list[corner * 3]!,
  list[corner * 3 + 1]!,
  list[corner * 3 + 2]!,
];

const at = ({ place, time, from }: Corners, corner: number, work: number) =>
  atWork(three(place, corner), three(time, corner), three(from, corner), work);

/** Area above the ground that would be seen at this share of the work, in square meters. */
function areaAt(corners: readonly Corners[], work: number): number {
  let sum = 0;
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (const one of corners) {
    const index = one.mesh.geometry.index!;
    for (let i = 0; i < index.count; i += 3) {
      a.set(...at(one, index.getX(i), work));
      b.set(...at(one, index.getX(i + 1), work));
      c.set(...at(one, index.getX(i + 2), work));
      if (Math.max(a.y, b.y, c.y) < 0.03) continue;
      sum += b.sub(a).cross(c.sub(a)).length() / 2;
    }
  }
  return sum;
}

describe('the easing', () => {
  it('runs from 0 to 1, never back, and never faster than a third above the mean', () => {
    expect(makingEase(-1)).toBe(0);
    expect(makingEase(0)).toBe(0);
    expect(makingEase(1)).toBe(1);
    expect(makingEase(5)).toBe(1);
    for (let i = 0; i < 1000; i += 1) {
      const step = makingEase((i + 1) / 1000) - makingEase(i / 1000);
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThan(0.0014);
    }
  });

  it('brings what goes back to its start', () => {
    const [place, time, from] = [
      [1, 2, 3],
      [0.2, 0.4, 0.6],
      [0, -2, 0],
    ] as const;
    expect(atWork(place, time, from, 0.1)).toEqual([1, 0, 3]);
    expect(atWork(place, time, from, 0.5)).toEqual([1, 2, 3]);
    expect(atWork(place, time, from, 0.8)).toEqual([1, 0, 3]);
    expect(atWork(place, time, from, 1)).toEqual([1, 0, 3]);
  });
});

describe.each(Object.entries(modules))(
  '%s without any steps',
  { timeout: SLOW_MILLISECONDS },
  (_, load) => {
    it('stands finished at 1, is not there at 0, and never jumps in between', async () => {
      const { definition } = await load();
      const built = await build(definition);
      const making = makingOf(built);
      const corners = cornersOf(built.root as Group, making.meshes);
      // At 1, every corner is where the design put it, to the last bit.
      let wrong = 0;
      let soonest = 1;
      let longest = 0;
      for (const one of corners)
        for (let i = 0; i < one.place.length / 3; i += 1) {
          const [x, y, z] = at(one, i, 1);
          const [px, py, pz] = three(one.place, i);
          const [comes, done, goes] = three(one.time, i);
          if (x !== px || y !== py || z !== pz) wrong += 1;
          if (goes !== STAYS || comes < 0 || done > 1) wrong += 1;
          soonest = Math.min(soonest, done - comes);
          longest = Math.max(longest, Math.hypot(...three(one.from, i)));
        }
      expect(wrong).toBe(0);
      // Nothing takes less than a fiftieth of the work, so nothing jumps by more than the easing does.
      expect(soonest).toBeGreaterThan(0.0199);
      expect(longest).toBeLessThan(definition.radiusMeters * 4 + definition.heightMeters);

      // At 0 there is bare ground, and every tenth of the work changes what is seen.
      const whole = areaAt(corners, 1);
      expect(areaAt(corners, 0) / whole).toBeLessThan(1e-6);
      let before = corners.map((one) => positions(one, 0));
      for (let tenth = 1; tenth <= 10; tenth += 1) {
        const now = corners.map((one) => positions(one, tenth / 10));
        let moved = 0;
        now.forEach((list, k) => {
          for (let i = 0; i < list.length; i += 3)
            if (Math.hypot(...[0, 1, 2].map((n) => list[i + n]! - before[k]![i + n]!)) > 0.05)
              moved += 1;
        });
        expect(moved, `work ${tenth / 10}`).toBeGreaterThan(30);
        before = now;
      }
    });

    it('comes in the same way every time', async () => {
      const { definition } = await load();
      const hashes = [];
      for (let round = 0; round < 2; round += 1)
        hashes.push(hashOf(makingOf(await build(definition))));
      expect(hashes[0]).toBe(hashes[1]);
    });

    it('moves corners at one place of one part together', async () => {
      const { definition } = await load();
      const built = await build(definition);
      const { meshes } = makingOf(built);
      let torn = 0;
      for (const one of cornersOf(built.root as Group, meshes)) {
        const index = one.mesh.geometry.index!;
        const seen = new Map<string, number>();
        // Two corners of one triangle fan that share a place belong to one part for certain.
        for (let i = 0; i < index.count; i += 3)
          for (let k = 0; k < 3; k += 1) {
            const corner = index.getX(i + k);
            const next = index.getX(i + ((k + 1) % 3));
            const edge = [corner, next].map((c) =>
              three(one.place, c)
                .map((v) => v.toFixed(5))
                .join(),
            );
            const other = seen.get(edge.join('|'));
            if (other === undefined) seen.set(edge.join('|'), corner);
            else if (
              Math.hypot(
                ...[0, 1, 2].map((n) => at(one, corner, 0.4)[n]! - at(one, other, 0.4)[n]!),
              ) > 0.001
            )
              torn += 1;
          }
      }
      // Two separate parts may share an edge by chance, such as two plates laid side by side.
      expect(torn / meshes.length).toBeLessThan(60);
    });
  },
);

function positions(one: Corners, work: number): Float64Array {
  const out = new Float64Array(one.place.length);
  for (let i = 0; i < one.place.length / 3; i += 1) out.set(at(one, i, work), i * 3);
  return out;
}

function hashOf({ meshes }: Making): number {
  let hash = 7;
  for (const { geometry } of meshes)
    for (const name of ['makingTime', 'makingFrom'])
      for (const value of geometry.getAttribute(name).array)
        hash = Math.imul(hash ^ Math.round(value * 10_000), 16_777_619) >>> 0;
  return hash;
}

describe('steps', () => {
  const box = (name: string, size: [number, number, number], place: [number, number, number]) => {
    const mesh = new Mesh(new BoxGeometry(...size).translate(...place), new MeshStandardMaterial());
    mesh.name = name;
    return mesh;
  };
  const object = (...meshes: Mesh[]): ColonyObject => ({ root: new Group().add(...meshes) });
  const cornersAt = (making: Making, mesh: Mesh, work: number): Vector3[] => {
    const [one] = cornersOf(new Group(), [mesh]);
    expect([...making.meshes, ...making.temporary.children]).toContain(mesh);
    return Array.from(
      { length: one!.place.length / 3 },
      (_, i) => new Vector3(...at(one!, i, work)),
    );
  };
  const top = (list: Vector3[]): number => Math.max(...list.map(({ y }) => y));

  it('raises a wall as a flat front, with everything above it lying on the front', () => {
    const wall = new Mesh(
      new BoxGeometry(4, 3, 0.3, 1, 30, 1).translate(0, 1.5, 0),
      new MeshStandardMaterial(),
    );
    wall.name = 'wall';
    const making = makingOf(object(wall), { steps: [rises({ mesh: 'wall' }, [0, 1])] });
    const heights = cornersAt(making, wall, 0.5).map(({ y }) => y);
    const front = Math.max(...heights);
    expect(front).toBeGreaterThan(1);
    expect(front).toBeLessThan(2);
    const [one] = cornersOf(new Group(), [wall]);
    heights.forEach((y, i) => {
      if (one!.place[i * 3 + 1]! > front + 0.2) expect(front - y).toBeLessThan(0.05);
    });
  });

  it('keeps a skin and its ring together when one step names both', () => {
    const skin = box('canvas', [6, 2, 2], [0, 1, 0]);
    const ring = box('hard', [0.1, 2, 2], [3.05, 1, 0]);
    const making = makingOf(object(skin, ring), {
      steps: [drawnOut({ mesh: ['canvas', 'hard'] }, [0.1, 0.8], { along: [1, 0, 0] })],
    });
    for (const work of [0.2, 0.4, 0.6]) {
      const end = Math.max(...cornersAt(making, skin, work).map(({ x }) => x));
      const start = Math.min(...cornersAt(making, ring, work).map(({ x }) => x));
      expect(Math.abs(end - start)).toBeLessThan(0.01);
    }
  });

  it('raises a mast about its foot without letting it look much shorter', () => {
    const mast = box('hard', [0.2, 8, 0.2], [0, 4, 0]);
    const making = makingOf(object(mast), { steps: [raised({ mesh: 'hard' }, [0, 1])] });
    for (const work of [0.35, 0.5, 0.65, 0.8]) {
      const reach = Math.max(...cornersAt(making, mast, work).map((corner) => corner.length()));
      expect(reach).toBeGreaterThan(6.2);
      expect(reach).toBeLessThan(9);
    }
  });

  it('keeps the line that pulls between the winch and the mast', () => {
    const mast = box('hard', [0.4, 8, 0.4], [0, 4, 0]);
    // From a winch at (-4, 0, 0) to the mast at a height of 4 m.
    const line = box('making-line', [Math.hypot(4, 4), 0.02, 0.02], [0, 0, 0]);
    line.position.set(-2, 2, 0);
    line.rotation.z = Math.PI / 4;
    line.updateMatrixWorld(true);
    const how = { foot: [0, 0, 0], toward: [1, 0] } as const;
    const making = makingOf(object(mast), {
      temporary: [line],
      steps: [
        raised({ mesh: 'hard' }, [0, 0.4], how),
        raised({ mesh: 'making-line' }, [0, 0.4], { ...how, hold: [-4, 0, 0], goes: 0.5 }),
      ],
    });
    for (const work of [0.1, 0.2, 0.3, 0.4]) {
      const ends = cornersAt(making, line, work).sort((a, b) => a.x - b.x);
      expect(ends[0]!.distanceTo(new Vector3(-4, 0, 0))).toBeLessThan(0.05);
      const top = cornersAt(making, mast, work)
        .sort((a, b) => a.length() - b.length())
        .slice(-4)
        .reduce((sum, corner) => sum.addScaledVector(corner, 0.25), new Vector3());
      expect(ends.at(-1)!.distanceTo(top.multiplyScalar(0.5))).toBeLessThan(0.2);
    }
  });

  it('lays parts one after another and slides small things out', () => {
    const boards = [0, 1, 2, 3].map((i) => box(`board-${i}`, [0.9, 0.1, 2], [i, 0.2, 0]));
    const lamp = box('lamp', [0.2, 0.2, 0.2], [0, 2, 1]);
    const { report } = makingOf(object(...boards, lamp), {
      steps: [
        laid({ mesh: /^board/ }, [0.2, 0.6], { along: [1, 0, 0] }),
        fits({ mesh: 'lamp' }, [0.8, 0.9]),
      ],
    });
    const comes = report.filter(({ mesh }) => mesh.startsWith('board')).map((part) => part.comes);
    expect(comes).toEqual([...comes].sort((a, b) => a - b));
    expect(new Set(comes).size).toBe(4);
    expect(report.find(({ mesh }) => mesh === 'lamp')!.done).toBeCloseTo(0.9);
  });

  it('sets down from a height, and takes away what stands only for a while', () => {
    const crate = box('hard', [2, 2, 2], [0, 1, 0]);
    const hoist = box('making-hoist', [0.2, 5, 0.2], [2, 2.5, 0]);
    const making = makingOf(object(crate), {
      temporary: [hoist],
      steps: [
        setDown({ mesh: 'hard' }, [0.2, 0.5], { height: 2 }),
        grows({ mesh: 'making-hoist' }, [0.05, 0.15], { goes: 0.7 }),
      ],
    });
    expect(top(cornersAt(making, crate, 0.35))).toBeGreaterThan(2.5);
    expect(top(cornersAt(making, hoist, 0.4))).toBeCloseTo(5);
    expect(top(cornersAt(making, hoist, 1))).toBeCloseTo(0);
    expect(making.meshes).not.toContain(hoist);
  });

  it('refuses what cannot work', () => {
    const make = (): Mesh => box('hard', [1, 1, 1], [0, 0.5, 0]);
    expect(() => makingOf(object(make()), { steps: [rises({ mesh: 'wall' }, [0, 1])] })).toThrow(
      'names no part',
    );
    expect(() => rises({}, [0.5, 0.505])).toThrow('at least');
    expect(() => rises({}, [0.2, 0.6], { goes: 0.8 })).toThrow('would not be gone');
    expect(() => makingOf(object(make()), { temporary: [make()] })).toThrow('making-');
    const lost = box('making-form', [1, 1, 1], [0, 0.5, 0]);
    expect(() => makingOf(object(make()), { temporary: [lost] })).toThrow('No step');
  });
});

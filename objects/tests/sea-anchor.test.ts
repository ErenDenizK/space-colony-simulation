/** What the watch over the sea anchor and the breakwater must keep to, whatever is changed on them. */
import {
  Box3,
  type BufferGeometry,
  Color,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { alongStand, STAND_FLOOR, STAND_RAIL, STAND_SIDE } from '../../src/view/objects/raft-stand';
import type { ColonyObject, ObjectDefinition } from '../src/contract';
import { createRandom } from '../src/kit/random';
import { SurfaceKit } from '../src/kit/surfaces';
import { BAYS } from '../src/objects/breakwater/bay';
import { definition as breakwater } from '../src/objects/breakwater/index';
import { FLOAT, TANK } from '../src/objects/breakwater/plan';
import { definition as stand } from '../src/objects/raft-stand/index';
import {
  alongRail,
  DEPTH,
  DRUM,
  FLOOR,
  RAIL,
  runOfLine,
  SHEAVE,
  SIDE,
} from '../src/objects/raft-stand/plan';

async function built(definition: ObjectDefinition, variant = 0): Promise<ColonyObject> {
  const world = { worldDust: { value: new Color() }, worldDustiness: { value: 0 } };
  const object = await definition.build(
    {
      surfaces: new SurfaceKit(world, new MeshStandardMaterial()),
      random: createRandom(variant + 1),
      nightness: 0,
      footing: 'deck',
    },
    { variant },
  );
  object.root.updateMatrixWorld(true);
  return object;
}

function meshesOf(root: Object3D): Mesh<BufferGeometry>[] {
  const meshes: Mesh<BufferGeometry>[] = [];
  root.traverse((part) => {
    if (part instanceof Mesh) meshes.push(part as Mesh<BufferGeometry>);
  });
  return meshes;
}

type Triangle = [Vector3, Vector3, Vector3];

/** All triangles below a node, where they are now. */
function trianglesOf(root: Object3D): Triangle[] {
  root.updateMatrixWorld(true);
  return meshesOf(root).flatMap((mesh) => {
    const { index, attributes } = mesh.geometry;
    const corner = (i: number): Vector3 =>
      mesh.localToWorld(new Vector3().fromBufferAttribute(attributes.position!, index!.getX(i)));
    return Array.from({ length: index!.count / 3 }, (_, i): Triangle => [
      corner(i * 3),
      corner(i * 3 + 1),
      corner(i * 3 + 2),
    ]);
  });
}

/** Whether the box around a triangle reaches into a box. */
const reaches = (triangle: Triangle, box: Box3): boolean =>
  new Box3().setFromPoints(triangle).intersectsBox(box);

/** Triangles that hang together, by the places of their corners. */
function piecesOf(triangles: readonly Triangle[]): Triangle[][] {
  const parent = new Map<string, string>();
  const root = (key: string): string => {
    let at = key;
    while (parent.get(at) !== at) at = parent.get(at)!;
    parent.set(key, at);
    return at;
  };
  const keyOf = (p: Vector3): string =>
    p
      .toArray()
      .map((value) => value.toFixed(5))
      .join();
  const keys = triangles.map((triangle) => triangle.map(keyOf));
  for (const three of keys) {
    for (const key of three) if (!parent.has(key)) parent.set(key, key);
    for (const key of three.slice(1)) parent.set(root(key), root(three[0]!));
  }
  const pieces = new Map<string, Triangle[]>();
  triangles.forEach((triangle, i) => {
    const key = root(keys[i]![0]!);
    pieces.set(key, [...(pieces.get(key) ?? []), triangle]);
  });
  return [...pieces.values()];
}

/** The volume that a piece encloses, seen from its own middle. Below zero, it is inside out. */
function volumeOf(piece: readonly Triangle[]): number {
  const middle = piece
    .flat()
    .reduce((sum, p) => sum.add(p), new Vector3())
    .divideScalar(piece.length * 3);
  return piece.reduce((sum, triangle) => {
    const [a, b, c] = triangle.map((p) => p.clone().sub(middle)) as Triangle;
    return sum + a.dot(b.cross(c)) / 6;
  }, 0);
}

const areaOf = (piece: readonly Triangle[]): number =>
  piece.reduce((sum, [a, b, c]) => {
    const across = b.clone().sub(a).cross(c.clone().sub(a));
    return sum + across.length() / 2;
  }, 0);

/**
 * Pieces that face inward: from outside, the page would show their far side, or light them from below.
 * Flat sheets have no inside, so they do not count.
 */
const insideOut = (root: Object3D): string[] =>
  piecesOf(trianglesOf(root))
    // Four triangles are a blade of weed.
    .filter((piece) => piece.length > 4)
    .filter((piece) => volumeOf(piece) < -0.004 * areaOf(piece) ** 1.5)
    .map((piece) => {
      const box = new Box3().setFromPoints(piece.flat());
      return [...box.min.toArray(), ...box.max.toArray()].map((n) => n.toFixed(2)).join(' ');
    });

describe('the watch over the sea anchor', () => {
  it('has the measures that the page counts on', () => {
    expect([FLOOR, RAIL, SIDE]).toEqual([STAND_FLOOR, STAND_RAIL, STAND_SIDE]);
    for (const side of [1, -1] as const) {
      const [x, z] = alongStand(side, 1.3, 0.03);
      const here = alongRail(side, 1.3, 0.03, 0);
      expect(here.x).toBeCloseTo(x, 6);
      expect(here.z).toBeCloseTo(z, 6);
    }
  });

  it('leaves the view of the visitor free', async () => {
    const triangles = trianglesOf((await built(stand)).root);
    // From the eye out over the water, on either side of the way that it looks.
    const view = new Box3(new Vector3(-3.4, FLOOR + 1.45, -3), new Vector3(1.2, FLOOR + 2.2, 0.8));
    expect(triangles.filter((triangle) => reaches(triangle, view))).toHaveLength(0);
    // Where the visitor stands.
    const body = new Box3(
      new Vector3(-1.3, FLOOR + 0.05, -3.2),
      new Vector3(-0.7, FLOOR + 2.2, -2.6),
    );
    expect(triangles.filter((triangle) => reaches(triangle, body))).toHaveLength(0);
  });

  it('leaves room for the plates with names below both rails', async () => {
    const triangles = trianglesOf((await built(stand)).root);
    for (const side of [1, -1] as const)
      for (let i = 0; i < 9; i += 1) {
        const plate = alongRail(side, 0.2 + 0.285 * i, 0.03, FLOOR + 0.965);
        const box = new Box3().setFromCenterAndSize(plate, new Vector3(0.03, 0.2, 0.03));
        const inWay = triangles.filter((triangle) => reaches(triangle, box));
        expect(inWay, `plates ${i} on side ${side}`).toHaveLength(0);
      }
  });

  it('shows its outer side everywhere', async () => {
    // Only the inside of the bucket, with its water, is hollow.
    expect(insideOut((await built(stand)).root)).toHaveLength(1);
  }, 60_000);

  it('runs its line taut over the sheave', () => {
    const line = runOfLine();
    const [first, , on, ...over] = line;
    expect(Math.hypot(first!.y - DRUM.center.y, first!.z - DRUM.center.z)).toBeCloseTo(DRUM.layer);
    for (const p of [on!, ...over])
      expect(p.clone().setX(0).distanceTo(SHEAVE.center)).toBeCloseTo(SHEAVE.radius);
    // Where the line meets the drum and the sheave, it touches them and does not bend.
    const way = on!.clone().sub(first!).setX(0).normalize();
    expect(way.dot(on!.clone().setX(0).sub(SHEAVE.center).normalize())).toBeCloseTo(0);
    expect(way.dot(first!.clone().setX(0).sub(DRUM.center).normalize())).toBeCloseTo(0);
  });

  it('reaches the water with its tube, and swings without a jump', async () => {
    const { root, motions } = await built(stand);
    const swing = root.getObjectByName('swing')!;
    expect(new Box3().setFromObject(swing).min.y).toBeLessThan(-2.2);
    const { pose, seconds } = motions!.pull!;
    pose(0);
    const start = swing.rotation.toArray().slice(0, 3) as number[];
    pose(seconds);
    swing.rotation
      .toArray()
      .slice(0, 3)
      .forEach((value, i) => expect(value).toBeCloseTo(start[i]!, 6));
  });

  it('stays on its raft, but for the nose, the tube, and the steps', async () => {
    const { root } = await built(stand);
    const box = new Box3().setFromObject(root);
    expect(box.max.y).toBeLessThan(FLOOR + RAIL + 0.3);
    expect(box.min.z).toBeGreaterThan(-DEPTH - 1.9);
  });
});

describe('the breakwater', () => {
  it.each([0, 1])('fits its place in the row, as variant %i', async (variant) => {
    const { root } = await built(breakwater, variant);
    const box = new Box3().setFromObject(root);
    const size = box.getSize(new Vector3());
    expect(size.x).toBeGreaterThan(13.4);
    expect(size.x).toBeLessThanOrEqual(14.1);
    expect(Math.abs(box.min.x + box.max.x)).toBeLessThan(0.3);
    expect(size.z).toBeLessThan(4.5);
    // It floats: some of it is below the water, and some above.
    expect(box.min.y).toBeLessThan(-0.5);
    expect(box.max.y).toBeGreaterThan(0.4);
  });

  it.each([0, 1])(
    'shows its outer side everywhere, as variant %i',
    async (variant) => {
      expect(insideOut((await built(breakwater, variant)).root)).toEqual([]);
    },
    60_000,
  );

  it('has lost one float when it is worn', async () => {
    const floats = async (variant: number): Promise<number> => {
      const pieces = piecesOf(trianglesOf((await built(breakwater, variant)).root));
      const wide = pieces
        .map((piece) => new Box3().setFromPoints(piece.flat()).getSize(new Vector3()))
        // A float is as long as it is wide, and its rim stands out a little.
        .filter(
          ({ x, z }) =>
            Math.abs(x - 2.1 * FLOAT.radius) < 0.04 && Math.abs(z - 2.3 * FLOAT.radius) < 0.03,
        );
      return wide.length;
    };
    const [whole, worn] = [await floats(0), await floats(1)];
    expect(whole).toBe(6);
    expect(worn).toBe(5);
  }, 60_000);

  it('rides the waves without a jump, and never pulls its bays apart', async () => {
    const { root, motions } = await built(breakwater);
    const { pose, seconds } = motions!.ride!;
    const lug = new Vector3(TANK.half, TANK.y, TANK.z);
    const bays = BAYS.map((_, i) => root.getObjectByName(`bay-${i}`)!);
    const ends = (): Vector3[] =>
      bays.flatMap((bay) => {
        bay.updateMatrixWorld(true);
        return [-1, 1].map((side) => bay.localToWorld(lug.clone().setX(side * lug.x)));
      });
    pose(0);
    const start = ends();
    for (let i = 0; i <= 40; i += 1) {
      pose((i / 40) * seconds);
      const now = ends();
      // The ring of rope between two lugs has this much room.
      expect(Math.abs(now[1]!.y - now[2]!.y)).toBeLessThan(0.04);
      expect(Math.abs(now[3]!.y - now[4]!.y)).toBeLessThan(0.04);
    }
    ends().forEach((end, i) => expect(end.distanceTo(start[i]!)).toBeLessThan(1e-6));
  });
});

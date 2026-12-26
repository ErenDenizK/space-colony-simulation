/** What the watch over the sea anchor and the breakwater must keep to, whatever is changed on them. */
import {
  Box3,
  type BufferGeometry,
  Color,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  SkinnedMesh,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { alongStand, STAND_FLOOR, STAND_RAIL, STAND_SIDE } from '../../src/view/objects/raft-stand';
import type { ColonyObject, ObjectDefinition } from '../src/contract';
import { createRandom } from '../src/kit/random';
import { RAFT } from '../src/kit/sea';
import { SurfaceKit } from '../src/kit/surfaces';
import { definition as breakwater } from '../src/objects/breakwater/index';
import { BOOM, FLOAT, ROLLER } from '../src/objects/breakwater/plan';
import { thickCloth } from '../src/objects/raft-stand/pieces';
import { definition as stand } from '../src/objects/raft-stand/index';
import {
  alongRail,
  ARC,
  BARREL,
  DEPTH,
  DRUM,
  FLOOR,
  LINE,
  onArc,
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
    const view = new Box3(new Vector3(-3.4, FLOOR + 1.2, -3), new Vector3(1.2, FLOOR + 2.2, 0.8));
    const inWay = triangles.filter((triangle) => reaches(triangle, view));
    // Only the mug at the end of the shelf stands up a little over the rail.
    const mug = new Box3(new Vector3(-2, FLOOR, -1.3), new Vector3(-1.7, FLOOR + 1.25, -0.9));
    expect(inWay.filter((triangle) => !triangle.every((p) => mug.containsPoint(p)))).toEqual([]);
    // Where the visitor stands.
    const body = new Box3(
      new Vector3(-1.3, FLOOR + 0.05, -3.2),
      new Vector3(-0.7, FLOOR + 2.2, -2.6),
    );
    expect(triangles.filter((triangle) => reaches(triangle, body))).toHaveLength(0);
  });

  it('keeps its scale below the rail, as the visitor sees it', () => {
    const eye = new Vector3(-1, FLOOR + 1.65, -2.9);
    for (const share of [-1, 0, 1]) {
      const tip = onArc(share * ARC.half, ARC.radius + 0.07);
      // Height at which the way from the eye to the tip passes over the post in the corner.
      const at = eye.clone().lerp(tip, -eye.z / (tip.z - eye.z));
      expect(at.y).toBeLessThan(FLOOR + RAIL - 0.03);
    }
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

  it('runs its line around the barrel and over the sheave without a gap', () => {
    const { slack, turns, taut } = runOfLine();
    expect(slack.at(-1)!.distanceTo(turns[0]!)).toBeCloseTo(0);
    expect(turns.at(-1)!.distanceTo(taut[0]!)).toBeCloseTo(0);
    const flat = (p: Vector3, center: Vector3): Vector3 => p.clone().setX(0).sub(center);
    expect(flat(slack[0]!, DRUM.center).length()).toBeCloseTo(DRUM.layer);
    for (const p of turns)
      expect(flat(p, BARREL.center).length()).toBeCloseTo(BARREL.radius + LINE);
    const [off, , on, ...over] = taut;
    for (const p of [on!, ...over])
      expect(flat(p, SHEAVE.center).length()).toBeCloseTo(SHEAVE.radius);
    // Where the taut part meets barrel and sheave, it touches them and does not bend.
    const way = on!.clone().sub(off!).setX(0).normalize();
    expect(way.dot(flat(on!, SHEAVE.center).normalize())).toBeCloseTo(0);
    expect(way.dot(flat(off!, BARREL.center).normalize())).toBeCloseTo(0);
    // Turn lies beside turn, and there are enough of them to hold a town.
    const perTurn = (turns[0]!.x - turns.at(-1)!.x) / (BARREL.turns + 0.75);
    expect(perTurn).toBeGreaterThan(2 * LINE);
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

describe('thick cloth', () => {
  it('faces outward on both sides and along its hem', () => {
    const rows = [0, 1, 2].map((z) => [0, 1, 2].map((x) => new Vector3(x, 0, z)));
    const { position, normal } = thickCloth(rows, 0.2).attributes;
    for (let i = 0; i < position!.count; i += 1) {
      const out = new Vector3().fromBufferAttribute(position!, i).sub(new Vector3(1, 0, 1));
      expect(out.dot(new Vector3().fromBufferAttribute(normal!, i))).toBeGreaterThan(0);
    }
  });
});

describe('the breakwater', () => {
  it.each([0, 1])('fits its place in the row, as variant %i', async (variant) => {
    const { root } = await built(breakwater, variant);
    const box = new Box3().setFromPoints(trianglesOf(root).flat());
    const size = box.getSize(new Vector3());
    // The page lays lengths side by side by this width.
    expect(size.x).toBeGreaterThan(13.4);
    expect(size.x).toBeLessThanOrEqual(14.1);
    expect(Math.abs(box.min.x + box.max.x)).toBeLessThan(0.3);
    // The raft begins 7 m behind the origin. Only the rollers reach in under its beam, to its pipe.
    expect(box.min.z).toBeGreaterThan(-7.2);
    expect(box.max.z).toBeLessThan(7.2);
    expect(box.min.y).toBeLessThan(-0.15);
  });

  it('meets the pipe of the raft with its rollers', () => {
    const outside = -7 + RAFT.pipe.z + RAFT.pipe.radius;
    expect(ROLLER.z - ROLLER.radius).toBeLessThan(outside + 0.06);
    expect(ROLLER.z - ROLLER.radius).toBeGreaterThan(outside - 0.03);
    expect(BOOM.end).toBeCloseTo(RAFT.deck + RAFT.pipe.y, 0);
  });

  it.each([0, 1])(
    'shows its outer side everywhere, as variant %i',
    async (variant) => {
      const { root } = await built(breakwater, variant);
      const weed = meshesOf(root).filter(({ name }) => name === 'cloth');
      expect(weed.length).toBeGreaterThan(0);
      for (const { geometry } of weed) {
        const up = geometry.attributes.normal!;
        // Weed is a sheet that lies on the water, so it must face the sky.
        for (let i = 0; i < up.count; i += 1) expect(up.getY(i)).toBeGreaterThan(0.2);
      }
      weed.forEach((mesh) => mesh.removeFromParent());
      expect(insideOut(root)).toEqual([]);
    },
    60_000,
  );

  it('has lost one float when it is worn', async () => {
    const floats = async (variant: number): Promise<number> => {
      const { root } = await built(breakwater, variant);
      return piecesOf(trianglesOf(root)).filter((piece) => {
        const { y } = new Box3().setFromPoints(piece.flat()).getSize(new Vector3());
        return Math.abs(y - 2 * FLOAT.radius) < 0.03;
      }).length;
    };
    const [whole, worn] = [await floats(0), await floats(1)];
    expect(whole).toBeGreaterThan(0);
    expect(worn / whole).toBeCloseTo((FLOAT.at.length - 1) / FLOAT.at.length);
  }, 60_000);

  it('lets waves run through and die away, and keeps its rollers in place', async () => {
    const { root, motions } = await built(breakwater);
    const { pose, seconds } = motions!.ride!;
    const skin = root.children.find((part) => part instanceof SkinnedMesh)!;
    const bones = skin.skeleton.bones;
    const heights = (time: number): number[] => {
      pose(time);
      return bones.map((bone) => bone.position.y);
    };
    const start = heights(0);
    heights(seconds).forEach((y, i) => expect(y).toBeCloseTo(start[i]!, 6));
    const all = Array.from({ length: 40 }, (_, i) => heights((i / 40) * seconds));
    const swing = bones.map((_, i) => Math.max(...all.map((now) => Math.abs(now[i]!))));
    expect(swing[0]).toBeGreaterThan(0.08);
    expect(swing.at(-2)).toBeLessThan(swing[0]! / 2);
    expect(swing.at(-1)).toBe(0);
  });
});

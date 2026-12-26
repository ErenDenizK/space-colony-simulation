import { type BufferGeometry, Matrix4, Vector3 } from 'three';
import type { Stature } from '../../body/stature.ts';
import { lerp, smoothstep } from '../../kit/shapes';
import { type BoneName, BONES, type Frames, type Side, SIZE } from './rig';
import { curve } from './sculpt';

/**
 * Cuts the suit of a grown person down to a child. Everything is sculpted once, at full size, and then
 * each part is drawn into the bones of the child, as a tailor would do it: lengths follow the bones,
 * girths have a table of their own, and the belly comes forward. So a child has the same straps,
 * seams, and bolts as everybody else, and exactly as many corners.
 */

/** Moves a place in the space of a bone, from the grown figure to the child. */
type Warp = (p: Vector3) => void;

/** Girth at five years next to a grown person in a suit: chubby limbs, and cloth that is as thick. */
const LIMB = { thigh: 0.74, shin: 0.78, arm: 0.79, fore: 0.78 } as const;
/**
 * Width and depth of the trunk by the height above the hips. The shoulders are narrow. At the collar
 * the cloth comes out to a ring that has to fit over the skull.
 */
const WIDE = curve([
  [-0.12, 0.7],
  [0.04, 0.74],
  [0.16, 0.77],
  [0.28, 0.71],
  [0.38, 0.655],
  [0.45, 0.66],
  [0.49, 0.74],
  [0.525, 0.88],
]);
const DEEP = curve([
  [-0.12, 0.74],
  [0.04, 0.78],
  [0.16, 0.84],
  [0.3, 0.8],
  [0.46, 0.78],
  [0.525, 0.88],
]);
/** How far the belly stands forward, in meters, and where. */
const BELLY = { out: 0.021, up: 0.13, tall: 0.115 } as const;
/** The boots: as high as the leg asks for, but wide, and long in front of the ball. */
const BOOT = { wide: 0.77, toe: 0.86 } as const;

export interface Fit {
  /** The bones of the child in the pose that everything is sculpted in. */
  rest: Frames;
  apply: (part: BufferGeometry) => void;
}

function warpsOf({ young, joints, helmet, hands, pack }: Stature): Record<BoneName, Warp> {
  const at = (five: number): number => lerp(1, five, young);
  const all =
    (x: number, y: number, z: number): Warp =>
    (p) => {
      p.set(p.x * x, p.y * y, p.z * z);
    };
  const limb = (girth: number): Warp => all(at(girth), joints, at(girth));
  const trunk =
    (up: number): Warp =>
    (p) => {
      const height = Math.min(0.525, Math.max(-0.12, p.y + up));
      const near = (height - BELLY.up) / BELLY.tall;
      const front = smoothstep(-0.02, 0.09, p.z) * Math.max(0, 1 - (p.x / 0.17) ** 2);
      const out = young * BELLY.out * Math.exp(-near * near) * front;
      p.set(p.x * at(WIDE(height)), p.y * joints, p.z * at(DEEP(height)) + out);
    };
  const boot = (from: number): Warp => {
    const [heel, toe] = [lerp(1, 1.12, young) * joints, at(BOOT.toe)];
    return (p) => {
      const z = p.z + from;
      const along =
        z < 0 ? z * heel : Math.min(z, SIZE.ball) * joints + Math.max(0, z - SIZE.ball) * toe;
      p.set(p.x * at(BOOT.wide), p.y * joints, along - from * joints);
    };
  };
  const glove = all(hands, hands, hands);
  const cloth = all(at(0.7), joints, at(0.7));
  const paired = (side: Side) => ({
    [`arm${side}`]: limb(LIMB.arm),
    [`fore${side}`]: limb(LIMB.fore),
    [`hand${side}`]: glove,
    [`palm${side}`]: glove,
    [`fingers${side}`]: glove,
    [`thigh${side}`]: limb(LIMB.thigh),
    [`shin${side}`]: limb(LIMB.shin),
    [`foot${side}`]: boot(0),
    [`toe${side}`]: boot(SIZE.ball),
  });
  return {
    pelvis: trunk(0),
    chest: trunk(SIZE.waistUp),
    head: all(helmet, helmet, helmet),
    skull: all(helmet, helmet, helmet),
    pack: all(...pack),
    seat: all(1, 1, 1),
    ...{ ribbon1: cloth, ribbon2: cloth, ribbon3: cloth, ribbon4: cloth },
    ...paired('L'),
    ...paired('R'),
  } as Record<BoneName, Warp>;
}

/** `grown` and `rest` are the bones of both figures in one pose. */
export function fitTo(stature: Stature, grown: Frames, rest: Frames): Fit {
  const warps = warpsOf(stature);
  const bones = BONES.map((name) => ({
    into: grown[name].clone().invert(),
    warp: warps[name],
    out: new Matrix4().copy(rest[name]),
  }));
  const local = new Vector3();
  /** Where a corner goes that hangs on two bones. */
  const drawn = (p: Vector3, carried: readonly (readonly [number, number])[], to: Vector3) => {
    to.set(0, 0, 0);
    for (const [bone, share] of carried) {
      const { into, warp, out } = bones[bone]!;
      warp(local.copy(p).applyMatrix4(into));
      to.addScaledVector(local.applyMatrix4(out), share);
    }
    return to;
  };
  const [p, q, n, turned, side] = Array.from({ length: 5 }, () => new Vector3()) as Vectors;
  const slopes = [new Vector3(), new Vector3(), new Vector3()] as const;
  return {
    rest,
    apply: (part) => {
      const [position, normal, index, weight] = [
        part.getAttribute('position'),
        part.getAttribute('normal'),
        part.getAttribute('skinIndex'),
        part.getAttribute('skinWeight'),
      ];
      for (let i = 0; i < position.count; i += 1) {
        p.fromBufferAttribute(position, i);
        const carried = [0, 1]
          .map((slot) => [index.getComponent(i, slot), weight.getComponent(i, slot)] as const)
          .filter(([, share]) => share > 0);
        drawn(p, carried, q);
        // Cloth that is stretched along one way faces another one, so its normals are found anew.
        slopes.forEach((slope, axis) => {
          drawn(side.copy(p).setComponent(axis, p.getComponent(axis) + STEP), carried, slope).sub(
            q,
          );
        });
        n.fromBufferAttribute(normal, i);
        turned
          .set(0, 0, 0)
          .addScaledVector(side.crossVectors(slopes[1], slopes[2]), n.x)
          .addScaledVector(side.crossVectors(slopes[2], slopes[0]), n.y)
          .addScaledVector(side.crossVectors(slopes[0], slopes[1]), n.z)
          .normalize();
        position.setXYZ(i, q.x, q.y, q.z);
        normal.setXYZ(i, turned.x, turned.y, turned.z);
      }
    },
  };
}
type Vectors = [Vector3, Vector3, Vector3, Vector3, Vector3];
const STEP = 1e-4;

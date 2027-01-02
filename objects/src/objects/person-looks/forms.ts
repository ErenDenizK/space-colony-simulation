/** Small tools with which the looks put cast forms on the bones of a figure. */

import { Color, Vector3 } from 'three';
import type { Paint } from '../../kit/shapes';
import { cast, type CastOptions } from '../person/mesher';
import { boneIndex, type BoneName, type Frames, SIZE } from '../person/rig';
import { closeness, type Field } from '../person/sculpt';
import type { SkinBin, WeightsAt } from '../person/skin-bin';

/** How far each bone reaches from its own origin, in its own space. Limbs hang down along -y. */
const REACH: Partial<Record<BoneName, readonly [x: number, y: number, z: number]>> = {
  pelvis: [0, SIZE.waistUp, 0],
  chest: [0, SIZE.neckUp, 0],
  head: [0, 0.2, 0],
  armL: [0, -SIZE.upperArm, 0],
  armR: [0, -SIZE.upperArm, 0],
  foreL: [0, -SIZE.foreArm, 0],
  foreR: [0, -SIZE.foreArm, 0],
  handL: [0, -0.15, 0],
  handR: [0, -0.15, 0],
  thighL: [0, -SIZE.thigh, 0],
  thighR: [0, -SIZE.thigh, 0],
  shinL: [0, -SIZE.shin, 0],
  shinR: [0, -SIZE.shin, 0],
  footL: [0, -0.05, 0.1],
  footR: [0, -0.05, 0.1],
  pack: [0, 0.3, 0],
};

/** Both ends of a bone in the pose that everything is sculpted in. */
export function spanOf(rest: Frames, bone: BoneName): readonly [Vector3, Vector3] {
  const end = new Vector3(...(REACH[bone] ?? [0, 0, 0])).applyMatrix4(rest[bone]);
  return [new Vector3().setFromMatrixPosition(rest[bone]), end];
}

/**
 * Lets the two nearest of some bones carry each corner. `soft` is how wide a joint bends, in meters,
 * and `thick` how far the cloth lies from a bone, for bones that are thicker than the others.
 */
export function carriedBy(
  rest: Frames,
  bones: readonly BoneName[],
  soft = 0.05,
  thick: Partial<Record<BoneName, number>> = {},
): WeightsAt {
  const spans = bones.map((bone) => {
    const [from, to] = spanOf(rest, bone);
    const along = to.clone().sub(from);
    return { bone, from, along, size: Math.max(1e-9, along.lengthSq()), thick: thick[bone] ?? 0 };
  });
  const p = new Vector3();
  return (point) => {
    const away = spans
      .map(({ bone, from, along, size, thick }) => {
        const t = Math.min(1, Math.max(0, p.copy(point).sub(from).dot(along) / size));
        return { bone, d: p.addScaledVector(along, -t).length() - thick };
      })
      .sort((a, b) => a.d - b.d);
    const near = away[0]!.d;
    return away.slice(0, 2).map(({ bone, d }) => {
      const share = Math.max(0, 1 - (d - near) / soft);
      return [boneIndex(bone), Math.max(1e-4, share * share)] as const;
    });
  };
}

/** Paint that gets darker and warmer in folds and corners of a form, as cloth does. */
export const folded =
  (form: Field, color: Color | ((point: Vector3) => Color), deep = 0.5, height = 0.03): Paint =>
  (point, normal) => {
    const own = typeof color === 'function' ? color(point) : color;
    const close = Math.min(1, closeness(form, point, normal, height));
    return own
      .clone()
      .multiply(new Color(1 - deep * close, 1 - deep * 1.1 * close, 1 - deep * 1.2 * close));
  };

/** Lays a skin over a form between two corners of a box and puts it on the bones. */
export function addForm(
  bin: SkinBin,
  group: string,
  form: Field,
  box: readonly [Vector3, Vector3],
  options: CastOptions & { paint: Paint; carried: BoneName | WeightsAt },
): void {
  const { paint, carried, ...how } = options;
  bin.add(group, cast(form, box[0].clone(), box[1].clone(), how), paint, carried);
}

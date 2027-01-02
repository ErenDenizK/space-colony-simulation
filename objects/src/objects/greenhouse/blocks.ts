import { Color, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp01, lerp, type PartBin, smoothstep } from '../../kit/shapes';
import { boxLoop, type GroundAt, soilLip } from '../../kit/soft-parts';
import type { Hull } from './form';

/** The same packed snow as at the house: pale on top, and blue where the saw went through. */
const FROST = new Color(0.86, 0.92, 0.96);
const SAWN = new Color(0.66, 0.77, 0.86);
/** Low enough that the beds stay in sight, and as deep as the bags are on soil. */
const BLOCK = { height: 0.36, depth: 0.42 } as const;
const JOINT_METERS = 0.018;
/** One looks through to the curb below each strap. */
const GAP_METERS = 0.13;

/** Nobody carries soil to an ice field, so one course of sawn blocks leans on the curb and keeps the draft out. */
export function addBlocks(
  parts: PartBin,
  hull: Hull,
  random: () => number,
  groundAt: GroundAt,
): void {
  // The row follows the foot of the skin, which draws in toward the crate.
  const place = (a: number): Vector3 =>
    new Vector3(
      hull.crateBack - a,
      0,
      hull.base(a, 0, 1).point.z + lerp(0.31, 0.58, smoothstep(0.3, 0.8, a)),
    );
  const addBlock = (from: Vector3, to: Vector3): void => {
    const length = from.distanceTo(to) - JOINT_METERS;
    const height = BLOCK.height + 0.03 * random();
    const depth = BLOCK.depth + 0.03 * random();
    const lean = 0.03 * (random() - 0.5);
    const block = new RoundedBoxGeometry(length, height, depth, 1, 0.028);
    // Handling has worn them unevenly, and no two were sawn quite alike.
    const position = block.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) {
      const top = clamp01(position.getY(i) / height + 0.5);
      position.setY(i, position.getY(i) + lean * (position.getX(i) / length) * 2 * top);
      position.setZ(i, position.getZ(i) * (1 - 0.05 * top));
    }
    block.rotateY(Math.atan2(from.z - to.z, to.x - from.x) + 0.03 * (random() - 0.5));
    const middle = from.clone().lerp(to, 0.5);
    block.translate(middle.x, height / 2 - 0.03, middle.z + 0.02 * random());
    const tone = 0.95 + 0.07 * random();
    parts.add('canvas', block, (at, normal) => {
      const near = smoothstep(0.02, 0.2, at.y - groundAt(at.x, at.z));
      return SAWN.clone()
        .lerp(FROST, clamp01(0.25 + normal.y * 0.8 + 0.25 * smoothstep(0.1, 0.36, at.y)))
        .multiplyScalar(tone * lerp(0.72, 1, near));
    });
  };
  const ends = [...hull.straps.slice(0, -1), hull.length - 0.24 + GAP_METERS / 2];
  ends.forEach((end, i) => {
    const from = place(i === 0 ? 0.26 : ends[i - 1]! + GAP_METERS / 2);
    const to = place(end - GAP_METERS / 2);
    if (i === 0) addBlock(from, to);
    else {
      // One long block and one short one, so that the joints do not beat time with the straps.
      const cut = from.clone().lerp(to, random() < 0.5 ? 0.36 + 0.06 * random() : 0.62);
      addBlock(from, cut);
      addBlock(cut, to);
    }
    const loop = boxLoop(
      from.clone().lerp(to, 0.5),
      from.distanceTo(to) - 0.02,
      BLOCK.depth,
      0.03,
      Math.atan2(from.z - to.z, to.x - from.x),
    );
    soilLip(parts, 'ice', loop, {
      heightMeters: 0.045,
      reachMeters: 0.26,
      overlapMeters: 0.01,
      innerMeters: 0.04,
      shade: 0.6,
      detail: 0.35,
      seed: i + 1,
      groundAt,
    });
  });
}

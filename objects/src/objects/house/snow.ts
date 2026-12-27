import { Color, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp01, gridSurface, lerp, smoothstep } from '../../kit/shapes';
import { boxLoop, soilLip } from '../../kit/soft-parts';
import { HALF_WIDTH_METERS } from './form';
import type { House } from './traits';

/** Snow as pigment. The light of the place gives it its tint. */
export const FROST = new Color(0.86, 0.92, 0.96);
/** The sawn side of a block lies in blue shade between the grains. */
const SAWN = new Color(0.66, 0.77, 0.86);

/** Slow unevenness in about [-1, 1], for edges that wind has shaped. */
const drifted = (x: number, z: number): number =>
  0.5 * Math.sin(x * 3.1 + z * 2.3) +
  0.3 * Math.sin(x * 7.7 - z * 5.1 + 1) +
  0.2 * Math.sin(x * 15.3 + z * 11.9 + 2);

/** Snow stays where cloth lies flat enough. Its edge is clear, because it slides off as one sheet. */
export const snowShare = (position: Vector3, normal: Vector3): number =>
  0.9 *
  smoothstep(
    0.6,
    0.7,
    normal.y + 0.1 * drifted(position.x, position.z) + 0.05 * smoothstep(2.6, 3.4, position.y),
  );

/**
 * Nobody carries soil to an ice field. Blocks sawn from the packed snow stand on the hem instead,
 * one row all around, cut to length between two straps. The saw leaves flat sides and true edges.
 */
export function addSnowBlocks(house: House): void {
  const { parts, form, footing, traits, ground } = house;
  const vary = (index: number): number => {
    const value = Math.sin((traits.seed + index) * 73.3) * 517.1;
    return value - Math.floor(value);
  };
  let count = 0;
  const addRow = (from: Vector3, to: Vector3, outward: Vector3, liftMeters = 0): void => {
    const total = from.distanceTo(to);
    const along = to.clone().sub(from).normalize();
    const pieces = Math.max(1, Math.round(total / 0.66));
    const turn = Math.atan2(-along.z, along.x);
    for (let i = 0; i < pieces; i += 1) {
      count += 1;
      const length = total / pieces - 0.018;
      const height = (liftMeters > 0 ? 0.32 : 0.52) + 0.035 * vary(count);
      const depth = 0.44 + 0.03 * vary(count + 40);
      const middle = from
        .clone()
        .addScaledVector(along, (total * (i + 0.5)) / pieces)
        .addScaledVector(outward, 0.02 * vary(count + 80));
      // Where the drift is deep, it has swallowed the row.
      if (ground.heightAt(middle.x, middle.z) > height + liftMeters - 0.14) continue;
      const block = new RoundedBoxGeometry(length, height, depth, 1, 0.032);
      // Wind and handling have rounded them unevenly, and no two were sawn quite alike.
      const position = block.getAttribute('position');
      const lean = 0.03 * (vary(count + 120) - 0.5);
      for (let k = 0; k < position.count; k += 1) {
        const [x, y] = [position.getX(k), position.getY(k)];
        const top = clamp01(y / height + 0.5);
        position.setY(k, y + lean * (x / length) * 2 * top);
        position.setZ(k, position.getZ(k) * (1 - 0.05 * top));
      }
      block.rotateY(turn + 0.03 * (vary(count + 160) - 0.5));
      block.translate(middle.x, height / 2 - 0.05 + liftMeters, middle.z);
      const tone = 0.95 + 0.07 * vary(count + 200);
      parts.add('canvas', block, (at, normal) => {
        const level = ground.heightAt(at.x, at.z);
        const near = 1 - 0.28 * (1 - smoothstep(0.02, 0.2, at.y - level));
        return SAWN.clone()
          .lerp(FROST, clamp01(0.25 + normal.y * 0.8 + 0.25 * smoothstep(0.1, 0.5, at.y)))
          .multiplyScalar(tone * near);
      });
    }
    if (liftMeters > 0 || ground.heightAt((from.x + to.x) / 2, from.z) > 0.3) return;
    const loop = boxLoop(from.clone().lerp(to, 0.5), total - 0.02, 0.46, 0.03, turn);
    soilLip(parts, footing, loop, {
      heightMeters: 0.05,
      reachMeters: 0.34,
      overlapMeters: 0.01,
      innerMeters: 0.045,
      shade: 0.6,
      detail: 0.35,
      seed: count,
      groundAt: ground.heightAt,
    });
  };
  const { straps } = form;
  for (const side of [1, -1] as const) {
    const z = side * (HALF_WIDTH_METERS + 0.25);
    straps.slice(0, side === 1 ? -1 : -2).forEach((strap, bay) => {
      const start = Math.min(form.strapFootX(strap, side, 0.25) - 0.05, 3.074);
      const end = form.strapFootX(Math.min(straps[bay + 1]!, 0.998), side, 0.25) + 0.05;
      addRow(new Vector3(start, 0, z), new Vector3(end, 0, z), new Vector3(0, 0, side));
      // Some bays carry one more block, set back against the canvas.
      if (side === -1 || traits.ballast[bay] !== 'stack') return;
      const middle = lerp(start - 0.4, end + 0.4, vary(bay + 240));
      addRow(
        new Vector3(middle + 0.32, 0, z + 0.03),
        new Vector3(middle - 0.32, 0, z + 0.03),
        new Vector3(0, 0, side),
        0.505,
      );
    });
  }
  const x = form.shiftAlong(1, 0) + 0.06;
  addRow(new Vector3(x, 0, 1.8), new Vector3(x, 0, -1.4), new Vector3(-1, 0, 0));
}

/**
 * A pillow of settled snow on a ledge: thick in the middle, round at its edge, and thin where the
 * wind reaches it. `u` and `v` run over the ledge from 0 to 1.
 */
export function addSnowCap(
  house: House,
  ledge: (u: number, v: number) => Vector3,
  options: { heightMeters: number; edgeShare: readonly [number, number]; steps: [number, number] },
): void {
  const { heightMeters, edgeShare, steps } = options;
  const ease = (i: number, count: number): number => 0.5 - 0.5 * Math.cos((i / count) * Math.PI);
  const rows = Array.from({ length: steps[0] + 1 }, (_, i) =>
    Array.from({ length: steps[1] + 1 }, (_, k) => {
      const [u, v] = [ease(i, steps[0]), ease(k, steps[1])];
      const point = ledge(u, v);
      const round = (value: number, share: number): number =>
        Math.sqrt(1 - (1 - clamp01(Math.min(value, 1 - value) / share)) ** 2);
      const uneven = 1 + 0.28 * drifted(point.x * 1.3, point.z * 1.3 + house.traits.seed);
      const height = heightMeters * uneven * round(u, edgeShare[0]) * round(v, edgeShare[1]);
      return point.add(new Vector3(0, height, 0));
    }),
  );
  const facing = rows[1]![0]!
    .clone()
    .sub(rows[0]![0]!)
    .cross(rows[0]![1]!.clone().sub(rows[0]![0]!));
  house.parts.add('canvas', gridSurface(rows, { flip: facing.y > 0 }), (_p, normal) =>
    SAWN.clone().lerp(FROST, lerp(0.4, 1, clamp01(normal.y))),
  );
}

/** Where snow comes to rest on a house that has stood through a storm. */
export function addSnow(house: House): void {
  if (house.footing !== 'ice') return;
  const { form } = house;
  for (const window of [form.window, form.smallWindow]) {
    if (!window) continue;
    // On the sill, or on the lip of the frame where a window has none.
    const isWide = window === form.window;
    const half = window.width / 2 - window.radius - (isWide ? 0.05 : 0);
    const y = window.center.y - window.height / 2 + (isWide ? -0.016 : -0.004);
    const z = window.center.z + (isWide ? 0.092 : 0.03);
    const depth = isWide ? 0.1 : 0.06;
    addSnowCap(
      house,
      (u, v) =>
        new Vector3(window.center.x + lerp(-half, half, u), y - v * depth * 0.12, z + v * depth),
      { heightMeters: 0.05, edgeShare: [0.12, 0.5], steps: [26, 8] },
    );
  }
}

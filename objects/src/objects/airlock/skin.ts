import { Vector3 } from 'three';
import { groundAnchor, type GroundAt, quilt, type Spot, strap } from '../../kit/soft-parts';
import { CRATE, evenBend, HOOPS } from './form';
import type { Airlock } from './traits';

/** The blanket ends a hand behind the rim of the crate, so that the painted frame stays whole. */
const FRONT = CRATE.front - 0.19;
const BACK = CRATE.back + 0.03;
/** On the hoops, which stand out from the sheet. */
const LIFT = 0.036;

/**
 * A blanket over the roof and the shoulders of the crate. Straps press it down on the hoops and go
 * on into the bank, to plates buried deep in it: the weight of the soil holds the crate.
 */
export function addBlanket(airlock: Airlock, heightAt: GroundAt): void {
  const { parts, form, traits } = airlock;
  const hem = form.shareAt(form.top - 0.98);
  const length = FRONT - BACK;
  const shareOf = (z: number): number => (FRONT - z) / length;
  const sheet = (u: number, z: number): Spot => form.shellAt(hem + u * (1 - hem * 2), z, LIFT);
  const walk = evenBend((u) => sheet(u, 0));
  const on = quilt(parts, (u, v) => sheet(walk(u), FRONT - v * length), {
    sizeMeters: [3.96, length],
    strapsU: [0.5],
    strapsV: [...HOOPS].reverse().map(shareOf),
    swellMeters: 0.075,
    perMeter: 7.5,
    seed: traits.seed,
  });
  for (const z of HOOPS)
    for (const side of [1, -1]) {
      const path: Spot[] = Array.from({ length: 22 }, (_, i) => {
        const along = 0.485 * (1 - i / 21);
        return on(side > 0 ? along : 1 - along, shareOf(z), 0.004);
      });
      const at = new Vector3(side * (CRATE.width / 2 + 0.3), 0, z);
      if (!form.isBuried) {
        const foot = path.at(-1)!.point;
        const ring = groundAnchor(parts, form.footing, {
          at,
          pull: foot.clone().sub(at).normalize(),
          across: new Vector3(0, 0, 1),
          detail: 0.5,
        });
        strap(parts, path, { ring, buckle: 'cam', buckleMeters: 0.4, stitched: false });
        continue;
      }
      const wall = side * (CRATE.width / 2 + LIFT);
      const from = path.at(-1)!.point.y;
      const to = heightAt(wall, z) - 0.08;
      for (const share of [0.3, 1])
        path.push({
          point: new Vector3(wall, from + (to - from) * share, z),
          normal: new Vector3(side, 0, 0),
        });
      strap(parts, path, {
        buckle: 'cam',
        buckleMeters: Math.max(0.24, (from - to) * 0.5 + 0.02),
        stitched: false,
        foldBackMeters: 0,
      });
    }
}

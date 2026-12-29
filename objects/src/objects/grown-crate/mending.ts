import type { Vector3 } from 'three';
import { blend, PALETTE } from '../../kit/palette';
import { lerp } from '../../kit/shapes';
import { distanceTo, type Side } from '../house/form';
import { patch, TINT } from './make';
import type { Site } from './site';

/** What was at hand when the cloth gave way: other tents, flour sacks, somebody's old coat. */
const CLOTHS = [
  PALETTE.ballast,
  blend(PALETTE.ink, PALETTE.canvas, 0.35),
  blend(PALETTE.clay, PALETTE.canvas, 0.4),
  blend(PALETTE.shell, PALETTE.canvas, 0.3),
  TINT.sack,
  blend(PALETTE.accent, PALETTE.canvas, 0.45),
] as const;

/** Patches on the walls of the house, each on the swelling cloth between two straps. */
export function addPatches(site: Site, count: number, side: Side = 1): void {
  const { parts, form, random, between } = site;
  const taken: [t: number, s: number][] = [];
  const first = Math.floor(random() * CLOTHS.length);
  const length = form.lengthMeters;
  for (let i = 0, tries = 0; i < count && tries < 90; tries += 1) {
    const wide = between(0.24, 0.52);
    const high = between(0.24, 0.5);
    const bay = Math.floor(random() * (form.straps.length - 1));
    const [from, to] = [form.straps[bay]! * length + 0.16, form.straps[bay + 1]! * length - 0.16];
    if (to - from < wide) continue;
    const t = between(from, to - wide) / length;
    // Above the apron, which has a cloth of its own, and below the shade of the eave.
    const s = between(0.27, 0.42);
    // One share of the way up the wall is about five meters of cloth.
    const [dt, ds] = [wide / length, high / 5];
    const middle = form.basePoint(t + dt / 2, s + ds / 2, side);
    const reach = Math.hypot(wide, high) / 2 + 0.24;
    if (form.openings.some((o) => o.side === side && distanceTo(o, middle.x, middle.y) < reach))
      continue;
    if (taken.some(([a, b]) => Math.hypot((a - t) * length, (b - s) * 5) < 0.9)) continue;
    taken.push([t, s]);
    const lean = between(-0.06, 0.06);
    const surface = (u: number, v: number, liftMeters: number): Vector3 => {
      const [at, up] = [t + u * dt + (lean * (v - 0.5) * high) / length, s + v * ds];
      return form
        .skinPoint(at, up, side, false)
        .addScaledVector(form.baseNormal(at, lerp(up, 0.3, 0), side), liftMeters);
    };
    patch(parts, surface, CLOTHS[(first + i) % CLOTHS.length]!, { size: [wide, high] });
    i += 1;
  }
}

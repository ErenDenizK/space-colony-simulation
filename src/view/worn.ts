/**
 * Open ground around a town that wind and water have worn down, a trial.
 *
 * From a hill, half of the picture is the ground between the houses, and it was level: color and
 * bent light, but nothing that hides what lies behind it or throws a shadow. Here, whatever nobody
 * treads and no wall covers lies up to 2.3 m lower, in hollows drawn out along the wind, with
 * banks around them. Houses and ways stand out because they protect what lies below them.
 *
 * It only ever takes ground away. So no drift, no puddle, and no color has to know of it: they
 * follow the height by themselves. The form is in `shaders/settled.ts`.
 */

import { clamp, smoothstep } from '../core/math.ts';
import type { Footing } from '../core/planet/footing.ts';
import type { ObjectKind } from './objects/catalog.ts';

/** Off, every picture is as before. */
export const WORN = { isOn: false };

/** Where ground has worn most, in meters. */
const DEEPEST = 2.3;

/** How deep the open ground of a world has worn down, in meters. */
export function wornDepth({ windReach, loose, wet, snow, frozen }: Footing): number {
  if (!WORN.isOn) return 0;
  // From where drifts grow at all. Thin air is slow, but it has had ages.
  const wind = smoothstep(0.25, 0.4, windReach);
  const water = smoothstep(0.05, 0.35, wet) * (1 - snow);
  // Rock and ground as hard as concrete give little away. Snow fills what there is.
  const gives = clamp(0.6 + 0.6 * loose, 0, 1) * (1 - 0.5 * frozen) * (1 - 0.6 * snow);
  return DEEPEST * Math.max(wind, 0.8 * water) * gives;
}

/** What moves about or hangs in the air protects no ground. */
const PASSES = new Set<ObjectKind>([
  'lifting-envelope',
  'hanging',
  'plumb-line',
  'landing-ship',
  'person',
  'walker',
  'rover',
  'sitter',
  'boulder',
]);

/** Whether the ground below a thing is as high as when it was put there. */
export const protects = (kind: ObjectKind): boolean => !PASSES.has(kind);

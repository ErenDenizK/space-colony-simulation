import { type Color, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { blend, PALETTE } from '../../kit/palette';
import { type PartBin, smoothstep } from '../../kit/shapes';
import { contactShade } from '../../kit/soft-parts';
import { bank, iceBlock, sandbag, stationsAlong } from '../../kit/hall/ground';
import { BURROW, SLIDES } from './back';
import { DOOR, pointAt, SHOW, TENT } from './form';

/** Left ends of the bags in front of the crates, where nobody lays one. */
const isFree = (at: Vector3): boolean => {
  if (at.z < 1) return !(at.x > DOOR.x - 1.6 && at.z > DOOR.front - DOOR.depth - 0.3);
  if (at.x > DOOR.x - DOOR.width / 2 - 0.45) return false;
  return Math.abs(at.x - SHOW.x) > SHOW.width / 2 + 0.42;
};

/** Where children slide down, they press a groove and push a lip to both sides. */
function worn({ x }: Vector3, u: number): number {
  const along = smoothstep(0.02, 0.3, u) * smoothstep(1, 0.8, u);
  if (along === 0) return 0;
  const press = SLIDES.reduce((sum, { at, depth }) => {
    const aside = Math.abs(x - at);
    return (
      sum +
      depth * (Math.exp(-((aside / 0.42) ** 2)) - 0.4 * Math.exp(-(((aside - 0.86) / 0.28) ** 2)))
    );
  }, 0);
  return along * press;
}

/** Soil heaped against the back, bags along the front, and some of them painted by small hands. */
export function addGround(
  parts: PartBin,
  footing: Footing,
  straps: readonly number[],
  random: () => number,
): void {
  const center = new Vector3(TENT.x, 0, TENT.z);
  // From the right end over the back to the left end, and on to the first crate.
  const outline = (share: number): Vector3 => pointAt(1 + 0.02 - share * 0.86, 0);
  const stations = stationsAlong(outline, 96, center);
  bank(
    parts,
    footing,
    stations,
    (share) => {
      const { at } = stations[Math.round(share * (stations.length - 1))]!;
      const behind = smoothstep(TENT.z - 0.4, TENT.z - 4.6, at.z);
      const ends = smoothstep(0, 0.07, share) * smoothstep(1, 0.9, share);
      // Wind blows in from the right and lays a long slope down behind the other end. The children
      // dig their way out free, and slide down the rest.
      const lee = 0.28 + 0.9 * smoothstep(5.4, -0.5, at.x);
      const dug = 1 - 0.85 * Math.exp(-(((at.x - BURROW.x) / 1.15) ** 2));
      return ends * (0.16 + 0.95 * behind * lee * dug);
    },
    { worn },
  );
  const loop = Array.from({ length: 80 }, (_, i) => pointAt(i / 80, 0).setY(0));
  contactShade(parts, loop, {
    reachMeters: 0.5,
    strength: 0.7,
    detail: 0.8,
    steps: 3,
    liftMeters: 0.01,
  });
  const paints: readonly Color[] = [PALETTE.wool, PALETTE.ink, PALETTE.accent, PALETTE.leaf];
  straps.slice(0, -1).forEach((t, i) => {
    const next = straps[i + 1]!;
    const at = pointAt(t, 0).setY(0);
    if (at.z < -2.2) return;
    if (!isFree(at)) return;
    const ahead = pointAt(t + 0.002, 0);
    const out = new Vector3(ahead.z - at.z, 0, at.x - ahead.x).normalize();
    if (out.dot(at.clone().sub(center)) < 0) out.negate();
    const seed = random() * 10;
    const length = pointAt(next, 0).distanceTo(pointAt(t, 0)) * (0.93 + random() * 0.09);
    const place = at.addScaledVector(out, 0.26);
    if (footing === 'ice') {
      iceBlock(parts, place, out, length, 0.42 + random() * 0.1, seed);
      return;
    }
    const painted = at.z > 0 && random() < 0.55;
    sandbag(parts, footing, {
      at: place,
      out,
      length,
      height: 0.36 + random() * 0.08,
      seed,
      ...(painted && { band: blend(paints[Math.floor(random() * 4)]!, PALETTE.ballast, 0.38) }),
    });
  });
}

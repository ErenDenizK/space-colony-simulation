import { Vector2, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { type PartBin, smoothstep } from '../../kit/shapes';
import { contactShade } from '../../kit/soft-parts';
import { alongLine } from '../../kit/hall/outline';
import { bank, iceBlock, sandbag, stationsAlong } from '../../kit/hall/ground';
import { DOOR, MOUTH, placeOf, pointAt } from './form';

const CENTER = new Vector3(MOUTH.x, 0, -1);

/** The foot of the hall from the mouth on the left around the back to the mouth on the right. */
const FOOT = alongLine(
  Array.from({ length: 401 }, (_, i) => {
    const share = i / 400;
    const { x, z } = share <= 0.5 ? pointAt(share * 2, 0) : pointAt(2 - share * 2, 1);
    return new Vector2(x, z);
  }),
);
const outline = (share: number): Vector3 => {
  const { x, y } = FOOT(share);
  return new Vector3(x, 0, y);
};

/** Soil against the back and the sides, and bags at both cheeks of the gate. */
export function addGround(parts: PartBin, footing: Footing, random: () => number): void {
  const stations = stationsAlong(outline, 81, CENTER);
  bank(
    parts,
    footing,
    stations,
    (share) => {
      const { at } = stations[Math.round(share * (stations.length - 1))]!;
      const ends = smoothstep(0.02, 0.12, share) * smoothstep(0.98, 0.9, share);
      // Nothing is heaped behind the lock, where people pass with parts.
      const lock =
        at.x > 2
          ? smoothstep(DOOR.front - DOOR.depth - 0.2, DOOR.front - DOOR.depth - 1.6, at.z)
          : 1;
      // What stands behind the hall slows the wind, so the soil lies highest around it.
      const lee = 0.4 * Math.exp(-(((at.x - 0.2) / 1.7) ** 2)) * smoothstep(-4, -5.4, at.z);
      return ends * lock * (0.3 + 0.26 * smoothstep(1.5, -4.5, at.z) + lee);
    },
    { mostReachMeters: 1.5 },
  );
  contactShade(
    parts,
    Array.from({ length: 70 }, (_, i) => outline(i / 69)),
    { reachMeters: 0.5, strength: 0.7, detail: 0.6, steps: 3, liftMeters: 0.01 },
  );
  // Two layers of bags hold the frame down where the hall pulls at it.
  for (const [s, way] of [
    [0, -1],
    [1, 1],
  ] as const)
    for (let i = 0; i < 5; i += 1) {
      const row = i < 3 ? 0 : 1;
      const z = MOUTH.z - 0.95 - (row ? i - 2.5 : i) * 0.95;
      if (way > 0 && z < DOOR.front + 0.2) continue;
      const at = pointAt(placeOf(z), s).setY(0);
      at.x += way * (row ? 0.18 : 0.3);
      const out = new Vector3(way, 0, 0);
      const length = 0.98 + random() * 0.1;
      const seed = random() * 9;
      if (footing === 'ice')
        iceBlock(parts, at.setY(0), out, length * 0.95, row ? 0.8 : 0.45, seed);
      else
        sandbag(parts, footing, {
          at,
          out,
          length,
          height: 0.4,
          depth: 0.66,
          rest: row * 0.33,
          seed,
        });
    }
}

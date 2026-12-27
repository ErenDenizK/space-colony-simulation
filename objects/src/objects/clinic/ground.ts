import { Vector3 } from 'three';
import type { Footing } from '../../contract';
import { type PartBin, smoothstep } from '../../kit/shapes';
import { contactShade } from '../../kit/soft-parts';
import { bank, iceBlock, sandbag, type Station, stationsAlong } from '../../kit/hall/ground';
import { DOOR, placeOf, pointAt, WARD } from './form';

const CENTER = new Vector3(WARD.x, 0, 0);

/** The foot of the skin, from the right end along the front to the left end and back again. */
function outline(share: number): Vector3 {
  const u = share * 2;
  return u <= 1 ? pointAt(1 - u, 0) : pointAt(u - 1, 1);
}

/** Bags along the front, and soil heaped against the back and both ends. */
export function addGround(parts: PartBin, footing: Footing, random: () => number): void {
  const ring = stationsAlong(outline, 121, CENTER);
  const back = ring.filter(({ at }) => at.z < 0.9);
  // Start behind the front, so that the row is one piece.
  const start = back.findIndex(({ at }, i) => i > 0 && at.distanceTo(back[i - 1]!.at) > 3);
  const stations: Station[] = start > 0 ? [...back.slice(start), ...back.slice(0, start)] : back;
  bank(
    parts,
    footing,
    stations,
    (share) => {
      const { at } = stations[Math.round(share * (stations.length - 1))]!;
      const ends = smoothstep(0, 0.14, share) * smoothstep(1, 0.86, share);
      // The gallery stands where wind would lay the most, and around the drum people keep the wall
      // free. What is left creeps around both ends.
      const kept =
        smoothstep(-6.4, -5.2, at.x) * smoothstep(9.6, 8.7, at.x) * smoothstep(-1, -3, at.z);
      return ends * (1 - 0.9 * kept) * (0.3 + 0.16 * smoothstep(-6.5, -9, at.x));
    },
    { mostReachMeters: 1.35 },
  );
  contactShade(
    parts,
    ring.slice(0, -1).map(({ at }) => at.clone()),
    { reachMeters: 0.5, strength: 0.7, detail: 0.7, steps: 3, liftMeters: 0.01 },
  );
  // Bags lie end to end from the right end of the house to the crate.
  let x = WARD.x + WARD.straight + 1.5;
  const last = DOOR.x + DOOR.width / 2 + 1.05;
  while (x > last) {
    const length = 0.92 + random() * 0.42;
    const middle = x - length / 2;
    const t = placeOf(middle);
    const at = pointAt(t, 0).setY(0);
    const ahead = pointAt(t + 0.004, 0);
    const out = new Vector3(at.z - ahead.z, 0, ahead.x - at.x).normalize();
    at.addScaledVector(out, 0.24);
    if (footing === 'ice')
      iceBlock(parts, at, out, length * 0.95, 0.4 + random() * 0.08, random() * 9);
    else
      sandbag(parts, footing, {
        at,
        out,
        length,
        height: 0.33 + random() * 0.05,
        seed: random() * 9,
      });
    x -= length * 0.97;
  }
}

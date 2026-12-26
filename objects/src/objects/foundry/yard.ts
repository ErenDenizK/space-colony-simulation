import { Color, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { blend, PALETTE, shade } from '../../kit/palette';
import { type PartBin, smoothstep, softBox } from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import { bank, iceBlock, sandbag, stationsAlong } from '../../kit/hall/ground';
import { Nook } from '../../kit/hall/nook';
import { v } from '../../../../buildings/power-kit/plain';
import { DOOR, pointAt, TAIL, TOWER } from './form';
import { addPlate } from './hearth';

const METAL = new Color(0x8b8d8a);

/** What is finished: plates on the rail, and stacks that wait for the workshop. */
export function addStock(parts: PartBin, stock: number, random: () => number): void {
  for (const x of [10.05, 11.05].slice(0, stock > 0.5 ? 2 : 1))
    addPlate(parts, x, 'fittings', blend(METAL, PALETTE.fitting, x < 10.5 ? 0.45 : 0.2));
  const pallet = (x: number, z: number, turn: number, layers: number, isPlates: boolean): void => {
    const nook = new Nook(parts, 'hard', [x, 0, z], turn);
    for (const dz of [-0.5, 0, 0.5])
      nook.box([1.7, 0.13, 0.14], [0, 0.05, dz], PALETTE.woodDark, 0.004);
    const steel = new Nook(parts, 'fittings', [x, 0.12, z], turn);
    for (let k = 0; k < layers; k += 1) {
      const tone = shade(METAL, 0.8 + 0.3 * random());
      if (isPlates)
        steel.box(
          [1.5, 0.085, 1.16],
          [0.05 * (random() - 0.5), 0.05 + k * 0.1, 0.04 * (random() - 0.5)],
          tone,
          0.012,
        );
      else
        // Bars lie crosswise, so that a hook finds a way in.
        for (let i = 0; i < 5; i += 1) {
          const across = (i - 2) * 0.27;
          steel.box(
            k % 2 ? [0.2, 0.16, 1.24] : [1.4, 0.16, 0.2],
            k % 2 ? [across, 0.09 + k * 0.17, 0] : [0, 0.09 + k * 0.17, across * 0.9],
            shade(tone, 0.94 + 0.12 * random()),
            0.02,
          );
        }
    }
    for (const dx of [-0.42, 0.42])
      new Nook(parts, 'canvas', [x, 0, z], turn).box(
        [0.06, 0.16 + layers * (isPlates ? 0.1 : 0.17), isPlates ? 1.2 : 1.27],
        [dx, 0.07 + (layers * (isPlates ? 0.1 : 0.17)) / 2, 0],
        PALETTE.webbing,
      );
    contactShade(parts, boxLoop(v(x, 0, z), 1.6, 1.15, 0.05, turn), {
      reachMeters: 0.35,
      strength: 0.7,
      detail: 0.25,
      steps: 3,
    });
  };
  pallet(8.95, 4.35, 0.08, 3 + Math.round(3 * stock), false);
  if (stock > 0.3) pallet(10.9, 4.05, -0.12, 3 + Math.round(5 * stock), true);
  if (stock > 0.6) pallet(10.75, 5.75, 0.2, 2, false);
}

/** Soil behind, and bags where the hall pulls at its frame. */
export function addGround(parts: PartBin, footing: Footing, random: () => number): void {
  const back = TOWER.z - TOWER.depth / 2;
  const line = (share: number): Vector3 => {
    const x = -4.9 + share * (TAIL.to + 5.1);
    if (x < TAIL.from + 0.4) return v(x, 0, back - 0.02);
    return pointAt(Math.min(1, (x - TAIL.from) / (TAIL.to - TAIL.from)), 1).setY(0);
  };
  bank(
    parts,
    footing,
    stationsAlong(line, 60, v(2, 0, 2)),
    // Nothing drifts against a wall that is hot. The soil lies behind the hall, highest at its end.
    (share) => smoothstep(0.38, 0.8, share) * smoothstep(1, 0.88, share) * 1.05,
    { mostReachMeters: 1.9 },
  );
  const put = (at: Vector3, out: Vector3, length: number, row: number): void => {
    const seed = random() * 9;
    if (footing === 'ice') iceBlock(parts, at, out, length * 0.95, row ? 0.8 : 0.45, seed);
    else
      sandbag(parts, footing, {
        at,
        out,
        length,
        height: 0.42,
        depth: 0.7,
        rest: row * 0.34,
        seed,
      });
  };
  const front = v(0, 0, 1);
  for (const x of [1.55, 2.6, 3.65, 7.85, 8.85]) {
    const at = pointAt((x - TAIL.from) / (TAIL.to - TAIL.from), 0).setY(0);
    if (Math.abs(x - DOOR.x) > 1.6) put(at.add(v(0, 0, 0.3)), front, 1.04 + random() * 0.08, 0);
  }
  for (const x of [2.05, 3.1]) {
    const at = pointAt((x - TAIL.from) / (TAIL.to - TAIL.from), 0).setY(0);
    put(at.add(v(0, 0, 0.18)), front, 1.04, 1);
  }
  contactShade(
    parts,
    [
      ...Array.from({ length: 20 }, (_, i) => pointAt(i / 19, 0).setY(0)),
      ...Array.from({ length: 20 }, (_, i) => pointAt(1 - i / 19, 1).setY(0)),
    ],
    { reachMeters: 0.5, strength: 0.7, detail: 0.6, steps: 3, liftMeters: 0.01 },
  );
  // A mat of plates in front of the fire, trodden and scorched.
  for (let i = 0; i < 4; i += 1)
    parts.add(
      'hard',
      softBox(
        [1.12, 0.07, 1.9],
        [TOWER.x - 1.75 + i * 1.17, 0.03, 3.45 + 0.05 * Math.sin(i * 4)],
        0.012,
        [0, 0.008 * Math.sin(i * 9), 0],
      ),
      shade(PALETTE.fitting, 1.25 + 0.2 * Math.sin(i * 2)),
    );
}

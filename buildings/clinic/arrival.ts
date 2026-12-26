import { CylinderGeometry, Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { bottle } from '../../objects/src/kit/hard-parts';
import { blend, PALETTE, shade } from '../../objects/src/kit/palette';
import { type PartBin, place } from '../../objects/src/kit/shapes';
import { boxLoop, contactShade } from '../../objects/src/kit/soft-parts';
import { Nook, roundTurned, type Triple } from '../hall-parts/nook';
import { BEACON, DOOR } from './form';

const HOOD_RADIUS = 0.56;

/**
 * The lamp that is never put out. Its hood is as large as a table and ochre, and it hangs where
 * people are carried in. Whoever needs help walks toward it.
 */
export function addBeacon(parts: PartBin): void {
  const { x, y, z } = BEACON;
  const lamp = new Nook(parts, 'hard', [x, y, z]);
  lamp.add(
    roundTurned(
      [
        [HOOD_RADIUS + 0.015, -0.02],
        [HOOD_RADIUS + 0.02, 0.02],
        [HOOD_RADIUS * 0.985, 0.08],
        [HOOD_RADIUS * 0.93, 0.2],
        [HOOD_RADIUS * 0.8, 0.33],
        [HOOD_RADIUS * 0.58, 0.44],
        [HOOD_RADIUS * 0.3, 0.51],
        [0.1, 0.53],
      ],
      [0, 0, 0],
      40,
    ),
    PALETTE.accent,
  );
  const inside = new Nook(parts, 'halo', [x, y, z]);
  inside.lathe(
    [
      [HOOD_RADIUS + 0.012, -0.021],
      [HOOD_RADIUS * 0.96, 0.04],
      [HOOD_RADIUS * 0.88, 0.18],
      [HOOD_RADIUS * 0.7, 0.32],
      [0.1, 0.42],
    ],
    [0, 0, 0],
    PALETTE.linen,
    40,
  );
  lamp.lathe(
    [
      [0.1, 0.52],
      [0.11, 0.56],
      [0.1, 0.7],
      [0.05, 0.74],
    ],
    [0, 0, 0],
    PALETTE.shellDark,
    16,
  );
  lamp.bar([0, 0.72, 0], [0, 1.14, 0], 0.028, PALETTE.steel, 8);
  parts.add(
    'beacon',
    roundTurned(
      Array.from({ length: 10 }, (_, i): [number, number] => {
        const tilt = -Math.PI / 2 + (i / 9) * Math.PI;
        return [Math.max(0.002, Math.cos(tilt) * 0.34), Math.sin(tilt) * 0.34];
      }),
      [x, y + 0.03, z],
      28,
    ),
    PALETTE.linen,
  );
}

/** A stretcher on wheels waits beside the ramp, made up and strapped. */
function addTrolley(parts: PartBin, at: Triple, turn: number): void {
  const hard = new Nook(parts, 'hard', at, turn);
  const soft = new Nook(parts, 'canvas', at, turn);
  const y = 0.72;
  for (const x of [-0.29, 0.29]) {
    hard.bar([x, y, -1.05], [x, y, 1.05], 0.026, PALETTE.steel, 8);
    for (const end of [-1, 1]) {
      hard.bar([x, y, end * 1.02], [x, y, end * 1.24], 0.036, PALETTE.accent, 9);
      hard.bar([x, y - 0.02, end * 0.62], [x, 0.17, -end * 0.55], 0.018, PALETTE.fitting, 7);
      hard.add(
        place(
          new CylinderGeometry(0.13, 0.13, 0.07, 18),
          [x, 0.13, end * 0.6],
          [0, 0, Math.PI / 2],
        ),
        PALETTE.rubber,
      );
      hard.add(
        place(
          new CylinderGeometry(0.06, 0.06, 0.078, 10),
          [x, 0.13, end * 0.6],
          [0, 0, Math.PI / 2],
        ),
        PALETTE.shellInside,
      );
    }
  }
  for (const z of [-0.6, 0.6]) {
    hard.bar([-0.29, y, z], [0.29, y, z], 0.018, PALETTE.fitting, 6);
    hard.bar([-0.29, 0.17, z], [0.29, 0.17, z], 0.018, PALETTE.fitting, 6);
  }
  soft.box([0.58, 0.1, 1.94], [0, y + 0.06, 0], PALETTE.linen, 0.04);
  soft.box([0.5, 0.1, 0.32], [0, y + 0.14, -0.74], PALETTE.canvas, 0.045);
  soft.box(
    [0.6, 0.09, 0.62],
    [0, y + 0.13, 0.52],
    blend(PALETTE.wool, PALETTE.canvas, 0.12),
    0.035,
  );
  for (const z of [-0.3, 0.12])
    soft.box([0.62, 0.115, 0.06], [0, y + 0.062, z], PALETTE.webbing, 0.006);
}

/** What stands ready beside the door: a stretcher, air, and a bench for those who wait. */
export function addArrival(parts: PartBin, footing: Footing): void {
  const { x, front, width } = DOOR;
  addTrolley(parts, [x - width / 2 - 0.62, 0, front + 0.1], 0.06);
  contactShade(parts, boxLoop(new Vector3(x - width / 2 - 0.62, 0, front + 0.1), 0.5, 1.5, 0.1), {
    reachMeters: 0.35,
    strength: 0.55,
    detail: 0.3,
    steps: 3,
  });
  const right = x + width / 2;
  const rack = new Nook(parts, 'hard', [right + 0.36, 0, front - 0.35]);
  for (const [i, dx] of [0, 0.27].entries())
    bottle(parts, {
      at: { position: [right + 0.24 + dx, footing === 'ice' ? 0.09 : 0.03, front - 0.3] },
      radius: 0.105,
      height: 1.12 + 0.05 * i,
      detail: 0.25,
    });
  rack.box([0.62, 0.05, 0.34], [0, footing === 'ice' ? 0.065 : 0.01, 0.05], PALETTE.fitting, 0.01);
  for (const y of [0.5, 0.95])
    rack.box([0.62, 0.05, 0.03], [0, y, 0.17], shade(PALETTE.webbing, 0.95));
}

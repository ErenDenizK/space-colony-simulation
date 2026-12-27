import { type Vector2, Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { PALETTE, shade } from '../../objects/src/kit/palette';
import {
  lerp,
  loftLoops,
  type PartBin,
  roundedRectangle,
  softBox,
} from '../../objects/src/kit/shapes';
import { plainAnchor, plainFoot, plainStay } from '../hall-parts/plain';
import { thinTube, v } from '../power-kit/plain';
import { FLOOR, FRAME, HALF, RAILS, sheetAround, SPAN, STEPS } from './form';

const MIDDLE = FLOOR + FRAME.height / 2 - 0.12;

/** Lamps in the ceilings of both frames, and one in the middle of the way. */
export const LAMPS: readonly Vector3[] = [
  v(0, FLOOR + 2.12, -6.5),
  v(0, FLOOR + 2.12, 6.5),
  v(0, FLOOR + 2.02, 0),
];

/** A frame on each deck, with its steps, its cuff, and the joint that lets the decks move. */
export function addEnd(parts: PartBin, footing: Footing, side: -1 | 1): void {
  const at = (x: number, y: number, z: number): Vector3 => v(x, y, side * z);
  addFrame(parts, at);
  addSteps(parts, at);
  addCuff(parts, at);
  for (const x of [-1, 1]) {
    // Two beams reach out over the railing. They carry the end of the span.
    parts.add(
      'hard',
      softBox([0.16, 0.13, 2.75], at(x * 0.98, FLOOR - 0.13, 6.2).toArray(), 0.02),
      PALETTE.shell,
    );
    for (const z of [6.52, 7.28]) plainFoot(parts, footing, at(x * 0.98, 0, z), FLOOR - 0.18, 0.34);
    parts.add(
      'hard',
      thinTube([at(x * 0.98, 0.12, 7.24), at(x * 0.98, FLOOR - 0.22, 6.56)], 0.03, 6),
      PALETTE.fitting,
    );
    for (const z of [6.6, 9.0]) {
      const eye = plainAnchor(parts, footing, at(x * (z > 8 ? 1.12 : 1.72), 0, z));
      plainStay(parts, at(x * 1.04, z > 8 ? 2.55 : 3.1, z > 8 ? 7.3 : 6.6), eye, 0.018);
    }
    if (side < 0) addPin(parts, at, x);
    else addRoller(parts, at, x);
  }
}

type Place = (x: number, y: number, z: number) => Vector3;

function addFrame(parts: PartBin, at: Place): void {
  const { from, to, width, height, wall, radius } = FRAME;
  const loop = (points: readonly Vector2[], z: number): Vector3[] =>
    points.map(({ x, y }) => at(x, MIDDLE + y, z));
  const outside = (less: number): Vector2[] =>
    roundedRectangle(width - less, height - less, radius - less / 2, 5);
  const inside = roundedRectangle(width - 2 * wall, height - 2 * wall, radius - wall, 5);
  parts.add(
    'hard',
    loftLoops(
      [
        loop(inside, from),
        loop(outside(0.06), from),
        loop(outside(0), from + 0.03),
        loop(outside(0), to - 0.03),
        loop(outside(0.06), to),
        loop(inside, to),
        loop(inside, from),
      ],
      {},
    ),
    (p) =>
      Math.abs(p.x) < width / 2 - wall + 0.01 &&
      p.y < MIDDLE + height / 2 - wall + 0.01 &&
      p.y > FLOOR + 0.06
        ? PALETTE.shellInside
        : PALETTE.shell,
  );
  for (const z of [from + 0.42, to - 0.42])
    parts.add(
      'hard',
      loftLoops([loop(outside(-0.07), z - 0.05), loop(outside(-0.07), z + 0.05)], {
        capStart: false,
      }),
      PALETTE.shellDark,
    );
  // A pad on its roof, strapped down like the ones on the ship.
  const pad = roundedRectangle(width + 0.05, height + 0.05, radius, 5).filter((p) => p.y > 0.5);
  const rows = 13;
  const share = (i: number): number => i / (rows - 1);
  parts.add(
    'canvas',
    sheetAround(
      Array.from({ length: rows }, (_, i) => {
        const swell = 0.03 + 0.09 * Math.abs(Math.sin(share(i) * Math.PI * 3)) ** 0.6;
        return [pad[0]!.clone().setY(0.45), ...pad, pad[pad.length - 1]!.clone().setY(0.45)].map(
          (p) => {
            const out = p.clone().normalize().multiplyScalar(swell);
            return at(p.x + out.x, MIDDLE + p.y + out.y, lerp(from + 0.1, to - 0.1, share(i)));
          },
        );
      }),
    ),
    (_p, _n, index) => {
      const i = Math.floor(index / (pad.length + 2));
      const isStrap = i % 4 === 0;
      return isStrap
        ? PALETTE.webbing
        : shade(PALETTE.canvas, 0.86 + 0.14 * Math.abs(Math.sin(share(i) * Math.PI * 3)));
    },
  );
  // Its lower edges are hemmed, and buckles hold them down.
  for (const x of [-1, 1]) {
    const y = MIDDLE + 0.45;
    const out = (i: number): number =>
      0.045 + 0.085 * Math.abs(Math.sin(share(i) * Math.PI * 3)) ** 0.6;
    parts.add(
      'canvas',
      thinTube(
        Array.from({ length: rows }, (_, i) =>
          at(x * (width / 2 + out(i)), y, lerp(from + 0.1, to - 0.1, share(i))),
        ),
        0.03,
        6,
      ),
      PALETTE.webbing,
    );
    for (const i of [0, 4, 8, 12])
      parts.add(
        'hard',
        softBox(
          [0.05, 0.17, 0.1],
          at(x * (width / 2 + 0.06), y - 0.06, lerp(from + 0.1, to - 0.1, share(i))).toArray(),
          0.01,
        ),
        PALETTE.accent,
      );
  }
  const shine = at(0, FLOOR + 2.2, 6.5);
  parts.add('hard', softBox([0.36, 0.05, 0.9], shine.toArray(), 0.01), PALETTE.fitting);
  parts.add(
    'glow',
    softBox(
      [0.26, 0.025, 0.78],
      shine
        .clone()
        .setY(shine.y - 0.035)
        .toArray(),
      0,
    ),
    PALETTE.linen,
  );
  // Boards on the floor of the frame.
  for (let i = 0; i < 6; i += 1)
    parts.add(
      'canvas',
      softBox([1.58, 0.05, 0.235], at(0, FLOOR - 0.0, 5.92 + i * 0.255).toArray(), 0),
      shade(PALETTE.wood, 0.84 + 0.1 * ((i * 7) % 3)),
    );
  for (const x of [-1, 1])
    for (const h of RAILS)
      parts.add(
        'canvas',
        thinTube(
          [at(x * 0.76, FLOOR + h, from - 0.3), at(x * 0.76, FLOOR + h, to)],
          h > 0.8 ? 0.032 : 0.026,
          8,
        ),
        PALETTE.accent,
      );
}

function addSteps(parts: PartBin, at: Place): void {
  const run = (HALF - FRAME.to - 0.08) / (STEPS - 1);
  const rise = FLOOR / STEPS;
  for (let i = 1; i < STEPS; i += 1) {
    const [y, z] = [FLOOR - i * rise, FRAME.to + (i - 0.5) * run];
    parts.add(
      'canvas',
      softBox([1.36, 0.05, run - 0.03], at(0, y - 0.025, z).toArray(), 0),
      shade(PALETTE.wood, 0.9 + 0.08 * (i % 2)),
    );
    // A pale edge shows where each step ends.
    parts.add(
      'canvas',
      softBox([1.36, 0.02, 0.05], at(0, y + 0.004, z + run / 2 - 0.045).toArray(), 0),
      PALETTE.linen,
    );
  }
  const [top, bottom] = [FRAME.to, HALF - 0.1];
  for (const x of [-0.74, 0.74]) {
    const cheek = [
      [top, FLOOR + 0.02],
      [bottom, 0.12],
      [bottom, 0.0],
      [bottom - 0.32, 0.0],
      [top, FLOOR - 0.3],
    ] as const;
    parts.add(
      'hard',
      loftLoops(
        [x - 0.03, x + 0.03].map((s) => cheek.map(([z, y]) => at(s, y, z))),
        { capStart: true, capEnd: true },
      ),
      PALETTE.shell,
    );
    const slope = (z: number): number => FLOOR * (1 - (z - top) / (bottom - top));
    for (const h of RAILS)
      parts.add(
        'canvas',
        thinTube(
          [
            at(x, FLOOR + h, top),
            at(x, FLOOR + h - 0.02, top + 0.12),
            at(x, slope(bottom - 0.2) + h, bottom - 0.2),
            at(x, slope(bottom - 0.2) + h - 0.06, bottom - 0.04),
          ],
          h > 0.8 ? 0.032 : 0.026,
          8,
        ),
        PALETTE.accent,
      );
    for (const z of [top + 0.72, bottom - 0.2])
      parts.add(
        'hard',
        thinTube([at(x, slope(z), z), at(x, slope(z) + RAILS[1], z)], 0.028, 7),
        PALETTE.shellDark,
      );
  }
}

/** Folds of rubber cloth between frame and span, so that no gap opens under a small foot. */
function addCuff(parts: PartBin, at: Place): void {
  const [from, to] = [SPAN.half - 0.06, FRAME.from + 0.04];
  const folds = 4;
  const rings = folds * 2 + 1;
  parts.add(
    'canvas',
    sheetAround(
      Array.from({ length: rings }, (_, i) => {
        const wide = i % 2 ? 0.17 : 0.02;
        const outline = roundedRectangle(SPAN.width + wide, SPAN.height + 0.12 + wide, 0.5, 5);
        return outline.map(({ x, y }) =>
          at(x, FLOOR + SPAN.height / 2 - 0.02 + y, lerp(from, to, i / (rings - 1))),
        );
      }),
      { closed: true },
    ),
    (_p, _n, index) => shade(PALETTE.ballast, Math.floor(index / 24) % 2 ? 0.92 : 0.5),
  );
  // A plate over the joint: it is fixed to the frame and slides on the span.
  parts.add(
    'fittings',
    softBox([1.5, 0.025, 0.62], at(0, FLOOR + 0.035, 5.6).toArray(), 0),
    PALETTE.steel,
  );
}

/** One end turns on two pins as thick as an arm. */
function addPin(parts: PartBin, at: Place, x: number): void {
  const [y, z] = [FLOOR - 0.13, 5.2];
  for (const dx of [-0.13, 0.13])
    parts.add(
      'hard',
      softBox([0.06, 0.42, 0.46], at(x * 0.98 + dx, y - 0.06, z).toArray(), 0.02),
      PALETTE.shellDark,
    );
  parts.add(
    'fittings',
    thinTube([at(x * 0.7, y - 0.08, z), at(x * 1.24, y - 0.08, z)], 0.085, 12),
    PALETTE.steel,
  );
  parts.add(
    'hard',
    softBox([0.05, 0.26, 0.26], at(x * 1.2, y - 0.08, z).toArray(), 0.02),
    PALETTE.accent,
  );
}

/** The other end rolls half a meter each way, between two stops. */
function addRoller(parts: PartBin, at: Place, x: number): void {
  const y = FLOOR - 0.13;
  // The track lies on the beam of the frame, and the span rides on it.
  parts.add(
    'hard',
    softBox([0.3, 0.05, 1.15], at(x * 1.0, y - 0.09, 5.2).toArray(), 0.01),
    PALETTE.shellDark,
  );
  for (const z of [4.66, 5.74])
    parts.add(
      'hard',
      softBox([0.3, 0.26, 0.07], at(x * 1.0, y, z).toArray(), 0.015),
      PALETTE.accent,
    );
  for (const z of [5.02, 5.3])
    parts.add(
      'fittings',
      thinTube([at(x * 0.86, y + 0.03, z), at(x * 1.16, y + 0.03, z)], 0.095, 12),
      PALETTE.steel,
    );
  parts.add(
    'hard',
    softBox([0.05, 0.12, 0.5], at(x * 1.17, y + 0.04, 5.16).toArray(), 0.015),
    PALETTE.shell,
  );
  // A slack strap on each side catches the span if everything else fails.
  const slack = Array.from({ length: 9 }, (_, i) => {
    const u = i / 8;
    return at(
      x * 1.13,
      lerp(FLOOR + 0.7, FLOOR + 0.8, u) - 0.5 * Math.sin(Math.PI * u),
      lerp(4.02, 5.95, u),
    );
  });
  parts.add('canvas', thinTube(slack, 0.035, 6), PALETTE.webbing);
  for (const end of [slack[0]!, slack[8]!])
    parts.add(
      'hard',
      softBox(
        [0.24, 0.13, 0.13],
        end
          .clone()
          .setX(end.x - x * 0.07)
          .toArray(),
        0.02,
      ),
      PALETTE.accent,
    );
}

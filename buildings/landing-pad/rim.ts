import type { Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { PALETTE, shade } from '../../objects/src/kit/palette';
import { gridSurface, lerp, type PartBin, softBox } from '../../objects/src/kit/shapes';
import { bank, stationsAlong } from '../hall-parts/ground';
import { Nook } from '../hall-parts/nook';
import { plainBag, thinTube, v } from '../power-kit/plain';
import { polar } from './mats';

const TURN = Math.PI * 2;
const WALL = 14.75;
/** Half of the gap toward the town, in turns. */
const GAP = 0.031;
/** Two more gaps let the blast out, away from the town. The wall is a broken ring. */
const ARCS = [
  [GAP, 0.335],
  [0.375, 0.69],
  [0.73, 1 - GAP],
] as const;

/** Eight lamps, none of them in a gap. */
export const LAMP_ANGLES = Array.from({ length: 8 }, (_, i) => ((i + 0.5) / 8) * TURN);
const LAMP_RADIUS = 13.72;
export const lampAt = (angle: number): Vector3 => polar(LAMP_RADIUS - 0.24, angle, 0.24);

/** A low wall of bags. It keeps blown grit away from people and windows. */
export function addWall(parts: PartBin, footing: Footing, random: () => number): void {
  for (const [from, to] of ARCS) {
    const count = Math.round(((to - from) * TURN * WALL) / 1.3);
    for (let i = 0; i < count; i += 1) {
      const middle = lerp(from, to, (i + 0.5) / count) * TURN;
      const half = 0.655 / WALL;
      const radius = WALL + 0.09 * (random() - 0.5);
      plainBag(parts, footing, {
        from: polar(radius + 0.05 * (random() - 0.5), middle - half),
        to: polar(radius + 0.05 * (random() - 0.5), middle + half),
        depth: 0.74,
        height: 0.325 + 0.02 * random(),
        seed: random() * 9,
        detail: [7, 8],
        soil: false,
      });
    }
    // Wind and blast have pushed soil against its outer side.
    bank(
      parts,
      footing,
      stationsAlong(
        (share) => polar(WALL + 0.22, lerp(from, to, share) * TURN),
        Math.round((to - from) * 88),
        v(0, 0, 0),
      ),
      (share) =>
        (0.12 + 0.07 * Math.sin(share * 17 + from * 9)) * Math.min(1, 9 * share, 9 - 9 * share),
      { mostReachMeters: 0.85, insetMeters: 0.2 },
    );
  }
}

/** Lamps at the rim, the cable between them, and the straps that hold the mats down. */
export function addLamps(parts: PartBin): void {
  for (const angle of LAMP_ANGLES) {
    const at = polar(LAMP_RADIUS, angle);
    const lamp = new Nook(parts, 'hard', at.toArray(), angle + Math.PI);
    lamp.box([0.62, 0.07, 0.5], [0, 0.03, 0], PALETTE.fitting, 0.01);
    lamp.box([0.5, 0.2, 0.3], [0, 0.16, -0.05], PALETTE.shell, 0.04);
    // Its roof reaches forward, so that a pilot sees the ground and not the lamp.
    lamp.box([0.6, 0.045, 0.52], [0, 0.29, 0.02], PALETTE.accent, 0.012);
    lamp.nook([0, 0, 0], 0, 'glow').box([0.42, 0.12, 0.02], [0, 0.17, 0.11], PALETTE.linen);
  }
  const count = 97;
  parts.add(
    'hard',
    thinTube(
      Array.from({ length: count }, (_, i) =>
        polar(
          LAMP_RADIUS + 0.16 + 0.05 * Math.sin(i * 1.7),
          lerp(0.02, 0.98, i / (count - 1)) * TURN,
          0.03,
        ),
      ),
      0.035,
      4,
    ),
    PALETTE.rubber,
  );
  for (let i = 0; i < 24; i += 1) {
    const angle = ((i + 0.5) / 24) * TURN + 0.02 * Math.sin(i * 5);
    const aside = polar(0.05, angle + Math.PI / 2);
    const way = [polar(12.55, angle, 0.19), polar(12.93, angle, 0.14), polar(13.32, angle, 0.045)];
    parts.add(
      'canvas',
      gridSurface([way.map((p) => p.clone().add(aside)), way.map((p) => p.clone().sub(aside))]),
      PALETTE.webbing,
    );
    parts.add(
      'fittings',
      softBox([0.2, 0.07, 0.12], polar(13.32, angle, 0.03).toArray(), 0, [0, angle, 0]),
      PALETTE.steel,
    );
  }
}

/** Boards from the last mat out to the track, and a spare mat that waits beside them. */
export function addTrack(parts: PartBin): void {
  const boards = 13;
  for (let i = 0; i < boards; i += 1)
    parts.add(
      'canvas',
      softBox(
        [2.5 + 0.08 * Math.sin(i * 5), 0.07, 0.2],
        [0.03 * Math.sin(i * 3), 0.075, 13.05 + i * 0.236],
        0,
        [0, 0.012 * Math.sin(i * 7), 0],
      ),
      shade(PALETTE.wood, 0.78 + 0.1 * ((i * 5) % 3)),
    );
  for (const x of [-0.95, 0.95])
    parts.add('hard', softBox([0.14, 0.06, 2.95], [x, 0.02, 14.45], 0), PALETTE.fitting);
  const spare = new Nook(parts, 'canvas', [3.05, 0.165, 13.75], 0.3);
  const spiral = Array.from({ length: 27 }, (_, i) => {
    const a = (i / 26) * TURN * 2.4;
    const r = 0.055 + 0.105 * (i / 26);
    return v(0, Math.sin(a) * r, Math.cos(a) * r);
  });
  for (const x of [-1.05, 1.05])
    spare.add(
      thinTube(
        spiral.map((p) => p.clone().setX(x)),
        0.022,
        4,
      ),
      shade(PALETTE.canvas, 0.8),
    );
  spare.bar([-1.08, 0, 0], [1.08, 0, 0], 0.158, PALETTE.canvas, 14);
  for (const x of [-0.6, 0.6])
    spare.bar([x - 0.04, 0, 0], [x + 0.04, 0, 0], 0.166, PALETTE.webbing, 14);
}

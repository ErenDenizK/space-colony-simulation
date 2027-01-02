import { CatmullRomCurve3, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { blend, PALETTE, shade } from '../../kit/palette';
import { lerp, type PartBin, rod, softBox, turned } from '../../kit/shapes';
import { circleLoop, contactShade, type Spot } from '../../kit/soft-parts';
import { sandbag } from '../../kit/hall/ground';
import { plainAnchor } from '../../kit/hall/plain';
import { Skin, tape, type Taut } from '../../kit/hall/skin';
import { v } from '../../../../buildings/power-kit/plain';
import { sheet } from '../../kit/yard';
import { openTurned } from '../house/plain';
import { BALLS } from './form';
import { depthOf, pile } from './sunk';

const LOBES = 12;

/** Section of a ball from its lower ring to its cap. A slack one sits lower and bulges at its foot. */
function sectionOf(fill: number): CatmullRomCurve3 {
  const { radius, low } = BALLS;
  const slack = 1 - fill;
  const points = [-62, -45, -28, -10, 8, 26, 44, 61, 76, 84].map((degrees) => {
    const angle = (degrees * Math.PI) / 180;
    const up = Math.sin(angle);
    const foot = 0.13 * slack * Math.exp(-(((degrees + 22) / 26) ** 2));
    const wide = radius * Math.cos(angle) * (1 + foot);
    // Without pressure, the top sinks in and only the cap stands out.
    const tall = radius * (1 + up) * (1 - 0.42 * slack * Math.max(0, up + 0.35) ** 0.7);
    return v(wide, low + tall - 0.24, 0);
  });
  const curve = new CatmullRomCurve3(points, false, 'centripetal');
  curve.arcLengthDivisions = 200;
  return curve;
}

/**
 * Where the filled bottles and the last ball meet: a collar in the cloth, low in the middle of the
 * lobe that looks toward the tall vessel. It moves with the cloth when the ball sinks.
 */
export function collarOf(fill: number): { point: Vector3; out: Vector3 } {
  const turn = (0.13 * 2) / LOBES;
  const angle = (turn - 0.5 / LOBES) * Math.PI * 2;
  const out = v(Math.sin(angle), 0, Math.cos(angle));
  const at = sectionOf(fill).getPointAt(0.24);
  const point = v(BALLS.xs[2], at.y, BALLS.z).addScaledVector(out, at.x + 0.1);
  return { point, out: out.add(v(0, -0.35, 0)).normalize() };
}

/** A ball that came folded: twelve lobes between straps, tied down over its shoulders. */
export function addBall(
  parts: PartBin,
  footing: Footing,
  index: number,
  fill: number,
  random: () => number,
): void {
  const center = v(BALLS.xs[index]!, 0, BALLS.z);
  const section = sectionOf(fill);
  const turn = 0.13 * index;
  const taut: Taut = (t, s) => {
    const share = Math.min(1, Math.max(0, s));
    const { x: r, y } = section.getPointAt(share);
    const { x: dr, y: dy } = section.getTangentAt(share);
    const angle = (t + turn / LOBES) * Math.PI * 2;
    const out = v(Math.sin(angle), 0, Math.cos(angle));
    return {
      point: center.clone().addScaledVector(out, r).setY(y),
      normal: out
        .clone()
        .multiplyScalar(dy)
        .add(v(0, -dr, 0))
        .normalize(),
    };
  };
  const straps = Array.from({ length: LOBES + 1 }, (_, i) => i / LOBES);
  const skin = new Skin({
    taut,
    straps,
    seams: [0, 0.36, 1],
    swellMeters: 0.2 + 0.07 * (1 - fill),
    seamDepth: 0.4,
    detail: 1.05,
  });
  skin.addTo(parts);
  for (const t of straps.slice(0, -1))
    tape(parts, skin.strapPath(t, 0, 0.985, 24), { width: 0.08 });
  tape(
    parts,
    Array.from({ length: LOBES * 6 + 1 }, (_, i) => skin.at(i / (LOBES * 6), 0.36, 0.004)),
    { width: 0.1, color: shade(PALETTE.webbing, 0.94) },
  );

  if (index === 1) addMending(parts, skin, LOBES);
  // Cap and lower ring, where all straps end.
  const top = section.getPointAt(1);
  parts.add(
    'hard',
    turned(
      [
        [top.x + 0.13, top.y - 0.05],
        [top.x + 0.15, top.y + 0.02],
        [top.x + 0.12, top.y + 0.07],
        [0.13, top.y + 0.1],
        [0.13, top.y + 0.26],
        [0.09, top.y + 0.29],
      ],
      center.toArray(),
      22,
    ),
    PALETTE.shellDark,
  );
  parts.add(
    'hard',
    rod(
      center.clone().add(v(-0.17, top.y + 0.31, 0)),
      center.clone().add(v(0.17, top.y + 0.31, 0)),
      0.028,
      8,
    ),
    PALETTE.accent,
  );
  addCradle(parts, footing, center, section, index, random);

  // Straps over the shoulders. Neighbors leave each other room, so only the outer sides have one.
  const ways = [0.62, -0.62, Math.PI - 0.62, Math.PI + 0.62];
  if (index === 0) ways.push(-Math.PI / 2);
  if (index === 2) ways.push(Math.PI / 2);
  for (const angle of ways) addTie(parts, footing, taut, center, angle, turn);
}

/**
 * One lobe burst once, on the side that nobody sees from the door. The new piece runs from strap to
 * strap, as the lobe was cut. Its hem stands up all around, and its thread pulls the cloth into folds.
 */
function addMending(parts: PartBin, skin: Skin, lobes: number): void {
  const lobe = Math.floor(lobes / 2) - 1;
  const across = [0.05, 0.075, 0.13, 0.26, 0.38, 0.5, 0.62, 0.74, 0.87, 0.925, 0.95];
  const down = [0, 0.035, 0.09, 0.3, 0.5, 0.7, 0.91, 0.965, 1];
  const isHem = (row: number, column: number): boolean =>
    Math.min(row, down.length - 1 - row, column, across.length - 1 - column) < 2;
  const isEdge = (row: number, column: number): boolean =>
    Math.min(row, down.length - 1 - row, column, across.length - 1 - column) < 1;
  const rows = down.map((d, row) =>
    across.map((f, column) => {
      // Both ends are round, so that no corner lifts.
      const bow = 0.05 * (1 - 4 * f * (1 - f));
      const s = lerp(0.41 + bow, 0.73 - bow, d);
      const fold = isHem(row, column) ? 0 : 0.014 * (column % 2 ? 1 : -1) * Math.abs(d - 0.5) * 2;
      const lift = isEdge(row, column) ? 0.002 : isHem(row, column) ? 0.045 : 0.03 + fold;
      return skin.at((lobe + f) / lobes, s, lift).point;
    }),
  );
  const cloth = blend(PALETTE.canvas, PALETTE.ballast, 0.45);
  parts.add('canvas', sheet(rows, v(0, 0, -1)), (_point, _normal, index) =>
    isHem(Math.floor(index / across.length), index % across.length)
      ? shade(PALETTE.ballast, 0.84)
      : cloth,
  );
}

/** A ring on six legs. Below it there is room for the pipe, and frost stays away from the cloth. */
function addCradle(
  parts: PartBin,
  footing: Footing,
  center: Vector3,
  section: CatmullRomCurve3,
  index: number,
  random: () => number,
): void {
  const ring = (radius: number, y: number, thick: number): void => {
    parts.add(
      'hard',
      turned(
        [
          [radius - thick, y - thick],
          [radius + thick, y - thick],
          [radius + thick, y + thick],
          [radius - thick, y + thick],
          [radius - thick, y - thick],
        ],
        center.toArray(),
        30,
      ),
      PALETTE.shell,
    );
  };
  const held = section.getPointAt(0.13);
  const low = section.getPointAt(0);
  ring(held.x + 0.05, held.y - 0.05, 0.075);
  ring(low.x, low.y - 0.02, 0.09);
  ring(1.62, 0.09, 0.06);
  // All legs stand on one drum, which goes down as far as the ground may dip.
  if (footing !== 'deck')
    parts.add(
      'hard',
      openTurned(
        [
          [1.6, -depthOf(footing)],
          [1.6, 0.06],
        ],
        center,
        12,
      ),
      PALETTE.fitting,
    );
  const legs = 6;
  for (let i = 0; i < legs; i += 1) {
    const at = (k: number, radius: number, y: number): Vector3 => {
      const angle = ((k + 0.5) / legs) * Math.PI * 2 + index * 0.3;
      return center.clone().add(v(Math.sin(angle) * radius, y, Math.cos(angle) * radius));
    };
    const leg = (
      from: Vector3,
      to: Vector3,
      radius: number,
      color = PALETTE.shell,
      sides = 7,
    ): void => {
      parts.add('hard', rod(from, to, radius, sides), color);
    };
    leg(at(i, 1.62, 0.05), at(i, held.x + 0.05, held.y - 0.05), 0.065);
    leg(
      at(i, held.x + 0.04, held.y - 0.08),
      at(i, low.x, low.y - 0.02),
      0.04,
      PALETTE.shellDark,
      6,
    );
    leg(at(i, 1.6, 0.2), at(i + 1, held.x + 0.05, held.y - 0.16), 0.02, PALETTE.fitting, 4);
    // Bags on the lower ring, because wind takes a ball before anything else.
    if ((i + index) % 3 === 2) continue;
    const middle = at(i + 0.5, 1.66, 0);
    sandbag(parts, footing, {
      at: middle,
      out: middle.clone().sub(center).normalize(),
      length: 1.06 + 0.1 * random(),
      height: 0.4,
      depth: 0.62,
      seed: random() * 9,
    });
  }
  contactShade(parts, circleLoop(center.clone(), 1.6, 30), {
    reachMeters: 0.7,
    strength: 0.6,
    detail: 0.4,
    steps: 3,
  });
}

/** One strap from the cap over the ball and straight down to an anchor. */
function addTie(
  parts: PartBin,
  footing: Footing,
  taut: Taut,
  center: Vector3,
  angle: number,
  turn: number,
): void {
  const out = v(Math.sin(angle), 0, Math.cos(angle));
  const t = (((angle / (Math.PI * 2) - turn / LOBES) % 1) + 1) % 1;
  const lift = 0.19;
  const eye = plainAnchor(parts, footing, center.clone().addScaledVector(out, 2.72));
  pile(parts, footing, [eye.x, eye.z], 0.12);
  // It leaves the ball where it first sees its anchor.
  let leave = 0.4;
  for (let s = 0.75; s > 0.3; s -= 0.01) {
    const { point, normal } = taut(t, s);
    if (eye.clone().sub(point.clone().addScaledVector(normal, lift)).dot(normal) >= 0) {
      leave = s;
      break;
    }
  }
  const path: Spot[] = Array.from({ length: 14 }, (_, i) => {
    const { point, normal } = taut(t, 0.985 + ((leave - 0.985) * i) / 13);
    // Close to the cap the lobes are flat, so the strap lies lower there.
    const rise = lift * (0.08 + 0.92 * Math.min(1, i / 7) ** 1.3);
    return { point: point.addScaledVector(normal, rise), normal };
  });
  const last = path[path.length - 1]!;
  path.push({ point: eye.clone().add(v(0, 0.04, 0)), normal: last.normal });
  tape(parts, path, { width: 0.085, color: shade(PALETTE.webbing, 0.86) });
  const grip = last.point.clone().lerp(eye, 0.45);
  const facing = last.normal;
  const yaw = Math.atan2(facing.x, facing.z);
  parts.add(
    'fittings',
    softBox([0.14, 0.17, 0.045], grip.clone().addScaledVector(facing, 0.015).toArray(), 0.004, [
      0,
      yaw,
      0,
    ]),
    PALETTE.steel,
  );
  parts.add(
    'hard',
    softBox([0.1, 0.1, 0.05], grip.addScaledVector(facing, 0.05).toArray(), 0.012, [0, yaw, 0]),
    PALETTE.accent,
  );
}

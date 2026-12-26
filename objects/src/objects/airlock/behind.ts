import { BufferGeometry, Float32BufferAttribute, Matrix4, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { lerp, rod, rope, smoothstep, softBox, turned } from '../../kit/shapes';
import type { GroundAt } from '../../kit/soft-parts';
import { slabs, sleepers } from '../../kit/worn';
import { pressed } from '../../kit/yard';
import type { Airlock } from './traits';

type Parts = Airlock['parts'];

const TANK = { x: -0.15, z: -4.5, radius: 0.66, half: 1.2 } as const;
const PUMP = { x: -0.15, z: -3.2 } as const;
const HATCH = { x: -1.95, mouth: -6.0, radius: 0.6 } as const;
/** The middle of the steps, from the plain to the tank. */
const STEPS = [
  [1.12, -7.05],
  [1.02, -6.3],
  [0.86, -5.75],
  [0.72, -5.25],
] as const;
/** Hoops of the ship's hull hold the room below, closer together toward its end. */
const RIBS = [-2.62, -3.5, -4.3, -5.0, -5.6] as const;

/**
 * What the buried room and the people do to the smooth heap: between the hoops of the room the soil
 * has settled, a way is trodden into the back, and before the second hatch it was cleared away.
 */
export function workedSlope(x: number, z: number, height: number): number {
  if (z > -1.9) return height;
  const near = Math.min(...RIBS.map((rib) => Math.abs(z - rib)));
  const last = RIBS[RIBS.length - 1]!;
  const isOver = smoothstep(-1.9, -2.5, z) * smoothstep(last - 0.5, last, z);
  const settled =
    0.13 * isOver * smoothstep(0.12, 0.8, height) * (1 - Math.exp(-((near / 0.2) ** 2)));
  const t = smoothstep(-4.9, -7.1, z);
  const aside = Math.abs(x - lerp(STEPS[3][0], STEPS[0][0], t));
  const trodden = 0.09 * (1 - smoothstep(0.34, 0.62, aside)) * smoothstep(-4.8, -5.3, z);
  const { mouth, radius } = HATCH;
  const cleared =
    (1 - smoothstep(radius + 0.24, radius + 0.42, Math.abs(x - HATCH.x))) *
    smoothstep(mouth + 0.18, mouth - 0.02, z);
  return Math.max(0, height - settled - trodden) * (1 - cleared);
}

/**
 * The back of the hill. A lock that let its air go would cost the colony ten cubic meters each time
 * somebody goes out. So a pump draws the chamber empty into this tank first, and the tank fills the
 * chamber again. It needs neither a sun nor any air outside. A round hatch is the second way out,
 * for the day on which the first one does not open.
 */
export function addBackOfHill(airlock: Airlock, heightAt: GroundAt): void {
  const { parts } = airlock;
  const middle = new Vector3(TANK.x, heightAt(TANK.x, TANK.z) + 0.22, TANK.z);
  addTank(parts, middle);
  addPump(parts, heightAt, middle);
  addSecondWayOut(airlock);
  sleepers(parts, heightAt, STEPS, { count: 6, width: 0.8 });
  slabs(parts, [[HATCH.x + 0.02, HATCH.mouth - 0.62]], { size: [1.15, 0.8], top: 0.035 });
}

/** Both ends are dished. The rings stand close where it bends, so that no facet shows. */
function tankShell(middle: Vector3): BufferGeometry {
  const { radius, half } = TANK;
  const [dish, sides] = [0.36, 32];
  const rings = [0, 0.14, 0.28, 0.42, 0.56, 0.7, 0.85, 1].map((t) => {
    const angle = t * (Math.PI / 2);
    return [
      Math.max(0.01, radius * Math.sin(angle)),
      half + dish * Math.cos(angle) - 0.02,
    ] as const;
  });
  const outline = [...rings.map(([r, x]) => [r, -x] as const), ...[...rings].reverse()];
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  outline.forEach(([r, x], row) => {
    const slope =
      Math.abs(x) <= half - 0.01 ? 0 : (Math.sign(x) * (Math.abs(x) + 0.02 - half)) / dish ** 2;
    for (let i = 0; i < sides; i += 1) {
      const angle = (i / sides) * Math.PI * 2;
      const n = new Vector3(
        slope,
        (Math.cos(angle) * r) / radius ** 2,
        (Math.sin(angle) * r) / radius ** 2,
      ).normalize();
      position.push(middle.x + x, middle.y + Math.cos(angle) * r, middle.z + Math.sin(angle) * r);
      normal.push(n.x, n.y, n.z);
      const [a, b] = [row * sides + i, row * sides + ((i + 1) % sides)];
      if (row + 1 < outline.length) index.push(a, b, a + sides, b, b + sides, a + sides);
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  geometry.setIndex(index);
  return geometry;
}

/** Ten cubic meters fit in here at four bar. It lies across the slope, so that it cannot roll. */
function addTank(parts: Parts, middle: Vector3): void {
  const { radius: r, half } = TANK;
  const paint = blend(PALETTE.canvas, PALETTE.shellInside, 0.45);
  const along = new Matrix4().makeRotationZ(-Math.PI / 2).setPosition(middle);
  const put = (outline: [number, number][], color = paint, sides = 28): void => {
    parts.add('hard', turned(outline, [0, 0, 0], sides).applyMatrix4(along), color);
  };
  parts.add('hard', tankShell(middle), paint);
  // A seam before each dished end, and the bands that hold the tank down over its saddles.
  for (const [at, wide, thick, color] of [
    [-half, 0.03, 0.018, shade(paint, 0.82)],
    [half, 0.03, 0.018, shade(paint, 0.82)],
    [-0.72, 0.06, 0.035, PALETTE.shellDark],
    [0.66, 0.06, 0.035, PALETTE.shellDark],
  ] as const)
    put(
      [
        [r - 0.01, at - wide],
        [r + thick, at - wide * 0.7],
        [r + thick, at + wide * 0.7],
        [r - 0.01, at + wide],
      ],
      color,
    );
  for (const x of [-0.72, 0.66])
    parts.add(
      'hard',
      softBox([0.2, 1.1, 1.06], [middle.x + x, middle.y - 0.78, middle.z], 0.03),
      PALETTE.shell,
    );
  // Whoever comes up the steps reads here whether the last one out left any air behind.
  const dial = new Matrix4()
    .makeRotationX(-Math.PI / 2)
    .setPosition(middle.x + 0.98, middle.y + 0.1, middle.z - r);
  for (const [outline, color] of [
    [
      [
        [0.14, -0.06],
        [0.14, 0.07],
        [0.115, 0.08],
        [0.11, 0.05],
      ],
      PALETTE.shellDark,
    ],
    [
      [
        [0.112, 0.05],
        [0.01, 0.052],
      ],
      PALETTE.linen,
    ],
  ] as [[number, number][], typeof paint][])
    parts.add('hard', turned(outline, [0, 0, 0], 18).applyMatrix4(dial), color);
  const [from, to] = [new Vector3(-0.03, 0.062, 0.03), new Vector3(0.06, 0.062, -0.06)];
  parts.add('hard', rod(from.applyMatrix4(dial), to.applyMatrix4(dial), 0.008, 4), PALETTE.wool);
}

/** A pipe that was bent and not welded: each corner of the line becomes a quarter circle. */
function bent(corners: readonly Vector3[], radius = 0.3): Vector3[] {
  return corners.flatMap((corner, i) => {
    const [before, after] = [corners[i - 1], corners[i + 1]];
    if (!before || !after) return [corner];
    const back = before.clone().sub(corner).normalize();
    const on = after.clone().sub(corner).normalize();
    return [0, 0.25, 0.5, 0.75, 1].map((t) =>
      corner
        .clone()
        .addScaledVector(back, radius * (1 - Math.sin((t * Math.PI) / 2)))
        .addScaledVector(on, radius * (1 - Math.cos((t * Math.PI) / 2))),
    );
  });
}

/** Pressing makes air hot, so the pump wears fins. Its pipe is the one line that leaves the hill. */
function addPump(parts: Parts, heightAt: GroundAt, tank: Vector3): void {
  const { x, z } = PUMP;
  const ground = heightAt(x, z);
  const at: [number, number, number] = [x, ground, z];
  const fins = [0.12, 0.2, 0.28, 0.36].flatMap((y): [number, number][] => [
    [0.25, y - 0.025],
    [0.34, y - 0.016],
    [0.34, y + 0.016],
    [0.25, y + 0.025],
  ]);
  parts.add(
    'hard',
    turned(
      [[0.42, -0.2], [0.42, 0.04], [0.38, 0.07], [0.25, 0.07], ...fins, [0.25, 0.42], [0.13, 0.5]],
      at,
      20,
    ),
    (p) => (p.y > ground + 0.075 ? PALETTE.shellDark : PALETTE.shellInside),
  );
  const top = tank.y + TANK.radius;
  const end = new Vector3(tank.x + 0.02, top - 0.04, tank.z);
  const high = Math.max(top + 0.34, ground + 0.8);
  parts.add(
    'hard',
    rope(
      bent([
        new Vector3(x, ground + 0.4, z),
        new Vector3(x, high, z),
        new Vector3(end.x, high, tank.z),
        end,
      ]),
      0.115,
      12,
    ),
    shade(PALETTE.shell, 1.1),
  );
  parts.add(
    'hard',
    turned(
      [
        [0.21, -0.06],
        [0.21, 0.05],
        [0.17, 0.08],
        [0.11, 0.08],
      ],
      [end.x, top, end.z],
      16,
    ),
    PALETTE.shellDark,
  );
}

/** A ring of a ship's tunnel under the slope, with a round lid that opens from both sides. */
function addSecondWayOut({ parts }: Airlock): void {
  const { x, mouth, radius } = HATCH;
  const y = radius + 0.03;
  const out = new Matrix4().makeRotationX(-Math.PI / 2).setPosition(x, y, mouth);
  const put = (outline: [number, number][], paint = PALETTE.shell, sides = 28): void => {
    parts.add('hard', turned(outline, [0, 0, 0], sides).applyMatrix4(out), paint);
  };
  // Hoops stand closer toward the mouth, where the soil lets go of the sheet.
  put(
    [
      [radius, -1.75],
      [radius, 0],
    ],
    shade(PALETTE.shell, 1.05),
  );
  for (const at of [-0.95, -0.48, -0.2])
    put(
      [
        [radius, at - 0.045],
        [radius + 0.045, at - 0.03],
        [radius + 0.045, at + 0.03],
        [radius, at + 0.045],
      ],
      PALETTE.shellDark,
    );
  put(
    [
      [radius - 0.02, -0.06],
      [radius + 0.1, -0.05],
      [radius + 0.1, 0.05],
      [radius + 0.05, 0.085],
      [radius - 0.06, 0.085],
    ],
    PALETTE.shellDark,
  );
  // The lid is dished against the pressure from inside, with two pressed rings.
  put(
    [
      [radius - 0.05, 0.05],
      [radius - 0.07, 0.12],
      [radius - 0.14, 0.15],
      [radius - 0.19, 0.125],
      [radius - 0.25, 0.165],
      [0.16, 0.205],
      [0.05, 0.21],
    ],
    PALETTE.shellInside,
  );
  addHatchWheel(parts, out);
  parts.add(
    'hard',
    softBox([0.12, 0.42, 0.16], [x - radius - 0.06, y, mouth - 0.05], 0.03),
    PALETTE.shellDark,
  );
  addCourtWalls(parts);
}

function addHatchWheel(parts: Parts, out: Matrix4): void {
  const at = (angle: number, lift: number): Vector3 =>
    new Vector3(Math.cos(angle) * 0.17, lift, Math.sin(angle) * 0.17).applyMatrix4(out);
  const wheel = Array.from({ length: 16 }, (_, i) => at((i / 16) * Math.PI * 2, 0.29));
  parts.add('hard', rope(wheel, 0.02, 6, true), PALETTE.accent);
  for (const turn of [0.4, 0.4 + Math.PI / 2])
    parts.add('hard', rod(at(turn, 0.285), at(turn + Math.PI, 0.285), 0.014, 6), PALETTE.accent);
}

/** Two panels of the hull with level tops keep the soil out of the court, clear of the lid. */
function addCourtWalls(parts: Parts): void {
  const { x, mouth, radius } = HATCH;
  const [high, long] = [0.5, 1.0];
  const middle = mouth + 0.12;
  for (const side of [-1, 1]) {
    const px = x + side * (radius + 0.36);
    parts.add(
      'hard',
      softBox([0.08, high + 0.4, long], [px, (high - 0.4) / 2, middle], 0.024),
      PALETTE.shellInside,
    );
    parts.add(
      'hard',
      pressed(
        new Vector3(px - side * 0.04, high * 0.56, middle),
        new Vector3(0, 0, side),
        new Vector3(0, 1, 0),
        [long - 0.24, high * 0.5],
        0.02,
      ),
      shade(PALETTE.shellInside, 0.86),
    );
    parts.add(
      'hard',
      softBox([0.12, high + 0.5, 0.12], [px, (high - 0.34) / 2, middle - long / 2], 0.02),
      PALETTE.shellDark,
    );
  }
}

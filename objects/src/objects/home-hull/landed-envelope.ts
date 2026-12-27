import type { Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, rod, rope, smoothstep } from '../../kit/shapes';
import { v3 } from './furnish';
import type { SkinPatch } from './husk';
import { type LandedForm, TANK, WINDOW } from './landed-form';

const RAD = Math.PI / 180;
export const onTank = (x: number, angle: number, radius: number): Vector3 =>
  v3(x, TANK.y + radius * Math.sin(angle), radius * Math.cos(angle));

/** Bare primer: the frames came to light when the plating went over the side. */
export const FRAME = blend(PALETTE.shell, PALETTE.steel, 0.4);
/** The parachute that brought them down is what they had by the hectare. Two of its colors. */
const CREAM = blend(PALETTE.canvas, PALETTE.linen, 0.4);
const ROSE = blend(PALETTE.wool, PALETTE.canvas, 0.3);

/** One field between two frames: where its skin begins and ends around the hull, in radians. */
interface Bay {
  x0: number;
  x1: number;
  from: number;
  to: number;
  isRose: boolean;
}

/** Plating stays below the skin, and up to the hem in every bay that has a window in it. */
const KEEL = -24 * RAD;
export const HEM = 31 * RAD;

export interface Hole {
  x: number;
  angle: number;
  halfWidth: number;
  halfAngle: number;
}

/** What was cut into the side of the hull. The sawn hold has its large window in the end. */
export function holesOf(form: LandedForm): Hole[] {
  const line = (y: number): number => Math.asin((y - TANK.y) / TANK.radius);
  const round = (x: number, angle: number): Hole => ({
    x,
    angle,
    halfWidth: 0.31,
    halfAngle: 0.31 / TANK.radius,
  });
  if (!form.isLong)
    return [round(form.left + 1.0, Math.PI - 0.06), round(form.left + 3.9, Math.PI - 0.06)].slice(
      0,
      1 + Math.min(1, form.smallWindows),
    );
  const { porthole } = form;
  const [low, high] = [-1, 1].map((s) => line(WINDOW.y + s * (WINDOW.height / 2 + 0.02)));
  return [
    { x: WINDOW.x, angle: (low! + high!) / 2, halfWidth: 1.17, halfAngle: (high! - low!) / 2 },
    round(porthole.x, line(porthole.y)),
  ];
}

export function baysOf(form: LandedForm): Bay[] {
  const { left } = form;
  const { right } = TANK;
  const frames = form.isLong
    ? [left + 0.06, left + 0.82, left + 1.88, -2.44, -1.15, 0.14, right - 0.06]
    : [
        left + 0.06,
        left + 0.6,
        left + 1.4,
        left + 2.3,
        left + 3.45,
        left + 4.35,
        left + 5.1,
        right,
      ];
  const holes = holesOf(form);
  return frames.slice(1).map((x1, i) => {
    const x0 = frames[i]!;
    const isCut = holes.some((h) => h.x + h.halfWidth > x0 && h.x - h.halfWidth < x1);
    return {
      x0,
      x1,
      from: form.isLong && isCut ? HEM : KEEL,
      to: !form.isLong && isCut ? Math.PI - HEM : Math.PI - KEEL,
      isRose: form.isLong ? i === 1 || i === 4 : i % 3 === 1,
    };
  });
}

/** The skin of the hull, bay by bay. Air pushes it out, and the frames hold it. */
export function envelope(form: LandedForm): SkinPatch[] {
  const lanes = 8;
  return baysOf(form).map(({ x0, x1, from, to }) => {
    const steps = Math.round((to - from) / 0.11);
    const puff = 0.1 * Math.min(1.25, x1 - x0);
    const places: [number, number][] = [];
    const rows = Array.from({ length: steps + 1 }, (_, i) => {
      const angle = lerp(from, to, i / steps);
      const end = Math.min(angle - from, to - angle) * TANK.radius;
      const full = Math.sqrt(1 - (1 - Math.min(1, end / 0.35)) ** 2);
      return Array.from({ length: lanes + 1 }, (__, k) => {
        const u = k / lanes;
        const out = puff * full * (4 * u * (1 - u)) ** 0.6;
        const p = onTank(lerp(x0, x1, u), angle, TANK.radius + 0.008 + out);
        places.push([u, p.y]);
        return p;
      });
    });
    return { geometry: gridSurface(rows), places };
  });
}

/** Cloth over frames: paler where it is taut, and old rain along every seam. */
export function envelopePaint(
  form: LandedForm,
): (patch: number, across: number, y: number) => Color {
  const bays = baysOf(form);
  return (patch, across, y) => {
    const cloth = (bays[patch] ?? bays[bays.length - 1]!).isRose
      ? ROSE
      : shade(CREAM, 0.97 + 0.05 * ((patch * 0.618) % 1));
    const seam = Math.abs(across * 2 - 1) ** 8;
    // The stringers of the hull stand behind the cloth, and one sees them where the sun is low.
    const height = y - form.build.lift - TANK.y;
    const stringer = [-0.1, 0.72, 1.36].reduce(
      (sum, at) => sum + Math.exp(-(((height - at) / 0.05) ** 2)),
      0,
    );
    return blend(cloth, PALETTE.canvasSoil, 0.4 * seam + 0.16 * stringer);
  };
}

/** Light of the rooms behind the cloth: strongest at the shoulder, where the lamps hang. */
export function envelopeGlow(form: LandedForm): (across: number, y: number) => number {
  return (across, y) => {
    const height = y - form.build.lift - TANK.y;
    const lamp = Math.exp(-(((height - 0.95) / 0.95) ** 2));
    const seam = 0.35 + 0.65 * (4 * across * (1 - across)) ** 0.5;
    const stringer = [-0.1, 0.72, 1.36].reduce(
      (sum, at) => sum + 0.45 * Math.exp(-(((height - at) / 0.045) ** 2)),
      0,
    );
    return (0.16 + 0.84 * lamp) * seam * (1 - stringer);
  };
}

/** Frames of the ship, and the battens that clamp the hems of the skin. */
export function addFrames(tank: PartBin, form: LandedForm): void {
  const { rib } = form.build;
  const bays = baysOf(form);
  const xs = [bays[0]!.x0, ...bays.map(({ x1 }) => x1)];
  const isHeavy = form.weight === 2;
  for (const [i, x] of xs.entries()) {
    const from = Math.min(bays[i - 1]?.from ?? 9, bays[i]?.from ?? 9);
    const to = Math.max(bays[i - 1]?.to ?? 0, bays[i]?.to ?? 0);
    // Where much weighs, they put a second frame beside each.
    for (const dx of isHeavy ? [-0.05, 0.05] : [0]) {
      const path = Array.from({ length: 33 }, (_, k) =>
        onTank(x + dx, lerp(from - 0.05, to + 0.05, k / 32), TANK.radius + rib * 0.75),
      );
      tank.add('hard', rope(path, rib, 7), FRAME);
    }
  }
  for (const { x0, x1, from, to } of bays)
    for (const angle of [from, to])
      tank.add(
        'hard',
        rod(
          onTank(x0, angle, TANK.radius + 0.012),
          onTank(x1, angle, TANK.radius + 0.012),
          0.026,
          8,
        ),
        shade(FRAME, 0.82),
      );
}

/** Where plating is left, seen from the cells of the grid that draws it. */
export const isPlated = (form: LandedForm, x: number, angle: number): boolean => {
  const turn = angle < -Math.PI / 2 ? angle + 2 * Math.PI : angle;
  const bay = baysOf(form).find(({ x0, x1 }) => x >= x0 && x <= x1);
  if (!bay) return true;
  return turn < bay.from + 0.06 || turn > bay.to - 0.06;
};

/**
 * Over the sawn end the skin runs on past the last frame, like the hood of a pram, and keeps acid
 * rain off the window.
 */
export function hood(): { patch: SkinPatch; hoop: Vector3[] } {
  const [from, to] = [16 * RAD, 164 * RAD];
  const places: [number, number][] = [];
  const reach = (angle: number): number =>
    0.62 * smoothstep(from, from + 0.7, angle) * smoothstep(to, to - 0.7, angle);
  const at = (angle: number, u: number): Vector3 =>
    onTank(
      TANK.right + reach(angle) * u,
      angle,
      TANK.radius + 0.01 + 0.05 * Math.sin(u * Math.PI) - 0.05 * u,
    );
  const rows = Array.from({ length: 29 }, (_, i) =>
    Array.from({ length: 7 }, (__, k) => {
      const p = at(lerp(from, to, i / 28), k / 6);
      places.push([0.5, p.y]);
      return p;
    }),
  );
  const hoop = Array.from({ length: 37 }, (_, i) => at(lerp(from, to, i / 36), 1));
  return { patch: { geometry: gridSurface(rows), places }, hoop };
}

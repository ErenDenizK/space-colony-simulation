/**
 * The land between 10 and 400 meters: what running water, slides, and wind have made of slopes and
 * plains. Too fine for the hills of `terrain.ts`, and too wide for the skin of the ground.
 *
 * One function of the place, told twice: here for the corners of the mesh, and in
 * `shaders/forms.ts` for light and color. Both use whole numbers for chance, so both say the same. A size that
 * a triangle or a pixel cannot show fades out. The light on it never comes from the triangles.
 *
 * A sketch. See `docs/look/depth-and-distance.md`.
 */

import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { Look } from './look.ts';
import type { Surface } from './surface.ts';
import type { Vector } from './terrain.ts';

/** What a world does to its land. */
export interface FormKinds {
  /** How deep slopes are cut, from 0 to 1. */
  cut: number;
  /** Relief of open ground, where 1 is what measured land has on average. */
  plain: number;
  /** How much longer the forms of a plain are along the wind than across it. */
  drawn: number;
  /** How much of the rock lies in layers that end in low scarps, from 0 to 1. */
  ledges: number;
  /** Direction toward which the wind blows, along x and z. */
  wind: readonly [number, number];
}

export interface Forms {
  /** Meters. */
  height: number;
  /** How the height rises along x and z, in meters per meter. */
  riseX: number;
  riseZ: number;
  /** From -1 on a worn edge to 1 in a hollow. */
  hollow: number;
}

/** Width of the widest gully from one crest to the next, in meters. Each size is half as wide as the last. */
export const GULLY = 260;
export const GULLY_SIZES = 5;
/** The same for the forms of open ground, across the wind. */
export const SWALE = 210;
export const SWALE_SIZES = 5;

/** Three numbers from 0 to 1 that belong to a cell. The shader's `lotOf` gives the same. */
export function lotOf(x: number, y: number, salt: number): [number, number, number] {
  let a = (Math.imul(x, 1664525) + 1013904223) | 0;
  let b = (Math.imul(y, 1664525) + 1013904223) | 0;
  let c = (Math.imul(salt, 1664525) + 1013904223) | 0;
  a = (a + Math.imul(b, c)) | 0;
  b = (b + Math.imul(c, a)) | 0;
  c = (c + Math.imul(a, b)) | 0;
  a ^= a >>> 16;
  b ^= b >>> 16;
  c ^= c >>> 16;
  a = (a + Math.imul(b, c)) | 0;
  b = (b + Math.imul(c, a)) | 0;
  c = (c + Math.imul(a, b)) | 0;
  return [(a >>> 8) / 16777216, (b >>> 8) / 16777216, (c >>> 8) / 16777216];
}

/** Smooth noise around 0 with its slope: [value, along x, along y]. */
function noiseAt(x: number, y: number, salt: number): [number, number, number] {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [x - i, y - j];
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const du = 30 * fx * fx * (fx * (fx - 2) + 1);
  const dv = 30 * fy * fy * (fy * (fy - 2) + 1);
  const at = (a: number, b: number): [number, number, number] => {
    const lot = lotOf(i + a, j + b, salt);
    const [gx, gy] = [lot[0] * 2 - 1, lot[1] * 2 - 1];
    return [gx * (fx - a) + gy * (fy - b), gx, gy];
  };
  const [a, b, c, d] = [at(0, 0), at(1, 0), at(0, 1), at(1, 1)];
  const k = (n: 0 | 1 | 2): number => lerp(lerp(a[n], b[n], u), lerp(c[n], d[n], u), v);
  const twist = a[0] - b[0] - c[0] + d[0];
  return [
    k(0) * 1.6,
    (k(1) + du * (b[0] - a[0] + v * twist)) * 1.6,
    (k(2) + dv * (c[0] - a[0] + u * twist)) * 1.6,
  ];
}

/** Fades out what is too small for a mesh or a pixel. */
export function shown(size: number, spacing: number): number {
  return smoothstep(2.2, 5, size / Math.max(spacing, 0.01));
}

/**
 * The forms at a place around the town. `slopeX` and `slopeZ` say how the land rises there without
 * them, because water and stones run down that slope.
 */
export function formsAt(
  x: number,
  z: number,
  slopeX: number,
  slopeZ: number,
  spacing: number,
  kinds: FormKinds,
): Forms {
  const out: Forms = { height: 0, riseX: 0, riseZ: 0, hollow: 0 };
  let [gx, gz] = [slopeX, slopeZ];
  const steep = Math.hypot(gx, gz);
  const cutting = kinds.cut * smoothstep(0.05, 0.3, steep);
  let weight = 0;
  if (cutting > 0.001) {
    let size = GULLY;
    let tall = 0.055 * cutting;
    for (let i = 0; i < GULLY_SIZES; i += 1) {
      const keep = shown(size, spacing);
      if (keep <= 0) break;
      const long = Math.max(Math.hypot(gx, gz), 1e-4);
      const [sx, sz] = [-gz / long, gx / long];
      const [px, pz] = [x / size, z / size];
      const [hx, hz] = [Math.floor(px), Math.floor(pz)];
      let [sum, turn, all, sumX, sumZ, allX, allZ] = [0, 0, 0, 0, 0, 0, 0];
      for (let b = -1; b <= 1; b += 1)
        for (let a = -1; a <= 1; a += 1) {
          const lot = lotOf(hx + a, hz + b, 71 + i);
          const [dx, dz] = [px - hx - a - 0.1 - 0.8 * lot[0], pz - hz - b - 0.1 - 0.8 * lot[1]];
          const near = Math.max(0, 1 - (dx * dx + dz * dz) / 1.9);
          const w = near * near * near;
          // Neighbors differ in width, so gullies meet and end instead of running side by side.
          const often = 6.2831853 * (0.55 + 0.8 * lot[2]);
          const phase = (dx * sx + dz * sz) * often + lot[0] * 1.6;
          sum += w * Math.cos(phase);
          turn -= w * Math.sin(phase) * often;
          all += w;
          const [wx, wz] = [(-6 * near * near * dx) / 1.9, (-6 * near * near * dz) / 1.9];
          sumX += wx * Math.cos(phase);
          sumZ += wz * Math.cos(phase);
          allX += wx;
          allZ += wz;
        }
      const wave = sum / all;
      const rise = (turn / all) * tall;
      const deep = size * tall;
      out.height += wave * deep * keep;
      const [riseX, riseZ] = [
        rise * sx + ((sumX - wave * allX) / all) * tall,
        rise * sz + ((sumZ - wave * allZ) / all) * tall,
      ];
      out.riseX += riseX * keep;
      out.riseZ += riseZ * keep;
      out.hollow -= wave * keep * smoothstep(0, 0.4, cutting) * (i === 0 ? 0.5 : 1);
      weight += i === 0 ? 0.5 : 1;
      // Small gullies run into the large ones.
      gx += riseX * 0.8;
      gz += riseZ * 0.8;
      size *= 0.5;
      tall *= 0.9;
    }
  }
  const open = kinds.plain * (1 - 0.8 * smoothstep(0.1, 0.35, steep));
  if (open > 0.001) {
    const [wx, wz] = kinds.wind;
    const along = x * wx + z * wz;
    const across = z * wx - x * wz;
    const bend = noiseAt(along / 900, across / 700, 5);
    // Some of the land is swept to the rock, and some lies under sand that hides what is small.
    const swept = smoothstep(
      -0.25,
      0.35,
      bend[1] * 0.35 + noiseAt(along / 620, across / 380, 6)[0],
    );
    let [h, da, db] = [0, 0, 0];
    let size = SWALE;
    for (let i = 0; i < SWALE_SIZES; i += 1) {
      const keep = shown(size, spacing);
      if (keep <= 0) break;
      const stretch = lerp(kinds.drawn, 1.1, i / SWALE_SIZES) * size;
      const n = noiseAt(
        along / stretch + 3.7 * i,
        (across + bend[0] * 160) / size - 1.3 * i,
        101 + i,
      );
      // Bends grow with their size to the power of 0.72, as on measured land.
      const tall =
        2.6 * Math.pow(size / SWALE, 0.72) * (i < 1 ? 1 : lerp(0.35, 1.25, swept)) * keep;
      // Crests are narrower than what lies between them.
      const root = Math.sqrt(n[0] * n[0] + 0.03);
      h += (n[0] * 0.62 - root * 0.9 + 0.3) * tall;
      const dh = (0.62 - (n[0] / root) * 0.9) * tall;
      da += (dh * n[1]) / stretch;
      db += (dh * n[2]) / size;
      out.hollow -= clamp(n[0] * 1.2 - root * 1.6 + 0.6, -1, 1) * keep * open * lerp(0.5, 1, swept);
      weight += 1;
      size *= 0.5;
    }
    // Layers of rock lie level and end in low scarps, where the land falls through one of them.
    const ledges = swept * kinds.ledges * shown(26, spacing);
    if (ledges > 0.001) {
      const step = 1.3;
      const t = h / step;
      const f = t - Math.floor(t);
      const rise = clamp((f - 0.7) / 0.3, 0, 1);
      const level = Math.floor(t) + 0.16 * f + 0.84 * rise * rise * (3 - 2 * rise);
      const climb = 0.16 + (0.84 * 6 * rise * (1 - rise)) / 0.3;
      h = lerp(h, level * step, ledges);
      const lift = lerp(1, climb, ledges);
      da *= lift;
      db *= lift;
      out.hollow +=
        ledges *
        (smoothstep(0.42, 0.7, f) * smoothstep(0.84, 0.72, f) * 1.4 -
          0.9 * smoothstep(0.86, 1, f) -
          0.9 * smoothstep(0.14, 0, f));
    }
    out.height += h * open;
    out.riseX += (da * wx - db * wz) * open;
    out.riseZ += (da * wz + db * wx) * open;
  }
  out.hollow = clamp((1.7 * out.hollow) / Math.max(weight, 1), -1, 1);
  return out;
}

/**
 * Switches of the trial: heights in the mesh, the usual values of `uTrial`, and how much more than
 * usual slopes are cut and plains have relief. Goes when this is built.
 */
export const TRIAL = {
  mesh: true,
  // Color by the bend is off: at full strength it left bright specks, at half it changed next to nothing.
  looks: [1, 0, 0, 1] as [number, number, number, number],
  more: [1, 1] as [number, number],
};

/** What a world does to its land, from the same numbers that feed the skin of its ground. */
export function formKinds(
  look: Look,
  { footing, wind }: Pick<Surface, 'footing' | 'wind'>,
): FormKinds {
  const { wet, snow, windReach } = footing;
  // Where nothing flows, blows, or freezes, only craters shape the land. See `craters.ts`.
  const air = smoothstep(-4, -2, Math.log10(Math.max(look.surfaceBar, 1e-12)));
  const windy = smoothstep(0.1, 0.45, windReach) * (1 - wet);
  return {
    cut: 1.3 * lerp(0.12, lerp(0.75, 1, smoothstep(0, 0.3, wet)), air) * TRIAL.more[0],
    plain: 2.2 * lerp(0.25, 1, air) * (1 - 0.4 * snow) * TRIAL.more[1],
    drawn: lerp(1.2, 2.6, windy),
    // Tried at 1: the scarps follow round hills and look like worms.
    ledges: 0,
    wind: [Math.sin(wind), Math.cos(wind)],
  };
}

/** How much of all this there is: none in a town, and none where waves reach. The shader agrees. */
export function formShare(away: number, aboveSea: number): number {
  return smoothstep(230, 520, away) * smoothstep(1, 8, aboveSea);
}

/** Lifts the corners of a finished mesh. `up` and `normal` belong to a corner, x and z to the town. */
export function formLift(
  p: Vector,
  up: Vector,
  normal: Vector,
  aboveSea: number,
  spacing: number,
  kinds: FormKinds,
): number {
  const share = formShare(Math.hypot(p[0], p[2]), aboveSea);
  if (share <= 0) return 0;
  const wide = lerp(
    1,
    Math.sqrt(2 / Math.max(1 + up[1], 1e-6)),
    smoothstep(0.004, 0.04, 1 - up[1]),
  );
  const both: Vector = [up[0], up[1] + 1, up[2]];
  const k =
    (both[0] * normal[0] + both[1] * normal[1] + both[2] * normal[2]) / Math.max(1 + up[1], 1e-4);
  const y =
    normal[1] - both[1] * k + 2 * (up[0] * normal[0] + up[1] * normal[1] + up[2] * normal[2]);
  const slope = (axis: 0 | 2): number => -(normal[axis] - both[axis] * k) / Math.max(y, 0.05);
  return share * formsAt(p[0] * wide, p[2] * wide, slope(0), slope(2), spacing, kinds).height;
}

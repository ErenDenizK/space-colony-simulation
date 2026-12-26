/** The shape of the hull, as pure geometry: every part of the boat asks it where the skin is. */
import { Vector3 } from 'three';
import { lerp, smoothstep } from '../../kit/shapes';

export const LENGTH = 4.5;
/** Pressed board is light, so the boat draws no more than 15 cm, and most of that is its keel. */
/** Height of the boards that people stand on. Below them, no water shows, even when it stands high. */
export const SOLE = 0.125;
/** Upper side of the thwarts. */
export const THWART = 0.35;
/** Bottom of keel and skeg. */
export const KEEL = -0.15;
/** Thickness of a strake. Pressed weed has to be thicker than wood, and that makes the laps bold. */
export const BOARD = 0.015;

/** Edges of the five strakes, as shares of the way around the section from the keel to the sheer. */
export const LAPS = [0, 0.27, 0.46, 0.63, 0.81, 1] as const;

const bezier = (a: number, b: number, c: number, d: number, s: number): number => {
  const r = 1 - s;
  return r * r * r * a + 3 * r * r * s * b + 3 * r * s * s * c + s * s * s * d;
};

/** Half of the width at the sheer. `t` runs from the transom, 0, to the stem, 1. */
const halfWidth = (t: number): number => {
  const widest = 0.42;
  if (t < widest) return 0.69 - 0.18 * ((widest - t) / widest) ** 2;
  return 0.016 + 0.674 * (1 - ((t - widest) / (1 - widest)) ** 2.15);
};
/** Height of the edge: lowest behind the middle, and highest at the bow, which meets the waves. */
const sheer = (t: number): number =>
  0.485 + 0.7 * Math.max(0, t - 0.38) ** 2 + 0.5 * Math.max(0, 0.38 - t) ** 2;
const bottom = (t: number): number =>
  -0.105 + 0.05 * (1 - smoothstep(0, 0.4, t)) + 0.045 * smoothstep(0.7, 1, t);

/** Where the transom lies at a share of its height. It leans back, and that throws off a following sea. */
const transomZ = (share: number): number => -2.03 - 0.17 * share;
export const TRANSOM_LEAN = 0.17 / (sheer(0) - bottom(0));
export const transomAt = (y: number): number => transomZ((y - bottom(0)) / (sheer(0) - bottom(0)));

/** A place on the skin: `t` along the boat, and `s` around it, both from 0 to 1. +x is starboard here. */
export function skinAt(t: number, s: number, side: 1 | -1 = 1): Vector3 {
  // Flat and full in the middle, and a hollow V at the bow that throws the spray aside.
  const bow = smoothstep(0.5, 1, t);
  const wide = bezier(0, lerp(0.7, 0.2, bow), lerp(0.94, 0.52, bow), 1, s);
  const high = bezier(0, lerp(0.05, 0.27, bow), lerp(0.34, 0.6, bow), 1, s);
  const stern = transomZ(high);
  const stem = 1.5 + 0.7 * high ** 0.6;
  return new Vector3(
    side * lerp(0.016, 1, wide) * halfWidth(t),
    lerp(bottom(t), sheer(t), high),
    lerp(stern, stem, t),
  );
}

/** The way out of the boat at a place on the skin. */
export function outwardAt(t: number, s: number, side: 1 | -1 = 1): Vector3 {
  const step = 0.004;
  const along = skinAt(Math.min(1, t + step), s).sub(skinAt(Math.max(0, t - step), s));
  const around = skinAt(t, Math.min(1, s + step)).sub(skinAt(t, Math.max(0, s - step)));
  const out = around.cross(along).normalize();
  if (out.x < 0) out.negate();
  out.x *= side;
  return out;
}

/** The skin, moved outward by some meters, or inward if they are negative. */
export const besideSkin = (t: number, s: number, side: 1 | -1, meters: number): Vector3 =>
  skinAt(t, s, side).addScaledVector(outwardAt(t, s, side), meters);

/** Where the skin has a height at a place along the boat. */
export function placeOnSkin(z: number, y: number): { t: number; s: number } {
  let [t, s] = [0.5, 0.6];
  for (let round = 0; round < 14; round += 1) {
    t = Math.min(1, Math.max(0, t + (z - skinAt(t, s).z) / LENGTH));
    let [low, high] = [0, 1];
    for (let i = 0; i < 18; i += 1) {
      const middle = (low + high) / 2;
      if (skinAt(t, middle).y < y) low = middle;
      else high = middle;
    }
    s = (low + high) / 2;
  }
  return { t, s };
}

/** Room inside the skin to one side of the middle, at a place along the boat and a height. */
export function roomAt(z: number, y: number): number {
  const { t, s } = placeOnSkin(z, y);
  return Math.max(0, besideSkin(t, s, 1, -BOARD * 0.9).x);
}

/** Height of the edge of the boat at a place along it. */
export const edgeAt = (z: number): number => skinAt(placeOnSkin(z, 9).t, 1).y;

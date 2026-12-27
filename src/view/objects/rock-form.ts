/**
 * The form of loose rock. The blocks around a town, the stones below the eye, and the blocks far
 * out on a slope all share these six pieces, so one can take the place of another unseen.
 */

import { RandomStream } from '../../core/random.ts';
import { Noise } from '../noise.ts';

export const BOULDER_VARIANTS = 6;

/** How sharp its edges are. */
const EDGE = 85;

type Point = [x: number, y: number, z: number];

/**
 * The surface of a piece, about a meter across. The first angle goes from its top (0) down to its
 * lowest point (π), the second around it. Its lowest part is meant to be in the ground.
 */
export type RockForm = (down: number, around: number) => Point;

const forms = new Map<number, RockForm>();

export function rockForm(variant: number): RockForm {
  const known = forms.get(variant);
  if (known) return known;
  const random = new RandomStream('boulder', variant);
  const noise = new Noise('boulder', variant);
  // A ball cut by a few planes looks like broken stone. Rock breaks along its layers, so the
  // largest planes lie flat or stand upright.
  const lean = random.between(-0.35, 0.35);
  const cuts = Array.from({ length: 13 }, (_, i) => {
    const y = i === 0 ? 0.97 : i < 7 ? random.between(-0.25, 0.3) : random.between(0.2, 0.95);
    const angle = i < 7 ? (i / 6) * Math.PI * 2 + random.between(-0.4, 0.4) : random.between(0, 7);
    const flat = Math.sqrt(1 - y * y);
    const n = [flat * Math.cos(angle) + lean * 0.3, y, flat * Math.sin(angle)] as const;
    return { n, d: random.between(i < 7 ? 0.36 : 0.34, i < 7 ? 0.47 : 0.44) };
  });
  const squash = random.between(0.62, 0.95);
  const layers = random.between(5, 9);
  const form: RockForm = (a, b) => {
    const d = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)] as const;
    // A soft minimum rounds the edges.
    let sum = Math.exp(-0.56 * EDGE);
    for (const { n, d: off } of cuts) {
      const facing = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
      if (facing > 0.08) sum += Math.exp((-off / facing) * EDGE);
    }
    let r = -Math.log(sum) / EDGE;
    // Softer layers have weathered back.
    r += 0.008 * Math.sin((d[1] * r + lean * d[0] * r) * layers * Math.PI * 2);
    r += 0.018 * noise.value(d[0] * 2.1 + 5, d[1] * 2.1, d[2] * 2.1);
    r += 0.007 * noise.value(d[0] * 6.3, d[1] * 6.3 + 9, d[2] * 6.3);
    return [d[0] * r, d[1] * r * squash + 0.14, d[2] * r];
  };
  forms.set(variant, form);
  return form;
}

/** Direction in which the surface faces at a place, not yet of length 1. */
export function rockNormal(form: RockForm, a: number, b: number): Point {
  if (a < 0.03) return [0, 1, 0];
  const e = 0.02;
  const [u, v, w, x] = [form(a + e, b), form(a - e, b), form(a, b + e), form(a, b - e)];
  const down = [u[0] - v[0], u[1] - v[1], u[2] - v[2]] as const;
  const side = [w[0] - x[0], w[1] - x[1], w[2] - x[2]] as const;
  return [
    side[1] * down[2] - side[2] * down[1],
    side[2] * down[0] - side[0] * down[2],
    side[0] * down[1] - side[1] * down[0],
  ];
}

/** Height over distance beyond which loose rock rolls on. */
const STEEPEST = 0.75;
/** On a slope below this, a piece lies as it fell. */
const LEVEL = 0.05;

/** How far the ground rises per meter along x and z. */
export type Rise = readonly [x: number, z: number];

/** How a piece lies. The depth is a share of its size, and the turns are those of a `Placement`. */
export interface Rest {
  deep: number;
  heading: number;
  roll: number;
}

/** How deep a block lies that came down a slope and stayed, as shares of its size. */
const LANDED = [0.09, 0.16] as const;

/**
 * How a piece comes to rest on a slope, or null where it would roll on. `sunk` says how deep it may
 * lie. A piece is widest at 0.14 of its size, and lies on the ground like a lid if that shows.
 */
export function restOn(
  [riseX, riseZ]: Rise,
  random: RandomStream,
  sunk: readonly [number, number] = LANDED,
): Rest | null {
  const slope = Math.hypot(riseX, riseZ);
  if (slope > STEEPEST) return null;
  const deep = random.between(...sunk);
  const heading = random.between(0, Math.PI * 2);
  if (slope < LEVEL) return { deep, heading, roll: 0 };
  // It lies along the slope. If it stood level, the hill would cover all but its crown.
  const side = heading < Math.PI ? 1 : -1;
  return {
    deep,
    heading: Math.atan2(-riseZ * side, riseX * side),
    roll: side * Math.atan(slope),
  };
}

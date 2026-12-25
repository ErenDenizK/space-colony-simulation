/** Small vector and quaternion tools, so that motion needs no library. All of them are pure. */

export type V3 = readonly [number, number, number];
/** A turn as a quaternion: x, y, z, w. */
export type Turn = readonly [number, number, number, number];
/** A place and a turn: where a bone is, without any size. */
export interface Frame {
  readonly p: V3;
  readonly q: Turn;
}

export const STILL: Turn = [0, 0, 0, 1];
export const ORIGIN: V3 = [0, 0, 0];

export const clamp = (value: number, low: number, high: number): number =>
  value < low ? low : value > high ? high : value;
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const mix3 = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: V3): number => Math.sqrt(dot(a, a));
export const unit = (a: V3): V3 => scale(a, 1 / (length(a) || 1));

/** `a` after `b`. */
export const after = (a: Turn, b: Turn): Turn => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const unitTurn = ([x, y, z, w]: Turn): Turn => {
  const size = 1 / (Math.hypot(x, y, z, w) || 1);
  return [x * size, y * size, z * size, w * size];
};
export const back = (q: Turn): Turn => [-q[0], -q[1], -q[2], q[3]];

export function rotate(q: Turn, v: V3): V3 {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [
    v[0] + w * tx + y * tz - z * ty,
    v[1] + w * ty + z * tx - x * tz,
    v[2] + w * tz + x * ty - y * tx,
  ];
}

/** Turn around y, then the tilt around x, then the lean around z: the order of the sculpted poses. */
export function turnOf(x: number, y: number, z: number): Turn {
  const [cx, sx] = [Math.cos(x / 2), Math.sin(x / 2)];
  const [cy, sy] = [Math.cos(y / 2), Math.sin(y / 2)];
  const [cz, sz] = [Math.cos(z / 2), Math.sin(z / 2)];
  return [
    sx * cy * cz + cx * sy * sz,
    cx * sy * cz - sx * cy * sz,
    cx * cy * sz - sx * sy * cz,
    cx * cy * cz + sx * sy * sz,
  ];
}

/** The way from one turn to another, along the shorter side. */
export function mixTurn(a: Turn, b: Turn, t: number): Turn {
  const sign = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  const [x, y, z, w] = [0, 1, 2, 3].map((i) => mix(a[i]!, b[i]! * sign, t)) as [
    number,
    number,
    number,
    number,
  ];
  const size = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
  return [x * size, y * size, z * size, w * size];
}

/** The turn whose y axis is `up` and whose z axis leans toward `front`. */
export function turnFrom(up: V3, front: V3): Turn {
  const y = unit(up);
  const z = unit(sub(front, scale(y, dot(front, y))));
  const x = cross(y, z);
  const trace = x[0] + y[1] + z[2];
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1);
    return [(y[2] - z[1]) * s, (z[0] - x[2]) * s, (x[1] - y[0]) * s, 0.25 / s];
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = 2 * Math.sqrt(1 + x[0] - y[1] - z[2]);
    return [0.25 * s, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
  }
  if (y[1] > z[2]) {
    const s = 2 * Math.sqrt(1 + y[1] - x[0] - z[2]);
    return [(y[0] + x[1]) / s, 0.25 * s, (z[1] + y[2]) / s, (z[0] - x[2]) / s];
  }
  const s = 2 * Math.sqrt(1 + z[2] - x[0] - y[1]);
  return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, 0.25 * s, (x[1] - y[0]) / s];
}

/** A place in the space of a frame, seen from outside of it. */
export const outOf = ({ p, q }: Frame, v: V3): V3 => add(rotate(q, v), p);
/** A place outside of a frame, seen from inside. */
export const into = ({ p, q }: Frame, v: V3): V3 => rotate(back(q), sub(v, p));
/** `inner` is given in the space of `outer`. */
export const within = (outer: Frame, inner: Frame): Frame => ({
  p: outOf(outer, inner.p),
  q: after(outer.q, inner.q),
});
const inverse = ({ p, q }: Frame): Frame => {
  const r = back(q);
  return { p: scale(rotate(r, p), -1), q: r };
};
/** The motion that brings `from` to `to`, as something that can be applied to any other frame. */
export const motion = (from: Frame, to: Frame): Frame => within(to, inverse(from));
/**
 * From one turn to another by way of a third. Two hands may be half a turn apart, and then the
 * shorter side changes from one moment to the next.
 */
export function mixTurnBy(a: Turn, by: Turn, b: Turn, t: number): Turn {
  // Every turn is also its own opposite. Seen from the middle one, all lie on the same side, so that
  // their sum never comes near zero, where a hand would flip over.
  const near = (turn: Turn, share: number): number =>
    turn[0] * by[0] + turn[1] * by[1] + turn[2] * by[2] + turn[3] * by[3] < 0 ? -share : share;
  const [first, second, third] = [near(a, (1 - t) ** 2), 2 * t * (1 - t), near(b, t * t)];
  const at = (i: 0 | 1 | 2 | 3): number => a[i] * first + by[i] * second + b[i] * third;
  return unitTurn([at(0), at(1), at(2), at(3)]);
}
export const mixFrame = (a: Frame, b: Frame, t: number): Frame => ({
  p: mix3(a.p, b.p, t),
  q: mixTurn(a.q, b.q, t),
});

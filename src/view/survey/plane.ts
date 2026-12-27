/**
 * Rectangles, lines, and distances on the plan of a town. All lengths are meters, and headings are
 * angles around y as everywhere in the picture: 0 looks along z, and a quarter turn looks along x.
 */

/** A place on the ground. */
export type Spot = readonly [x: number, z: number];

/** A rectangle on the ground, such as the walls of a building. Its depth lies along its heading. */
export interface Box {
  x: number;
  z: number;
  heading: number;
  width: number;
  depth: number;
}

/**
 * A place so many meters ahead of another one and to the right of it, for somebody who stands ahead
 * and looks back at it. Whoever walks along the heading has it on the left.
 */
export const beside = ([x, z]: Spot, heading: number, right: number, ahead: number): Spot => {
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  return [x + cos * right + sin * ahead, z - sin * right + cos * ahead];
};

export const apart = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The direction from one place to another. */
export const headingTo = (from: Spot, to: Spot): number =>
  Math.atan2(to[0] - from[0], to[1] - from[1]);

/** The corners of a box, with some room around it. */
export const cornersOf = ({ x, z, heading, width, depth }: Box, room = 0): Spot[] => {
  const [w, d] = [width / 2 + room, depth / 2 + room];
  return (
    [
      [-w, -d],
      [w, -d],
      [w, d],
      [-w, d],
    ] as const
  ).map(([right, ahead]) => beside([x, z], heading, right, ahead));
};

/** How far a place is from the walls of a box. Inside, it is less than zero. */
export function awayFromBox({ x, z, heading, width, depth }: Box, [atX, atZ]: Spot): number {
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const [dx, dz] = [atX - x, atZ - z];
  return awayFrom(width / 2, depth / 2, cos * dx - sin * dz, sin * dx + cos * dz);
}

/**
 * The free ground between two boxes, or less than zero where they lie on each other. Corner to
 * corner, the true distance is a little more.
 */
export function gapBetween(a: Box, b: Box): number {
  const [p, q] = [cornersOf(a), cornersOf(b)];
  let widest = -Infinity;
  for (const { heading } of [a, b])
    for (const turn of [0, Math.PI / 2]) {
      const [sin, cos] = [Math.sin(heading + turn), Math.cos(heading + turn)];
      const reach = (corners: readonly Spot[]): [number, number] => {
        const all = corners.map(([x, z]) => x * sin + z * cos);
        return [Math.min(...all), Math.max(...all)];
      };
      const [[aLow, aHigh], [bLow, bHigh]] = [reach(p), reach(q)];
      widest = Math.max(widest, bLow - aHigh, aLow - bHigh);
    }
  return widest;
}

/** The nearest place on a line, and how far along the line it lies. */
export function nearestOn(
  line: readonly Spot[],
  [x, z]: Spot,
): { at: Spot; along: number; away: number } {
  let best = { at: line[0]!, along: 0, away: Infinity };
  let passed = 0;
  line.forEach((from, i) => {
    const to = line[i + 1] ?? from;
    const [bx, bz] = [to[0] - from[0], to[1] - from[1]];
    const share = ((x - from[0]) * bx + (z - from[1]) * bz) / Math.max(1e-9, bx * bx + bz * bz);
    const t = Math.min(1, Math.max(0, share));
    const at: Spot = [from[0] + bx * t, from[1] + bz * t];
    const away = apart(at, [x, z]);
    const long = Math.hypot(bx, bz);
    if (away < best.away) best = { at, along: passed + long * t, away };
    passed += long;
  });
  return best;
}

/** Length of a line. */
export const lengthOf = (line: readonly Spot[]): number =>
  line.reduce((sum, spot, i) => (i === 0 ? 0 : sum + apart(line[i - 1]!, spot)), 0);

/** A place on a line, so many meters from its beginning, and where the line goes there. */
export function placeAlong(line: readonly Spot[], along: number): { at: Spot; heading: number } {
  let left = along;
  for (let i = 1; i < line.length; i += 1) {
    const [from, to] = [line[i - 1]!, line[i]!];
    const long = apart(from, to);
    if (left <= long || i === line.length - 1) {
      const t = long > 0 ? left / long : 0;
      const at: Spot = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
      return { at, heading: headingTo(from, to) };
    }
    left -= long;
  }
  return { at: line[0]!, heading: 0 };
}

/**
 * How far a line passes from a box, or less than zero where it goes through. Nobody looks closely at
 * what is farther away than `within`.
 */
export function lineFromBox(line: readonly Spot[], box: Box, within = Infinity): number {
  const [sin, cos] = [Math.sin(box.heading), Math.cos(box.heading)];
  const [halfWidth, halfDepth] = [box.width / 2, box.depth / 2];
  let least = within;
  let [fromRight, fromAhead] = [NaN, NaN];
  for (const [x, z] of line) {
    const [dx, dz] = [x - box.x, z - box.z];
    const right = cos * dx - sin * dz;
    const ahead = sin * dx + cos * dz;
    if (Number.isNaN(fromRight))
      least = Math.min(least, awayFrom(halfWidth, halfDepth, right, ahead));
    else if (
      Math.max(Math.min(right, fromRight), -Math.max(right, fromRight)) < halfWidth + least &&
      Math.max(Math.min(ahead, fromAhead), -Math.max(ahead, fromAhead)) < halfDepth + least
    )
      least = Math.min(least, pieceFrom(halfWidth, halfDepth, fromRight, fromAhead, right, ahead));
    [fromRight, fromAhead] = [right, ahead];
  }
  return least;
}

/** A short piece of a street or a way, and the circle around it. */
export interface Piece {
  line: readonly Spot[];
  /** From the middle of the street to its side, in meters. */
  half: number;
  middle: Spot;
  radius: number;
}
/** A piece reaches over so many corners of its line. */
const CORNERS = 8;

/** Cuts a line into pieces, so that whoever is far away need not look at each of its corners. */
export const piecesOf = (half: number, line: readonly Spot[]): Piece[] =>
  Array.from({ length: Math.max(1, Math.ceil((line.length - 1) / CORNERS)) }, (_, i) => {
    const own = line.slice(i * CORNERS, (i + 1) * CORNERS + 1);
    const middle = own[own.length >> 1]!;
    return { line: own, half, middle, radius: Math.max(...own.map((spot) => apart(spot, middle))) };
  });

/** Whether a box keeps more than `room` meters to the side of every street. */
export function isOffLines(pieces: readonly Piece[], box: Box, room: number): boolean {
  const reach = Math.hypot(box.width, box.depth) / 2;
  return pieces.every(
    ({ line, half, middle, radius }) =>
      apart([box.x, box.z], middle) > radius + reach + half + room + 1 ||
      lineFromBox(line, box, half + room + 1) > half + room,
  );
}

/** How far a place is from a box, seen from the middle of the box. */
function awayFrom(halfWidth: number, halfDepth: number, atRight: number, atAhead: number): number {
  const [right, ahead] = [Math.abs(atRight) - halfWidth, Math.abs(atAhead) - halfDepth];
  return Math.hypot(Math.max(0, right), Math.max(0, ahead)) + Math.min(0, Math.max(right, ahead));
}

/** The same for a straight piece of a line. */
function pieceFrom(
  halfWidth: number,
  halfDepth: number,
  fromRight: number,
  fromAhead: number,
  toRight: number,
  toAhead: number,
): number {
  const [right, ahead] = [toRight - fromRight, toAhead - fromAhead];
  // The part of it that lies inside, as shares of its length (Liang and Barsky 1984).
  let [enters, leaves] = [0, 1];
  for (const [at, step, half] of [
    [fromRight, right, halfWidth],
    [fromAhead, ahead, halfDepth],
  ] as const) {
    if (step === 0) {
      if (Math.abs(at) > half) leaves = -1;
      continue;
    }
    const [one, other] = [(-half - at) / step, (half - at) / step];
    enters = Math.max(enters, Math.min(one, other));
    leaves = Math.min(leaves, Math.max(one, other));
  }
  const away = (share: number): number =>
    awayFrom(halfWidth, halfDepth, fromRight + right * share, fromAhead + ahead * share);
  if (enters <= leaves) return Math.min(away(0), away((enters + leaves) / 2), away(1));
  // Otherwise the nearest place is an end of the piece, or lies beside a corner of the box.
  let least = Math.min(away(0), away(1));
  const square = Math.max(1e-12, right * right + ahead * ahead);
  for (const cornerRight of [-halfWidth, halfWidth])
    for (const cornerAhead of [-halfDepth, halfDepth]) {
      const share =
        ((cornerRight - fromRight) * right + (cornerAhead - fromAhead) * ahead) / square;
      const t = Math.min(1, Math.max(0, share));
      least = Math.min(
        least,
        Math.hypot(fromRight + right * t - cornerRight, fromAhead + ahead * t - cornerAhead),
      );
    }
  return least;
}

/**
 * A smooth line through some places, with a corner every few meters. It is a centripetal spline
 * (Catmull and Rom 1974), which never makes a loop between two places that lie close together.
 */
export function curveThrough(places: readonly Spot[], everyMeters: number): Spot[] {
  if (places.length < 3) return evenly(places, everyMeters);
  const mirrored = (end: Spot, next: Spot): Spot => [2 * end[0] - next[0], 2 * end[1] - next[1]];
  const all = [
    mirrored(places[0]!, places[1]!),
    ...places,
    mirrored(places.at(-1)!, places.at(-2)!),
  ];
  const fine: Spot[] = [];
  for (let i = 1; i < all.length - 2; i += 1) {
    const [a, b, c, d] = [all[i - 1]!, all[i]!, all[i + 1]!, all[i + 2]!];
    const knots = [0];
    for (const [from, to] of [
      [a, b],
      [b, c],
      [c, d],
    ] as const)
      knots.push(knots.at(-1)! + Math.sqrt(Math.max(1e-6, apart(from, to))));
    const [t0, t1, t2, t3] = knots as [number, number, number, number];
    const between = (p: Spot, q: Spot, from: number, to: number, t: number): Spot => {
      const share = (t - from) / (to - from);
      return [p[0] + (q[0] - p[0]) * share, p[1] + (q[1] - p[1]) * share];
    };
    for (let k = 0; k < 16; k += 1) {
      const t = t1 + ((t2 - t1) * k) / 16;
      const [p, q, r] = [
        between(a, b, t0, t1, t),
        between(b, c, t1, t2, t),
        between(c, d, t2, t3, t),
      ];
      fine.push(between(between(p, q, t0, t2, t), between(q, r, t1, t3, t), t1, t2, t));
    }
  }
  fine.push(places.at(-1)!);
  return evenly(fine, everyMeters);
}

/** The same line with corners at even distances. */
function evenly(line: readonly Spot[], everyMeters: number): Spot[] {
  const long = lengthOf(line);
  const pieces = Math.max(1, Math.round(long / everyMeters));
  return Array.from({ length: pieces + 1 }, (_, i) => placeAlong(line, (long * i) / pieces).at);
}

/** Centimeters are enough for a plan, and they are the same numbers on every machine. */
export const toCentimeter = (meters: number): number => Math.round(meters * 100) / 100 + 0;
/** The same for a direction: a thousandth of a radian moves the end of a long wall by a centimeter. */
export const toMilliradian = (radians: number): number =>
  Math.round(Math.atan2(Math.sin(radians), Math.cos(radians)) * 1000) / 1000 + 0;

/** The places of a flat list of numbers, and back. */
export const spotsIn = (line: readonly number[]): Spot[] =>
  Array.from({ length: line.length / 2 }, (_, i) => [line[2 * i]!, line[2 * i + 1]!] as const);
export const flat = (line: readonly Spot[]): number[] =>
  line.flatMap(([x, z]) => [toCentimeter(x), toCentimeter(z)]);

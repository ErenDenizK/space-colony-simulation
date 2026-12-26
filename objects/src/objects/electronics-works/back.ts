import { type Color, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { louvers, pressedField } from '../../kit/hall/lock';
import { bank, stationsAlong, trodden } from '../../kit/hall/ground';
import { Nook, type Triple } from '../../kit/hall/nook';
import { plainFoot } from '../../kit/hall/plain';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  orientOutward,
  type PartBin,
  roundedRectangle,
  smoothstep,
} from '../../kit/shapes';
import { BODY, DECK } from './form';

/**
 * In front one sees how clean it is in there. Behind one sees what that costs: all air leaves
 * again through one wide horn, and the filters that caught the dust of a year stand in a rack.
 */

const WALL = BODY.z - BODY.halfDepth;
/** Right behind the last filter, so that the street sees the horn only as a rim above it. */
const HORN = 2.45;
const RACK = -3.75;
const LADDER = -1.55;

/** One cut through the horn: height, distance from the wall, tilt, width, and depth. */
type Cut = readonly [y: number, out: number, tilt: number, width: number, depth: number];
const CUTS: readonly Cut[] = [
  [2.86, 0.43, 0, 2.15, 0.62],
  [3.02, 0.42, 0, 1.96, 0.54],
  [3.3, 0.4, 0, 1.72, 0.46],
  [3.75, 0.38, 0, 1.6, 0.44],
  [4.2, 0.36, 0.05, 1.6, 0.46],
  [4.52, 0.36, 0.25, 1.68, 0.5],
  [4.78, 0.42, 0.6, 1.84, 0.6],
  [4.94, 0.52, 0.95, 2.02, 0.74],
  [5.01, 0.57, 1.15, 2.24, 0.9],
  [5.04, 0.63, 1.22, 2.6, 1.12],
];
/** The way back in, as one sees it from the ground. */
const THROAT: readonly Cut[] = [
  [5.04, 0.63, 1.22, 2.6, 1.12],
  [4.99, 0.5, 1.16, 2.1, 0.76],
  [4.88, 0.38, 1.1, 1.8, 0.5],
];

function hornRing([y, out, tilt, width, depth]: Cut, grow = 0): Vector3[] {
  const [sin, cos] = [Math.sin(tilt), Math.cos(tilt)];
  return roundedRectangle(width + grow, depth + grow, Math.min(depth, 0.5) * 0.46, 5, 2).map(
    (p) => new Vector3(p.x, y + p.y * sin, out - p.y * cos),
  );
}

/** A horn turns the draft away from the wall, or it would drive the grit at its foot into the air. */
function addHorn(parts: PartBin): void {
  const nook = new Nook(parts, 'hard', [HORN, 0, WALL], Math.PI);
  const hull = gridSurface(
    CUTS.map((cut) => hornRing(cut)),
    { closed: true },
  );
  nook.add(orientOutward(hull), (p) =>
    blend(PALETTE.shell, PALETTE.shellInside, 0.22 * smoothstep(3.2, 5.2, p.y)),
  );
  // A rolled rim, and the dark way in behind it.
  const mouth = CUTS[CUTS.length - 1]!;
  nook.cord(
    hornRing(mouth, 0.02).map((p): Triple => [p.x, p.y, p.z]),
    0.055,
    PALETTE.shellDark,
    7,
    true,
  );
  const throat = THROAT.map((cut) => hornRing(cut));
  nook.add(gridSurface(throat, { closed: true }), (_p, _n, i) =>
    shade(PALETTE.shell, [0.95, 0.5, 0.2][Math.floor(i / throat[0]!.length)]!),
  );
  const [y, out, tilt, width, depth] = THROAT[THROAT.length - 1]!;
  nook.box([width, 0.02, depth], [0, y, out], PALETTE.rubber, 0, [tilt, 0, 0]);
  // One blade steers the draft to both sides.
  nook.box([0.07, 0.34, 0.72], [0, 4.96, 0.5], PALETTE.shellDark, 0, [1.18, 0, 0]);
  for (const height of [3.6, 4.32])
    nook.cord(
      hornRing([height, 0.38, 0, 1.64, 0.48], 0.03).map((p): Triple => [p.x, p.y, p.z]),
      0.035,
      PALETTE.shellDark,
      6,
      true,
    );
  for (const x of [-0.6, 0.6])
    nook.bar([x, 4.05, 0.3], [x * 1.1, 4.3, -1.15], 0.045, PALETTE.steel);
  addFan(nook.nook([0, 0, -0.08], 0));
}

/** The fan below it stands in a crate of its own, because its bearings must not shake the benches. */
function addFan(nook: Nook): void {
  nook.box([2.5, 2.06, 0.84], [0, 1.86, 0.4], PALETTE.shell, 0.16);
  for (const x of [-1.02, 1.02])
    nook.box([0.12, 2.11, 0.89], [x, 1.86, 0.4], PALETTE.shellDark, 0.03);
  pressedField(nook, [1.7, 0.5], [0, 2.4, 0.82], PALETTE.shell, 0.14);
  louvers(nook, [1.66, 1.06], [0, 1.5, 0.825], 6);
  for (const y of [0.95, 2.05]) nook.box([1.78, 0.06, 0.1], [0, y, 0.86], PALETTE.shellDark, 0.02);
  for (const x of [-0.86, 0.86])
    nook.box([0.06, 1.1, 0.1], [x, 1.5, 0.86], PALETTE.shellDark, 0.02);
}

/** Folded paper in a ring, seen from its end. Its cloth takes on the color of what it holds back. */
function addRing(nook: Nook, at: Triple, radius: number, soil: number): void {
  const ring = nook.nook(at, [Math.PI / 2, 0, 0]);
  const count = 52;
  const paper = blend(PALETTE.linen, PALETTE.canvasSoil, soil);
  const loop = (r: number, y: number, fold: number): Vector3[] =>
    Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2;
      const out = r * (i % 2 ? 1 : fold);
      return new Vector3(Math.cos(angle) * out, y, Math.sin(angle) * out);
    });
  const [low, high] = [-0.2, 0.2];
  const rows = [
    loop(radius * 0.6, low, 1),
    loop(radius, low, 0.92),
    loop(radius, high, 0.92),
    loop(radius * 0.6, high, 1),
    loop(radius * 0.6, high - 0.1, 1),
  ];
  ring.add(orientOutward(gridSurface(rows, { closed: true })), (_p, _n, i) =>
    shade(paper, i % 2 ? 1.05 : 0.7),
  );
  ring.lathe(
    [
      [radius * 0.62, high - 0.12],
      [radius * 0.62, high + 0.03],
      [radius * 0.5, high + 0.05],
      [radius * 0.46, high - 0.06],
      [0.001, high - 0.06],
    ],
    [0, 0, 0],
    PALETTE.shellDark,
    20,
  );
}

/** Spent filters wait for the ship. Two are full, and one place is free for the next. */
function addRack(parts: PartBin, footing: Footing): void {
  const nook = new Nook(parts, 'hard', [RACK, 0, WALL], Math.PI);
  const lift = 0.3;
  for (const x of [-1.56, 0, 1.56])
    plainFoot(parts, footing, nook.place([x, 0, 0.42]), lift + 0.02, 0.26);
  for (const z of [0.17, 0.62])
    nook.bar([-1.7, lift, z], [1.7, lift, z], 0.05, PALETTE.shellDark, 8);
  // Hoops between the rings keep them from rolling, as in a rack for plates.
  for (const x of [-1.62, 0, 1.62])
    nook.cord(
      [
        [x, lift, 0.66],
        [x, 1.0, 0.68],
        [x, 1.22, 0.56],
        [x, 1.26, 0.2],
        [x, 1.2, 0],
      ],
      0.034,
      PALETTE.steel,
      6,
    );
  addRing(nook, [0.8, lift + 0.78, 0.4], 0.74, 0.85);
  addRing(nook, [-0.78, lift + 0.78, 0.4], 0.74, 0.5);
  nook.box([2.9, 0.05, 0.05], [0.0, lift + 0.42, 0.64], PALETTE.webbing, 0.01);
}

/** The way up to the filters, and the arm on which a new one is drawn up after it. */
function addClimb(parts: PartBin, footing: Footing): void {
  const nook = new Nook(parts, 'hard', [LADDER, 0, WALL], Math.PI);
  const foot = footing === 'ice' ? 0.06 : -0.03;
  const [top, inner] = [DECK.top + 0.95, -(BODY.halfDepth - DECK.halfDepth) + 0.05];
  for (const x of [-0.27, 0.27])
    nook.cord(
      [
        [x, foot, 0.5],
        [x, 3.3, 0.34],
        [x, 4.15, 0.02],
        [x, top - 0.1, inner + 0.62],
        [x, top, inner + 0.3],
        [x, DECK.top + 0.7, inner],
        [x, DECK.top, inner],
      ],
      0.032,
      PALETTE.accent,
      7,
    );
  for (let i = 0; i < 10; i += 1) {
    const y = 0.32 + i * 0.36;
    const z = y < 3.3 ? lerp(0.5, 0.34, y / 3.3) : lerp(0.34, 0.02, (y - 3.3) / 0.85);
    nook.box([0.54, 0.04, 0.07], [0, y, z], PALETTE.steel, 0);
  }
  const post: Triple = [1.05, DECK.top, inner - 0.18];
  nook.bar(post, [post[0], 5.35, post[2]], 0.06, PALETTE.shellDark, 9);
  nook.cord(
    [
      [post[0], 5.3, post[2]],
      [post[0], 5.52, post[2] + 0.16],
      [post[0], 5.58, post[2] + 0.5],
      [post[0], 5.58, 0.72],
    ],
    0.055,
    PALETTE.shellDark,
    8,
  );
  nook.bar([post[0], 4.6, post[2]], [post[0], 5.55, post[2] + 0.9], 0.03, PALETTE.steel, 6);
  nook.bar([post[0], 5.55, 0.62], [post[0], 3.55, 0.62], 0.014, PALETTE.rope, 5);
  nook.box([0.16, 0.22, 0.1], [post[0], 3.5, 0.62], PALETTE.accent, 0.03);
}

/** A rail where one could fall, and a mat of old belt that shows where people walk. */
function addDeck(parts: PartBin): void {
  const deck = new Nook(parts, 'hard', [BODY.x, DECK.top, BODY.z]);
  const [w, d] = [DECK.halfWidth - 0.12, DECK.halfDepth - 0.12];
  const gate = LADDER - BODY.x;
  for (const [from, to] of [
    [-w, gate - 1.45],
    [gate + 0.34, HORN - BODY.x - 0.95],
  ] as const) {
    const posts = Math.max(1, Math.round((to - from) / 1.6));
    for (const y of [0.34, 0.62])
      deck.bar([from, y, -d], [to, y, -d], y > 0.5 ? 0.026 : 0.016, PALETTE.steel, 6);
    for (let i = 0; i <= posts; i += 1) {
      const x = lerp(from, to, i / posts);
      deck.bar([x, 0, -d], [x, 0.62, -d], 0.02, PALETTE.steel, 6);
    }
  }
  const belt = blend(PALETTE.ballast, PALETTE.canvasSoil, 0.4);
  deck.box([2 * w - 0.7, 0.03, 0.62], [0, 0.012, -d + 0.62], belt, 0.012);
  const pale: Color = shade(PALETTE.shell, 1.2);
  for (const [x, width] of [
    [-2.35, 3.7],
    [2.35, 3.7],
  ] as const)
    deck.box([width, 0.05, 0.62], [x, 0.012, d - 0.32], pale, 0.02);
}

/** Wind that is squeezed below the body lets go of what it carries right behind it. */
function addDrift(parts: PartBin, footing: Footing): void {
  const line = (share: number): Vector3 => new Vector3(lerp(5.2, -6.6, share), 0, WALL + 0.42);
  bank(
    parts,
    footing,
    stationsAlong(line, 40, new Vector3(0, 0, 0)),
    (share) =>
      smoothstep(0, 0.22, share) *
      smoothstep(1, 0.7, share) *
      (0.12 + 0.4 * Math.exp(-(((share - 0.5) / 0.13) ** 2))),
    { mostReachMeters: 1.2, insetMeters: 0.7 },
  );
  const way = [5.4, 4.4, 3, 1.4, -0.2, -1.55, -3, -4.4, -5.6].map(
    (x, i) => new Vector3(x, 0.02, WALL - 0.42 - 0.05 * Math.sin(i * 1.7)),
  );
  trodden(parts, footing, way, { width: 0.42, strength: 0.34 });
}

export function addBack(parts: PartBin, footing: Footing): void {
  addHorn(parts);
  addRack(parts, footing);
  addClimb(parts, footing);
  addDeck(parts);
  addDrift(parts, footing);
}

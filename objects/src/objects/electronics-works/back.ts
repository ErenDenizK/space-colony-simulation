import { type Color, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { pressedField } from '../../kit/hall/lock';
import { bank, stationsAlong } from '../../kit/hall/ground';
import { Nook, type Triple } from '../../kit/hall/nook';
import { plainFoot } from '../../kit/hall/plain';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, smoothstep } from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import { troddenWay } from '../../kit/yard';
import { BODY, DECK } from './form';

/**
 * In front one sees how clean it is in there. Behind one sees what that costs. The air of a clean
 * room falls from the ceiling through holes in the floor and carries every grain down with it. Out
 * here it passes the filters and climbs back over the wall into the roof, forty times in an hour.
 * Nobody lets it out: there is no other air.
 */

const WALL = BODY.z - BODY.halfDepth;
/** The trunk below the wall gathers the air. At its left end it is a row of drawers for filters. */
const TRUNK = { from: -2.05, to: 4.15, low: 0.5, top: 1.66, back: 0.1, front: 0.92 } as const;
/** Four ways up, side by side like the fingers of a hand that holds the house from behind. */
const DUCTS = { first: 1.02, pitch: 0.81, count: 4, width: 0.66 } as const;
const LADDER = 0.18;
const DRAWERS = [-1.52, -0.72] as const;
const PULLED = 0.56;

/** The way of a duct in its own plane: height, and distance from the wall. */
const CLIMB: readonly (readonly [y: number, out: number])[] = [
  [TRUNK.top - 0.12, 0.52],
  [2.3, 0.5],
  [3.0, 0.46],
  [3.4, 0.42],
  [3.78, 0.32],
  [4.14, 0.12],
  [4.44, -0.2],
  [4.62, -0.58],
  [4.7, -0.98],
  [4.68, -1.36],
  [4.54, -1.66],
  [4.3, -1.8],
  [DECK.top - 0.05, -1.84],
];
const DEEP = 0.46;

/** Across a duct: flat, with chamfers that catch the light, and each face with its own corners. */
function addDuct(nook: Nook, x: number, paint: Color): void {
  const [half, deep, cut] = [DUCTS.width / 2, DEEP / 2, 0.1];
  const section: readonly (readonly [aside: number, out: number])[] = [
    [-half, -deep],
    [-half, deep - cut],
    [-half + cut, deep],
    [half - cut, deep],
    [half, deep - cut],
    [half, -deep],
  ];
  const spine = CLIMB.map(([y, out], i) => {
    const [before, after] = [CLIMB[Math.max(0, i - 1)]!, CLIMB[Math.min(CLIMB.length - 1, i + 1)]!];
    const along = new Vector3(0, after[0] - before[0], after[1] - before[1]).normalize();
    return { at: new Vector3(x, y, out), away: new Vector3(0, -along.z, along.y) };
  });
  const place = (i: number, corner: number, grow = 0): Vector3 => {
    const [aside, out] = section[corner]!;
    const { at, away } = spine[i]!;
    return at
      .clone()
      .add(new Vector3(aside + Math.sign(aside) * grow, 0, 0))
      .addScaledVector(away, out + Math.sign(out) * grow);
  };
  for (let side = 0; side + 1 < section.length; side += 1)
    nook.add(
      gridSurface(
        [side, side + 1].map((corner) => spine.map((_, i) => place(i, corner))),
        { flip: true },
      ),
      paint,
    );
  // Each was carried here in three lengths. A flange shows where they meet.
  for (const i of [2, 7, 11])
    nook.cord(
      section.map((_, corner): Triple => {
        const p = place(i, corner, 0.02);
        return [p.x, p.y, p.z];
      }),
      0.036,
      PALETTE.shellDark,
      5,
      true,
    );
}

/** Folded paper in a frame. Its cloth takes on the color of what it holds back. */
function addCassette(nook: Nook, at: Triple, turn: Triple, soil: number): void {
  const frame = nook.nook(at, turn);
  const [w, h, d] = [0.62, 0.74, 0.2];
  for (const side of [-1, 1]) {
    frame.box([0.05, h, d], [side * (w / 2 - 0.025), 0, 0], PALETTE.shellDark, 0);
    frame.box([w, 0.05, d], [0, side * (h / 2 - 0.025), 0], PALETTE.shellDark, 0);
  }
  const folds = 11;
  const paper = blend(PALETTE.linen, PALETTE.canvasSoil, soil);
  for (const face of [-1, 1]) {
    const row = (y: number): Vector3[] =>
      Array.from({ length: folds * 2 + 1 }, (_, i) => {
        const x = (i / (folds * 2) - 0.5) * (w - 0.1);
        return new Vector3(x, y, face * (i % 2 ? 0.075 : 0.02));
      });
    const sheet = gridSurface([row(-h / 2 + 0.05), row(h / 2 - 0.05)], { flip: face < 0 });
    frame.add(sheet, (_p, _n, i) => shade(paper, (i % (folds * 2 + 1)) % 2 ? 1.06 : 0.66));
  }
}

/** The trunk stands on its own feet, because its fans must not shake the benches. */
function addTrunk(parts: PartBin, footing: Footing): void {
  const nook = new Nook(parts, 'hard', [0, 0, WALL], Math.PI);
  // Seen from behind, left is right.
  const box = (
    from: number,
    to: number,
    low: number,
    top: number,
    out: number,
    paint: Color,
  ): void => {
    nook.box(
      [to - from, top - low, out - TRUNK.back],
      [-(from + to) / 2, (top + low) / 2, (out + TRUNK.back) / 2],
      paint,
      0.07,
    );
  };
  const { from, to, low, top, front } = TRUNK;
  box(0.62, to, low, top, front, PALETTE.shell);
  box(from, 0.62, low, top - 0.12, front - 0.1, shade(PALETTE.shell, 0.96));
  nook.box(
    [0.12, top - low + 0.06, front - 0.04],
    [-0.62, (top + low) / 2, 0.52],
    PALETTE.shellDark,
    0.03,
  );
  // Two throats bring the air out from below the floor.
  for (const x of [1.5, 3.3]) nook.box([0.9, 0.3, 0.9], [-x, 0.5, -0.1], PALETTE.fitting, 0);
  for (const x of [1.72, 3.08])
    pressedField(nook, [1.12, 0.74], [-x, 1.08, front - 0.01], PALETTE.shell, 0.13);
  nook.box([0.42, 0.06, 0.06], [-1.72, 1.08, front + 0.06], PALETTE.shellDark, 0);
  for (const x of [from + 0.3, 0.35, 2.4, to - 0.3])
    plainFoot(parts, footing, nook.place([-x, 0, 0.5]), low + 0.02, 0.3);
  contactShade(
    parts,
    boxLoop(nook.place([-(from + to) / 2, 0, 0.5]).setY(0), to - from, 0.8, 0.1),
    {
      reachMeters: 0.5,
      strength: 0.72,
      detail: 0.35,
      steps: 3,
    },
  );
  addDrawers(nook, front - 0.1);
}

/** Two drawers with paper. One is half out: somebody has gone to fetch the clean one. */
function addDrawers(nook: Nook, face: number): void {
  for (const [i, x] of DRAWERS.entries()) {
    nook.box([0.72, 0.86, 0.02], [-x, 1.02, face + 0.005], PALETTE.rubber, 0);
    if (i === 0) addCassette(nook, [-x, 1.02, face + PULLED - 0.06], [0, 0, 0], 0.72);
    else addCassette(nook, [-x, 1.02, face - 0.05], [0, 0, 0], 0.4);
    const out = i === 0 ? face + PULLED + 0.05 : face + 0.05;
    nook.box([0.3, 0.05, 0.05], [-x, 1.02, out + 0.05], PALETTE.accent, 0);
    if (i === 0)
      for (const side of [-1, 1])
        nook.box(
          [0.04, 0.05, PULLED],
          [-x + side * 0.33, 0.66, face + PULLED / 2],
          PALETTE.steel,
          0,
        );
  }
  // Two that are full lean against the wall. The dust of a year is in them, and it goes to the ship.
  const lean = -0.2;
  addCassette(nook, [2.75, 0.38, 0.24], [lean, 0.1, 0], 0.95);
  addCassette(nook, [3.36, 0.375, 0.3], [lean - 0.06, -0.12, 0], 0.85);
}

/** The way up to the filters stands in the shelter of the ducts. */
function addClimb(parts: PartBin, footing: Footing): void {
  const nook = new Nook(parts, 'hard', [LADDER, 0, WALL], Math.PI);
  const foot = footing === 'ice' ? 0.06 : -0.03;
  const [top, inner] = [DECK.top + 0.95, -(BODY.halfDepth - DECK.halfDepth) + 0.05];
  for (const x of [-0.25, 0.25])
    nook.cord(
      [
        [x, foot, 1.28],
        [x, 3.3, 0.36],
        [x, 4.15, 0.02],
        [x, top - 0.1, inner + 0.62],
        [x, top, inner + 0.3],
        [x, DECK.top + 0.7, inner],
        [x, DECK.top, inner],
      ],
      0.03,
      PALETTE.accent,
      6,
    );
  for (let i = 0; i < 10; i += 1) {
    const y = 0.32 + i * 0.36;
    const z = y < 3.3 ? lerp(1.28, 0.36, y / 3.3) : lerp(0.36, 0.02, (y - 3.3) / 0.85);
    nook.box([0.5, 0.04, 0.07], [0, y, z], PALETTE.steel, 0);
  }
}

/** A rail where one could fall, and a mat of old belt that shows where people walk. */
function addDeck(parts: PartBin): void {
  const deck = new Nook(parts, 'hard', [BODY.x, DECK.top, BODY.z]);
  const [w, d] = [DECK.halfWidth - 0.12, DECK.halfDepth - 0.12];
  const [from, to] = [-w, LADDER - BODY.x - 0.36];
  const posts = 4;
  for (const y of [0.34, 0.62])
    deck.bar([from, y, -d], [to, y, -d], y > 0.5 ? 0.026 : 0.016, PALETTE.steel, 6);
  for (let i = 0; i <= posts; i += 1) {
    const x = lerp(from, to, i / posts);
    deck.bar([x, 0, -d], [x, 0.62, -d], 0.02, PALETTE.steel, 6);
  }
  const belt = blend(PALETTE.ballast, PALETTE.canvasSoil, 0.4);
  deck.box([to - from + 0.5, 0.03, 0.62], [(from + to) / 2 + 0.3, 0.012, -d + 0.62], belt, 0.012);
  const pale: Color = shade(PALETTE.shell, 1.2);
  for (const x of [-2.35, 2.35]) deck.box([3.7, 0.05, 0.62], [x, 0.012, d - 0.32], pale, 0.02);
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
      smoothstep(1, 0.8, share) *
      (0.1 + 0.42 * Math.exp(-(((share - 0.8) / 0.12) ** 2))),
    { mostReachMeters: 1.2, insetMeters: 0.7 },
  );
  const way = [5.9, 4.7, 3.2, 1.6, 0.2, -1.2, -2.6, -3.6].map(
    (x, i) => new Vector3(x, 0, WALL - 1.62 - 0.08 * Math.sin(i * 1.7) + (i === 0 ? 0.5 : 0)),
  );
  troddenWay(parts, footing, way, 0.66);
}

export function addBack(parts: PartBin, footing: Footing): void {
  const nook = new Nook(parts, 'hard', [0, 0, WALL], Math.PI);
  for (let i = 0; i < DUCTS.count; i += 1)
    addDuct(nook, -(DUCTS.first + i * DUCTS.pitch), blend(PALETTE.shell, PALETTE.shellInside, 0.5));
  addTrunk(parts, footing);
  addClimb(parts, footing);
  addDeck(parts);
  addDrift(parts, footing);
}

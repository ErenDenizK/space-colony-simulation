import { BufferGeometry, CatmullRomCurve3, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  button,
  gridSurface,
  loftLoops,
  type PartBin,
  profileRing,
  rope,
  roundedRectangle,
  softBox,
} from '../../kit/shapes';
import { boxLoop, circleLoop, contactShade } from '../../kit/soft-parts';
import { cutBox, DECK_CORNER, DECK_DEPTH, gateX, LINE_Z, type Plan } from './form';
import { BOARDS_Y, HATCH_CUT, hatchCenter, LEAF } from './hatch';

/** Width of the painted beam around the boards. Masts, lines, and posts stand on it. */
const RIM = 0.8;
const CROSS_BEAM = 0.5;
export const EDGE_HEIGHT = 0.56;
/** Two beams run along the deck where the straps of a house come down. Its loads go into them. */
export const LASHING = { z: 2.8, width: 0.42 };

/** Points of the way people take from the gate, past the front of a house, to the hatch. */
function wornPath(plan: Plan): Vector3[] {
  const hatch = hatchCenter(plan);
  const gate = gateX(plan);
  const curve = new CatmullRomCurve3(
    [
      [gate, 7.2],
      [gate - 0.4, 5.7],
      [gate - 2.6, 4.7],
      [(gate + hatch.x) / 2, 4.45],
      [hatch.x + 2.4, 4.0],
      [hatch.x + 0.7, 2.4],
      [hatch.x + 0.4, 1.0],
    ].map(([x, z]) => new Vector3(x, 0, z)),
  );
  return curve.getSpacedPoints(70);
}

/** A board with broken edges and closed ends. `stops` are the places along it that have a color. */
function board(stops: readonly number[], width: number, z: number): BufferGeometry {
  const [w, c] = [width / 2, 0.009];
  const last = stops.length - 1;
  const row = (dz: number, y: number, inset: number): Vector3[] =>
    stops.map((x, i) => {
      const end = i === 0 ? inset : i === last ? -inset : 0;
      return new Vector3(x + end, y, z + dz);
    });
  const [low, high] = [BOARDS_Y - 0.022, BOARDS_Y];
  const top = [row(w - c, high, c), row(c - w, high, c)];
  const long = loftLoops([row(w, low, 0), ...top, row(-w, low, 0)], {
    closed: false,
    orient: false,
  });
  const ends = [0, last].map((i) => {
    const side = i === 0 ? 1 : -1;
    const at = (dz: number, y: number, inset: number): Vector3 =>
      new Vector3(stops[i]! + side * inset, y, z + dz * side);
    return gridSurface([
      [at(w, low, 0), at(-w, low, 0)],
      [at(w - c, high, c), at(c - w, high, c)],
    ]);
  });
  return mergeGeometries([long, ...ends]);
}

/** Dark heads where a board is screwed to a joist. Seen from above only, so each is a flat disc. */
function screws(spots: readonly Vector3[]): BufferGeometry {
  const geometry = new BufferGeometry().setFromPoints(
    spots.flatMap((spot) =>
      Array.from({ length: 6 }, (_, i) => {
        const angle = (-i / 6) * Math.PI * 2;
        return spot.clone().add(new Vector3(Math.cos(angle) * 0.011, 0, Math.sin(angle) * 0.011));
      }),
    ),
  );
  geometry.setIndex(
    spots.flatMap((_, i) => [1, 2, 3, 4].flatMap((j) => [i * 6, i * 6 + j, i * 6 + j + 1])),
  );
  geometry.computeVertexNormals();
  return geometry;
}

export function addDeck(parts: PartBin, plan: Plan, random: () => number, wear = 0.35): void {
  const flat = (x: number, y: number, z: number): Vector3 => new Vector3(x, z, -y);
  const shape = {
    width: plan.half * 2,
    height: DECK_DEPTH,
    radius: DECK_CORNER,
    cornerSteps: 13,
  };
  // The edge beam, with a raised lip so that nothing rolls off, and a groove that casts a line.
  parts.add(
    'hard',
    profileRing(
      shape,
      [
        [-RIM, -0.1],
        [-RIM, -0.006],
        [-RIM + 0.006, 0],
        [-0.13, 0],
        [-0.12, 0.085],
        [-0.105, 0.1],
        [-0.03, 0.1],
        [-0.008, 0.09],
        [0, 0.07],
        [0, -0.13],
        [-0.025, -0.145],
        [-0.025, -0.165],
        [0, -0.18],
        [0, -EDGE_HEIGHT + 0.06],
        [-0.02, -EDGE_HEIGHT + 0.015],
        [-0.06, -EDGE_HEIGHT],
        [-0.36, -EDGE_HEIGHT],
        [-0.4, -EDGE_HEIGHT + 0.04],
        [-0.42, -0.3],
      ],
      flat,
      { closeProfile: true },
    ),
    (_position, normal) =>
      shade(PALETTE.shell, Math.abs(normal.y) > 0.25 && Math.abs(normal.y) < 0.93 ? 1.5 : 1),
  );
  const cross = plan.lineXs.slice(1, -1);
  for (const x of cross)
    parts.add(
      'hard',
      cutBox([CROSS_BEAM, 0.2, DECK_DEPTH - RIM * 2 + 0.1], [x, -0.1, 0], 0.012),
      PALETTE.shell,
    );
  const edges = [
    -plan.half + RIM,
    ...cross.flatMap((x) => [x - CROSS_BEAM / 2, x + CROSS_BEAM / 2]),
    plan.half - RIM,
  ];
  const reach = DECK_DEPTH / 2 - RIM;
  // Three fields of boards, parted by the two lashing beams.
  const inner = LASHING.z - LASHING.width / 2;
  const fields = [
    [-reach, -LASHING.z - LASHING.width / 2],
    [-inner, inner],
    [LASHING.z + LASHING.width / 2, reach],
  ] as const;
  const hatch = hatchCenter(plan);
  const cut = [hatch.x - HATCH_CUT.x / 2, hatch.x + HATCH_CUT.x / 2] as const;
  const path = wornPath(plan);
  const heads: Vector3[] = [];
  const isCross = (x: number): boolean => cross.some((other) => Math.abs(other - x) < 0.5);
  const joists = plan.strapXs.filter((x) => x < plan.half - RIM && !isCross(x));
  for (let bay = 0; bay < edges.length; bay += 2) {
    const [from, to] = [edges[bay]!, edges[bay + 1]!];
    const under = joists.filter((x) => x > from + 0.3 && x < to - 0.3);
    // Rings where the corners of a house or a crate come to lie, on the joists that carry them.
    // None in the first bay, which stays free for the hatch.
    const rings = under.filter((x) => x > cut[1] + 3);
    for (const side of [-1, 1]) addLashingBeam(parts, from, to, side, rings);
    for (const [near, far] of fields) {
      const count = Math.round((far - near) / 0.268);
      const pitch = (far - near) / count;
      for (let row = 0; row < count; row += 1) {
        const z = near + (row + 0.5) * pitch;
        const isCut = hatch.x > from && hatch.x < to && Math.abs(z - hatch.z) < HATCH_CUT.z / 2;
        // Butt joints lie on the joists, in every second row on the other one, as a floor is laid.
        const joint = under[(row + bay / 2) % 2 === 0 ? 0 : under.length - 1];
        const stops = [from, ...(isCut ? cut : joint === undefined ? [] : [joint]), to];
        for (let i = 0; i + 1 < stops.length; i += 1) {
          if (isCut && i === 1) continue;
          const [a, b] = [stops[i]! + 0.007, stops[i + 1]! - 0.007];
          const tone = 1 + (random() - 0.5) * (0.09 + wear * 0.3);
          const paint = shade(blend(PALETTE.canvasSoil, PALETTE.ballast, 0.35), tone);
          const worn = shade(blend(PALETTE.ballast, PALETTE.canvas, 0.42), 0.97 + 0.03 * tone);
          const wornAt = (x: number): number => {
            const away = Math.min(...path.map((p) => Math.hypot(p.x - x, p.z - z)));
            return Math.exp(-((away / 0.52) ** 2)) * (0.3 + wear * 1.1);
          };
          const steps = Math.max(1, Math.round((b - a) / 0.55));
          const fine = Array.from({ length: steps + 1 }, (_, j) => a + ((b - a) * j) / steps);
          const isWorn = fine.some((x) => wornAt(x) > 0.04);
          parts.add('hard', board(isWorn ? fine : [a, b], pitch - 0.015, z), (at) =>
            isWorn ? blend(paint, worn, Math.min(0.85, wornAt(at.x))) : paint,
          );
        }
        for (const x of under)
          for (const dx of x === joint && !isCut ? [-0.035, 0.035] : [0])
            if (!isCut || x < cut[0] - 0.05 || x > cut[1] + 0.05)
              heads.push(new Vector3(x + dx, BOARDS_Y + 0.0015, z));
      }
    }
  }
  parts.add('fittings', screws(heads), shade(PALETTE.woodDark, 0.6));
  // Dark below the gaps between the boards, except where the hatch leads down.
  const pan = [plan.half - 0.6, reach + 0.1] as const;
  const well = [LEAF.x / 2 + 0.09, LEAF.z / 2 + 0.09] as const;
  for (const [x0, x1, z0, z1] of [
    [-pan[0], hatch.x - well[0], -pan[1], pan[1]],
    [hatch.x + well[0], pan[0], -pan[1], pan[1]],
    [hatch.x - well[0], hatch.x + well[0], -pan[1], hatch.z - well[1]],
    [hatch.x - well[0], hatch.x + well[0], hatch.z + well[1], pan[1]],
  ] as const)
    parts.add(
      'hard',
      softBox([x1 - x0, 0.02, z1 - z0], [(x0 + x1) / 2, -0.1, (z0 + z1) / 2], 0),
      PALETTE.rubber,
    );
  addEdgeLights(parts, plan);
}

/** A painted beam between the boards. Beams carry load, so the lashing rings are let into them. */
function addLashingBeam(
  parts: PartBin,
  from: number,
  to: number,
  side: number,
  rings: readonly number[],
): void {
  const half = LASHING.width / 2;
  const z = side * LASHING.z;
  const stops = [from + 0.01, ...rings.flatMap((x) => [x - half, x + half]), to - 0.01];
  for (let i = 0; i < stops.length; i += 2) {
    const [a, b] = [stops[i]!, stops[i + 1]!];
    parts.add(
      'hard',
      cutBox([b - a, 0.2, LASHING.width], [(a + b) / 2, -0.1, z], 0.012),
      PALETTE.shell,
    );
  }
  for (const x of rings) addLashingRing(parts, new Vector3(x, 0, z), side);
}

/** A pressed pan with a ring lying flat in it, below the level of the deck: nobody trips over it. */
function addLashingRing(parts: PartBin, at: Vector3, side: number): void {
  const STEPS = 8;
  const loop = (half: number, radius: number, y: number): Vector3[] =>
    roundedRectangle(half * 2, half * 2, radius, STEPS).map(
      (p) => new Vector3(at.x + p.x, y, at.z - p.y),
    );
  const half = LASHING.width / 2;
  parts.add(
    'hard',
    loftLoops([loop(half, 0.002, -0.05), loop(half, 0.002, -0.012), loop(half - 0.012, 0.004, 0)], {
      orient: false,
    }),
    PALETTE.shell,
  );
  parts.add(
    'hard',
    loftLoops([loop(half - 0.012, 0.004, 0), loop(0.162, 0.162, 0)]),
    PALETTE.shell,
  );
  // Bare metal on the edge that every strap rubs over.
  parts.add(
    'fittings',
    loftLoops([loop(0.162, 0.162, 0.0005), loop(0.152, 0.152, -0.007)], { orient: false }),
    PALETTE.steel,
  );
  parts.add(
    'hard',
    loftLoops([loop(0.152, 0.152, -0.007), loop(0.146, 0.146, -0.05), loop(0.12, 0.12, -0.064)], {
      capEnd: true,
      orient: false,
    }),
    (p) => shade(PALETTE.shellDark, p.y > -0.02 ? 1.1 : 0.5),
  );
  // The ring turns in a bridge at the back of its pan, and stands up when a strap pulls.
  const link = Array.from({ length: 26 }, (_, j) => {
    const angle = (j / 26) * Math.PI * 2;
    return new Vector3(
      at.x + Math.cos(angle) * 0.1,
      -0.034 + 0.008 * Math.sin(angle),
      at.z + side * (Math.sin(angle) * 0.1 + 0.018),
    );
  });
  parts.add('fittings', rope(link, 0.0145, 6, true), PALETTE.steel);
  const bridge = [
    [-0.062, -0.062],
    [-0.056, -0.024],
    [-0.034, -0.012],
    [0.034, -0.012],
    [0.056, -0.024],
    [0.062, -0.062],
  ].map(([a, y]) => new Vector3(at.x + a!, y!, at.z - side * 0.082));
  parts.add('fittings', rope(bridge, 0.017, 5), PALETTE.fitting);
}

/** Strips in the outer face below each line. They are dim: a pilot steers by gate and window. */
function addEdgeLights(parts: PartBin, plan: Plan): void {
  for (const side of [1, -1])
    for (const x of plan.lineXs) {
      const shape = { width: 0.44, height: 0.1, radius: 0.05, cornerSteps: 4 };
      const at = (a: number, b: number, c: number): Vector3 =>
        new Vector3(x + a * side, b - 0.33, side * (DECK_DEPTH / 2 + c));
      parts.add(
        'hard',
        profileRing(
          shape,
          [
            [0, -0.01],
            [-0.004, 0.026],
            [-0.022, 0.026],
            [-0.026, 0.008],
          ],
          at,
          { orient: false },
        ),
        PALETTE.fitting,
      );
      parts.add(
        'dim',
        profileRing(shape, [[-0.024, 0.01]], at, { capEnd: true, orient: false }),
        PALETTE.linen,
      );
    }
}

/** Bolts in a row on a hard face, for the places where beams of the deck are joined. */
export function boltRow(
  parts: PartBin,
  spots: readonly Vector3[],
  normal: Vector3,
  radius = 0.03,
): void {
  for (const spot of spots)
    parts.add('fittings', button(spot, normal, radius, radius * 0.8, 6), PALETTE.steel);
}

/** What stands on the deck darkens it a little all around: posts, masts, lines, and the gate. */
export function addContact(
  parts: PartBin,
  plan: Plan,
  posts: readonly Vector3[],
  gate: Vector3,
): void {
  const film = { liftMeters: 0.004, groundAt: () => 0, steps: 1 };
  for (const at of posts)
    contactShade(parts, circleLoop(at, 0.088, 8), {
      ...film,
      reachMeters: 0.12,
      strength: 0.5,
      detail: 0.2,
    });
  for (const side of [1, -1])
    for (const [i, x] of plan.lineXs.entries())
      contactShade(
        parts,
        boxLoop(new Vector3(x, 0, side * LINE_Z), i === 0 ? 0.86 : 0.46, i === 0 ? 0.72 : 0.4),
        { ...film, reachMeters: 0.22, strength: 0.6, steps: 2, detail: 0.3 },
      );
  contactShade(parts, boxLoop(gate, 2.3, 0.22, 0.05), {
    ...film,
    reachMeters: 0.25,
    strength: 0.5,
    detail: 0.5,
  });
}

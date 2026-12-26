/** The frame of the landing: legs, floor, rail, and the steps. All cast, but for floor and ropes. */
import { type Color, Vector3 } from 'three';
import { blend, shade } from '../../kit/palette';
import { bolt, castBeam, hanging, lashing, layRope, SEA, seaworn, tube } from '../../kit/sea';
import { lerp, type PartBin, softBox } from '../../kit/shapes';
import { bamboo, board, UP, v3, wheel } from './pieces';
import {
  CORNERS,
  DEPTH,
  ENTRY,
  FLOOR,
  LEGS,
  PLACE,
  RAIL,
  RAIL_RADIUS,
  SIDE_BACK,
  STEPS,
  WIDE,
} from './plan';

const metal = seaworn(SEA.magnesium, PLACE);
const TOP = FLOOR + RAIL;
/** The beam around the floor stands up over the boards, so that nothing rolls into the sea. */
const KERB = { top: FLOOR + 0.05, height: 0.15, width: 0.07 };
const BOARD = { thick: 0.034, wide: 0.176, gap: 0.013 };
const JOISTS = [-0.69, -1.662, -2.9];
const JOIST = { height: 0.12, width: 0.07 };
const underBoards = FLOOR - BOARD.thick;
const at = ([x, z]: readonly [number, number], y: number): Vector3 => v3(x, y, z);

/** How far the floor reaches to the front at x, up to the inner face of the beam. */
const frontAt = (x: number): number => -Math.abs(x) / Math.sqrt(3) - KERB.width * 0.62;

function addFloor(parts: PartBin, random: () => number): void {
  CORNERS.slice(0, -1).forEach((corner, i) => {
    const y = KERB.top - KERB.height / 2;
    const [from, to] = [at(corner, y), at(CORNERS[i + 1]!, y)];
    parts.add('cast', castBeam(from, to, { ...KERB, soften: 0.012, rows: 2 }), metal);
  });
  const back = KERB.top - 0.05 - KERB.height / 2;
  parts.add(
    'cast',
    castBeam(v3(-WIDE, back, -DEPTH), v3(WIDE, back, -DEPTH), {
      ...KERB,
      height: KERB.height - 0.002,
      soften: 0.012,
    }),
    metal,
  );
  for (const z of JOISTS) {
    const reach = Math.min(WIDE, -z * Math.sqrt(3)) - 0.03;
    const y = underBoards - JOIST.height / 2;
    parts.add('cast', castBeam(v3(-reach, y, z), v3(reach, y, z), JOIST), metal);
  }
  addBoards(parts, random);
}

/** Boards of pressed weed run out toward the water. Some are short, and one is new. */
function addBoards(parts: PartBin, random: () => number): void {
  const inside = WIDE - KERB.width / 2 - 0.004;
  const count = Math.floor((2 * inside) / (BOARD.wide + BOARD.gap));
  const step = (2 * inside + BOARD.gap) / count;
  const end = -DEPTH + KERB.width / 2 + 0.004;
  for (let i = 0; i < count; i += 1) {
    const [a, b] = [-inside + i * step, -inside + (i + 1) * step - BOARD.gap];
    const joint = JOISTS[1 + (i % 2)]!;
    const cuts = i % 3 === 1 ? [end] : [joint + 0.004, end];
    let front: [number, number] = [frontAt(a), frontAt(b)];
    // The board below the ridge of the corner has a point.
    const ridge: [number, number][] = a < 0 && b > 0 ? [[0, frontAt(0)]] : [];
    cuts.forEach((back, k) => {
      const outline: [number, number][] = [[a, front[0]], ...(k === 0 ? ridge : []), [b, front[1]]];
      outline.push([b, back], [a, back]);
      const isNew = i === 17 && k === 0;
      const tone = isNew
        ? blend(SEA.bamboo, SEA.board, 0.45)
        : shade(blend(SEA.board, SEA.oldBamboo, 0.3 + 0.16 * random()), lerp(0.84, 1.06, random()));
      parts.add('wood', board(outline, FLOOR, BOARD.thick), trodden(tone));
      front = [back - 0.008, back - 0.008];
    });
  }
}

/** Where people come up and where they stand, their feet keep the boards bare. */
const trodden = (tone: Color) => (p: Vector3, n: Vector3) => {
  const way = Math.max(0, 1 - Math.hypot(p.x * 1.1 + 0.35, (p.z + 2) * 0.42));
  const white = n.y > 0.5 ? 0.16 * (1 - way) * (0.5 + p.x / (2 * WIDE)) : 0;
  return blend(tone, SEA.salt, white).multiplyScalar(1 + 0.16 * way);
};

function addLegs(parts: PartBin): void {
  const feet = [LEGS.front, LEGS.side, LEGS.back] as const;
  const foot: [number, number][] = [
    [0.02, -0.004],
    [0.13, -0.004],
    [0.13, 0.018],
    [0.118, 0.026],
    [0.082, 0.032],
    [0.074, 0.1],
    [0.064, 0.108],
  ];
  const head: [number, number][] = [
    [0.052, 0],
    [0.062, 0.01],
    [0.066, 0.05],
    [0.1, 0.105],
    [0.1, 0.122],
    [0.02, 0.122],
  ];
  const upTo = underBoards - JOIST.height;
  for (const side of [-1, 1])
    for (const [x, z] of feet) {
      const place = at([side * x, z], 0);
      const line = [0.03, 0.9, 1.8, upTo - 0.01].map((y) => v3(place.x, y, z));
      parts.add(
        'cast',
        tube(line, (t) => lerp(0.066, 0.053, t), 12),
        metal,
      );
      parts.add('cast', wheel(foot, place, UP, 16), metal);
      parts.add('cast', wheel(head, v3(place.x, upTo - 0.12, z), UP, 14), metal);
      for (const angle of [0.8, 2.37, 3.94, 5.5])
        bolt(
          parts,
          v3(place.x + Math.cos(angle) * 0.103, 0.024, z + Math.sin(angle) * 0.103),
          UP,
          0.011,
        );
    }
}

/** Ropes across each side, set up hard with a wooden pin, keep the legs from folding in a storm. */
function addBraces(parts: PartBin): void {
  const bays = [
    [LEGS.front, LEGS.side],
    [LEGS.side, LEGS.back],
  ] as const;
  for (const side of [-1, 1])
    for (const [from, to] of bays)
      for (const isRising of [true, false]) {
        const [low, high] = [0.2, 2.44];
        const out = isRising ? 0.013 : -0.013;
        const start = v3(side * (from[0] + out), isRising ? low : high, from[1]);
        const end = v3(side * (to[0] + out), isRising ? high : low, to[1]);
        layRope(parts, [start, end], { radius: 0.012, color: SEA.rope });
        for (const [leg, y] of [
          [from, start.y],
          [to, end.y],
        ] as const)
          lashing(
            parts,
            {
              center: v3(side * leg[0], y, leg[1]),
              axis: UP,
              radius: y < 1 ? 0.064 : 0.054,
              turns: 3,
            },
            { radius: 0.011, color: SEA.rope },
          );
        if (isRising) addPin(parts, start, end);
      }
}

/** A pin through the two parts of a rope twists it short. Twine keeps it from turning back. */
function addPin(parts: PartBin, from: Vector3, to: Vector3): void {
  const center = from.clone().lerp(to, 0.24);
  const axis = to.clone().sub(from).normalize();
  const across = axis
    .clone()
    .cross(v3(0, 0, 1))
    .normalize();
  const tip = (way: number): Vector3 => center.clone().addScaledVector(across, way);
  parts.add('wood', tube([tip(-0.1), tip(0), tip(0.1)], 0.0125, 7), SEA.bamboo);
  parts.add(
    'rope',
    tube(
      [-0.17, -0.06, 0, 0.06, 0.17].map((t) => center.clone().addScaledVector(axis, t)),
      (t) => lerp(0.013, 0.021, 1 - Math.abs(2 * t - 1)),
      7,
    ),
    shade(SEA.rope, 0.92),
  );
}

interface Post {
  at: readonly [x: number, z: number];
  /** Whether a rail leads on to the next one. */
  leads: boolean;
}

const POSTS: readonly Post[] = [
  { at: [-ENTRY, -DEPTH], leads: true },
  { at: [-WIDE, -DEPTH], leads: true },
  { at: [-WIDE, (SIDE_BACK - DEPTH) / 2], leads: true },
  { at: [-WIDE, SIDE_BACK], leads: true },
  { at: [0, 0], leads: true },
  { at: [WIDE, SIDE_BACK], leads: true },
  { at: [WIDE, (SIDE_BACK - DEPTH) / 2], leads: true },
  { at: [WIDE, -DEPTH], leads: true },
  { at: [ENTRY, -DEPTH], leads: false },
];

function addRail(parts: PartBin, random: () => number): void {
  const foot = KERB.top - 0.006;
  POSTS.forEach(({ at: spot, leads }, i) => {
    const isBack = spot[1] === -DEPTH;
    const base = isBack ? foot - 0.05 : foot;
    const post = [
      [0.046, 0],
      [0.046, 0.012],
      [0.031, 0.022],
      [0.024, 0.09],
      [0.023, TOP - base - 0.03],
      [0.029, TOP - base - 0.018],
      [0.034, TOP - base + 0.002],
      [0.027, TOP - base + 0.024],
      [0, TOP - base + 0.031],
    ] as const;
    parts.add('cast', wheel(post, at(spot, base), UP, 10), metal);
    if (!leads) return;
    const next = POSTS[i + 1]!.at;
    const [from, to] = [at(spot, TOP), at(next, TOP)];
    parts.add('cast', tube([from, from.clone().lerp(to, 0.5), to], RAIL_RADIUS, 9), metal);
    for (const high of [0.36, 0.7]) {
      const line = hanging(
        at(spot, FLOOR + high),
        at(next, FLOOR + high),
        lerp(0.02, 0.05, random()),
      );
      layRope(parts, line, { radius: 0.0105 });
      const ahead = line[1]!.clone().sub(line[0]!);
      lashing(
        parts,
        { center: at(spot, FLOOR + high), axis: UP, radius: 0.0235, turns: 2 },
        { radius: 0.0095 },
      );
      // The end comes back around the post and is bound to its own rope.
      lashing(
        parts,
        {
          center: line[0]!.clone().addScaledVector(ahead.normalize(), 0.09),
          axis: ahead,
          radius: 0.0105,
          turns: 6,
        },
        { radius: 0.0045, color: SEA.oldRope },
      );
    }
  });
}

function addSteps(parts: PartBin): void {
  const { half, run } = STEPS;
  const count = 10;
  const spot = (side: number, share: number, out = 0): Vector3 =>
    v3(side * (half + out), FLOOR * (1 - share), -DEPTH - run * share);
  const lean = v3(0, run, -FLOOR).normalize();
  for (const side of [-1, 1]) {
    const beam = { width: 0.045, height: 0.13, soften: 0.012, up: lean, rows: 2 };
    parts.add('cast', castBeam(spot(side, 0.02), spot(side, 0.985), beam), metal);
    parts.add(
      'cast',
      softBox([0.13, 0.03, 0.2], [side * half, 0.012, -DEPTH - run + 0.01], 0.01),
      metal,
    );
    bolt(parts, v3(side * (half + 0.045), 0.026, -DEPTH - run + 0.05), UP, 0.011);
    // A pole to hold on to, from the post above to one below.
    const [high, low] = [
      v3(side * ENTRY, TOP - 0.03, -DEPTH),
      v3(side * ENTRY, 0.86, -DEPTH - run),
    ];
    bamboo(parts, low, high, { radius: 0.021, tone: SEA.bamboo, step: 0.5 }, PLACE, {
      rubbed: () => 0.8,
    });
    parts.add(
      'cast',
      tube([v3(low.x, 0.16, low.z + 0.05), v3(low.x, 0.89, low.z)], 0.021, 9),
      metal,
    );
    lashing(parts, { center: low, axis: high.clone().sub(low), radius: 0.023, turns: 4 });
    lashing(parts, { center: high.clone().lerp(low, 0.012), axis: UP, radius: 0.033, turns: 4 });
  }
  for (let i = 1; i < count; i += 1) {
    const { y, z } = spot(0, i / count);
    const [a, b] = [half - 0.012, 0.1];
    parts.add(
      'wood',
      board(
        [
          [-a, z + b],
          [a, z + b],
          [a, z - b],
          [-a, z - b],
        ],
        y,
        0.032,
      ),
      (p) =>
        shade(blend(SEA.board, SEA.oldBamboo, 0.4), 1.15 - 0.4 * Math.min(1, Math.abs(p.x) / half)),
    );
  }
}

export function addFrame(parts: PartBin, random: () => number): void {
  addLegs(parts);
  addBraces(parts);
  addFloor(parts, random);
  addRail(parts, random);
  addSteps(parts);
}

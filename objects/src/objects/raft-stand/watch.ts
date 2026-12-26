/** Where somebody always sits: a bench in the lee of a cloth, a blanket, a mug, and what the brake says. */
import { type BufferGeometry, type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { helix, layRope, SEA, smooth, tube } from '../../kit/sea';
import { clamp01, lerp, loftLoops, type PartBin, smoothstep, softBox } from '../../kit/shapes';
import { bind, bindCross, bamboo, board, thickCloth, UP, v3, wheel } from './pieces';
import { alongRail, DEPTH, ENTRY, FLOOR, PLACE, RAIL, RAIL_RADIUS, SIDE_BACK, WIDE } from './plan';
import { LEVER } from './winch';

const TOP = FLOOR + RAIL;

/** Canvas along the side from which wind and spray come. The wind presses it in between its lacings. */
function addDodger(parts: PartBin): void {
  const middle = (SIDE_BACK - DEPTH) / 2;
  const canvas = blend(PALETTE.canvas, PALETTE.ballast, 0.25);
  const patch = blend(PALETTE.clay, PALETTE.canvas, 0.45);
  const [low, high] = [FLOOR + 0.1, TOP - 0.055];
  const bays = [
    [SIDE_BACK - 0.05, middle + 0.045],
    [middle - 0.045, -DEPTH + 0.05],
  ] as const;
  bays.forEach(([from, to], bay) => {
    const [rows, columns] = [6, 12];
    const at = (r: number, c: number): Vector3 => {
      const [u, w] = [c / columns, r / rows];
      const eyes = Math.abs(Math.sin(u * Math.PI * 6));
      // Between two eyelets, the hem hangs in a shallow bow.
      const y = lerp(low + 0.022 * eyes, high - 0.028 * eyes, w);
      const swell = 0.105 * Math.sin(Math.PI * u) ** 0.7 * Math.sin(Math.PI * (0.12 + 0.76 * w));
      const fold = 0.012 * Math.sin(u * 19 + w * 5 + bay) * (1 - w);
      return v3(WIDE - 0.012 - swell - fold, y, lerp(from, to, u));
    };
    const grid = Array.from({ length: rows + 1 }, (_, r) =>
      Array.from({ length: columns + 1 }, (_, c) => at(r, c)),
    );
    const salted: Color = blend(canvas, SEA.salt, 0.6);
    parts.add('cloth', thickCloth(grid, 0.012), (p, n) => {
      const outside = clamp01(n.x);
      const wet = 1 - smoothstep(low, low + 0.28, p.y);
      return blend(canvas, salted, outside).multiplyScalar(1 - 0.28 * wet);
    });
    if (bay === 0) {
      const mend = Array.from({ length: 4 }, (_, r) =>
        Array.from({ length: 5 }, (_, c) =>
          at(1.7 + r * 0.72, 4.4 + c * 0.75).add(v3(-0.011, 0, 0)),
        ),
      );
      parts.add('cloth', thickCloth(mend, 0.008), patch);
    }
    addLacing(parts, at, [rows, columns], [from, to]);
  });
}

/** A cord runs around the rail and through the hem, and another one around a rope at the floor. */
function addLacing(
  parts: PartBin,
  at: (r: number, c: number) => Vector3,
  [rows, columns]: readonly [number, number],
  [from, to]: readonly [number, number],
): void {
  for (const isTop of [true, false]) {
    const bar = v3(WIDE, isTop ? TOP : FLOOR + 0.05, 0);
    const line: Vector3[] = [];
    for (let i = 0; i <= 6; i += 1) {
      const u = i / 6;
      const hem = at(isTop ? rows : 0, u * columns);
      const z = lerp(from, to, u);
      const next = lerp(from, to, Math.min(1, u + 1 / 12));
      const up = isTop ? 1 : -1;
      const wide = isTop ? RAIL_RADIUS + 0.006 : 0.04;
      line.push(hem.clone().add(v3(-0.014, 0, 0)));
      line.push(v3(bar.x - wide, bar.y, lerp(z, next, 0.3)));
      if (isTop) line.push(v3(bar.x, bar.y + up * wide, lerp(z, next, 0.5)));
      line.push(v3(bar.x + wide, bar.y, lerp(z, next, 0.7)));
      line.push(hem.clone().add(v3(0.014, 0, (next - z) * 0.92)));
    }
    parts.add('rope', tube(smooth(line.slice(0, -1), 2), 0.0055, 3), SEA.rope);
  }
}

const SEAT = { x: 1.62, z: -2.66, y: FLOOR + 0.44, wide: 0.72, deep: 0.42, back: 0.47 };

/** A bench of bamboo, bound where its poles cross. Its cushion is stuffed with dry weed. */
function addSeat(parts: PartBin): void {
  const { x, z, y, wide, deep, back } = SEAT;
  const tone = blend(SEA.bamboo, SEA.oldBamboo, 0.25);
  const pole = (from: Vector3, to: Vector3, radius = 0.021): void =>
    bamboo(parts, from, to, { radius, tone, step: 0.3 }, PLACE, { rubbed: () => 0.6 });
  const [r, half] = [0.021, wide / 2];
  for (const side of [-1, 1]) {
    const post = x + side * (half - 0.05);
    pole(v3(post, FLOOR - 0.002, z + deep / 2), v3(post, y - 0.01, z + deep / 2));
    pole(v3(post, FLOOR - 0.002, z - deep / 2 + 0.03), v3(post, y + back, z - deep / 2 - 0.09));
    const rail = post + side * 2 * r;
    pole(v3(rail, y - 0.055, z + deep / 2 + 0.05), v3(rail, y - 0.055, z - deep / 2 - 0.06));
    for (const dz of [deep / 2, -deep / 2 - 0.002])
      bindCross(parts, v3(post + side * r, y - 0.055, z + dz), [v3(0, 0, 1), UP], 0.031);
  }
  // Slats lie across, and two more carry the back.
  for (let i = 0; i < 5; i += 1) {
    const dz = lerp(deep / 2, -deep / 2 + 0.07, i / 4);
    parts.add(
      'wood',
      board(
        [
          [x - half - 0.04, z + dz + 0.034],
          [x + half + 0.04, z + dz + 0.034],
          [x + half + 0.04, z + dz - 0.034],
          [x - half - 0.04, z + dz - 0.034],
        ],
        y - 0.012,
        0.022,
      ),
      shade(SEA.board, 1.1 + 0.08 * (i % 2)),
    );
  }
  for (const high of [0.2, 0.42]) {
    const lean = -deep / 2 + 0.03 - 0.12 * ((high + 0.44) / (back + 0.44));
    const line = [
      v3(x - half - 0.06, y + high, z + lean + 2 * r),
      v3(x + half + 0.06, y + high, z + lean + 2 * r),
    ] as const;
    pole(...line);
    for (const side of [-1, 1])
      bind(parts, {
        center: v3(x + side * (half - 0.05), y + high, z + lean + r),
        axis: v3(1, 0.9, 0),
        radius: 0.034,
        turns: 3,
      });
  }
  const cushion = pillow(v3(x + 0.02, y - 0.012, z + 0.03), [wide - 0.1, 0.075, deep - 0.05]);
  parts.add('cloth', cushion, (p) => shade(PALETTE.ink, 1.1 + 2.4 * Math.max(0, p.y - y - 0.03)));
}

/** A flat bag: straight below, round above, and pressed in where people sit. */
function pillow(foot: Vector3, [w, h, d]: readonly [number, number, number]) {
  const [rows, sides] = [5, 24];
  const loops = Array.from({ length: rows + 1 }, (_, r) => {
    const t = r / rows;
    const wide = 0.93 + 0.07 * Math.sin(Math.PI * Math.min(1, t * 1.2 + 0.12)) - 0.3 * t ** 4;
    return Array.from({ length: sides }, (_, k) => {
      const angle = (k / sides) * Math.PI * 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const square = (value: number): number => Math.sign(value) * Math.abs(value) ** 0.45;
      return v3(
        foot.x + (square(c) * w * wide) / 2,
        foot.y + h * (1 - (1 - t) ** 1.6) * (1 - 0.16 * t),
        foot.z + (square(s) * d * wide) / 2,
      );
    });
  });
  return loftLoops(loops, { capStart: true, capEnd: true });
}

/** The blanket hangs over the back, as whoever got up threw it off. Its stripe is somebody's own. */
function addBlanket(parts: PartBin): void {
  const { x, z, y, deep, back } = SEAT;
  const [rows, columns] = [24, 12];
  const top = y + back - 0.01;
  const over = z - deep / 2 - 0.045;
  // From the hem behind the bench, over the pole, down to the seat, over its edge, and down.
  const path = smooth(
    [
      v3(0, top - 0.42, over - 0.075),
      v3(0, top - 0.2, over - 0.07),
      v3(0, top - 0.02, over - 0.05),
      v3(0, top + 0.035, over),
      v3(0, top - 0.03, over + 0.062),
      v3(0, y + 0.2, z - deep / 2 + 0.085),
      v3(0, y + 0.092, z - deep / 2 + 0.17),
      v3(0, y + 0.084, z + 0.09),
      v3(0, y + 0.07, z + deep / 2 - 0.02),
      v3(0, y - 0.01, z + deep / 2 + 0.05),
      v3(0, y - 0.13, z + deep / 2 + 0.058),
    ],
    3,
  );
  const grid = Array.from({ length: rows + 1 }, (_, r) => {
    const spot = (r / rows) * (path.length - 1);
    const i = Math.min(path.length - 2, Math.floor(spot));
    const on = path[i]!.clone().lerp(path[i + 1]!, spot - i);
    const ahead = path[i + 1]!.clone().sub(path[i]!).normalize();
    const out = v3(0, ahead.z, -ahead.y);
    const t = r / rows;
    return Array.from({ length: columns + 1 }, (_, c) => {
      const u = c / columns - 0.5;
      // It lies askew, and falls in folds where nothing carries it.
      const free = Math.max(smoothstep(0.62, 1, t), 1 - smoothstep(0, 0.3, t));
      const wide = lerp(0.6, 0.52, t) * (1 - 0.07 * free);
      const fold = Math.sin(u * 21 + t * 2.2) * lerp(0.004, 0.021, free);
      return on
        .clone()
        .addScaledVector(out, 0.012 + Math.abs(fold) + fold * 0.4)
        .add(v3(x - 0.09 + 0.05 * t + u * wide * 1.12, u * 0.05 * free, 0));
    });
  });
  // Its tones are woven in, so each stripe is a piece of its own that ends where the next one begins.
  const wool = blend(PALETTE.wool, PALETTE.webbing, 0.3);
  const pale = blend(PALETTE.canvas, PALETTE.webbing, 0.15);
  const stripes = [
    [0, 2, wool],
    [2, 3, pale],
    [3, 4, wool],
    [4, 5, pale],
    [5, 19, wool],
    [19, 20, pale],
    [20, 21, wool],
    [21, 22, pale],
    [22, rows, wool],
  ] as const;
  const sheet = thickCloth(grid, 0.016);
  const wide = columns + 1;
  const side = wide * (rows + 1);
  for (const [from, to, tone] of stripes)
    parts.add('cloth', rowsOf(sheet, wide, side, [from, to]), tone);
}

/** Some rows of a cloth, cut out of it with their share of the hem. */
function rowsOf(
  sheet: BufferGeometry,
  wide: number,
  side: number,
  [from, to]: readonly [number, number],
): BufferGeometry {
  const position = sheet.attributes.position!;
  const rowAt = (i: number): number => {
    if (i < 2 * side) return Math.floor((i % side) / wide);
    // The hem starts as a copy of the rim of both sides, so its row follows from where it lies.
    let best = 0;
    let least = Infinity;
    for (let k = 0; k < 2 * side; k += 1) {
      const away =
        (position.getX(i) - position.getX(k)) ** 2 +
        (position.getY(i) - position.getY(k)) ** 2 +
        (position.getZ(i) - position.getZ(k)) ** 2;
      if (away < least) [best, least] = [Math.floor((k % side) / wide), away];
    }
    return best;
  };
  const rowsAt = Array.from({ length: position.count }, (_, i) => rowAt(i));
  const index = sheet.index!;
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const middle = corners.reduce((sum, k) => sum + rowsAt[k]!, 0) / 3;
    if (middle > from && middle < to) kept.push(...corners);
    else if (middle === from && from === 0) kept.push(...corners);
    else if (middle === to && to * wide + wide === side) kept.push(...corners);
  }
  const cut = sheet.clone();
  cut.setIndex(kept);
  return cut;
}

const SHELF = { along: 1.1975, wide: 0.17, long: 0.72 };

/** A board on the rail before the visitor. A rim and a cord keep things on it when the raft heaves. */
function addShelf(parts: PartBin): void {
  const middle = alongRail(-1, SHELF.along, 0.045, TOP + RAIL_RADIUS);
  const angle = -Math.PI / 6;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  /** Meters along the shelf toward the corner of the raft, up from its top, and inward. */
  const at = (along: number, up: number, inward: number): Vector3 =>
    v3(
      middle.x + along * c - inward * -s,
      middle.y + 0.022 + up,
      middle.z - along * s - inward * c,
    );
  const { long, wide } = SHELF;
  const outline = (
    [
      [-long / 2, -wide / 2],
      [long / 2, -wide / 2],
      [long / 2, wide / 2],
      [-long / 2, wide / 2],
    ] as const
  ).map(([a, b]) => {
    const p = at(a, 0, b);
    return [p.x, p.z] as const;
  });
  const tone = blend(PALETTE.wood, SEA.oldBamboo, 0.55);
  parts.add('wood', board(outline, middle.y + 0.022, 0.022, 0.007), (p) =>
    blend(tone, SEA.salt, 0.12 + 0.1 * Math.sin(p.x * 13)),
  );
  for (const side of [-1, 1]) {
    const edge = [-long / 2 + 0.02, long / 2 - 0.02].map((a) =>
      at(a, 0.009, side * (wide / 2 - 0.012)),
    );
    parts.add('wood', tube([edge[0]!, edge[1]!], 0.0095, 7), SEA.bamboo);
    // The names of the dead hang below. These lashings go down between two of them.
    const spot = side * 0.285;
    for (const beside of [-0.007, 0.007]) {
      const [near, far, low] = [0.03 - 0.045, -0.03 - 0.045, -0.022 - 2 * RAIL_RADIUS - 0.005];
      const loop = [
        at(spot + beside, 0.005, near),
        at(spot + beside, -0.03, near + 0.002),
        at(spot + beside, low, near - 0.016),
        at(spot + beside, low, far + 0.016),
        at(spot + beside, -0.03, far - 0.002),
        at(spot + beside, 0.005, far),
        at(spot + beside, 0.005, near),
      ];
      parts.add('rope', tube(loop, 0.0062, 5), SEA.rope);
    }
  }
  addMug(parts, at(0.17, 0, 0.01), Math.PI * 0.86);
  addMittens(parts, at);
  const cord = [
    at(-long / 2 + 0.06, 0.004, -0.062),
    at(-0.2, 0.034, -0.03),
    at(-0.11, 0.036, 0.02),
    at(-0.02, 0.004, 0.064),
  ];
  parts.add('rope', tube(smooth(cord, 5), 0.0042, 5), SEA.oldRope);
}

/** Enamel from the ship, chipped at the rim, with a ring of what was in it. */
function addMug(parts: PartBin, foot: Vector3, turn: number): void {
  const outline: [number, number][] = [
    [0.001, 0.0],
    [0.037, 0.0],
    [0.0425, 0.006],
    [0.0435, 0.05],
    [0.0435, 0.084],
    [0.0465, 0.088],
    [0.0455, 0.0915],
    [0.0415, 0.09],
    [0.04, 0.06],
    [0.04, 0.048],
    [0.001, 0.047],
  ];
  parts.add('cast', wheel(outline, foot, UP, 22), (p) => {
    const high = p.y - foot.y;
    const inside = Math.hypot(p.x - foot.x, p.z - foot.z) < 0.0405 && high > 0.04;
    if (high > 0.083) return PALETTE.ink;
    if (inside) return high < 0.0485 ? shade(PALETTE.woodDark, 0.42) : shade(PALETTE.linen, 0.8);
    return PALETTE.linen;
  });
  const out = v3(Math.cos(turn), 0, Math.sin(turn));
  const ear = [
    [0.041, 0.074],
    [0.06, 0.077],
    [0.0735, 0.063],
    [0.0735, 0.041],
    [0.062, 0.024],
    [0.0415, 0.019],
  ].map(([away, up]) =>
    foot
      .clone()
      .addScaledVector(out, away!)
      .add(v3(0, up!, 0)),
  );
  parts.add('cast', tube(smooth(ear, 4), 0.0053, 8), PALETTE.ink);
}

/** Two mittens, one on the other, below the cord. They are knitted for a small hand. */
function addMittens(
  parts: PartBin,
  at: (along: number, up: number, inward: number) => Vector3,
): void {
  const wool = [
    blend(PALETTE.accent, PALETTE.clay, 0.3),
    shade(blend(PALETTE.accent, PALETTE.clay, 0.3), 0.86),
  ];
  wool.forEach((tone, i) => {
    const turn = i === 0 ? 0.12 : -0.2;
    const spot = (long: number, wide: number, up: number): Vector3 => {
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      return at(
        -0.2 + long * c - wide * s,
        0.001 + i * 0.019 + up,
        0.008 * i + long * s + wide * c,
      );
    };
    const sock = (points: readonly (readonly [number, number, number])[]) => {
      const loops = points.map(([long, wide, half]) =>
        Array.from({ length: 12 }, (_, k) => {
          const angle = (k / 12) * Math.PI * 2;
          const high = Math.max(0.003, Math.min(0.0115, half * 0.42));
          return spot(long, wide + Math.cos(angle) * half, high * (1 + Math.sin(angle)));
        }),
      );
      return loftLoops(loops, { capStart: true, capEnd: true });
    };
    const hand = sock([
      [-0.115, 0, 0.034],
      [-0.108, 0, 0.037],
      [-0.06, 0, 0.034],
      [-0.052, 0, 0.038],
      [0, 0, 0.044],
      [0.05, 0, 0.041],
      [0.08, 0, 0.029],
      [0.093, 0, 0.01],
    ]);
    parts.add('cloth', hand, (p) => {
      const cuff = p.distanceTo(spot(-0.085, 0, 0.01)) < 0.045;
      return cuff ? blend(tone, PALETTE.linen, 0.6) : tone;
    });
    parts.add(
      'cloth',
      sock([
        [-0.02, 0.03, 0.013],
        [0.012, 0.052, 0.0135],
        [0.034, 0.062, 0.011],
        [0.044, 0.066, 0.004],
      ]),
      tone,
    );
  });
}

/**
 * What the brake says: a cord goes up from the end of its lever, over a wheel on the post at the way in,
 * and carries a knot. When the sea pulls harder, the bucket rises and the knot sinks along the notches.
 */
function addStrain(parts: PartBin): void {
  const [x, z] = [LEVER.x, -DEPTH + 0.115];
  const wheelAt = v3(x - 0.005, TOP - 0.075, z);
  const arm = v3(ENTRY, TOP - 0.075, -DEPTH);
  parts.add(
    'cast',
    tube([arm, v3(arm.x, arm.y, z), v3(x + 0.03, arm.y, z)], 0.0125, 7),
    SEA.magnesium,
  );
  parts.add(
    'cast',
    wheel(
      [
        [0.01, -0.012],
        [0.042, -0.012],
        [0.032, 0],
        [0.042, 0.012],
        [0.01, 0.012],
      ],
      wheelAt,
      v3(1, 0, 0),
      16,
    ),
    SEA.magnesium,
  );
  const r = 0.036;
  const low = v3(x - 0.005, LEVER.y - 0.03, LEVER.end + 0.03);
  const up = v3(x - 0.005, wheelAt.y, z - r);
  const over = Array.from({ length: 6 }, (_, i) => {
    const angle = Math.PI * (1 - (i + 1) / 6);
    return wheelAt.clone().add(v3(0, Math.sin(angle) * r, Math.cos(angle) * r));
  });
  const knot = v3(x - 0.005, FLOOR + 0.62, z + r);
  layRope(parts, [low, up, ...over, knot], { radius: 0.0052 });
  bind(parts, { center: low, axis: v3(0, 0.1, 1), radius: 0.026, turns: 3 }, { radius: 0.0055 });
  const fist: [number, number][] = [
    [0, -0.034],
    [0.02, -0.028],
    [0.031, -0.01],
    [0.031, 0.01],
    [0.02, 0.028],
    [0.006, 0.036],
  ];
  parts.add('rope', wheel(fist, knot, UP, 10), PALETTE.wool);
  // A bamboo slat with a notch for each cup of water that the bucket has taken so far.
  const slat = v3(x + 0.055, 0, z + r);
  bamboo(
    parts,
    slat.clone().setY(FLOOR - 0.002),
    slat.clone().setY(TOP - 0.13),
    { radius: 0.013, tone: SEA.bamboo, step: 0.3 },
    PLACE,
  );
  for (let i = 0; i < 9; i += 1)
    parts.add(
      'wood',
      softBox(
        [i % 4 === 0 ? 0.05 : 0.034, 0.007, 0.007],
        [slat.x - 0.012, FLOOR + 0.42 + i * 0.05, slat.z + 0.013],
        0,
      ),
      shade(PALETTE.woodDark, 0.6),
    );
  bind(
    parts,
    { center: v3(x + 0.03, TOP - 0.155, z + 0.018), axis: v3(0.3, 1, 0), radius: 0.034, turns: 3 },
    { radius: 0.005 },
  );
}

/** The short line that is thrown to a boat, coiled and hung up at the post beside the way in. */
function addHeavingLine(parts: PartBin): void {
  const hook = v3(-WIDE + 0.045, TOP - 0.06, (SIDE_BACK - DEPTH) / 2);
  const line = helix({
    start: v3(0, 0, 0),
    axis: v3(1, 0, 0),
    radius: 1,
    turns: 6,
    pitch: 1,
    steps: 13,
  });
  const path = line.map((p, i) => {
    const turn = i / 13;
    const wide = 0.115 + 0.012 * Math.sin(turn * 2.6);
    const long = 0.2 + 0.014 * Math.sin(turn * 4.1);
    const spread = 0.0165 * ((Math.floor(turn) * 3) % 7) * 0.5;
    const hang = lerp(0.35, 1, 0.5 - p.y / 2);
    return v3(hook.x + 0.012 + spread * hang, hook.y - 0.19 + p.y * long, hook.z + p.z * wide);
  });
  layRope(parts, path, { radius: 0.0085 });
  bind(
    parts,
    { center: v3(hook.x + 0.03, hook.y - 0.09, hook.z), axis: UP, radius: 0.062, turns: 4 },
    { radius: 0.0085 },
  );
  parts.add(
    'cast',
    tube(
      smooth(
        [
          v3(-WIDE, hook.y + 0.012, hook.z),
          v3(hook.x + 0.02, hook.y + 0.002, hook.z),
          v3(hook.x + 0.062, hook.y + 0.004, hook.z),
          v3(hook.x + 0.074, hook.y + 0.035, hook.z),
        ],
        4,
      ),
      0.008,
      7,
    ),
    SEA.magnesium,
  );
}

export function addWatch(parts: PartBin): void {
  addDodger(parts);
  addSeat(parts);
  addBlanket(parts);
  addShelf(parts);
  addStrain(parts);
  addHeavingLine(parts);
}

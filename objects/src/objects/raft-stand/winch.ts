/**
 * The winch below the landing. The line takes three turns around a barrel on the deck, which holds the
 * town, and its tail lies on the drum. A band brakes that, and what pulls the band tight is a bucket of sea
 * water on a lever: when the sea pulls too hard, line runs out instead of the raft going under. Whoever
 * hauls turns the star of poles, once the trip line has emptied the great cone.
 */
import { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { castBeam, helix, layRope, oldSteel, SEA, seaworn, tube } from '../../kit/sea';
import { gridSurface, lerp, loftLoops, type PartBin, smoothstep } from '../../kit/shapes';
import { bamboo, bind, plate, strut, stud, UP, v3, wheel } from './pieces';
import { BARREL, DRUM, LINE, PLACE } from './plan';

const metal = seaworn(SEA.magnesium, PLACE);
const X = v3(1, 0, 0);
const { center: MID } = DRUM;
/** Where both frames stand, to the side of the middle. */
const FRAME = 0.76;
/** Middle of the rim on which the band runs. */
const RIM = 0.6;
const STAR = { x: -0.98, reach: 0.72 };
/** The lever: where the band pulls it, around what it turns, and where the bucket hangs. */
export const LEVER = {
  y: 1.02,
  band: -2.43,
  turns: -2.62,
  bucket: -3.5,
  end: -3.86,
  x: RIM,
} as const;

const aroundDrum = (angle: number, radius: number, x: number): Vector3 =>
  v3(x, MID.y + Math.sin(angle) * radius, MID.z + Math.cos(angle) * radius);

/** The rope on the drum, turn beside turn. The upper layer ends where the line leaves it. */
function addWound(parts: PartBin): void {
  const [sides, rows] = [18, 2];
  const pitch = LINE * 2;
  const long = 2 * (DRUM.half - 0.004);
  const turns = Math.floor(long / pitch);
  const step = long / turns;
  const grid = Array.from({ length: turns * rows + 1 }, (_, i) => {
    const across = (i / rows) % 1;
    return Array.from({ length: sides + 1 }, (_, k) => {
      const angle = (k / sides) * Math.PI * 2;
      // The rope climbs from one turn to the next over a short way, as it does when it is wound taut.
      const climb = smoothstep(0.62, 0.8, k / sides) * step;
      const x = -DRUM.half + 0.004 + (i / rows) * step + climb;
      const isUpper = x < DRUM.ends + step * 0.4;
      const ridge = Math.sqrt(1 - Math.min(0.92, (2 * across - 1) ** 2)) * LINE;
      const middle = isUpper ? DRUM.layer : DRUM.under;
      return aroundDrum(angle, middle + ridge, Math.min(DRUM.half - 0.004, x));
    });
  });
  const skin = gridSurface(grid, { flip: true });
  const wet = shade(blend(SEA.rope, PALETTE.webbing, 0.35), 0.92);
  parts.add('rope', skin, (p) => {
    const deep = Math.hypot(p.y - MID.y, p.z - MID.z);
    const isUpper = deep > DRUM.layer;
    const ridge = smoothstep(0.35, 1, (deep - (isUpper ? DRUM.layer : DRUM.under)) / LINE);
    return shade(isUpper ? wet : SEA.rope, lerp(0.5, 1, ridge));
  });
}

function addDrum(parts: PartBin): void {
  const { half, flange, brake } = DRUM;
  const disc = (side: number, outline: [number, number][]): void => {
    const middle = v3(side * half, MID.y, MID.z);
    parts.add('cast', wheel(outline, middle, v3(side, 0, 0), 24), metal);
  };
  const flat: [number, number][] = [
    [0.38, 0],
    [flange - 0.015, 0],
    [flange, 0.012],
    [flange, 0.034],
    [flange - 0.012, 0.046],
    [flange - 0.07, 0.046],
    [flange - 0.09, 0.03],
  ];
  disc(1, [...flat, [brake, 0.03], [brake, 0.155], [brake - 0.03, 0.155], [brake - 0.04, 0.04]]);
  disc(-1, [...flat, [flange - 0.13, 0.03]]);
  // Five arms on either side carry the rims.
  for (const side of [-1, 1]) {
    const x = side * (half + 0.035);
    parts.add(
      'cast',
      wheel(
        [
          [0.05, -0.05],
          [0.13, -0.05],
          [0.13, 0.05],
          [0.105, 0.075],
          [0.05, 0.08],
        ],
        v3(x, MID.y, MID.z),
        v3(side, 0, 0),
        18,
      ),
      metal,
    );
    parts.add(
      'cast',
      wheel(
        [
          [0.47, -0.012],
          [0.47, 0.012],
          [0.02, 0.012],
        ],
        v3(x, MID.y, MID.z),
        v3(side, 0, 0),
        24,
      ),
      shade(SEA.magnesium, 0.62),
    );
    for (let i = 0; i < 5; i += 1) {
      const angle = (i / 5) * Math.PI * 2 + 0.2;
      const spoke = [aroundDrum(angle, 0.1, x + side * 0.012), aroundDrum(angle, 0.49, x)];
      parts.add(
        'cast',
        tube(spoke, (t) => lerp(0.042, 0.031, t), 7),
        metal,
      );
    }
  }
  addRatchet(parts);
}

/** Teeth on the other rim, and the pawl that falls into them while people rest. */
function addRatchet(parts: PartBin): void {
  const count = 22;
  const x = -DRUM.half - 0.046;
  const teeth = Array.from({ length: count * 2 }, (_, i) => {
    const angle = -(Math.floor(i / 2) / count) * Math.PI * 2;
    return i % 2 === 0
      ? aroundDrum(angle, DRUM.flange - 0.01, x)
      : aroundDrum(angle, DRUM.flange - 0.062, x);
  });
  const inner = teeth.map((_, i) => aroundDrum((-i / teeth.length) * Math.PI * 2, 0.5, x - 0.045));
  const outer = teeth.map((p) => p.clone().setX(x - 0.045));
  parts.add('cast', loftLoops([teeth, outer, inner], { orient: true }), metal);
  const hinge = v3(x - 0.02, MID.y + 0.4, MID.z + 0.71);
  const tip = aroundDrum(0.62, DRUM.flange - 0.045, x - 0.02);
  parts.add(
    'steel',
    castBeam(hinge, tip, { width: 0.036, height: 0.05, taper: 0.55, soften: 0.008 }),
    oldSteel,
  );
  parts.add(
    'steel',
    wheel(
      [
        [0, -0.2],
        [0.02, -0.2],
        [0.02, 0.04],
        [0, 0.044],
      ],
      hinge,
      X,
      10,
    ),
    oldSteel,
  );
  // It is held by an arm of the frame, and lifted by its tail.
  parts.add(
    'cast',
    strut(v3(-FRAME, MID.y + 0.03, MID.z + 0.04), v3(-FRAME, hinge.y, hinge.z + 0.03), {
      width: 0.05,
      height: 0.075,
      soften: 0.014,
      taper: 0.8,
    }),
    metal,
  );
  const tail = hinge.clone().add(v3(0, 0.05, 0.15));
  parts.add('steel', tube([hinge, tail], 0.012, 7), oldSteel);
  parts.add('wood', tube([tail.clone().lerp(hinge, 0.25), tail], 0.02, 8), PALETTE.accent);
}

/** Two frames like a trestle, with a cap over each end of the shaft. */
function addTrestles(parts: PartBin): void {
  const sill = { width: 0.12, height: 0.075, soften: 0.016 };
  const leg = { width: 0.095, height: 0.07, soften: 0.018, taper: 0.88 };
  for (const side of [-1, 1]) {
    const x = side * FRAME;
    const ends = [MID.z + 0.78, MID.z - 0.92] as const;
    parts.add('cast', castBeam(v3(x, 0.034, ends[0]), v3(x, 0.034, ends[1]), sill), metal);
    for (const z of [0.62, -0.62]) {
      const foot = v3(x, 0.05, MID.z + z);
      parts.add(
        'cast',
        strut(foot, v3(x, MID.y - 0.03, MID.z + z * 0.12), { ...leg, up: X }),
        metal,
      );
      const aside = v3(x, 0.07, MID.z + z * 1.19);
      stud(parts, aside, UP, 0.019);
    }
    parts.add(
      'cast',
      wheel(
        [
          [0.046, -0.07],
          [0.1, -0.07],
          [0.112, -0.055],
          [0.112, 0.055],
          [0.1, 0.07],
          [0.046, 0.07],
        ],
        v3(x, MID.y, MID.z),
        X,
        12,
      ),
      metal,
    );
  }
  for (const z of [0.7, -0.84])
    parts.add(
      'cast',
      castBeam(v3(-FRAME, 0.04, MID.z + z), v3(FRAME, 0.04, MID.z + z), {
        width: 0.08,
        height: 0.07,
        soften: 0.014,
      }),
      metal,
    );
  // The shaft came with the ship. Its ends are packed with grease.
  parts.add(
    'steel',
    wheel(
      [
        [0, -1.13],
        [0.036, -1.13],
        [0.044, -1.12],
        [0.044, 0.92],
        [0.034, 0.935],
        [0, 0.935],
      ],
      MID,
      X,
      10,
    ),
    oldSteel,
  );
  for (const x of [-FRAME - 0.074, FRAME + 0.074])
    parts.add(
      'steel',
      wheel(
        [
          [0.04, -0.012],
          [0.066, -0.006],
          [0.07, 0.004],
          [0.04, 0.014],
        ],
        v3(x, MID.y, MID.z),
        X,
        12,
      ),
      shade(SEA.steel, 0.45),
    );
}

/** Six poles in a hub: whoever hauls walks around it with his hands. One pole is new. */
function addStar(parts: PartBin): void {
  const hub = v3(STAR.x, MID.y, MID.z);
  parts.add(
    'cast',
    wheel(
      [
        [0.03, -0.085],
        [0.095, -0.085],
        [0.13, -0.05],
        [0.13, 0.05],
        [0.095, 0.085],
        [0.03, 0.085],
      ],
      hub,
      X,
      14,
    ),
    metal,
  );
  for (let i = 0; i < 6; i += 1) {
    const angle = (i / 6) * Math.PI * 2 + 0.33;
    const spot = (radius: number): Vector3 => aroundDrum(angle, radius, STAR.x);
    const isNew = i === 1;
    const tone = isNew ? blend(PALETTE.wood, PALETTE.canvas, 0.25) : shade(SEA.oldBamboo, 1);
    bamboo(
      parts,
      spot(0.1),
      spot(STAR.reach),
      { radius: 0.025, tone, step: 0.36, sides: 6 },
      PLACE,
    );
    parts.add(
      'cast',
      wheel(
        [
          [0.042, 0],
          [0.036, 0.055],
          [0.024, 0.06],
        ],
        spot(0.115),
        spot(1).sub(spot(0)),
        8,
      ),
      metal,
    );
    // Cord where the hands go. On the new one it is still pale.
    const [from, to] = [spot(STAR.reach - 0.2), spot(STAR.reach - 0.03)];
    parts.add(
      'rope',
      tube(
        [from, from.clone().lerp(to, 0.06), from.clone().lerp(to, 0.94), to],
        (t) => (t < 0.01 || t > 0.99 ? 0.028 : 0.034),
        8,
      ),
      isNew ? SEA.rope : PALETTE.accent,
    );
  }
}

/** The band goes down around the front of the drum and comes up behind it, where the lever holds it. */
function addBrake(parts: PartBin): void {
  const steps = 26;
  const strip = (radius: number, from: number, to: number): Vector3[][] =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const angle = -Math.PI * lerp(from, to, i / steps);
      return [-1, 1].map((side) => aroundDrum(angle, radius, RIM + side * 0.04));
    });
  const solid = (inner: number, outer: number, from: number, to: number) => {
    const [a, b] = [strip(inner, from, to), strip(outer, from, to)];
    return loftLoops(
      a.map((row, i) => [row[0]!, row[1]!, b[i]![1]!, b[i]![0]!]),
      { capStart: true, capEnd: true },
    );
  };
  // Below the band lies a lining of old rope, which wears out instead of the drum.
  parts.add(
    'rope',
    solid(DRUM.brake - 0.002, DRUM.brake + 0.016, -0.02, 1.0),
    shade(SEA.oldRope, 0.8),
  );
  parts.add(
    'steel',
    solid(DRUM.brake + 0.015, DRUM.brake + 0.023, -0.04, 1.02),
    shade(SEA.steel, 1.25),
  );

  // In front, it hangs from an arm of the frame.
  const front = v3(RIM, MID.y + 0.075, MID.z + DRUM.brake + 0.02);
  parts.add(
    'cast',
    strut(v3(FRAME, MID.y + 0.03, MID.z + 0.05), v3(FRAME, front.y + 0.01, front.z + 0.03), {
      width: 0.06,
      height: 0.09,
      taper: 0.8,
      soften: 0.016,
    }),
    metal,
  );
  parts.add(
    'steel',
    wheel(
      [
        [0, -0.07],
        [0.018, -0.07],
        [0.018, 0.2],
        [0, 0.204],
      ],
      front,
      X,
      10,
    ),
    oldSteel,
  );
}

function addLever(parts: PartBin): void {
  const { y, band, turns, bucket, end, x } = LEVER;
  const low = (z: number): number => y - 0.045 * ((turns - z) / (turns - end));
  parts.add(
    'cast',
    strut(v3(x, low(band + 0.05), band + 0.05), v3(x, low(end + 0.2), end + 0.2), {
      width: 0.045,
      height: 0.095,
      taper: 0.62,
      soften: 0.013,
      rows: 3,
    }),
    metal,
  );
  parts.add(
    'wood',
    tube(
      [
        v3(x, low(end + 0.24), end + 0.24),
        v3(x, low(end + 0.22), end + 0.22),
        v3(x, low(end), end),
      ],
      (t) => lerp(0.026, 0.022, t),
      10,
    ),
    PALETTE.accent,
  );
  parts.add(
    'steel',
    wheel(
      [
        [0, -0.05],
        [0.018, -0.05],
        [0.018, 0.05],
        [0, 0.05],
      ],
      v3(x, y - 0.01, band),
      X,
      10,
    ),
    oldSteel,
  );
  // Its post stands on the frame.
  const post = v3(FRAME, 0.06, turns);
  parts.add(
    'cast',
    strut(post, v3(FRAME, y + 0.07, turns), {
      width: 0.08,
      height: 0.08,
      taper: 0.8,
      soften: 0.018,
    }),
    metal,
  );
  parts.add(
    'steel',
    wheel(
      [
        [0, -0.06],
        [0.021, -0.06],
        [0.021, 0.2],
        [0, 0.205],
      ],
      v3(x, y, turns),
      X,
      12,
    ),
    oldSteel,
  );
  addBucket(parts, v3(x, low(bucket), bucket));
}

/** Canvas on two hoops of bamboo, full of sea water. A cup more or less sets the brake. */
function addBucket(parts: PartBin, from: Vector3): void {
  const [top, low] = [from.y - 0.36, 0.13];
  const tall = top - low;
  const outline = (t: number): number => lerp(0.185, 0.21, t) * (1 + 0.05 * Math.sin(Math.PI * t));
  const loops = Array.from({ length: 6 }, (_, i) => {
    const t = i / 5;
    return Array.from({ length: 16 }, (_, k) => {
      const angle = (k / 16) * Math.PI * 2;
      // The canvas is pinched where the ropes of its bail run down.
      const pinch = 1 - 0.035 * Math.max(0, Math.cos(angle * 2)) ** 6 * Math.sin(Math.PI * t);
      const r = outline(t) * pinch * (i === 0 ? 0.86 : 1);
      return v3(from.x + Math.sin(angle) * r, low + tall * t, from.z + Math.cos(angle) * r);
    });
  });
  const cloth = blend(PALETTE.canvas, PALETTE.ballast, 0.35);
  const inside = loops.at(-1)!.map((p) => p.clone().lerp(v3(from.x, top, from.z), 0.07));
  const water = inside.map((p) => p.clone().setY(top - 0.05));
  parts.add('cloth', loftLoops(loops, { capStart: true, orient: true }), (p) =>
    // It sweats, and is dark for as far as it is full.
    shade(cloth, lerp(0.62, 1, smoothstep(top - 0.09, top - 0.03, p.y))),
  );
  parts.add('cloth', gridSurface([inside, water], { closed: true }), shade(cloth, 0.7));
  parts.add('cloth', loftLoops([water], { capEnd: true, orient: false }), shade(PALETTE.ink, 0.42));
  for (const [y, r] of [
    [top, 0.212],
    [low + 0.035, 0.188],
  ] as const) {
    const hoop = helix({
      start: v3(from.x, y, from.z),
      axis: UP,
      radius: r,
      turns: 1,
      pitch: 0,
      steps: 16,
    });
    parts.add('wood', tube(hoop, 0.013, 6), SEA.bamboo);
  }
  const hook = from.clone().add(v3(0, -0.045, 0));
  for (const side of [-1, 1])
    for (const way of [0, 1]) {
      const out = way === 0 ? v3(side, 0, 0) : v3(0, 0, side);
      const rim = v3(from.x, top + 0.008, from.z).addScaledVector(out, 0.212);
      layRope(parts, [hook, rim], { radius: 0.0085, color: SEA.rope });
      bind(
        parts,
        { center: rim.clone().add(v3(0, -0.01, 0)), axis: UP, radius: 0.014, turns: 1 },
        { radius: 0.0085 },
      );
    }
  bind(
    parts,
    { center: from.clone().add(v3(0, -0.005, 0)), axis: v3(0, 0, 1), radius: 0.043, turns: 3 },
    { radius: 0.011 },
  );
}

/** An axe for the day on which the anchor pulls the raft under. The ship brought two of them. */
function addAxe(parts: PartBin): void {
  const [x, z] = [-0.47, -0.69];
  const lean = v3(-1, 0, 0.35).normalize();
  const at = (y: number, out = 0.085): Vector3 => v3(x, y, z).addScaledVector(lean, out);
  parts.add(
    'wood',
    tube(
      [0.86, 0.9, 1.2, 1.5, 1.68].map((y) => at(y)),
      (t) => (t < 0.05 ? 0.023 : 0.0165),
      8,
    ),
    blend(PALETTE.wood, SEA.oldBamboo, 0.3),
  );
  const across = lean.clone().cross(UP);
  const edge = (out: number, y: number, thick: number): Vector3[] =>
    [-1, 1].map((side) =>
      at(1.6 + y, 0.085 + 0)
        .addScaledVector(across, out)
        .addScaledVector(lean, side * thick),
    );
  const section = (out: number, high: number, thick: number): Vector3[] => {
    const [a, b] = [edge(out, high, thick), edge(out, -high * 1.25, thick)];
    return [a[0]!, a[1]!, b[1]!, b[0]!];
  };
  parts.add(
    'steel',
    loftLoops(
      [
        section(-0.045, 0.028, 0.017),
        section(0.03, 0.03, 0.02),
        section(0.1, 0.045, 0.011),
        section(0.155, 0.075, 0.0015),
      ],
      { capStart: true, capEnd: true },
    ),
    (p) =>
      blend(SEA.steel, PALETTE.steel, smoothstep(0.1, 0.15, p.clone().sub(at(1.6)).dot(across))),
  );
  for (const y of [1.0, 1.42]) {
    const middle = v3(x, y, z).addScaledVector(lean, 0.035);
    const loop = Array.from({ length: 13 }, (_, i) => {
      const angle = (i / 12) * Math.PI * 2;
      return middle
        .clone()
        .addScaledVector(lean, Math.cos(angle) * 0.103)
        .addScaledVector(across, Math.sin(angle) * lerp(0.068, 0.03, 0.5 + 0.5 * Math.cos(angle)));
    });
    parts.add('rope', tube(loop, 0.011, 4), SEA.rope);
  }
}

/**
 * The town does not hang on the brake, but on the deck: three turns of the line around a barrel that never
 * turns. Rope that slips there is paid out by the hand's breadth, and the drum needs to hold only a tail.
 */
function addBarrel(parts: PartBin): void {
  const { center, radius, half } = BARREL;
  const outline = [
    [radius + 0.045, -half - 0.01],
    [radius + 0.04, -half + 0.018],
    [radius + 0.008, -half + 0.05],
    [radius, -half + 0.08],
    [radius, half - 0.08],
    [radius + 0.008, half - 0.05],
    [radius + 0.04, half - 0.018],
    [radius + 0.045, half + 0.01],
  ] as const;
  // Rope has polished it.
  parts.add('cast', wheel(outline, center, X, 20), shade(SEA.magnesium, 1.15));
  for (const side of [-1, 1]) {
    const x = side * (half + 0.03);
    const at = (y: number, z: number): Vector3 => v3(x, y, center.z + z);
    const round = [-0.9, -0.3, 0.3, 0.9].map((angle) =>
      at(center.y + Math.cos(angle) * 0.22, Math.sin(angle) * 0.22),
    );
    const cheek = [at(0.03, -0.42), ...round, at(0.03, 0.24)];
    parts.add('cast', plate(cheek, X, 0.055, 0.012), metal);
    const foot = v3(side * (half + 0.075), 0.022, center.z - 0.09);
    parts.add(
      'cast',
      castBeam(foot.clone().add(v3(0, 0, -0.37)), foot.clone().add(v3(0, 0, 0.36)), {
        width: 0.15,
        height: 0.05,
        soften: 0.014,
      }),
      metal,
    );
    for (const z of [-0.29, 0.28])
      stud(parts, foot.clone().add(v3(side * 0.035, 0.025, z)), UP, 0.02);
  }
}

export function addWinch(parts: PartBin): void {
  addBarrel(parts);
  addWound(parts);
  addDrum(parts);
  addTrestles(parts);
  addStar(parts);
  addBrake(parts);
  addLever(parts);
  addAxe(parts);
}

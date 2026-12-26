/**
 * How the line leaves the raft: over a sheave below the nose of the landing, and down through a long tube
 * that swings with it. The tube keeps the line off the raft and out of the hands of the waves. A pole
 * on the upper end of the tube shows the watch above which way the town is pulled.
 */
import { type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  castBeam,
  hanging,
  helix,
  layRope,
  oldSteel,
  SEA,
  seaworn,
  tube,
  weedTuft,
  wetUpTo,
} from '../../kit/sea';
import { button, lerp, loftLoops, type PartBin, softBox } from '../../kit/shapes';
import { bamboo, bind, plate, strut, stud, thickCloth, UP, v3, wheel } from './pieces';
import {
  alongTube,
  ARC,
  DOWN,
  LEANS,
  LEGS,
  LINE,
  onArc,
  PIVOT,
  PLACE,
  runOfLine,
  SHEAVE,
  TUBE,
} from './plan';

const X = v3(1, 0, 0);
const Z = v3(0, 0, 1);
const metal = seaworn(SEA.magnesium, PLACE);
/** The two beams that carry the sheave out over the water. */
const NOSE = { x: 0.17, y: 2.61, height: 0.18, end: 0.72 };

function addNose(parts: PartBin): void {
  const { center } = SHEAVE;
  for (const side of [-1, 1]) {
    const x = side * NOSE.x;
    parts.add(
      'cast',
      strut(v3(x, NOSE.y, -0.8), v3(x, NOSE.y + 0.015, NOSE.end), {
        width: 0.075,
        height: NOSE.height,
        soften: 0.02,
        taper: 0.86,
      }),
      metal,
    );
    parts.add(
      'cast',
      strut(
        v3(side * 0.47, 1.6, LEGS.front[1] + 0.02),
        v3(x, NOSE.y - NOSE.height / 2 + 0.025, 0.2),
        {
          width: 0.06,
          height: 0.09,
          soften: 0.02,
        },
      ),
      metal,
    );
    parts.add(
      'cast',
      wheel(
        [
          [0.052, -0.07],
          [0.078, -0.06],
          [0.078, 0.06],
          [0.052, 0.07],
        ],
        v3(side * 0.47, 1.6, LEGS.front[1]),
        UP,
        14,
      ),
      metal,
    );
    // A cheek hangs from each beam. The pin of the sheave goes through both.
    const cheek = (y: number, z: number): Vector3 => v3(side * 0.118, y, z);
    const outline = [
      cheek(2.68, 0.2),
      cheek(2.68, 0.64),
      cheek(2.42, 0.62),
      cheek(2.02, 0.54),
      cheek(1.95, 0.47),
      cheek(1.95, 0.37),
      cheek(2.02, 0.3),
      cheek(2.42, 0.22),
    ];
    parts.add('cast', plate(outline, X, 0.042, 0.012), metal);
    parts.add(
      'steel',
      wheel(
        [
          [0.055, 0],
          [0.055, 0.014],
          [0.034, 0.018],
          [0.034, 0.044],
          [0.02, 0.05],
          [0, 0.05],
        ],
        v3(side * 0.138, center.y, center.z),
        v3(side, 0, 0),
        12,
      ),
      oldSteel,
    );
    for (const z of [0.3, 0.55])
      stud(parts, v3(side * 0.206, NOSE.y + 0.005, z), v3(side, 0, 0), 0.017);
  }
  parts.add(
    'cast',
    castBeam(v3(-0.2, NOSE.y + 0.02, 0.66), v3(0.2, NOSE.y + 0.02, 0.66), {
      width: 0.09,
      height: 0.12,
      soften: 0.02,
    }),
    metal,
  );
}

/** Bare and bright where the line runs. Grease creeps out of its hub. */
function addSheave(parts: PartBin): void {
  const { center, radius, flange } = SHEAVE;
  const bottom = radius - LINE;
  const outline: [number, number][] = [
    [0.03, -0.05],
    [0.075, -0.052],
    [0.09, -0.03],
    [flange - 0.07, -0.028],
    [flange - 0.05, -0.05],
    [flange, -0.05],
    [flange, -0.042],
    [bottom + 0.012, -0.027],
    [bottom, 0],
    [bottom + 0.012, 0.027],
    [flange, 0.042],
    [flange, 0.05],
    [flange - 0.05, 0.05],
    [flange - 0.07, 0.028],
    [0.09, 0.03],
    [0.075, 0.052],
    [0.03, 0.05],
  ];
  parts.add('cast', wheel(outline, center, X, 32), (p) => {
    const deep = Math.hypot(p.y - center.y, p.z - center.z);
    if (deep < 0.1) return shade(SEA.steel, 0.5);
    return shade(SEA.magnesium, Math.abs(p.x) < 0.03 && deep > 0.2 ? 1.2 : 0.95);
  });
}

/** Two arms and a ring in which the tube can swing to all sides, as a compass does. */
function addFork(parts: PartBin): void {
  for (const side of [-1, 1]) {
    const arm = [
      v3(side * 0.13, 2.09, 0.47),
      v3(side * 0.2, 1.98, 0.55),
      v3(side * 0.255, 1.8, 0.64),
      v3(side * 0.262, PIVOT.y, PIVOT.z),
    ];
    for (let i = 1; i < arm.length; i += 1)
      parts.add(
        'cast',
        castBeam(arm[i - 1]!, arm[i]!, { width: 0.075, height: 0.04, soften: 0.014, up: X }),
        metal,
      );
    parts.add(
      'cast',
      wheel(
        [
          [0, -0.022],
          [0.05, -0.022],
          [0.05, 0.02],
          [0, 0.026],
        ],
        arm[3]!,
        v3(side, 0, 0),
        14,
      ),
      metal,
    );
    parts.add(
      'steel',
      tube([v3(side * 0.2, PIVOT.y, PIVOT.z), v3(side * 0.3, PIVOT.y, PIVOT.z)], 0.018, 8),
      oldSteel,
    );
  }
  const ring = helix({ start: PIVOT, axis: UP, radius: 0.205, turns: 1, pitch: 0, steps: 26 });
  parts.add('cast', tube(ring, 0.024, 8), metal);
}

/** The line on its way through the open. In the tube nobody sees it. */
function addLine(parts: PartBin): void {
  const run = runOfLine();
  const into = alongTube(0.05);
  layRope(parts, [...run, into], { radius: LINE, strands: true });
}

function addTubeLine(parts: PartBin): void {
  layRope(parts, [alongTube(TUBE.long - 0.12), alongTube(TUBE.long + 1.6)], {
    radius: LINE,
    color: shade(blend(SEA.rope, PALETTE.webbing, 0.6), 0.5),
  });
}

/** Three lengths of cast tube, put into each other and bound. The lowest one has a white skin. */
function addTube(parts: PartBin, random: () => number): void {
  const { radius, long } = TUBE;
  const [a, b] = [0.42, 0.44].map((share) => share * long) as [number, number];
  const joints = [a, a + b] as const;
  const pieces: readonly (readonly [number, number, number])[] = [
    [-0.08, joints[0], 1],
    [joints[0], joints[1], 0.93],
    [joints[1], long, 1.03],
  ];
  pieces.forEach(([from, to, light], i) => {
    const outline: [number, number][] = [];
    if (i === 0)
      outline.push(
        [radius - 0.05, 0.14],
        [radius - 0.028, -0.02],
        [radius + 0.028, -0.055],
        [radius + 0.05, -0.05],
        [radius + 0.03, 0.02],
        [radius, 0.12],
      );
    else
      outline.push(
        [radius, from - 0.09],
        [radius + 0.022, from - 0.09],
        [radius + 0.026, from - 0.08],
        [radius + 0.026, from + 0.06],
        [radius, from + 0.09],
      );
    const rows = Math.round((to - from) / 0.24);
    for (let k = 1; k < rows; k += 1) outline.push([radius, lerp(from + 0.1, to, k / rows)]);
    if (i < 2) outline.push([radius, to]);
    else
      outline.push(
        [radius, to - 0.12],
        [radius + 0.035, to - 0.02],
        [radius + 0.035, to],
        [radius - 0.03, to - 0.03],
      );
    const tone = shade(SEA.magnesium, light);
    parts.add('cast', wheel(outline, PIVOT, DOWN, 20), seaworn(tone, PLACE, { chalks: true }));
  });
  for (const from of joints)
    for (const off of [-0.14, 0.1])
      bind(
        parts,
        { center: alongTube(from + off), axis: DOWN, radius: radius + 0.002, turns: 3 },
        { radius: 0.014, color: from > 3 ? shade(SEA.oldRope, 0.42) : SEA.oldRope },
      );
  // Soft rope lines its mouth, and is new more often than anything else here.
  const mouth = helix({
    start: alongTube(-0.05),
    axis: DOWN,
    radius: radius - 0.034,
    turns: 2,
    pitch: 0.03,
    steps: 18,
  });
  parts.add('rope', tube(mouth, 0.019, 6), SEA.rope);
  parts.add(
    'cast',
    wheel(
      [
        [radius, -0.05],
        [radius + 0.03, -0.05],
        [radius + 0.03, 0.05],
        [radius, 0.05],
      ],
      PIVOT,
      DOWN,
      20,
    ),
    metal,
  );
  for (const side of [-1, 1]) {
    const pin = [radius, 0.215].map((r) => PIVOT.clone().addScaledVector(Z, side * r));
    parts.add('steel', tube(pin, 0.018, 8), oldSteel);
  }
  const water = (wetUpTo(PLACE) - PIVOT.y) / DOWN.y;
  for (const [off, angle] of [
    [0.02, 0.4],
    [0.16, 2.5],
    [0.05, 4.4],
    [0.3, 5.6],
  ] as const) {
    const root = alongTube(water + off).add(
      v3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius),
    );
    weedTuft(parts, { root, length: 0.42, count: 5, spread: 0.045 }, random);
  }
}

/** Two slack ropes stop the tube before it can beat against the raft. */
function addGuys(parts: PartBin): void {
  const place = (1.62 - 0.55) / -DOWN.y;
  const collar = alongTube(place - 0.62);
  const ring = helix({
    start: collar,
    axis: DOWN,
    radius: TUBE.radius + 0.014,
    turns: 2,
    pitch: 0.027,
    steps: 18,
  });
  parts.add('rope', tube(ring, 0.0135, 6), SEA.rope);
  for (const side of [-1, 1]) {
    const leg = v3(side * LEGS.front[0], 0.62, LEGS.front[1]);
    const start = collar.clone().add(v3(side * (TUBE.radius + 0.012), 0.012, -0.03));
    // Between the two ropes of the rail there is room for it.
    const line = hanging(
      start,
      leg.clone().add(v3(-side * 0.02, 0, 0.065)),
      side > 0 ? 0.13 : 0.03,
      14,
    );
    layRope(parts, line, { radius: 0.0125, color: side > 0 ? SEA.rope : SEA.oldRope });
    bind(parts, { center: leg, axis: UP, radius: 0.064, turns: 3 }, { radius: 0.0125 });
  }
}

/** A pole that stands on the tube and leans as the line does, only the other way. */
function addPointer(parts: PartBin): void {
  const out = v3(0, 0, 0.165);
  const spot = (meters: number): Vector3 => alongTube(-meters).add(out);
  const long = ARC.radius + 0.045;
  bamboo(parts, spot(-0.14), spot(long), { radius: 0.015, tone: SEA.bamboo, step: 0.36 }, PLACE);
  for (const y of [-0.09, 0.03])
    bind(
      parts,
      { center: alongTube(-y).add(v3(0, 0, 0.08)), axis: DOWN, radius: 0.108, turns: 3 },
      { radius: 0.009 },
    );
  // A rag at its tip, red so that a tired eye finds it.
  const rag: Color = PALETTE.wool;
  parts.add(
    'cloth',
    tube(
      [spot(long - 0.2), spot(long - 0.19), spot(long - 0.13), spot(long - 0.12)],
      (t) => (t < 0.1 || t > 0.9 ? 0.017 : 0.024),
      8,
    ),
    rag,
  );
  const knot = spot(long - 0.16).add(v3(-0.02, 0, 0));
  const rows = Array.from({ length: 6 }, (_, i) => {
    const t = i / 5;
    const middle = knot
      .clone()
      .add(v3(-0.19 * t, -0.05 * t - 0.012 * Math.sin(t * 7), -0.016 * Math.sin(t * 6)));
    return [-1, 1].map((side) => middle.clone().add(v3(0, side * lerp(0.012, 0.03, t), 0)));
  });
  parts.add('cloth', thickCloth(rows, 0.006), shade(rag, 0.94));
}

/** The scale: a cast bar with a peg for each step of a tenth, and a ring of twine that marks yesterday. */
function addScale(parts: PartBin): void {
  const { half, radius } = ARC;
  const steps = 14;
  const count = 6;
  for (let i = -count; i <= count; i += 1) {
    const angle = (i / count) * (half - 0.03);
    const isLong = i % 3 === 0;
    const from = onArc(angle, radius - 0.03, ARC.z + 0.04);
    const to = onArc(angle, radius + (isLong ? 0.062 : 0.028), ARC.z + 0.04);
    parts.add(
      'wood',
      tube([from, to], isLong ? 0.0095 : 0.0075, 6),
      i === 0 ? PALETTE.accent : SEA.bamboo,
    );
  }
  const band = Array.from({ length: steps + 1 }, (_, i) => lerp(-half, half, i / steps));
  const [low, high] = [radius - 0.052, radius - 0.008];
  addRibbon(parts, band, low, high);
  const yesterday = LEANS + 0.12;
  bind(
    parts,
    {
      center: onArc(yesterday, (low + high) / 2, ARC.z + 0.04),
      axis: v3(Math.cos(yesterday), -Math.sin(yesterday), 0),
      radius: 0.026,
      turns: 4,
    },
    { radius: 0.006, color: PALETTE.clay },
  );
  for (const side of [-1, 1]) {
    const foot = v3(side * 0.17, NOSE.y + 0.03, NOSE.end - 0.02);
    const top = onArc(side * 0.24, low + 0.012, ARC.z + 0.04);
    const line = [
      foot,
      foot
        .clone()
        .lerp(top, 0.4)
        .add(v3(side * 0.05, 0, 0.03)),
      top,
    ];
    parts.add(
      'cast',
      tube(line, (t) => lerp(0.026, 0.014, t), 9),
      metal,
    );
    parts.add(
      'cast',
      softBox([0.09, 0.07, 0.05], [foot.x, foot.y - 0.01, NOSE.end + 0.012], 0.014),
      metal,
    );
  }
}

/** A bar bent along the scale. A knob closes each of its ends. */
function addRibbon(parts: PartBin, angles: readonly number[], low: number, high: number): void {
  const [near, far] = [ARC.z + 0.026, ARC.z + 0.054];
  const edges = [
    [low, near],
    [high, near],
    [high, far],
    [low, far],
    [low, near],
  ] as const;
  const lines = edges.map(([radius, z]) => angles.map((angle) => onArc(angle, radius, z)));
  parts.add('cast', loftLoops(lines, { closed: false }), metal);
  for (const angle of [angles[0]!, angles.at(-1)!])
    parts.add(
      'cast',
      button(onArc(angle, (low + high) / 2, near - 0.008), v3(0, 0, 1), 0.031, 0.044, 12),
      metal,
    );
}

/** What stands still. */
export function addHawse(parts: PartBin): void {
  addNose(parts);
  addSheave(parts);
  addFork(parts);
  addLine(parts);
  addGuys(parts);
  addScale(parts);
}

/** What swings around `PIVOT` with the line. */
export function addSwinging(parts: PartBin, random: () => number): void {
  addTube(parts, random);
  addTubeLine(parts);
  addPointer(parts);
}

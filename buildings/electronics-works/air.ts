import { CatmullRomCurve3, TorusGeometry, Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { bottle } from '../../objects/src/kit/hard-parts';
import { blend, PALETTE, shade } from '../../objects/src/kit/palette';
import {
  gridSurface,
  orientOutward,
  type PartBin,
  place,
  rope,
} from '../../objects/src/kit/shapes';
import { circleLoop, contactShade } from '../../objects/src/kit/soft-parts';
import { Nook, roundTurned, type Triple } from '../hall-parts/nook';
import { plainFoot } from '../hall-parts/plain';
import { BODY, DECK } from './form';

const PAPER = blend(PALETTE.linen, PALETTE.canvas, 0.35);
const MAIN = { y: 5.58, z: BODY.z + 0.62, radius: 0.27 } as const;
const INTAKE = { x: -7.62, z: BODY.z + 0.62, radius: 0.86 } as const;
const DRUM = { radius: 0.74, height: 0.66 } as const;
const DRUMS = [-3.55, -1.35, 0.85, 3.05].map((x) => BODY.x + x);

/** Paper folded into a ring. Its many folds are what cleans the air. */
function pleats(
  radius: number,
  low: number,
  high: number,
  folds: number,
): ReturnType<typeof gridSurface> {
  const count = folds * 2;
  return orientOutward(
    gridSurface(
      [low, high].map((y) =>
        Array.from({ length: count }, (_, i) => {
          const angle = (i / count) * Math.PI * 2;
          const r = radius * (i % 2 ? 1 : 0.92);
          return new Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
        }),
      ),
      { closed: true },
    ),
  );
}

/** One filter: a ring of paper between two plates, under a lid with three clamps. */
function addFilter(nook: Nook, radius: number, height: number, folds: number): void {
  nook.lathe(
    [
      [radius + 0.07, 0],
      [radius + 0.07, 0.09],
      [radius + 0.03, 0.12],
      [radius - 0.05, 0.12],
    ],
    [0, 0, 0],
    PALETTE.shellDark,
    32,
  );
  nook.add(pleats(radius, 0.11, height, folds), (_p, _n, i) => shade(PAPER, i % 2 ? 1.04 : 0.74));
  // Two hoops hold the folds.
  for (const share of [0.36, 0.7])
    nook.lathe(
      [
        [radius - 0.02, -0.02],
        [radius + 0.012, -0.02],
        [radius + 0.012, 0.02],
        [radius - 0.02, 0.02],
      ],
      [0, share * height, 0],
      PALETTE.shell,
      32,
    );
  nook.add(
    roundTurned(
      [
        [radius + 0.03, height - 0.03],
        [radius + 0.085, height - 0.01],
        [radius + 0.085, height + 0.06],
        [radius + 0.04, height + 0.1],
        [radius * 0.72, height + 0.18],
        [radius * 0.38, height + 0.23],
        [0.12, height + 0.24],
      ],
      [0, 0, 0],
      32,
    ),
    PALETTE.shell,
  );
  for (let i = 0; i < 3; i += 1) {
    const a = i * 2.094 + Math.PI / 2;
    const clamp = nook.nook(
      [Math.cos(a) * (radius + 0.09), 0, Math.sin(a) * (radius + 0.09)],
      Math.PI / 2 - a,
    );
    clamp.box([0.09, 0.2, 0.035], [0, height - 0.03, 0.005], PALETTE.steel, 0.008);
    clamp.box([0.06, 0.13, 0.04], [0, height - 0.06, 0.035], PALETTE.accent, 0.012);
  }
}

const flange = (nook: Nook, at: Triple, radius: number, along: 'x' | 'y'): void => {
  const half: Triple = along === 'x' ? [0.045, 0, 0] : [0, 0.045, 0];
  nook.bar(
    [at[0] - half[0], at[1] - half[1], at[2]],
    [at[0] + half[0], at[1] + half[1], at[2]],
    radius,
    PALETTE.shell,
    20,
  );
};

/**
 * All air that comes in is drawn through the tall filter on the left. One dark main carries it over
 * the roof and down through four more, and only then does anybody breathe it.
 */
export function addAir(parts: PartBin, footing: Footing): void {
  const hard = new Nook(parts, 'hard');
  for (const x of DRUMS) addFilter(hard.nook([x, DECK.top, MAIN.z]), DRUM.radius, DRUM.height, 34);

  const intake = hard.nook([INTAKE.x, 0.42, INTAKE.z]);
  addFilter(intake, INTAKE.radius, 1.72, 40);
  for (let i = 0; i < 3; i += 1) {
    const a = i * 2.094 + 0.5;
    const at = new Vector3(INTAKE.x + Math.cos(a) * 0.72, 0, INTAKE.z + Math.sin(a) * 0.72);
    plainFoot(parts, footing, at, 0.44, 0.26);
  }
  contactShade(parts, circleLoop(new Vector3(INTAKE.x, 0, INTAKE.z), 0.75), {
    reachMeters: 0.6,
    strength: 0.6,
    detail: 0.4,
    steps: 3,
  });

  const rise = 0.42 + 1.72 + 0.2;
  const bend = 1.05;
  const last = DRUMS[DRUMS.length - 1]!;
  const corner = (x: number, way: 1 | -1, y: number): Vector3[] =>
    Array.from({ length: 7 }, (_, i) => {
      const a = (i / 6) * (Math.PI / 2);
      return way > 0
        ? new Vector3(x + bend * (1 - Math.cos(a)), y - bend + bend * Math.sin(a), MAIN.z)
        : new Vector3(x - bend * (1 - Math.sin(a)), y - bend + bend * Math.cos(a), MAIN.z);
    });
  const path = [
    new Vector3(INTAKE.x, rise - 0.1, MAIN.z),
    new Vector3(INTAKE.x, (rise + MAIN.y - bend) / 2, MAIN.z),
    ...corner(INTAKE.x, 1, MAIN.y),
    new Vector3(-3, MAIN.y, MAIN.z),
    new Vector3(0, MAIN.y, MAIN.z),
    ...corner(last, -1, MAIN.y),
  ];
  parts.add(
    'hard',
    rope(new CatmullRomCurve3(path, false, 'centripetal').getSpacedPoints(76), MAIN.radius, 18),
    PALETTE.fitting,
  );
  const lid = DECK.top + DRUM.height + 0.22;
  for (const x of DRUMS.slice(0, -1)) {
    hard.bar([x, lid - 0.02, MAIN.z], [x, MAIN.y, MAIN.z], 0.17, PALETTE.fitting, 16);
    flange(hard, [x, lid + 0.05, MAIN.z], 0.235, 'y');
  }
  flange(hard, [last, lid + 0.03, MAIN.z], MAIN.radius + 0.065, 'y');
  flange(hard, [INTAKE.x, rise + 0.05, MAIN.z], MAIN.radius + 0.065, 'y');
  flange(hard, [INTAKE.x, MAIN.y - bend - 0.05, MAIN.z], MAIN.radius + 0.065, 'y');
  for (const x of [INTAKE.x + bend + 0.1, -4.95, -3.0, -0.8, 1.4])
    flange(hard, [x, MAIN.y, MAIN.z], MAIN.radius + 0.065, 'x');
  // Two trestles carry it between the filters.
  for (const x of [-3.0, 1.4]) {
    for (const z of [-0.42, 0.42])
      hard.bar(
        [x, DECK.top, MAIN.z + z],
        [x, MAIN.y - 0.2, MAIN.z + z * 0.5],
        0.03,
        PALETTE.steel,
        7,
      );
    hard.box([0.12, 0.08, 0.62], [x, MAIN.y - 0.27, MAIN.z], PALETTE.shellDark, 0.02);
  }
  addLines(parts, footing);
}

/** Thin pipes for clean gas run below the window, each with its own valve. */
function addLines(parts: PartBin, footing: Footing): void {
  const z = BODY.z + BODY.halfDepth + 0.17;
  const [left, right] = [BODY.x - 4.95, BODY.x + 4.0];
  const front = new Nook(parts, 'fittings');
  const hard = new Nook(parts, 'hard');
  const rack: Triple = [-6.35, 0, 2.85];
  for (const [i, y] of [0.98, 1.12, 1.26].entries()) {
    const end = right - i * 0.62;
    const start = left + 0.1 * i;
    front.cord(
      [
        [rack[0] + 0.1 + i * 0.27, 1.34, rack[2] + 0.04],
        [rack[0] + 0.1 + i * 0.27, 1.52, rack[2] + 0.05],
        [rack[0] + 0.42 + i * 0.2, 1.52 - i * 0.02, rack[2] + 0.28],
        [start - 0.2, y + 0.16, z - 0.14],
        [start, y, z],
        [end, y, z],
      ],
      0.021,
      i === 1 ? PALETTE.clay : PALETTE.steel,
      7,
    );
    // Each line ends at a gland, where it goes through the skin.
    hard.box([0.15, 0.13, 0.26], [end + 0.05, y, z - 0.1], PALETTE.shellDark, 0.02);
    const at = left + 1.5 + i * 0.5;
    hard.box([0.11, 0.09, 0.09], [at, y, z], PALETTE.steel, 0.02);
    hard.bar([at, y, z + 0.03], [at, y, z + 0.13], 0.014, PALETTE.steel, 6);
    // A small wheel, open between its spokes.
    hard.add(place(new TorusGeometry(0.062, 0.013, 5, 16), [at, y, z + 0.13]), PALETTE.accent);
    for (const turn of [0.4, 0.4 + Math.PI / 2])
      hard.box([0.12, 0.016, 0.012], [at, y, z + 0.13], PALETTE.accent, 0, [0, 0, turn]);
  }
  for (let i = 0; i < 6; i += 1) {
    const x = left + 0.75 + i * 1.32;
    hard.box([0.05, 0.42, 0.05], [x, 1.12, z - 0.05], PALETTE.shellDark, 0.008);
  }
  // The bottles that feed them stand at the corner.
  const lift = footing === 'ice' ? 0.06 : 0;
  hard.box([1.05, 0.06, 0.42], [rack[0] + 0.37, 0.03 + lift, rack[2]], PALETTE.fitting, 0.012);
  for (let i = 0; i < 3; i += 1)
    bottle(parts, {
      at: { position: [rack[0] + 0.1 + i * 0.27, 0.06 + lift, rack[2]] },
      radius: 0.112,
      height: 1.32,
      detail: 0.25,
      paint: i === 1 ? blend(PALETTE.clay, PALETTE.linen, 0.25) : PALETTE.linen,
    });
  for (const y of [0.5, 1.0])
    hard.box([1.0, 0.05, 0.03], [rack[0] + 0.37, y + lift, rack[2] + 0.13], PALETTE.webbing, 0.004);
  for (const x of [-0.12, 0.86])
    hard.box([0.05, 1.15, 0.05], [rack[0] + x, 0.6 + lift, rack[2] - 0.08], PALETTE.fitting, 0.008);
  contactShade(
    parts,
    [
      new Vector3(rack[0] - 0.12, 0, rack[2] - 0.18),
      new Vector3(rack[0] + 0.86, 0, rack[2] - 0.18),
      new Vector3(rack[0] + 0.86, 0, rack[2] + 0.18),
      new Vector3(rack[0] - 0.12, 0, rack[2] + 0.18),
    ],
    { reachMeters: 0.3, strength: 0.6, detail: 0.3, steps: 3 },
  );
}

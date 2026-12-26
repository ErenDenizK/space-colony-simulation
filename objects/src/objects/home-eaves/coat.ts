import { type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { lerp, place, profileRing, rod, rope, softBox, turned, webbing } from '../../kit/shapes';
import type { Hull } from './cabin';
import { byWeight, DEEP, type Form, type House, type Opening } from './form';
import { ICE_THICK, layIce } from './ice';
import type { LitParts } from './lit';
import { type Hole, holeOf, ticks } from './shapes';
import { at } from './things';
import { BLOCK, BIRCH, FROST, SAGE } from './tints';

/**
 * What the cabin had to be given after the first winters: quilts, a second skin of sawn ice, frames
 * that stand as deep as an arm, and shutters. None of it was planned, and all of it can be seen.
 */

/** How far a window's frame stands out from the hull. */
const frameOut = ({ wishes, coat }: Form): number =>
  Math.max(coat + 0.05, wishes.isFrigid ? 0.42 : 0.1);

/** Width of the frame around the ring that the ship gave the window. */
const lipOf = ({ wishes, coat }: Form): number => (wishes.isFrigid || coat > 0 ? 0.42 : 0.27);

/** A wooden frame around each window, as houses at home had them, with shutters that close. */
export function addCasings(house: House): void {
  const { form } = house;
  const lip = lipOf(form);
  for (const [i, o] of [form.window, ...form.others].entries()) {
    addFrame(house, o, i ? lip * 0.82 : lip);
    if (i === 0) for (const side of [-1, 1] as const) addShutter(house, o, side, lip, 0.56);
    else if (form.wishes.isFrigid) addShutter(house, o, 1, lip * 0.82, o.width * 0.95);
  }
}

function addFrame({ parts, form }: House, o: Opening, lip: number): void {
  const { wallZ, coat, wishes } = form;
  const out = frameOut(form);
  const isDeep = wishes.isFrigid || coat > 0;
  // A deep frame opens outward, so that the light still finds the glass.
  const inner = isDeep ? lip - 0.13 : lip - 0.1;
  const lay = (x: number, y: number, z: number): Vector3 => at(o.x + x, o.y + y, wallZ + z);
  parts.add(
    'hard',
    profileRing(
      { width: o.width, height: o.height, radius: o.radius, cornerSteps: 9 },
      [
        [0.14, 0.0],
        [inner, out - 0.012],
        [inner + 0.012, out],
        [lip - 0.012, out],
        [lip, out - 0.012],
        [lip, 0.0],
      ],
      lay,
      { closeProfile: true },
    ),
    (p, n) => {
      const isFront = n.z > 0.7;
      return shade(BIRCH, isFront ? 1 : 0.62 + 0.25 * ((p.z - wallZ) / out));
    },
  );
  // A board above throws the rain clear.
  parts.add(
    'hard',
    softBox(
      [o.width + lip * 2 + 0.16, 0.035, 0.17],
      [o.x, o.y + o.height / 2 + lip + 0.012, wallZ + out - 0.03],
      0.012,
      [0.13, 0, 0],
    ),
    shade(BIRCH, 0.9),
  );
}

function addShutter(
  { parts, form }: House,
  o: Opening,
  side: -1 | 1,
  lip: number,
  width: number,
): void {
  const { wallZ, wishes, coat } = form;
  const high = o.height + lip * 1.35;
  const thick = wishes.isFrigid ? 0.1 : 0.032;
  const z = wallZ + frameOut(form) - 0.02 + thick / 2 - (coat > 0 ? 0 : 0.03);
  const from = o.x + side * (o.width / 2 + lip + 0.02);
  const paint = blend(PALETTE.linen, PALETTE.canvasSoil, 0.22);
  // It stands a little open, because the hook that held it is gone.
  const turn = -side * (side > 0 ? 0.06 : 0.1);
  const lay = (dx: number, dy: number, dz: number): [number, number, number] => [
    from + side * dx * Math.cos(turn) + dz * Math.sin(turn),
    o.y + dy,
    z + dz * Math.cos(turn) + dx * Math.abs(Math.sin(turn)),
  ];
  const boards = 3;
  for (let i = 0; i < boards; i += 1)
    parts.add(
      'hard',
      softBox(
        [width / boards - 0.008, high - (i === 1 ? 0.0 : 0.012), thick],
        lay(((i + 0.5) * width) / boards, 0, 0),
        wishes.isFrigid ? 0.03 : 0.01,
        [0, turn, 0],
        2,
      ),
      shade(paint, [0.97, 1.02, 0.94][i]!),
    );
  for (const dy of [-0.34, 0.34])
    parts.add(
      'hard',
      softBox([width - 0.05, 0.085, 0.024], lay(width / 2, dy * high, thick / 2 + 0.01), 0.009, [
        0,
        turn,
        0,
      ]),
      shade(paint, 0.88),
    );
  for (const dy of [-0.34, 0.34])
    parts.add(
      'hard',
      rod(
        at(from + side * 0.005, o.y + dy * high - 0.05, z + thick / 2),
        at(from + side * 0.005, o.y + dy * high + 0.05, z + thick / 2),
        0.016,
        8,
      ),
      PALETTE.fitting,
    );
}

/** The front and one end stand behind blocks. The gap keeps the warm hull from melting them. */
export function addIceCoat(house: House, ice: LitParts, hulls: readonly Hull[]): void {
  const { parts, form, random } = house;
  const { wallZ, coat, floor, left, right, second, window, others } = form;
  if (!coat) return;
  const face = wallZ + coat;
  const end = (second?.to ?? right) + 0.42;
  const low = floor;
  const lip = lipOf(form);
  const holes: Hole[] = [window, ...others].map((o, i) =>
    holeOf(o, (i ? lip * 0.82 : lip) + (i ? 0.03 : 0.05)),
  );
  // The hull lets no light out. What shines in the blocks came through a window.
  const light = (x: number, y: number): number =>
    Math.max(
      ...holes.map(({ x0, x1, y0, y1 }, i) => {
        const dx = Math.max(x0 - x, 0, x - x1);
        const dy = Math.max(y0 - y, 0, y - y1);
        return (i ? 0.22 : 0.42) * Math.exp(-((Math.hypot(dx, dy) / 0.75) ** 1.3));
      }),
    );
  // They began at the door. The last courses wait for the next free day.
  const top = floor + 2.42;
  const edge = end - 1.5;
  for (const hull of hulls)
    layIce(
      ice,
      { axis: 'x', out: 1, face, light },
      { from: hull.from - 0.06, to: hull === hulls.at(-1) ? end : hull.to + 0.06, low, high: top },
      { holes, keep: (x, y) => y < (x < edge ? top : floor + 1.7), random },
    );
  layIce(
    ice,
    { axis: 'z', out: 1, face: end, light: () => 0.03 },
    { from: -2.3, to: face - ICE_THICK, low, high: floor + 1.6 },
    { keep: (z, y) => y < floor + (z > -0.6 ? 1.6 : z > -1.5 ? 1.2 : 0.8), random },
  );
  // Below the floor of the cabins the end stands on a wall of the same blocks.
  layIce(
    ice,
    { axis: 'z', out: 1, face: end, light: () => 0, thick: 0.4 },
    { from: -2.3, to: face - 0.05, low: DEEP, high: floor - 0.01 },
    { random },
  );
  // Pegs through the joints hold the skin off the hull.
  for (const [x, y] of [
    [left + 0.5, floor + 1.94],
    [end - 0.8, floor + 0.62],
  ] as const)
    parts.add('hard', rod(at(x, y, wallZ), at(x, y, face + 0.05), 0.03, 10), PALETTE.shellDark);
  addSawnStack(house, ice);
}

/** Blocks that lie ready, and the saw that cut them. */
function addSawnStack({ parts, form, random }: House, ice: LitParts): void {
  const x = Math.min(6.25, (form.second?.to ?? form.right) + 1.15);
  const light = (): number => 0.02;
  for (const [from, to, y, z] of [
    [x, x + 0.86, DEEP, 1.42],
    [x + 0.12, x + 0.88, 0.33, 1.36],
  ] as const) {
    const area = { low: y, high: y < 0 ? 0.33 : y + 0.38 };
    layIce(ice, { axis: 'x', out: 1, face: z, light }, { from, to, ...area }, { random });
    for (const side of [-1, 1] as const)
      layIce(
        ice,
        { axis: 'z', out: side, face: side < 0 ? from : to, light, thick: (to - from) / 2 },
        { from: z - 0.42, to: z - 0.02, ...area },
        { random },
      );
  }
  parts.add(
    'hard',
    softBox([1.2, 0.03 - DEEP, 0.7], [x + 0.32, (0.03 + DEEP) / 2, 1.3], 0.03),
    BLOCK,
  );
  const foot = at(x - 0.14, 0, 1.62);
  const head = at(x + 0.085, 1.17, 1.455);
  parts.add(
    'hard',
    place(softBox([0.13, 1.15, 0.008], [0, 0.6, 0], 0.003), foot, [-0.14, 0, -0.19]),
    PALETTE.steel,
  );
  parts.add(
    'hard',
    rod(head.clone().add(at(-0.16, 0, 0)), head.clone().add(at(0.16, 0, 0)), 0.018, 8),
    PALETTE.accent,
  );
}

/** Quilts were strapped over the hull, one more after each winter, in whatever cloth was left. */
export function quiltTone(x: number, y: number, form: Form): Color {
  const cell = Math.floor((x + 6) / 0.74) * 3 + Math.floor((y - form.floor) / 0.9 + 4) * 5;
  const tones = [
    PALETTE.canvas,
    blend(PALETTE.canvas, PALETTE.canvasSoil, 0.8),
    blend(PALETTE.canvas, SAGE, 0.42),
    blend(PALETTE.canvas, PALETTE.accent, 0.3),
  ];
  return tones[cell % tones.length]!;
}

/** Flat straps around the quilts, each pulled tight through a buckle that a hand can reach. */
export function addQuiltStraps(
  { parts, form }: House,
  places: readonly number[],
  section: readonly { y: number; z: number; ny: number; nz: number }[],
): void {
  const { floor, wallZ } = form;
  const loop = [...section, section[0]!];
  for (const x of places) {
    parts.add(
      'hard',
      webbing(
        loop.map((p) => at(x, p.y + p.ny * 0.03, p.z + p.nz * 0.03)),
        loop.map((p) => at(0, p.ny, p.nz)),
        0.085,
        0.014,
      ),
      PALETTE.webbing,
    );
    parts.add(
      'fittings',
      softBox([0.13, 0.09, 0.03], [x, floor + 0.62, wallZ + 0.055], 0.012),
      PALETTE.steel,
    );
  }
}

/**
 * Breath freezes where the house leaks it: over the door and the windows it grew down from the eave.
 * Between them there is only a white line.
 */
export function addRime({ parts, form, random }: House): void {
  const { roof, door, window, others, wishes } = form;
  const leaks: [number, number][] = [
    [door.x, 1],
    [window.x, 0.8],
    ...others.map(({ x }): [number, number] => [x, 0.45]),
  ];
  const breath = (x: number): number =>
    Math.max(...leaks.map(([l, much]) => much * Math.exp(-(((x - l) / 0.95) ** 2))));
  const xs = ticks(-roof.reach + 0.06, roof.reach - 0.06, 0.11);
  const wave = (x: number): number =>
    0.5 + 0.28 * Math.sin(x * 7.3) + 0.22 * Math.sin(x * 17.1 + 2);
  const line = xs.map((x) => roof.at(x, 0.0, -0.05 - 0.03 * breath(x)));
  parts.add(
    'hard',
    rope(
      line,
      (t) => {
        const x = lerp(xs[0]!, xs.at(-1)!, t);
        return 0.032 + (0.025 + 0.06 * breath(x)) * wave(x);
      },
      7,
    ),
    FROST,
  );
  // Drops hang on longer where they weigh less.
  const long = byWeight(wishes, 0.62, 0.42, 0.26);
  for (const x of ticks(-roof.reach + 0.2, roof.reach - 0.2, 0.085)) {
    const much = breath(x) * (0.35 + 0.65 * random());
    if (much < 0.2) continue;
    const hook = roof.at(x + 0.04 * random(), 0.0, -0.1);
    const deep = long * much;
    parts.add(
      'hard',
      turned(
        [
          [0.002, -deep],
          [0.012, -deep * 0.55],
          [0.03 + 0.012 * much, 0.02],
        ],
        hook.toArray(),
        6,
      ),
      blend(FROST, PALETTE.ink, 0.06),
    );
  }
}

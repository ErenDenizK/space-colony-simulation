import { Vector3 } from 'three';
import { clampedWindow, crateShell, grabRail } from '../../kit/hard-parts';
import { hexagon, stud, toSpace } from '../../kit/hard-space';
import { PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  type PartBin,
  profileRing,
  rod,
  rope,
  smoothstep,
  softBox,
} from '../../kit/shapes';
import { deltaRing, type Spot, stitches, strap } from '../../kit/soft-parts';
import { type AntennaForm, CRATE, TRAY } from './form';
import { addEyelet, stackHeight } from './sails';

const X = new Vector3(1, 0, 0);
const SIDE = CRATE.width / 2;
/** How far the flange of the window reaches around its glass. */
const FLANGE = 0.118;
const WINDOW = { z: 0.42, width: 0.45, height: 0.24, radius: 0.085 };
/** The pressed field is as large as the whole window, so that both share their head and foot. */
const FIELD = {
  z: -WINDOW.z,
  width: WINDOW.width + FLANGE * 2,
  height: WINDOW.height + FLANGE * 2,
  radius: WINDOW.radius + FLANGE,
};
/** The straps stand in line with the handles below them. */
const STRAP_X = 0.62;
const FIELD_DEPTH = 0.072;

export const windowAt = (form: AntennaForm): Vector3 =>
  form.crateCenter.clone().add(new Vector3(SIDE, 0, WINDOW.z));

/** Where the main cable leaves: a socket in the shelter of the pressed field. */
export const socketAt = (form: AntennaForm): Vector3 =>
  form.crateCenter.clone().add(new Vector3(SIDE - FIELD_DEPTH, 0, FIELD.z));

/** Where the cable of the mast enters, low in the rear wall. */
export const riserEnd = (form: AntennaForm): Vector3 =>
  form.crateCenter.clone().add(new Vector3(0.2, -0.2, -CRATE.depth / 2 + 0.03));

export function addCrate(parts: PartBin, form: AntennaForm, charge: number): void {
  crateShell(parts, {
    at: { position: form.crateCenter },
    ...CRATE,
    front: 'closed',
    back: 'closed',
    right: [
      { ...FIELD, y: 0, isField: true },
      { z: WINDOW.z, y: 0, width: WINDOW.width + 0.06, height: WINDOW.height + 0.06, radius: 0.1 },
    ],
    left: [-1, 1].map((side) => ({ ...FIELD, z: side * 0.42, y: 0, isField: true })),
  });
  // It was dragged here on its own runners.
  for (const side of [-1, 1])
    parts.add(
      'hard',
      softBox(
        [RUNNER.width, CRATE.lift + 0.06, RUNNER.length],
        [side * RUNNER.x, (CRATE.lift + 0.02) / 2 - 0.02, form.crateCenter.z],
        0.02,
      ),
      PALETTE.shellDark,
    );
  // Two people lift it by its front, two by its rear.
  for (const side of [-1, 1])
    grabRail(parts, {
      at: {
        position: form.crateCenter
          .clone()
          .add(new Vector3(side * STRAP_X, -0.08, CRATE.depth / 2 - 0.031)),
        facing: [0, 0, 1],
        turn: Math.PI / 2,
      },
      length: 0.42,
      stand: 0.075,
    });
  addBatteries(parts, form, charge);
  addSocket(parts, form);
  addTray(parts, form);
  if (form.folded.length === 0) addSpare(parts, form);
  addLashing(parts, form);
}

export const RUNNER = { x: 0.86, width: 0.15, length: CRATE.depth + 0.16 };

function addBatteries(parts: PartBin, form: AntennaForm, charge: number): void {
  const at = { position: windowAt(form), facing: X };
  clampedWindow(parts, {
    at,
    ...WINDOW,
    depth: 0.08,
    reach: FLANGE,
    stand: 0.01,
    boltPitch: 0.17,
    boltScale: 0.62,
    boltPaint: shade(PALETTE.steel, 0.5),
    detail: 0.75,
    innerReach: 0.02,
    gasket: false,
    groups: { lining: 'bay' },
  });
  const space = toSpace(at);
  const [w, h, back] = [WINDOW.width + 0.16, WINDOW.height + 0.12, -0.34];
  parts.add(
    'bay',
    profileRing(
      { width: w, height: h, radius: 0.1, cornerSteps: 8 },
      [
        [0, -0.07],
        [0, back],
      ],
      space,
      { capEnd: true, orient: false },
    ),
    PALETTE.fitting,
  );
  // Three batteries in a row, each with one light that stands as high as its charge.
  const foot = -h / 2 + 0.004;
  const size = { width: 0.12, height: 0.225, depth: 0.16 };
  const middle = -0.088 - size.depth / 2;
  for (const [i, x] of [-0.146, 0, 0.146].entries()) {
    const at = (dx: number, y: number, z: number): [number, number, number] =>
      space(x + dx, foot + y, z).toArray();
    parts.add(
      'bay',
      softBox([size.depth, size.height, size.width], at(0, size.height / 2, middle), 0.014),
      PALETTE.shellInside,
    );
    // A dark lid with its pole, and a handle to draw the battery out.
    parts.add(
      'bay',
      softBox(
        [size.depth + 0.006, 0.03, size.width + 0.006],
        at(0, size.height - 0.018, middle),
        0.009,
      ),
      PALETTE.fitting,
    );
    parts.add(
      'bay',
      rod(
        space(x - 0.032, foot + size.height - 0.005, middle + 0.04),
        space(x - 0.032, foot + size.height + 0.02, middle + 0.04),
        0.013,
        14,
      ),
      PALETTE.accent,
    );
    const front = middle + size.depth / 2;
    const slot = 0.085;
    const level = slot * Math.max(0.2, Math.min(1, charge + (i - 1) * 0.12));
    parts.add(
      'bay',
      softBox([0.008, slot + 0.016, 0.034], at(0, 0.082 + slot / 2, front + 0.001), 0.0035),
      PALETTE.rubber,
    );
    parts.add(
      'glow',
      softBox([0.008, level, 0.02], at(0, 0.082 + level / 2, front + 0.004), 0.0035),
      PALETTE.linen,
    );
  }
}

function addSocket(parts: PartBin, form: AntennaForm): void {
  const at = socketAt(form);
  const spot = (reach: number): Vector3 => at.clone().addScaledVector(X, reach);
  parts.add('hard', softBox([0.03, 0.2, 0.2], spot(0.012).toArray(), 0.014), PALETTE.fitting);
  for (const [y, z] of [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ] as const)
    parts.add(
      'fittings',
      hexagon(spot(0.026).add(new Vector3(0, y * 0.077, z * 0.077)), X, 0.0095, 0.008),
      PALETTE.steel,
    );
  parts.add('fittings', stud(spot(0.026), X, 0.066, 0.02, 30), PALETTE.steel);
  // The ring that a gloved hand turns to free the plug.
  parts.add('hard', stud(spot(0.044), X, 0.058, 0.05, 12), PALETTE.accent);
  parts.add('hard', rod(spot(0.09), spot(0.15), 0.036, 22), PALETTE.rubber);
}

const lidOf = (form: AntennaForm): number => form.crateCenter.y + CRATE.height / 2;

/** The rolled spare skin: middle, radius, and how far it reaches to each side. */
function rollOf(form: AntennaForm): { y: number; z: number; radius: number; half: number } {
  const radius = 0.145;
  const front = form.crateCenter.z + CRATE.depth / 2 - TRAY.front - TRAY.rim;
  return {
    y: lidOf(form) + TRAY.floor + radius * OVAL.y + 0.002,
    z: front - radius * OVAL.z - 0.03,
    radius,
    half: TRAY.width / 2 - 0.14,
  };
}

/** Wound by hand and lying on its side, it sags a little. */
const OVAL = { y: 0.93, z: 1.07 };
const TURNS = 4.6;
/** Places around one turn. */
const AROUND = 28;

/**
 * The winding of the skin at x, from the floor below the roll (0) around its front and over its top.
 * Straps press into it; between them it stays full.
 */
function wound(form: AntennaForm, x: number, angle: number): Vector3 {
  const { y, z, radius } = rollOf(form);
  const near = Math.min(...[-1, 1].map((side) => Math.abs(x - side * STRAP_X)));
  const press = 1 - 0.17 * Math.exp(-((near / 0.075) ** 2));
  const full = 1 + 0.012 * Math.sin(x * 9 + 1.3 + angle) * smoothstep(0.08, 0.3, near);
  const share = angle / (TURNS * Math.PI * 2);
  // No hand winds evenly: some turns lie close, others leave a finger of air.
  const loose = 0.0045 * Math.sin(angle * 1.7 + 0.6) * smoothstep(0, 2, angle);
  const r = (radius * (1 - 0.88 * share) + loose) * press * full;
  const lift = lidOf(form) + TRAY.floor + 0.004;
  return new Vector3(
    x,
    Math.max(lift, y - Math.cos(angle) * r * OVAL.y),
    z + Math.sin(angle) * r * OVAL.z,
  );
}

/** The part of the spare skin that lies unrolled, from its hem at the hinge (0) to the roll (1). */
function unrolled(form: AntennaForm, x: number, t: number, above = 0): Vector3 {
  const { z, half } = rollOf(form);
  const wave =
    0.011 * Math.sin(Math.PI * t * 2.5) ** 2 * (1 + 0.5 * Math.sin(x * 4.1)) * (1 - t * 0.6);
  // The corners of a skin that was rolled for a year lift a little.
  const curl = 0.028 * smoothstep(0.14, 0, t) * smoothstep(half * 0.72, half, Math.abs(x));
  return new Vector3(
    x,
    lidOf(form) + TRAY.floor + 0.004 + wave + curl + above,
    lerp(form.hinge.z + 0.1, z, t),
  );
}

/** Where the cells of the spare skin lie: across from -1 to 1, along from the hem to the roll. */
export function spareCells(
  form: AntennaForm,
): { width: number; length: number; at: (s: number, t: number, above: number) => Vector3 } | null {
  if (form.folded.length > 0) return null;
  const { half, z } = rollOf(form);
  const whole = z - form.hinge.z - 0.1;
  const [border, hem] = [0.075, 0.12];
  return {
    width: (half - border) * 2,
    length: whole - hem,
    at: (s, t, above) =>
      unrolled(form, -s * (half - border), lerp(hem / whole, 1, t), 0.0035 + above),
  };
}

/** The shallow tray that the sails were packed in. Its rim carries the lowest hinge. */
function addTray(parts: PartBin, form: AntennaForm): void {
  const lid = lidOf(form);
  const front = form.crateCenter.z + CRATE.depth / 2 - TRAY.front;
  const back = form.hinge.z - 0.035;
  const space = toSpace({
    position: [form.crateCenter.x, lid, (front + back) / 2],
    facing: [0, 1, 0],
  });
  const shape = { width: TRAY.width, height: front - back, radius: 0.13, cornerSteps: 14 };
  const { rise, rim } = TRAY;
  parts.add(
    'hard',
    profileRing(
      shape,
      [
        [0.006, -0.03],
        [0.006, 0.004],
        [0, 0.01],
        [0, rise - 0.012],
        [-0.004, rise - 0.003],
        [-0.013, rise],
        [-rim + 0.013, rise],
        [-rim + 0.004, rise - 0.003],
        [-rim, rise - 0.012],
        [-rim, 0],
      ],
      space,
      { orient: false },
    ),
    PALETTE.shellDark,
  );
  // The pale lining, darker where it meets the rim.
  parts.add(
    'hard',
    profileRing(
      shape,
      [
        [-rim + 0.002, TRAY.floor + 0.012],
        [-rim - 0.012, TRAY.floor],
        [-rim - 0.12, TRAY.floor],
        [-rim - 0.121, TRAY.floor],
      ],
      space,
      { capEnd: true, orient: false },
    ),
    (_position, _normal, index) => {
      const ring = Math.floor(index / (15 * 4));
      return PALETTE.shellInside.clone().multiplyScalar([0.4, 0.55, 0.55, 0.95][ring] ?? 0.95);
    },
  );
}

/** A spare skin, half rolled out to dry and to be mended, and strapped down for the next storm. */
function addSpare(parts: PartBin, form: AntennaForm): void {
  const { half } = rollOf(form);
  // Close beside the straps, where it is pinched, the surface needs more places.
  const beside = [-0.13, -0.08, -0.045, -0.015, 0.015, 0.045, 0.08, 0.13];
  const xs = [
    ...[-1, 1].flatMap((side) => beside.map((away) => side * STRAP_X + away)),
    ...[-1, -0.36, -0.24, -0.12, 0, 0.12, 0.24, 0.36, 1].map((share) => share * half),
  ].sort((a, b) => a - b);
  const section = (x: number): Vector3[] => [
    ...Array.from({ length: 13 }, (_, i) => unrolled(form, x, (i / 12) ** 1.4)),
    ...Array.from({ length: AROUND }, (_, i) => wound(form, x, ((i + 1) / AROUND) * Math.PI * 2)),
  ];
  parts.add('canvas', gridSurface(xs.map(section), { flip: true }), PALETTE.canvas);
  for (const side of [-1, 1]) {
    // As many places as the skin has around one turn, so that its bound edge lies on it.
    const steps = Math.round(TURNS * AROUND);
    // Its turns step in and out, because nobody rolls a sail true.
    const turn = (i: number, inward: number): Vector3 => {
      const angle = (i / AROUND) * Math.PI * 2;
      const step =
        smoothstep(6.4, 9, angle) *
        (0.013 * Math.sin(angle * 0.41 + side) + 0.008 * Math.sin(angle * 0.93 + 2));
      const place = wound(form, side * half, angle);
      // The inner side of a layer lies a finger's width in, clear of the skin around it.
      if (inward > 0) {
        const { y, z } = rollOf(form);
        place.lerp(new Vector3(place.x, y, z), 0.05);
      }
      return place.setX(side * (half + step - inward));
    };
    const line = Array.from({ length: steps + 1 }, (_, i) => turn(i, 0));
    parts.add('canvas', rope(line, 0.0075, 4), PALETTE.rope);
    parts.add(
      'canvas',
      gridSurface([line, Array.from({ length: steps + 1 }, (_, i) => turn(i, 0.05))], {
        flip: side > 0,
      }),
      shade(PALETTE.canvas, 0.62),
    );
    const { y, z } = rollOf(form);
    const dark = Array.from({ length: 28 }, (_, i) =>
      wound(form, side * half, (i / 28) * Math.PI * 2 + 0.2)
        .lerp(new Vector3(side * half, y, z), 0.1)
        .setX(side * (half - 0.045)),
    );
    parts.add(
      'canvas',
      gridSurface([dark, dark.map(() => new Vector3(side * (half - 0.045), y, z))], {
        closed: true,
        flip: side > 0,
      }),
      shade(PALETTE.webbing, 0.16),
    );
    // The bound side of the part that lies flat.
    const edge = Array.from({ length: 15 }, (_, i) =>
      unrolled(form, side * (half - 0.004), i / 14, 0.001),
    );
    parts.add('canvas', rope(edge, 0.0065, 6), PALETTE.rope);
  }
  // Its end is a sand-colored hem, with the eyelets of a sail that waits for its frame.
  const up = new Vector3(0, 1, 0);
  const across = Array.from({ length: 21 }, (_, i) => (i / 10 - 1) * half);
  parts.add(
    'canvas',
    gridSurface(
      [
        [0, 0.001],
        [0.002, 0.007],
        [0.05, 0.007],
        [0.053, 0.001],
      ].map(([t, above]) => across.map((x) => unrolled(form, x, t!, above))),
      { flip: true },
    ),
    shade(PALETTE.ballast, 0.92),
  );
  stitches(
    parts,
    across.map((x) => ({ point: unrolled(form, x, 0.045, 0.0075), normal: up })),
    { spacingMeters: 0.05, lengthMeters: 0.024 },
  );
  for (let i = 0; i < 9; i += 1)
    addEyelet(
      parts,
      { point: unrolled(form, lerp(-0.92, 0.92, i / 8) * half, 0.024, 0.0078), normal: up },
      0.009,
      14,
    );
}

/** Rounds the corners of a line of [z, y] places and gives each its normal. */
function bent(x: number, line: readonly (readonly [number, number])[], radius: number): Spot[] {
  const way = (i: number): Vector3 => {
    const [a, b] = [line[i]!, line[i + 1]!];
    return new Vector3(0, b[1] - a[1], b[0] - a[0]).normalize();
  };
  const normalOf = (d: Vector3): Vector3 => new Vector3(0, d.z, -d.y);
  const spots: Spot[] = [];
  line.forEach(([z, y], i) => {
    const point = new Vector3(x, y, z);
    if (i === 0) return spots.push({ point, normal: normalOf(way(0)) });
    if (i === line.length - 1) return spots.push({ point, normal: normalOf(way(i - 1)) });
    const [before, after] = [way(i - 1), way(i)];
    const turn = before.angleTo(after);
    if (turn < 0.02) return spots.push({ point, normal: normalOf(before) });
    const cut = radius * Math.tan(turn / 2);
    const steps = Math.ceil(turn / 0.2);
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      const at = point
        .clone()
        .addScaledVector(before, -cut * (1 - t) ** 2)
        .addScaledVector(after, cut * t ** 2);
      spots.push({ point: at, normal: normalOf(before.clone().lerp(after, t).normalize()) });
    }
    return spots.length;
  });
  return spots;
}

/** A strap pulled tight over a row of places touches only those that stand out. */
function taut(places: readonly (readonly [number, number])[]): [number, number][] {
  const line: [number, number][] = [];
  for (const [z, y] of places) {
    while (line.length > 1) {
      const [a, b] = [line.at(-2)!, line.at(-1)!];
      if ((b[0] - a[0]) * (y - b[1]) - (b[1] - a[1]) * (z - b[0]) < 0) break;
      line.pop();
    }
    line.push([z, y]);
  }
  return line;
}

/**
 * Two straps, centered on the handles, hold what lies on the tray. Each runs over the rim and
 * straight down to its ring, on a rail that stands as proud as the rim of the crate.
 */
function addLashing(parts: PartBin, form: AntennaForm): void {
  const lid = lidOf(form);
  const wall = form.crateCenter.z + CRATE.depth / 2;
  const face = wall + 0.0155;
  const front = wall - TRAY.front;
  const top = lid + TRAY.rise + 0.001;
  const back = form.hinge.z - 0.035;
  const [width, thickness] = [0.046, 0.006];
  const out = new Vector3(0, 0, 1);
  for (const side of [-1, 1]) {
    const x = form.crateCenter.x + side * STRAP_X;
    const over: [number, number][] = [];
    const stack = stackHeight(form);
    if (stack > 0) {
      const height = top + stack + 0.004;
      const reach = form.hinge.z + 0.03 + form.folded[0]!.length;
      over.push([back + 0.03, lid + 0.02], [back + 0.03, height], [reach, height]);
    } else {
      // Around the roll from below, so that it cannot creep out to the side.
      for (let i = 0; i <= 11; i += 1) {
        const { y, z } = wound(form, x, lerp(1.9, 0.5, i / 11) * Math.PI);
        over.push([z, y + 0.0006]);
      }
    }
    const line = taut([
      ...over,
      [front - 0.012, top],
      [front - 0.002, top - 0.006],
      [face - 0.006, lid - 0.026],
      [face, lid - 0.05],
      [face, lid - 0.13],
    ]);
    // The rail takes the pull to the frame of the crate, and carries the ring at its foot.
    const rail = { top: lid - 0.105, foot: lid - 0.43 };
    parts.add(
      'hard',
      softBox(
        [0.088, rail.top - rail.foot, 0.05],
        [x, (rail.top + rail.foot) / 2, face - 0.0255],
        0.012,
        [0, 0, 0],
        3,
      ),
      PALETTE.shell,
    );
    const eye = lid - 0.365;
    parts.add(
      'hard',
      softBox([0.064, 0.07, 0.012], [x, eye - 0.018, face + 0.004], 0.006),
      PALETTE.fitting,
    );
    parts.add(
      'hard',
      rod(
        new Vector3(x - 0.023, eye, face + 0.0155),
        new Vector3(x + 0.023, eye, face + 0.0155),
        0.0135,
        16,
      ),
      PALETTE.fitting,
    );
    for (const end of [-1, 1])
      parts.add(
        'fittings',
        hexagon(new Vector3(x + end * 0.019, eye - 0.035, face + 0.009), out, 0.0085, 0.007),
        PALETTE.steel,
      );
    const ring = deltaRing(parts, {
      foot: new Vector3(x, eye, face + 0.0155),
      pull: new Vector3(0, 1, 0),
      across: X,
      strapWidth: width,
      heightMeters: 0.06,
      wireRadius: 0.0075,
    });
    strap(parts, bent(x, line, 0.022), {
      widthMeters: width,
      thicknessMeters: thickness,
      ring,
      buckle: 'cam',
      buckleMeters: 0.138,
      foldBackMeters: 0.08,
      bendMeters: 0.03,
    });
  }
}

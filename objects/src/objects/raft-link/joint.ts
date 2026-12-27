/**
 * The joint that keeps two rafts together. On each raft, a cast bracket hangs from the beam and stands
 * on the pipe. A steel pin in it holds an arm, and both arms slide in one sleeve, which is clamped from
 * two halves. Rope lies around the brackets of both rafts, slack as long as the steel holds.
 *
 * Steel and magnesium in salt water are a battery, and the magnesium pays. So a bushing of ship's hose
 * keeps them apart, and where that is worn out, the bracket turns to white powder around its pin.
 */
import type { Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { oldSteel, SEA, seaworn, tube } from '../../kit/sea';
import {
  button,
  lerp,
  loftLoops,
  type Paint,
  type PartBin,
  rod,
  smoothstep,
  softBox,
} from '../../kit/shapes';
import {
  addWindings,
  arc,
  boltHead,
  hole,
  plate,
  turnedAcross,
  turnedAlong,
  type Upright,
  v3,
} from './forms';
import { type Age, BARE, BROKEN, EATEN, GAP, GREASE, JOINT, LANE, SHIP_PAINT } from './layout';

/** Where the pins are: their distance from the middle of the gap. */
export const PIN_Z = 1.8;
const PIN_RADIUS = 0.042;
export const ARM = 0.085;
export const SLEEVE = { half: 0.72, radius: 0.15, collar: 0.2 };
/** The cheeks of a bracket: how far they stand from its middle, and how thick they are. */
const CHEEK = { out: 0.165, thick: 0.05 };
/** The stubs that take the rope: on the outer face of each cheek. */
export const STUB = { z: 2.06, y: 1.43, radius: 0.045, out: 0.245 };

/** Height of the upper side of the pipe at a distance from the middle of the gap. */
export const pipeTop = (z: number): number =>
  GAP.pipe.y + Math.sqrt(Math.max(0, GAP.pipe.radius ** 2 - (z - GAP.pipe.z) ** 2));

/** Radius of the nose of a cheek, around its pin. */
const NOSE = 0.14;

/** One cheek from its foot on the pipe to the beam. In front of that comes the nose, or a break. */
const HEEL: readonly Upright[] = [
  [2.2, 0.64],
  [2.28, pipeTop(2.28) + 0.02],
  [2.62, pipeTop(2.62) + 0.02],
  [2.625, 1.0],
  [2.5, 1.5],
  [2.41, GAP.under],
  [2.0, GAP.under],
  [1.93, 1.55],
];
const WHOLE_NOSE: readonly Upright[] = [
  ...arc([PIN_Z, JOINT.y], NOSE, Math.PI * 0.6, Math.PI * 1.44, 5),
  [1.95, 0.94],
];
/** The nose went overboard. Cast metal breaks in coarse steps. */
const TORN_NOSE: readonly Upright[] = [
  [1.89, 1.47],
  [1.905, 1.36],
  [2.0, 1.3],
  [1.955, 1.2],
  [2.05, 1.12],
  [2.0, 1.0],
  [2.07, 0.91],
];

const cheekOutline = (isTorn: boolean): readonly Upright[] => [
  ...(isTorn ? TORN_NOSE : WHOLE_NOSE),
  ...HEEL,
];

/** Cast magnesium goes dull and dark with the years. */
const castTone = (eaten: number): Color => shade(SEA.magnesium, lerp(1, 0.76, eaten));

/** Cast metal that is eaten white around the pin, and bright where it has just broken. */
function cheekPaint(eaten: number, isTorn: boolean): Paint {
  const worn = seaworn(castTone(eaten), LANE, { chalks: true });
  return (position, normal, index) => {
    const base = typeof worn === 'function' ? worn(position, normal, index) : worn;
    const z = Math.abs(position.z);
    const isBreak =
      isTorn && z < 2.08 && position.y > 0.88 && position.y < 1.49 && Math.abs(normal.x) < 0.8;
    if (isBreak) return BROKEN;
    // Around the break, the faces of the plate have crazed white too.
    if (isTorn && z < 2.08) return blend(base, BROKEN, 0.5);
    const near = 1 - smoothstep(0.13, 0.34, Math.hypot(z - PIN_Z, position.y - JOINT.y));
    return blend(base, EATEN, isTorn ? 0 : 0.6 * eaten * near);
  };
}

export interface BracketState {
  /** How far the metal around the pin is eaten away, from 0 to 1. */
  eaten: number;
  /** The cheek that lost its nose: -1 is the one toward smaller x. */
  torn?: -1 | 1;
}

/** What a raft holds a joint with. `end` is -1 at raft A and 1 at raft B. */
export function addBracket(
  parts: PartBin,
  side: number,
  end: number,
  { eaten, torn }: BracketState,
): void {
  const metal = seaworn(castTone(eaten), LANE, { chalks: true });
  const x = side * JOINT.x;
  const mirrored = (line: readonly Upright[]): Upright[] => line.map(([z, y]) => [z * end, y]);
  const window = mirrored(hole([2.28, 1.2], [0.12, 0.17], 7));
  for (const beside of [-1, 1]) {
    const isTorn = beside === torn;
    parts.add(
      'cast',
      plate(mirrored(cheekOutline(isTorn)), {
        x: x + beside * CHEEK.out,
        thick: CHEEK.thick,
        holes: [window],
        bevel: 0.012,
      }),
      cheekPaint(eaten, isTorn),
    );
    addStub(parts, x + beside * (CHEEK.out + CHEEK.thick / 2), beside, end);
    if (!isTorn) addBushing(parts, x, beside, end, eaten);
  }
  addFlange(parts, x, end, metal);
  addSaddle(parts, x, end, metal);
  if (torn === undefined) addPin(parts, x, end);
  else addBentPin(parts, x, end, -torn);
}

/** A flange before the beam, held by bolts that go through it. */
function addFlange(parts: PartBin, x: number, end: number, metal: Paint): void {
  const middle = GAP.under + 0.13;
  const loop = (out: number, inset: number): Vector3[] =>
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([a = 0, b = 0]) =>
      v3(x + a * (0.31 - inset), middle + b * (0.21 - inset), end * (GAP.face - out)),
    );
  parts.add(
    'cast',
    loftLoops([loop(-0.002, 0), loop(0.028, 0), loop(0.04, 0.012)], {
      capStart: true,
      capEnd: true,
    }),
    metal,
  );
  for (const beside of [-0.255, 0.255])
    for (const high of [0, 0.26])
      parts.add(
        'steel',
        boltHead(v3(x + beside, GAP.under + high, end * (GAP.face - 0.04)), v3(0, 0, -end), 0.028),
        oldSteel,
      );
}

/** A curved foot that lies on the pipe. */
function addSaddle(parts: PartBin, x: number, end: number, metal: Paint): void {
  const line = (radius: number): Upright[] =>
    Array.from({ length: 6 }, (_, i) => {
      const angle = Math.PI - lerp(0.42, 1.36, i / 5);
      return [
        end * (GAP.pipe.z + Math.cos(angle) * radius),
        GAP.pipe.y + Math.sin(angle) * radius,
      ] as const;
    });
  const strip = [
    ...line(GAP.pipe.radius + 0.045),
    // Sunk a little, because the pipe is round and this has corners.
    ...line(GAP.pipe.radius - 0.012).toReversed(),
  ];
  parts.add('cast', plate(strip, { x, thick: 0.54, bevel: 0.01 }), metal);
}

function addStub(parts: PartBin, x: number, beside: number, end: number): void {
  const { radius } = STUB;
  const outline = [
    [radius, -0.01],
    [radius, 0.072],
    [radius * 1.5, 0.078],
    [radius * 1.35, 0.105],
  ].map(([r = 0, out = 0]) => [r, out * beside] as const);
  parts.add(
    'cast',
    turnedAcross(outline, [STUB.y, end * STUB.z], 6).translate(x, 0, 0),
    shade(SEA.magnesium, 1.02),
  );
}

/** Hose around the pin in one cheek with fat in it, and the white crust that grows where it leaks. */
function addBushing(parts: PartBin, x: number, beside: number, end: number, eaten: number): void {
  const face = CHEEK.out + CHEEK.thick / 2;
  const at: Upright = [JOINT.y, end * PIN_Z];
  const hose = [
    [0.074, -0.004],
    [0.068, 0.016],
    [0.04, 0.026],
  ].map(([r = 0, out = 0]) => [r, beside * (face + out)] as const);
  parts.add('steel', turnedAcross(hose, at, 8).translate(x, 0, 0), ({ x: across }) =>
    Math.abs(across - x) > face + 0.016 ? GREASE : PALETTE.rubber,
  );
  if (eaten === 0) return;
  const crust = (share: number, out: number): Vector3[] =>
    Array.from({ length: 8 }, (_, k) => {
      const angle = (k / 8) * Math.PI * 2;
      const uneven = 0.5 + 0.5 * Math.sin(k * 2.4 + beside + 2 * end);
      const wide = lerp(0.076, 0.094 + 0.034 * eaten * uneven, share);
      return v3(
        x + beside * (face + out),
        JOINT.y + Math.sin(angle) * wide,
        end * PIN_Z + Math.cos(angle) * wide,
      );
    });
  parts.add(
    'cast',
    loftLoops([crust(1, -0.004), crust(0.75, 0.01), crust(0, 0.002)], {
      capStart: true,
      capEnd: true,
    }),
    (_position, _normal, index) => (index < 24 ? EATEN : shade(SEA.magnesium, 0.4)),
  );
}

/** A pin with a head on one side and a key through its other end. */
function addPin(parts: PartBin, x: number, end: number): void {
  const outline: Upright[] = [
    [PIN_RADIUS * 0.8, -0.27],
    [PIN_RADIUS, -0.262],
    [PIN_RADIUS, 0.214],
    [0.064, 0.215],
    [0.064, 0.25],
    [0.05, 0.262],
  ];
  parts.add('steel', turnedAcross(outline, [JOINT.y, end * PIN_Z]).translate(x, 0, 0), oldSteel);
  // The key that keeps the pin from working its way out.
  const key = [-0.08, 0.08].map((high) => v3(x - 0.236, JOINT.y + high, end * PIN_Z + high * 0.25));
  parts.add('steel', rod(key[0]!, key[1]!, 0.011, 4), oldSteel);
}

/** One cheek still holds this pin. The pull of a raft bent the rest of it, and the arm slid off. */
function addBentPin(parts: PartBin, x: number, end: number, held: number): void {
  const at = (out: number, down: number, pulled: number): Vector3 =>
    v3(x + held * out, JOINT.y - down, end * (PIN_Z - pulled));
  const path = [
    at(0.24, 0, 0),
    at(0.12, 0, 0),
    at(0.06, 0.012, 0.012),
    at(0.0, 0.05, 0.05),
    at(-0.045, 0.11, 0.11),
    at(-0.075, 0.185, 0.18),
  ];
  parts.add('steel', tube(path, PIN_RADIUS, 8), (position, normal, index) => {
    // The arm scraped it bare on its way off.
    if (Math.abs(position.x - x) < 0.13 && (position.x - x) * held < 0.05) return BARE;
    return typeof oldSteel === 'function' ? oldSteel(position, normal, index) : oldSteel;
  });
  parts.add('steel', button(at(0.215, 0, 0), v3(held, 0, 0), 0.064, 0.045, 8), oldSteel);
}

/** Dark steel, pale where salt lies, and bare where the sleeve slides over it. */
const armPaint: Paint = ({ z }, { y }) => {
  const slides = 1 - smoothstep(0.98, 1.0, Math.abs(z));
  const crusted = blend(SEA.steel, SEA.carbonate, 0.55 * smoothstep(0.35, 0.9, y));
  return blend(crusted, BARE, slides);
};

/** One arm, from the eye around its pin into the sleeve. */
export function addArm(parts: PartBin, side: number, end: number): void {
  const x = side * JOINT.x;
  const { y } = JOINT;
  const eye: Upright[] = [
    [0.1, -0.1],
    [0.115, -0.086],
    [0.115, 0.086],
    [0.1, 0.1],
  ];
  parts.add('steel', turnedAcross(eye, [y, end * PIN_Z], 10).translate(x, 0, 0), oldSteel);
  const outline: [number, number][] = [
    [0.074, end * 1.73],
    [0.118, end * 1.64],
    [0.118, end * 1.56],
    [ARM, end * 1.535],
    [ARM, end * 0.99],
    [ARM, end * 0.05],
  ];
  parts.add('steel', turnedAlong(outline, [x, y], 10), armPaint);
  // Rope wound around the arm is all that softens a blow when the sleeve is driven home.
  addWindings(parts, {
    from: v3(x, y, end * 1.08),
    to: v3(x, y, end * 1.24),
    half: [ARM, ARM],
    first: v3(1, 0, 0),
    turns: 3,
    thick: 0.038,
    sides: 9,
    color: SEA.oldRope,
  });
}

/** Two halves of a sleeve with a flange on each side, and the bolts that press them together. */
export function addSleeve(parts: PartBin, side: number): void {
  const [x, y] = [side * JOINT.x, JOINT.y];
  const { half, radius, collar } = SLEEVE;
  const paint: Paint = ({ z }, { y: up, z: ahead }) => {
    // Paint of the ship, worn away on every edge.
    const edge = Math.abs(z) > half - 0.11 || Math.abs(ahead) > 0.3 ? 0.45 : 0;
    const base = blend(SHIP_PAINT, SEA.steel, edge);
    return blend(base, SEA.salt, 0.38 * smoothstep(0.4, 0.95, up));
  };
  const outline: [number, number][] = [
    [0.13, -half],
    [collar, -half + 0.01],
    [collar, -half + 0.088],
    [radius, -half + 0.11],
    [radius, half - 0.11],
    [collar, half - 0.088],
    [collar, half - 0.01],
    [0.13, half],
  ];
  parts.add('steel', turnedAlong(outline, [x, y], 12), paint);
  for (const beside of [-1, 1]) {
    const middle = x + beside * (radius + 0.036);
    for (const up of [-1, 1])
      parts.add('steel', softBox([0.092, 0.025, 1.12], [middle, y + up * 0.0165, 0], 0), paint);
    for (const z of [-0.47, 0, 0.47])
      parts.add(
        'steel',
        boltHead(v3(middle + beside * 0.012, y + 0.029, z), v3(0, 1, 0), 0.02),
        oldSteel,
      );
  }
  // Fat that the arms have pushed out of the sleeve.
  for (const end of [-1, 1])
    parts.add(
      'steel',
      turnedAlong(
        [
          [0.129, end * (half - 0.005)],
          [0.117, end * (half + 0.022)],
          [ARM - 0.002, end * (half + 0.034)],
        ],
        [x, y],
        10,
      ),
      GREASE,
    );
}

/**
 * What the winding goes around: the flanges of the sleeve, the ropes beside it, and its round back.
 * Rope under pull is straight from one to the next.
 */
const WOUND = [-1, 1].flatMap((up) => {
  const back = [72, 108].map((degrees): [number, number] => {
    const angle = (degrees * Math.PI) / 180;
    return [Math.cos(angle) * SLEEVE.radius, Math.sin(angle) * SLEEVE.radius];
  });
  const half = [[0.234, 0.03], [0.203, 0.079], ...back, [-0.203, 0.079], [-0.234, 0.03]];
  return half.map(([x = 0, y = 0]): [number, number] => [x * up, y * up]);
});

/** Turns of rope that press the four parts of the sling against the sleeve. */
export function addWinding(
  parts: PartBin,
  side: number,
  { from, turns, radius }: { from: number; turns: number; radius: number },
  color: Age['rope'],
): void {
  const middle = v3(side * JOINT.x, JOINT.y, from);
  addWindings(parts, {
    from: middle,
    to: middle.clone().setZ(from + turns * radius * 2),
    half: [SLEEVE.radius, SLEEVE.radius],
    around: WOUND,
    first: v3(1, 0, 0),
    turns,
    thick: radius * 1.9,
    color,
  });
}

/** How much of the way of the sleeve the ropes beside it follow. */
export const withSleeve = ({ z }: Vector3): number => 1 - smoothstep(0.45, 1.75, Math.abs(z));

/** Radius of the ropes of the sling. */
export const SLING = 0.021;

/** Two loops of rope from bracket to bracket. While the steel holds, they are slack. */
export function addSling(parts: PartBin, side: number, sag: number, color: Age['rope']): void {
  for (const beside of [-1, 1]) {
    // Above from raft A to raft B, around the stub there, and back below.
    const line = [1, -1].flatMap((up) => [
      ...slingSide(side, beside, up, sag),
      ...aroundStub(side, beside, up),
    ]);
    line.push(line[0]!.clone());
    parts.add('rope', tube(line, SLING, 5), color);
  }
}

/** One of the two parts of a loop. With `up` 1 it is the upper one and leads to raft B. */
function slingSide(side: number, beside: number, up: number, sag: number): Vector3[] {
  const x = side * JOINT.x;
  const hang = (share: number, z: number): Vector3 =>
    v3(x + beside * (STUB.out - 0.02), STUB.y + up * (STUB.radius + SLING) * 0.8 - sag * share, z);
  // The winding presses it against the sleeve.
  const pressed = (z: number): Vector3 => v3(x + beside * 0.185, JOINT.y + up * 0.056, z);
  const half = [hang(0.45, -1.5), hang(1, -0.95).lerp(pressed(-0.95), 0.35), pressed(-0.42)];
  const other = half.map((p) => p.clone().setZ(-p.z)).toReversed();
  const line = [...half, ...other];
  return up > 0 ? line : line.toReversed();
}

/** Half a turn around a stub, from above to below at raft B (`up` 1), and back up at raft A. */
export function aroundStub(
  side: number,
  beside: number,
  up: number,
  thick = SLING,
  out = 0,
): Vector3[] {
  const around = STUB.radius + thick;
  return Array.from({ length: 4 }, (_, i) => {
    const angle = Math.PI / 2 - (i / 3) * Math.PI;
    return v3(
      side * JOINT.x + beside * (STUB.out + out),
      STUB.y + up * Math.sin(angle) * around,
      up * (STUB.z + Math.cos(angle) * around),
    );
  });
}

/** A sleeve that has cracked: rope around all of it, turn beside turn, and wedges below. */
export function addFullWinding(parts: PartBin, side: number, color: Age['rope']): void {
  addWinding(parts, side, { from: -0.408, turns: 17, radius: 0.024 }, color);
  // A wedge below the turns at each end keeps them tight.
  for (const k of [0, 1])
    parts.add(
      'wood',
      softBox([0.09, 0.02, 0.3], [side * JOINT.x, JOINT.y + 0.153, k * 0.72 - 0.36], 0),
      shade(SEA.bamboo, 0.9),
    );
}

/** A pot of fat with its brush, on the beam above a joint. Whoever passes gives the sleeve some. */
export function addPot(parts: PartBin, side: number): void {
  const foot = v3(side * (JOINT.x - 0.34), GAP.beam - 0.002, -GAP.face - 0.12);
  const at = (y: number): Vector3 => foot.clone().add(v3(0, y, 0));
  parts.add('wood', rod(at(0), at(0.15), 0.062, 10), (_p, { y }) =>
    y > 0.5 ? GREASE : shade(SEA.bamboo, 0.95),
  );
  parts.add('rope', button(at(0.045), v3(0, 1, 0), 0.067, 0.016, 12), SEA.oldRope);
  const [low, high] = [at(0.12), at(0.29).add(v3(side * 0.07, 0, 0.05))];
  parts.add('wood', rod(low, high, 0.011, 6), PALETTE.accent);
}

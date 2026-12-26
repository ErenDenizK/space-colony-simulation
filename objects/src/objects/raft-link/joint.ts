/**
 * The joint that keeps two rafts together. On each raft, a cast bracket hangs from the beam and stands
 * on the pipe. A steel pin in it holds an arm, and both arms slide in one sleeve, which is clamped from
 * two halves. Rope lies around the brackets of both rafts, slack as long as the steel holds.
 */
import type { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { bolt, layRope, oldSteel, SEA, seaworn, smooth, tube } from '../../kit/sea';
import {
  button,
  lerp,
  type Paint,
  type PartBin,
  rod,
  smoothstep,
  softBox,
} from '../../kit/shapes';
import { arc, hole, plate, turnedAlong, type Upright, v3 } from './forms';
import { type Age, BARE, GAP, GREASE, JOINT, LANE, SHIP_PAINT } from './layout';

/** Where the pins are: their distance from the middle of the gap. */
export const PIN_Z = 1.8;
const PIN_RADIUS = 0.042;
const ARM = 0.085;
export const SLEEVE = { half: 0.72, radius: 0.15, collar: 0.2 };
/** The cheeks of a bracket: how far they stand from its middle, and how thick they are. */
const CHEEK = { out: 0.165, thick: 0.05 };
/** The stubs that take the rope: on the outer face of each cheek. */
const STUB = { z: 2.06, y: 1.43, radius: 0.045, out: 0.245 };

/** Height of the upper side of the pipe at a distance from the middle of the gap. */
export const pipeTop = (z: number): number =>
  GAP.pipe.y + Math.sqrt(Math.max(0, GAP.pipe.radius ** 2 - (z - GAP.pipe.z) ** 2));

/** One cheek, seen from the side: a nose with the pin, a shoulder under the beam, a foot on the pipe. */
function cheekOutline(): Upright[] {
  const nose = arc([PIN_Z, JOINT.y], 0.125, Math.PI * 0.62, Math.PI * 1.42, 8);
  const foot = Array.from({ length: 6 }, (_, i): Upright => {
    const z = lerp(2.28, 2.62, i / 5);
    return [z, pipeTop(z) + 0.02];
  });
  return [
    ...nose,
    [1.93, 0.96],
    [2.1, 0.74],
    [2.2, 0.64],
    ...foot,
    [2.625, 1.0],
    [2.56, 1.25],
    [2.5, 1.5],
    [2.41, GAP.under],
    [2.0, GAP.under],
    [1.975, GAP.under - 0.06],
    [1.93, 1.55],
    [1.855, 1.4],
  ];
}

/** What a raft holds a joint with. `end` is -1 at raft A and 1 at raft B. */
export function addBracket(parts: PartBin, side: number, end: number, torn = false): void {
  const metal = seaworn(SEA.magnesium, LANE, { chalks: true });
  const x = side * JOINT.x;
  const outline = cheekOutline();
  const mirrored = (line: readonly Upright[]): Upright[] => line.map(([z, y]) => [z * end, y]);
  const windows = [hole([2.27, 1.2], [0.13, 0.17], 14)];
  for (const beside of [-1, 1]) {
    parts.add(
      'cast',
      plate(mirrored(outline), {
        x: x + beside * CHEEK.out,
        thick: CHEEK.thick,
        holes: windows.map(mirrored),
        bevel: 0.012,
      }),
      metal,
    );
    addStub(parts, x + beside * (CHEEK.out + CHEEK.thick / 2), beside, end);
  }
  // A flange before the beam, held by bolts that go through it.
  parts.add(
    'cast',
    softBox([0.62, 0.42, 0.04], [x, GAP.under + 0.13, end * (GAP.face - 0.018)], 0.012),
    metal,
  );
  for (const beside of [-0.255, 0.255])
    for (const high of [0.0, 0.26])
      bolt(
        parts,
        v3(x + beside, GAP.under + high, end * (GAP.face - 0.037)),
        v3(0, 0, -end),
        0.022,
      );
  addSaddle(parts, x, end, metal);
  if (!torn) addPin(parts, x, end);
}

/** A curved foot that lies on the pipe. */
function addSaddle(parts: PartBin, x: number, end: number, metal: Paint): void {
  const outer: Upright[] = [];
  const inner: Upright[] = [];
  for (let i = 0; i <= 7; i += 1) {
    const angle = Math.PI - lerp(0.42, 1.36, i / 7);
    for (const [line, radius] of [
      [outer, GAP.pipe.radius + 0.045],
      [inner, GAP.pipe.radius - 0.012],
    ] as const)
      line.push([
        end * (GAP.pipe.z + Math.cos(angle) * radius),
        GAP.pipe.y + Math.sin(angle) * radius,
      ]);
  }
  const strip = [...outer, ...inner.toReversed()];
  parts.add('cast', plate(strip, { x, thick: 0.54, bevel: 0.01 }), metal);
}

function addStub(parts: PartBin, x: number, beside: number, end: number): void {
  const at = (out: number): Vector3 => v3(x + beside * out, STUB.y, end * STUB.z);
  parts.add('cast', rod(at(-0.01), at(0.09), STUB.radius, 10), shade(SEA.magnesium, 1.05));
  parts.add(
    'cast',
    button(at(0.075), v3(beside, 0, 0), STUB.radius * 1.5, 0.03, 10),
    shade(SEA.magnesium, 0.95),
  );
}

/** A pin with a head on one side and a ring through its other end, in fat. */
export function addPin(parts: PartBin, x: number, end: number): void {
  const at = (out: number): Vector3 => v3(x + out, JOINT.y, end * PIN_Z);
  parts.add('steel', rod(at(-0.27), at(0.25), PIN_RADIUS, 12), oldSteel);
  parts.add('steel', button(at(0.187), v3(1, 0, 0), 0.082, 0.012, 12), GREASE);
  parts.add('steel', button(at(-0.187), v3(-1, 0, 0), 0.082, 0.012, 12), GREASE);
  parts.add('steel', button(at(0.215), v3(1, 0, 0), 0.068, 0.045, 6), oldSteel);
  // The key that keeps the pin from working its way out.
  const key = [-0.085, 0.085].map((high) => at(-0.232).add(v3(0, high, high * 0.25)));
  parts.add('steel', rod(key[0]!, key[1]!, 0.011, 6), oldSteel);
}

/** Dark steel, pale where salt lies, and bare where the sleeve slides over it. */
const armPaint: Paint = ({ z }, { y }) => {
  const slides = 1 - smoothstep(0.98, 1.0, Math.abs(z));
  const crusted = blend(SEA.steel, SEA.carbonate, 0.55 * smoothstep(0.35, 0.9, y));
  return blend(crusted, BARE, slides);
};

/** One arm, from the eye around its pin into the sleeve. `tip` is where it ends. */
export function addArm(parts: PartBin, side: number, end: number, tip = 0.05): void {
  const x = side * JOINT.x;
  const { y } = JOINT;
  const eye = turnedAlong(
    [
      [0.1, -0.1],
      [0.115, -0.086],
      [0.115, 0.086],
      [0.1, 0.1],
    ],
    [0, 0],
    16,
  );
  parts.add('steel', eye.rotateY(Math.PI / 2).translate(x, y, end * PIN_Z), oldSteel);
  const outline: [number, number][] = [
    [0.07, end * 1.74],
    [0.075, end * 1.66],
    [0.118, end * 1.64],
    [0.118, end * 1.56],
    [ARM, end * 1.535],
    [ARM, end * 1.0],
    [ARM, end * 0.98],
    [ARM, end * tip],
  ];
  parts.add('steel', turnedAlong(outline, [x, y], 18), armPaint);
  // Rope wound around the arm is all that softens a blow when the sleeve is driven home.
  parts.add('rope', turnedAlong(ropeRings(end * 1.08, end * 1.24, ARM), [x, y], 14), SEA.oldRope);
}

/** Outline of turns of rope that lie side by side around a bar. */
function ropeRings(from: number, to: number, radius: number): [number, number][] {
  const turns = 4;
  const outline: [number, number][] = [[radius - 0.004, from]];
  for (let i = 0; i < turns; i += 1) {
    const at = (share: number): number => lerp(from, to, (i + share) / turns);
    outline.push([radius + 0.03, at(0.25)], [radius + 0.03, at(0.75)], [radius + 0.012, at(1)]);
  }
  outline.push([radius - 0.004, to]);
  return outline;
}

/** Two halves of a sleeve with a flange on each side, and the bolts that press them together. */
export function addSleeve(parts: PartBin, side: number, isOpen = false): void {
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
    [collar - 0.012, -half],
    [collar, -half + 0.012],
    [collar, -half + 0.085],
    [collar - 0.012, -half + 0.097],
    [radius, -half + 0.11],
    [radius, half - 0.11],
    [collar - 0.012, half - 0.097],
    [collar, half - 0.085],
    [collar, half - 0.012],
    [collar - 0.012, half],
    [0.13, half],
  ];
  parts.add('steel', turnedAlong(outline, [x, y], 20), paint);
  for (const beside of [-1, 1]) {
    const middle = x + beside * (radius + 0.036);
    for (const up of [-1, 1])
      parts.add(
        'steel',
        softBox([0.092, 0.025, 1.12], [middle, y + up * 0.0165, 0], 0.0085),
        paint,
      );
    if (isOpen) continue;
    for (const z of [-0.47, 0, 0.47])
      for (const up of [-1, 1])
        bolt(parts, v3(middle + beside * 0.012, y + up * 0.029, z), v3(0, up, 0), 0.0165);
  }
  // Fat that the arms have pushed out of the sleeve.
  for (const end of [-1, 1])
    parts.add(
      'steel',
      turnedAlong(
        [
          [0.13, end * (half - 0.005)],
          [0.127, end * (half + 0.012)],
          [0.112, end * (half + 0.026)],
          [ARM - 0.002, end * (half + 0.034)],
        ],
        [x, y],
        14,
      ),
      GREASE,
    );
}

/** Half axes of what the winding goes around: the sleeve, its flanges, and the four ropes beside it. */
const WOUND = { wide: 0.264, high: 0.178 };

/** Turns of rope that press the four parts of the sling against the sleeve. */
export function addWinding(
  parts: PartBin,
  side: number,
  { from, turns, radius }: { from: number; turns: number; radius: number },
  color: Age['rope'],
): void {
  const steps = 18;
  const path = Array.from({ length: turns * steps + 1 }, (_, i) => {
    const angle = (i / steps) * Math.PI * 2;
    return v3(
      side * JOINT.x + Math.cos(angle) * (WOUND.wide + radius),
      JOINT.y + Math.sin(angle) * (WOUND.high + radius * 0.9),
      from + (i / steps) * radius * 1.95,
    );
  });
  parts.add('rope', tube(path, radius, 5), color);
}

/** How much of the way of the sleeve the ropes beside it follow. */
export const withSleeve = ({ z }: Vector3): number => 1 - smoothstep(0.45, 1.75, Math.abs(z));

export const SLING = 0.021;

/** Two loops of rope from bracket to bracket. `sag` is how far they hang while the steel holds. */
export function addSling(
  parts: PartBin,
  side: number,
  { sag, color, held = true }: { sag: number; color: Age['rope']; held?: boolean },
): void {
  for (const beside of [-1, 1]) {
    // Above from raft A to raft B, around the stub there, and back below.
    const line = [1, -1].flatMap((up) => [
      ...slingSide(side, beside, up, sag, held),
      ...aroundStub(side, beside, up),
    ]);
    line.push(line[0]!.clone());
    layRope(parts, smooth(line, 3), { radius: SLING, color });
  }
}

/** One of the two parts of a loop. With `up` 1 it is the upper one and leads to raft B. */
function slingSide(
  side: number,
  beside: number,
  up: number,
  sag: number,
  held: boolean,
): Vector3[] {
  const x = side * JOINT.x;
  const hang = (share: number, z: number): Vector3 =>
    v3(
      x + beside * (STUB.out - 0.02),
      STUB.y + up * (STUB.radius + SLING) * 0.8 - sag * share,
      z,
    );
  // The winding presses it against the sleeve.
  const pressed = (z: number): Vector3 => v3(x + beside * 0.185, JOINT.y + up * 0.056, z);
  const half = [hang(0.45, -1.5)];
  if (held) half.push(hang(1, -0.95).lerp(pressed(-0.95), 0.35), pressed(-0.42));
  else half.push(hang(0.85, -0.6));
  const other = half.map((p) => p.clone().setZ(-p.z)).toReversed();
  const line = [...half, ...other];
  return up > 0 ? line : line.toReversed();
}

function aroundStub(side: number, beside: number, up: number): Vector3[] {
  const around = STUB.radius + SLING;
  return Array.from({ length: 5 }, (_, i) => {
    const angle = Math.PI / 2 - (i / 4) * Math.PI;
    return v3(
      side * JOINT.x + beside * STUB.out,
      STUB.y + up * Math.sin(angle) * around,
      up * (STUB.z + Math.cos(angle) * around),
    );
  });
}

/** A sleeve that has cracked: rope around all of it, turn beside turn, and wedges below. */
export function addFullWinding(parts: PartBin, side: number, color: Age['rope']): void {
  addWinding(parts, side, { from: -0.5, turns: 14, radius: 0.018 }, color);
  for (const [k, beside] of [-1, 1].entries())
    parts.add(
      'wood',
      softBox([0.07, 0.026, 0.3], [side * JOINT.x + beside * 0.1, JOINT.y + 0.16, k * 0.3 - 0.2], 0.009),
      shade(SEA.bamboo, 0.9),
    );
}

/** A pot of fat with its brush, on the beam above a joint. Whoever passes gives the sleeve some. */
export function addPot(parts: PartBin, side: number): void {
  const foot = v3(side * (JOINT.x - 0.34), GAP.beam - 0.002, -GAP.face - 0.12);
  const at = (y: number): Vector3 => foot.clone().add(v3(0, y, 0));
  parts.add('wood', rod(at(0), at(0.15), 0.062, 12), (_p, { y }) =>
    y > 0.5 ? GREASE : shade(SEA.bamboo, 0.95),
  );
  parts.add('rope', button(at(0.045), v3(0, 1, 0), 0.067, 0.016, 12), SEA.oldRope);
  const [low, high] = [at(0.12), at(0.29).add(v3(side * 0.07, 0, 0.05))];
  parts.add('wood', rod(low, high, 0.011, 6), PALETTE.accent);
}

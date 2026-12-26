/**
 * The way over the water: two cast beams with a belly, and boards between them. At raft A, a pin holds
 * each beam between two lugs. At raft B, each beam stands on a wheel, which rolls on a worn plate as
 * the rafts lean and the gap opens and closes.
 */
import { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { bolt, lashing, oldSteel, SEA, seaworn, tube } from '../../kit/sea';
import { button, lerp, type PartBin, rod, smoothstep, softBox } from '../../kit/shapes';
import { arc, board, hole, plate, turnedAlong, type Upright, v3 } from './forms';
import { type Age, FLOOR, GAP, LANE } from './layout';
import type { Rig } from './rig';

/** The cast beams: how far they stand from the middle, how thick they are, and their upper edge. */
export const BEAM = { x: 0.74, thick: 0.08, top: 2.405, bottom: GAP.beam + 0.018, belly: 0.3 };
/** The pins of the hinge and the axles of the wheels, from the middle of the gap. */
export const PIN = { y: 2.362, z: 2.2, radius: 0.017 };
export const WHEEL = { radius: 0.052, wide: 0.044, plate: 0.01 };
const BOARDS = { count: 13, pitch: 0.363, thick: 0.03, half: 0.692 };

const boardZ = (i: number): number => (i - (BOARDS.count - 1) / 2) * BOARDS.pitch;

/** Lower edge of a beam. It must clear the raft, and is deepest where people weigh most. */
function lowerEdge(z: number): number {
  const share = Math.min(1, Math.abs(z) / 1.88);
  return BEAM.bottom - BEAM.belly * (1 - share ** 2.5);
}

/** Outline of a beam. It ends in an eye at raft A, and in a fork at raft B. */
function beamOutline(fork: number): Upright[] {
  const lower = Array.from({ length: 23 }, (_, i): Upright => {
    const z = lerp(-1.9, 1.9, i / 22);
    return [z, lowerEdge(z)];
  });
  const middle = (BEAM.top + BEAM.bottom) / 2;
  const half = (BEAM.top - BEAM.bottom) / 2;
  const eye = arc([-PIN.z - 0.03, middle], half, Math.PI / 2, Math.PI * 1.5, 6);
  return [...eye, ...lower, [fork, BEAM.bottom], [fork, BEAM.top], [-1.5, BEAM.top + 0.006]];
}

/** Holes that save metal where the beam does not need it. */
const WINDOWS = [-1.22, -0.62, 0, 0.62, 1.22].map((z) => {
  const low = lowerEdge(z) + 0.055;
  const high = FLOOR - 0.075;
  return hole([z, (low + high) / 2], [0.19, (high - low) / 2], 14);
});

function addBeams(parts: PartBin): void {
  const metal = seaworn(SEA.magnesium, LANE, {
    // Boots scrape along the inner side.
    rubbed: ({ x, y }) => (Math.abs(x) < BEAM.x && y > FLOOR - 0.02 ? 0.7 : 0),
  });
  for (const side of [-1, 1]) {
    const x = side * BEAM.x;
    parts.add(
      'cast',
      plate(beamOutline(1.98), { x, thick: BEAM.thick, holes: WINDOWS, bevel: 0.012 }),
      metal,
    );
    // The fork that holds the wheel. Its outer arm is slim, so that the wheel can be seen and greased.
    for (const [beside, high] of [
      [-side * 0.032, 0.036],
      [side * 0.032, 0.021],
    ] as const) {
      const arm: Upright[] = [
        [1.95, PIN.y - high],
        ...arc([PIN.z + 0.005, PIN.y], high, -Math.PI / 2, Math.PI / 2, 6),
        [1.95, PIN.y + high],
      ];
      parts.add('cast', plate(arm, { x: x + beside, thick: 0.016, bevel: 0.004 }), metal);
    }
    const axle = (out: number): Vector3 => v3(x + out, PIN.y, PIN.z);
    parts.add('steel', rod(axle(-0.046), axle(0.046), 0.011, 6), oldSteel);
    // Cast ties between the beams, under the boards.
    if (side > 0)
      for (const z of [-1.55, -0.8, 0, 0.8, 1.55]) {
        const inside = BEAM.x - BEAM.thick / 2 + 0.01;
        parts.add('cast', rod(v3(-inside, 2.235, z), v3(inside, 2.235, z), 0.022, 7), metal);
      }
  }
}

/** A mended place: split bamboo, round side up, in the room of one board. */
function addBamboo(parts: PartBin, z: number, random: () => number): void {
  const count = 4;
  const pitch = (BOARDS.pitch - 0.02) / count;
  for (let k = 0; k < count; k += 1) {
    const at = z + (k - (count - 1) / 2) * pitch;
    const radius = pitch * 0.5;
    const half = BOARDS.half - 0.012 * random();
    const tone = shade(SEA.bamboo, lerp(0.86, 1.1, random()));
    const pole = tube([v3(-half, 0, at), v3(half, 0, at)], radius, 8);
    // Split poles are as high as the boards beside them.
    pole.translate(0, FLOOR - radius + 0.004, 0);
    parts.add('wood', pole, tone);
  }
}

/** Two short ties at each end hold a board to the poles below it. */
function addTies(parts: PartBin, z: number, age: Age): void {
  for (const x of [-0.585, 0.585])
    for (const beside of [-0.1, 0.1]) {
      const at = z + beside;
      const high = FLOOR + 0.003;
      const tie = [
        v3(x - 0.036, FLOOR - 0.012, at),
        v3(x - 0.028, high, at),
        v3(x + 0.028, high, at + 0.012),
        v3(x + 0.036, FLOOR - 0.012, at + 0.012),
      ];
      parts.add('rope', tube(tie, 0.007, 4), shade(age.rope, 0.9));
    }
}

function addFloor(parts: PartBin, age: Age, lost: readonly number[], random: () => number): void {
  const poles = blend(SEA.bamboo, SEA.oldBamboo, 0.4);
  // Two poles under the boards take them to the ties. They end before the beams of the rafts.
  for (const x of [-0.585, 0.585])
    parts.add(
      'wood',
      tube([v3(x, 2.281, -1.93), v3(x, 2.281, 1.93)], 0.024, 7),
      shade(poles, 0.8),
    );
  for (let i = 0; i < BOARDS.count; i += 1) {
    const z = boardZ(i);
    const light = lerp(0.84, 1.12, random());
    const turn = lerp(-0.012, 0.012, random());
    if (lost.includes(i)) continue;
    addTies(parts, z, age);
    if (age.bamboo.includes(i)) {
      addBamboo(parts, z, random);
      continue;
    }
    // The lugs of the hinge stand beside the first board.
    const half = BOARDS.half - (i === 0 ? 0.06 : 0.01 * random());
    const base = shade(age.board, light);
    const top = v3(0, FLOOR, z);
    const shape = { half, wide: BOARDS.pitch - 0.022, thick: BOARDS.thick, turn };
    parts.add('wood', board({ top, ...shape, hollow: 0.007 }), ({ x }, { y }) => {
      // Feet keep the middle bare and bright. Salt lies where nobody steps.
      const walked = 1 - smoothstep(0.24, 0.5, Math.abs(x));
      const lies = y > 0.5 ? 1 : 0;
      const dry = blend(base, SEA.salt, 0.3 * lies * (1 - walked));
      return shade(blend(dry, PALETTE.ballast, 0.34 * lies * walked), 1 - 0.3 * (1 - lies));
    });
  }
  if (age.covered === undefined) return;
  // Somebody laid a spare board over a cracked one, a little askew, and tied it down.
  const top = v3(0.03, FLOOR + 0.03, boardZ(age.covered) + 0.03);
  const spare = { half: 0.61, wide: 0.27, thick: 0.03, turn: 0.07 };
  parts.add('wood', board({ top, ...spare }), shade(SEA.bamboo, 0.92));
  for (const x of [-0.4, 0.4]) {
    const over = [
      [-0.15, -0.03],
      [-0.137, 0.006],
      [0.137, 0.006],
      [0.15, -0.03],
    ].map(([z = 0, y = 0]) => v3(top.x + x, top.y + y, top.z + z - x * 0.07));
    parts.add('rope', tube(over, 0.009, 5), age.rope);
  }
}

/** Poles along a cracked beam, bound to it so that it carries on. */
function addSplint(parts: PartBin, side: number, age: Age): void {
  const x = side * (BEAM.x + BEAM.thick / 2 + 0.024);
  const [from, to] = [-1.15, 0.35];
  for (const y of [2.145, 2.21])
    parts.add('wood', tube([v3(x, y, from), v3(x, y, to)], 0.025, 7), shade(SEA.bamboo, 0.95));
  for (const z of [from + 0.12, -0.32, to - 0.12]) {
    const [inside, outside] = [side * (BEAM.x - 0.05), x + side * 0.034];
    for (const k of [-1, 0, 1]) {
      const at = z + k * 0.02;
      const low = Math.min(lowerEdge(at) - 0.01, 2.11);
      const loop = [
        v3(inside, low, at),
        v3(outside, low, at),
        v3(outside, 2.245, at),
        v3(inside, 2.29, at + 0.012),
        v3(inside, low, at + 0.02),
      ];
      parts.add('rope', tube(loop, 0.0105, 5), age.rope);
    }
  }
}

/** Lugs on the beam of raft A, with the pins on which the bridge turns. */
export function addHinge(parts: PartBin, side: number, isBroken = false): void {
  const metal = seaworn(SEA.magnesium, LANE);
  const z = -PIN.z;
  const top = GAP.beam;
  const foot = softBox([0.24, 0.016, 0.33], [side * 0.745, top + 0.006, z], 0.007);
  parts.add('cast', foot, metal);
  for (const [out, thick] of [
    [-0.066, 0.03],
    [0.066, 0.03],
  ] as const) {
    const x = side * (BEAM.x + out);
    const torn = isBroken && out > 0;
    const high = PIN.y - top;
    const lug: Upright[] = torn
      ? [
          [z - 0.085, top + 0.008],
          [z + 0.085, top + 0.008],
          [z + 0.05, top + 0.05],
          [z + 0.01, top + 0.034],
          [z - 0.03, top + 0.062],
        ]
      : [
          [z - 0.085, top + 0.008],
          [z + 0.085, top + 0.008],
          ...arc([z, top + high], 0.05, 0.2, Math.PI - 0.2, 7),
        ];
    parts.add('cast', plate(lug, { x, thick, bevel: 0.006 }), torn ? BROKEN : metal);
  }
  for (const beside of [-0.125, 0.125])
    bolt(parts, v3(side * 0.745, top + 0.012, z + beside), v3(0, 1, 0), 0.015);
  if (isBroken) return;
  const at = (out: number): Vector3 => v3(side * (BEAM.x + out), PIN.y, z);
  parts.add('steel', rod(at(-0.09), at(0.1), PIN.radius, 8), oldSteel);
  parts.add('steel', button(at(0.08), v3(side, 0, 0), 0.03, 0.018, 8), oldSteel);
  parts.add('steel', button(at(-0.079), v3(-side, 0, 0), 0.026, 0.012, 8), oldSteel);
}

/** Fresh metal where a casting broke. */
export const BROKEN = shade(blend(SEA.magnesium, PALETTE.linen, 0.35), 1.12);

/** The plate at raft B on which a wheel rolls, bright in its track, with a lip at each end. */
export function addTrack(parts: PartBin, side: number): void {
  const x = side * BEAM.x;
  const [near, far] = [GAP.face + 0.03, GAP.inner - 0.025];
  const middle = (near + far) / 2;
  const track = board({
    top: v3(x, GAP.beam + WHEEL.plate, middle),
    half: 0.095,
    wide: far - near,
    thick: 0.013,
  });
  parts.add('cast', track, ({ x: at }, { y }) =>
    y > 0.5 && Math.abs(at - x) < 0.05 ? shade(SEA.magnesium, 1.28) : shade(SEA.magnesium, 0.72),
  );
  for (const z of [near + 0.012, far - 0.012])
    parts.add(
      'cast',
      softBox([0.17, 0.026, 0.024], [x, GAP.beam + 0.018, z], 0.009),
      shade(SEA.magnesium, 0.86),
    );
  for (const beside of [-0.073, 0.073])
    for (const z of [near + 0.06, far - 0.06])
      bolt(parts, v3(x + beside, GAP.beam + WHEEL.plate, z), v3(0, 1, 0), 0.009);
}

/** A step of boards on the deck, as high as the beam, so that nobody stumbles over it. */
export function addStep(parts: PartBin, end: number, age: Age, random: () => number): void {
  const [near, far] = [GAP.inner + 0.012, GAP.inner + 0.36];
  for (const x of [-0.5, 0.5])
    parts.add(
      'cast',
      softBox([0.07, 0.078, far - near - 0.03], [x, GAP.deck + 0.036, end * ((near + far) / 2)], 0.01),
      shade(SEA.magnesium, 0.7),
    );
  for (const k of [0, 1]) {
    const wide = (far - near) / 2;
    const base = shade(age.board, lerp(0.85, 1.05, random()));
    const top = v3(0, GAP.beam + 0.003, end * (near + (k + 0.5) * wide));
    const shape = { half: 0.68 - 0.02 * random(), wide: wide - 0.012, thick: 0.034, hollow: 0.01 };
    parts.add('wood', board({ top, ...shape }), ({ x }, { y }) =>
      y > 0.5 && Math.abs(x) < 0.4 ? blend(base, PALETTE.ballast, 0.38) : base,
    );
  }
}

/** Wheel that carries one side of the bridge. Two bolt heads on each face show how it turns. */
export function addWheel(parts: PartBin, side: number, isWooden: boolean): void {
  const x = side * BEAM.x;
  const { radius, wide } = WHEEL;
  const wheel = turnedAlong(
    [
      [radius - 0.006, -wide / 2],
      [radius, -wide / 2 + 0.006],
      [radius, wide / 2 - 0.006],
      [radius - 0.006, wide / 2],
    ],
    [0, 0],
    16,
  );
  wheel.rotateY(Math.PI / 2).translate(x, PIN.y, PIN.z);
  parts.add(isWooden ? 'wood' : 'cast', wheel, (_p, normal) =>
    isWooden
      ? shade(SEA.bamboo, Math.abs(normal.x) > 0.5 ? 0.75 : 1)
      : shade(SEA.magnesium, Math.abs(normal.x) > 0.5 ? 0.62 : 1.15),
  );
}

/** The whole bridge as one stiff part, level. Its wheels are parts of their own. */
export function addBridge(
  rig: Rig,
  parts: PartBin,
  age: Age,
  lost: readonly number[],
  random: () => number,
): ReturnType<Rig['part']>[] {
  addBeams(parts);
  addFloor(parts, age, lost, random);
  if (age.splinted) addSplint(parts, age.splinted, age);
  return [-1, 1].map((side) => {
    const wheel = rig.part(v3(side * BEAM.x, PIN.y, PIN.z));
    addWheel(wheel.parts, side, age.woodenWheel === side);
    return wheel;
  });
}

/** Binds something round and upright, such as a post. */
export const boundTo = (
  parts: PartBin,
  center: Vector3,
  radius: number,
  look: Parameters<typeof lashing>[2],
  turns = 3,
): void => lashing(parts, { center, axis: v3(0, 1, 0), radius, turns }, look);

/** A ladder from the gate down into the water, with two hoops to hold on to. */
import { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  bolt,
  castBeam,
  fringe,
  hanging,
  helix,
  lashing,
  layRope,
  RAFT,
  SEA,
  type SeaPlace,
  seaworn,
  smooth,
  tube,
} from '../../kit/sea';
import { lerp, loftLoops, orientOutward, type PartBin, softBox } from '../../kit/shapes';

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** Half the way between the two stiles, and how far in front of the beam they stand, in meters. */
const HALF = 0.25;
const OUT = 0.13;
const FOOT = -2.95;
/** Where the hoops go into the stiles. */
const SOCKET = -0.02;
const HOOP = 0.024;
const RUNG = { radius: 0.021, step: 0.29, first: -0.12 };

/** One hoop: up from the stile, over, and down to the deck behind the beam. */
function addHoop(parts: PartBin, x: number, place: SeaPlace): void {
  const line = smooth(
    [
      v3(x, SOCKET - 0.1, OUT),
      v3(x, 0.45, OUT),
      v3(x, 0.8, OUT - 0.02),
      v3(x, 0.99, OUT - 0.14),
      v3(x, 1.03, OUT - 0.33),
      v3(x, 0.98, -0.42),
      v3(x, 0.82, -0.58),
      v3(x, 0.5, -0.63),
      v3(x, 0.02, -0.64),
    ],
    5,
  );
  const bright = blend(SEA.magnesium, SEA.salt, 0.1);
  parts.add('cast', tube(line, HOOP, 9), bright);
  parts.add(
    'cast',
    softBox([0.13, 0.018, 0.13], [x, 0.008, -0.64], 0.009),
    seaworn(SEA.magnesium, place),
  );
  for (const [dx, dz] of [
    [-1, -1],
    [1, 1],
  ] as const)
    bolt(parts, v3(x + dx * 0.043, 0.017, -0.64 + dz * 0.043), v3(0, 1, 0), 0.01);
  // Bare metal is cold and slips, so the upper part is wound with cord.
  const grip = line.slice(8, 31);
  const cord = blend(SEA.rope, PALETTE.webbing, 0.35);
  parts.add(
    'rope',
    tube(grip, (t) => HOOP + 0.0065 * Math.min(1, t * 12, (1 - t) * 12), 9),
    cord,
  );
  for (const i of [1, 11, 21])
    lashing(
      parts,
      {
        center: grip[i]!,
        axis: grip[i + 1]!.clone().sub(grip[i - 1]!),
        radius: HOOP + 0.006,
        turns: 3,
      },
      { radius: 0.005, color: SEA.rope },
    );
}

/** A stile, its socket, the arm that holds it to the beam, and the one that leans on the pipe. */
function addStile(parts: PartBin, x: number, place: SeaPlace): void {
  const metal = seaworn(SEA.magnesium, place, { chalks: true });
  const forward = v3(0, 0, 1);
  const beam = { width: 0.034, height: 0.075, soften: 0.009, up: forward };
  parts.add('cast', castBeam(v3(x, SOCKET, OUT), v3(x, FOOT, OUT), { ...beam, rows: 16 }), metal);
  parts.add(
    'cast',
    castBeam(v3(x, SOCKET + 0.07, OUT), v3(x, SOCKET - 0.1, OUT), {
      ...beam,
      width: 0.066,
      height: 0.088,
      soften: 0.014,
    }),
    metal,
  );
  bolt(parts, v3(x + Math.sign(x) * 0.033, SOCKET - 0.02, OUT), v3(Math.sign(x), 0, 0), 0.011);
  const arm = { width: 0.05, height: 0.1, soften: 0.012, rows: 1 };
  parts.add('cast', castBeam(v3(x, -0.2, OUT - 0.03), v3(x, -0.2, 0.01), arm), metal);
  parts.add('cast', softBox([0.1, 0.26, 0.022], [x, -0.2, 0.009], 0.01), metal);
  for (const y of [-0.105, -0.295]) bolt(parts, v3(x, y, 0.019), forward, 0.013);
}

/** Thin bamboo, with its nodes. It goes through both stiles, so a broken one is knocked out. */
function addRung(parts: PartBin, y: number, tone: ReturnType<typeof shade>, place: SeaPlace): void {
  const reach = HALF + 0.055;
  const line = Array.from({ length: 13 }, (_, i) => v3(lerp(-reach, reach, i / 12), y, OUT));
  const isNode = (t: number): boolean => Math.abs(t - 0.33) < 0.02 || Math.abs(t - 0.67) < 0.02;
  parts.add(
    'wood',
    tube(line, (t) => RUNG.radius * (isNode(t) ? 1.16 : 1), 8),
    seaworn(tone, place, { rubbed: ({ x }) => (Math.abs(x) < 0.17 ? 0.9 : 0) }),
  );
}

function addRungs(parts: PartBin, place: SeaPlace, random: () => number): void {
  const count = Math.floor((RUNG.first - FOOT) / RUNG.step);
  for (let i = 0; i <= count; i += 1) {
    const y = RUNG.first - i * RUNG.step;
    addRung(parts, y, shade(SEA.oldBamboo, lerp(0.8, 1, random())), place);
    if (i === 4) spliced(parts, y);
  }
  // Soft weed holds on where no foot goes: at the ends of the rungs that are always wet.
  const y = RUNG.first - 7 * RUNG.step;
  for (const side of [-1, 1])
    fringe(
      parts,
      {
        roots: Array.from({ length: 8 }, (_, i) =>
          v3(side * lerp(0.1, HALF + 0.05, i / 7), y - 0.012, OUT + (i % 2 ? 0.018 : -0.016)),
        ),
        middle: v3(side * HALF, y, OUT - 0.1),
        length: 0.46,
        width: 0.034,
        color: shade(SEA.weed, 1.15),
        drift: v3(0.07, 0, 0.05),
      },
      random,
    );
}

/** A rung that split and still holds, because somebody wound it with cord from end to end. */
function spliced(parts: PartBin, y: number): void {
  const start = v3(-0.12, y, OUT);
  const cord = 0.0065;
  const line = helix({
    start,
    axis: v3(1, 0, 0),
    radius: RUNG.radius + cord * 0.8,
    turns: 11,
    pitch: cord * 2.1,
    steps: 9,
  });
  parts.add('rope', tube(line, cord, 4), blend(SEA.rope, SEA.oldRope, 0.4));
}

/** Rags wound around the bar as thick as an arm, until it no longer rang against the pipe at night. */
const PAD = { radius: 0.11, turns: 4, squeezed: 0.72 };

/** A bar across, padded with rags, that rests against the pipe and takes the blows of the sea. */
function addBumper(parts: PartBin, place: SeaPlace, random: () => number): void {
  const { pipe } = RAFT;
  const z = pipe.z + pipe.radius + PAD.radius * PAD.squeezed;
  const metal = seaworn(SEA.magnesium, place, { chalks: true });
  for (const x of [-HALF, HALF])
    parts.add(
      'cast',
      castBeam(v3(x, pipe.y, OUT), v3(x, pipe.y, z), { width: 0.044, height: 0.07, soften: 0.01 }),
      metal,
    );
  parts.add(
    'cast',
    tube([v3(-HALF - 0.07, pipe.y, z), v3(HALF + 0.07, pipe.y, z)], 0.03, 8),
    metal,
  );
  // Each rag bulges, and where the next one begins, twine cuts into both.
  const sides = 10;
  const reach = HALF - 0.035;
  const rows = Array.from({ length: PAD.turns * 3 + 1 }, (_, i) => {
    const thick = PAD.radius * (i % 3 === 0 ? 0.74 : lerp(0.9, 1.08, random()));
    const x = lerp(-reach, reach, i / (PAD.turns * 3));
    return Array.from({ length: sides }, (_unused, k) => {
      const angle = (k / sides) * Math.PI * 2;
      const back = Math.max(Math.sin(angle) * thick, -PAD.radius * PAD.squeezed);
      return v3(x + 0.022 * Math.cos(angle), pipe.y + Math.cos(angle) * thick, z + back);
    });
  });
  const tones = [0.95, 0.72, 0.84].map((tone) =>
    shade(blend(PALETTE.canvas, SEA.oldRope, 0.5), tone),
  );
  const worn = tones.map((tone) => seaworn(tone, place));
  parts.add(
    'cloth',
    orientOutward(loftLoops(rows, { capStart: true, capEnd: true })),
    (position, normal, index) => {
      const share = (position.x + reach) / (2 * reach);
      const turn = Math.max(0, Math.min(PAD.turns - 1, Math.floor(share * PAD.turns)));
      const paint = worn[(turn * 2) % 3]!;
      return typeof paint === 'function' ? paint(position, normal, index) : paint;
    },
  );
  for (let i = 1; i < PAD.turns; i += 1) {
    const center = v3(lerp(-reach, reach, i / PAD.turns), pipe.y, z);
    lashing(
      parts,
      { center, axis: v3(1, 0, 0), radius: PAD.radius * 0.72, turns: 2 },
      { radius: 0.008, color: shade(SEA.oldRope, 0.7) },
    );
  }
}

/** The rope across the gate. A toggle lets one hand open it, and it keeps children from the ladder. */
function addGateRope(parts: PartBin, place: SeaPlace): void {
  const { gate, rail } = RAFT;
  const y = 0.86;
  const ringAt = (x: number, radius: number): Vector3[] =>
    helix({ start: v3(x, y - 0.012, rail.z), axis: v3(0, 1, 0), radius, turns: 2, pitch: 0.022 });
  const line = 0.011;
  for (const side of [-1, 1])
    parts.add('rope', tube(ringAt(side * gate.half, gate.radius + line), line, 6), SEA.oldRope);
  const [from, to] = [
    v3(-gate.half + gate.radius + line, y, rail.z),
    v3(gate.half - gate.radius - 0.05, y, rail.z),
  ];
  const across = hanging(from, to, 0.11, 14);
  layRope(parts, across, { radius: line, color: SEA.rope });
  // The toggle sits in the eye at the end.
  parts.add(
    'wood',
    tube(
      [v3(to.x, y - 0.062, to.z), v3(to.x, y + 0.062, to.z)],
      (t) => 0.013 + 0.004 * Math.sin(Math.PI * t),
      8,
    ),
    seaworn(SEA.bamboo, place),
  );
  parts.add('rope', tube([to, v3(gate.half - gate.radius, y, rail.z)], line * 1.3, 6), SEA.oldRope);
  // A rag in the middle, so that nobody walks into the rope.
  const [a, b] = [across[7]!, across[8]!];
  const rag = blend(PALETTE.clay, PALETTE.canvas, 0.15);
  parts.add('cloth', tube([a.clone().lerp(b, 0.1), a.clone().lerp(b, 0.75)], line * 1.9, 7), rag);
  for (const [dx, long, lean] of [
    [0.012, 0.2, 0.05],
    [0.045, 0.14, -0.035],
  ] as const)
    addTail(parts, a.clone().add(v3(dx, -0.008, 0)), long, lean, rag);
}

/** One end of a rag. It has two sides, so that both face outward. */
function addTail(
  parts: PartBin,
  from: Vector3,
  long: number,
  lean: number,
  color: ReturnType<typeof shade>,
): void {
  parts.add(
    'cloth',
    castBeam(from, from.clone().add(v3(lean, -long, lean * 0.6)), {
      width: 0.045,
      height: 0.006,
      soften: 0.002,
      taper: 0.7,
      up: v3(0, 0, 1),
    }),
    color,
  );
}

export function addLadder(parts: PartBin, place: SeaPlace, random: () => number): void {
  for (const x of [-HALF, HALF]) {
    addHoop(parts, x, place);
    addStile(parts, x, place);
  }
  addRungs(parts, place, random);
  addBumper(parts, place, random);
  addGateRope(parts, place);
}

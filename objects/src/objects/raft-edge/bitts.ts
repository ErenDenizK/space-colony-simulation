/**
 * Two bollards on one plate, and the line that somebody made fast there. A pot of bamboo hangs from it in
 * the sea, against the pipe, and keeps alive what the raft will eat this week.
 */
import { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  bollard,
  bolt,
  castBeam,
  chafeGuard,
  heap,
  layRope,
  RAFT,
  fringe,
  helix,
  resampled,
  SEA,
  type SeaPlace,
  seaworn,
  smooth,
  tube,
  wetUpTo,
} from '../../kit/sea';
import { loftLoops, type PartBin, smoothstep, softBox } from '../../kit/shapes';

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

const LINE = 0.018;
/** The posts: how far they stand from the middle, where, and how thick they are, in meters. */
const POST = { x: 0.24, z: -0.8, radius: 0.072, height: 0.4 };
const PLATE = 0.035;
/** Half turns around the posts, one after the other. */
const HALF_TURNS = 5;
/** Where the line leaves the raft. */
const CHOCK = v3(-0.42, RAFT.beam.top, -0.11);
/** The pot: its middle leans on the pipe, and its lid stays above the water so that nothing drowns in weed. */
const POT = { x: -0.5, top: -1.74, bottom: -2.62, radius: 0.33, knot: -1.28, staves: 18 };
const POT_Z = RAFT.pipe.z + RAFT.pipe.radius + POT.radius + 0.018;

/** The line on the posts: a figure of eight that climbs, each crossing on top of the last. */
function madeFast(): Vector3[] {
  const around = POST.radius + LINE * 0.98;
  const line: Vector3[] = [];
  for (let k = 0; k < HALF_TURNS; k += 1) {
    const side = k % 2 === 0 ? 1 : -1;
    const y = PLATE + 0.075 + Math.floor(k / 2) * LINE * 2.5;
    for (let i = 0; i <= 10; i += 1) {
      // From the crossing, around the far side of the post, and back to the crossing.
      const angle = -2.1 + (i / 10) * 4.2;
      line.push(
        v3(
          side * (POST.x + Math.cos(angle) * around),
          y + (i / 10) * LINE * 0.6,
          POST.z + Math.sin(angle) * around,
        ),
      );
    }
    const crossing = PLATE + 0.062 + (k + 1) * LINE * 1.72;
    if (k + 1 < HALF_TURNS) line.push(v3(0, crossing, POST.z));
  }
  return line;
}

function addPosts(parts: PartBin, place: SeaPlace): void {
  const metal = seaworn(SEA.magnesium, place, {
    // Where rope runs, the metal is bare.
    rubbed: ({ y }) => smoothstep(0.03, 0.08, y) * (1 - smoothstep(0.26, 0.31, y)),
  });
  const plain = seaworn(SEA.magnesium, place);
  parts.add('cast', softBox([0.92, PLATE, 0.32], [0, PLATE / 2 - 0.002, POST.z], 0.014), plain);
  for (const side of [-1, 1]) {
    bollard(
      parts,
      {
        foot: v3(side * POST.x, PLATE - 0.004, POST.z),
        height: POST.height,
        radius: POST.radius,
        lean: v3(side * 0.03, 0, 0),
      },
      metal,
    );
    for (const z of [-0.105, 0.105])
      bolt(parts, v3(side * 0.405, PLATE - 0.002, POST.z + z), v3(0, 1, 0), 0.017);
  }
}

/** Two horns that lean together over the line, so that it cannot jump out when the raft heaves. */
function addChock(parts: PartBin, place: SeaPlace): void {
  const metal = seaworn(SEA.magnesium, place, { rubbed: ({ y }) => (y < 0.2 ? 0.6 : 0) });
  const { x, y, z } = CHOCK;
  parts.add('cast', softBox([0.36, 0.03, 0.13], [x, y + 0.012, z], 0.013), metal);
  for (const side of [-1, 1]) {
    const horn = { width: 0.075, height: 0.05, soften: 0.016, taper: 0.8, up: v3(1, 0, 0) };
    const [low, high] = [v3(x + side * 0.095, y + 0.02, z), v3(x + side * 0.085, y + 0.105, z)];
    parts.add('cast', castBeam(low, high, horn), metal);
    parts.add(
      'cast',
      castBeam(v3(high.x + side * 0.016, high.y, z), v3(x + side * 0.018, y + 0.125, z), {
        width: 0.068,
        height: 0.036,
        soften: 0.014,
        taper: 0.75,
      }),
      metal,
    );
    bolt(parts, v3(x + side * 0.15, y + 0.026, z), v3(0, 1, 0), 0.014);
  }
}

const around = (radius: number, y: number, sides: number, turn = 0): Vector3[] =>
  Array.from({ length: sides }, (_, i) => {
    const angle = turn + (i / sides) * Math.PI * 2;
    return v3(POT.x + Math.cos(angle) * radius, y, POT_Z + Math.sin(angle) * radius);
  });

/** Staves of split bamboo inside of three hoops. Water goes through, and what is kept does not. */
function addPot(parts: PartBin, place: SeaPlace, random: () => number): void {
  const { top, bottom, radius, staves } = POT;
  const cane = seaworn(SEA.oldBamboo, place);
  const metal = seaworn(SEA.magnesium, place, { chalks: true });
  const [high, low] = [around(radius, top, staves), around(radius * 0.86, bottom, staves)];
  const water = wetUpTo(place);
  high.forEach((from, i) => {
    // Bands of tone need a cut where the water stands.
    const cut = from.clone().lerp(low[i]!, (top - water + 0.08) / (top - bottom));
    parts.add('wood', tube([from, cut, low[i]!], 0.019, 5), cane);
  });
  for (const share of [0.03, 0.42, 0.97]) {
    const y = top + (bottom - top) * share;
    const wide = radius * (1 - 0.14 * share) + 0.008;
    const start = v3(POT.x, y, POT_Z);
    const hoop = helix({ start, axis: v3(0, 1, 0), radius: wide, turns: 1, pitch: 0, steps: 18 });
    parts.add('cast', tube(hoop, share < 0.1 ? 0.017 : 0.012, 6), metal);
  }
  // The lid is a round of pressed board, with a hole for a hand.
  const board = shade(SEA.oldBamboo, 0.7);
  parts.add(
    'wood',
    loftLoops(
      [
        around(radius * 0.93, top - 0.006, 15),
        around(radius * 0.95, top + 0.02, 15),
        around(0.085, top + 0.03, 15),
        around(0.08, top - 0.006, 15),
        around(radius * 0.93, top - 0.006, 15),
      ],
      { orient: true },
    ),
    seaworn(board, place),
  );
  // A dark crowd of shells, up to a hand below the lid.
  parts.add(
    'wood',
    loftLoops(
      [
        [0.75, bottom + 0.03],
        [0.8, top - 0.3],
        [0.68, top - 0.19],
        [0.3, top - 0.14],
      ].map(([wide, y], i) =>
        around(radius * wide!, y!, 11, i * 0.3).map((p, k) => p.add(v3(0, k % 2 ? 0.03 : 0, 0))),
      ),
      { capStart: true, capEnd: true },
    ),
    (_p, _n, index) => shade(blend(PALETTE.ink, SEA.weed, 0.5), index % 3 === 0 ? 0.75 : 0.4),
  );
  // Weed grows through the staves. It has light there, and nobody scrapes a pot.
  fringe(
    parts,
    {
      roots: [...around(radius, water - 0.05, 7, 0.5), ...around(radius * 0.95, water - 0.2, 6)],
      middle: v3(POT.x, 0, POT_Z),
      length: 0.42,
      width: 0.034,
      color: shade(SEA.weed, 1.2),
      drift: v3(0.08, 0, 0.03),
    },
    random,
  );
}

/** Three legs of rope from the hoop up to the knot, so that the pot hangs level. */
function addBridle(parts: PartBin, knot: Vector3): void {
  for (const foot of around(POT.radius, POT.top, 3, 0.52)) {
    const down = foot.clone().sub(knot).normalize();
    parts.add(
      'rope',
      tube([knot, foot.clone().addScaledVector(down, 0.01)], 0.0105, 6),
      SEA.oldRope,
    );
    const turns = helix({
      start: foot.clone().addScaledVector(down, -0.07),
      axis: down,
      radius: 0.0125,
      turns: 3,
      pitch: 0.018,
      steps: 7,
    });
    parts.add('rope', tube(turns, 0.0065, 4), SEA.rope);
  }
  parts.add(
    'rope',
    tube(
      [v3(0, 0.05, 0), v3(0, 0.02, 0), v3(0, -0.02, 0), v3(0, -0.045, 0)].map((p) => p.add(knot)),
      (t) => (t > 0.1 && t < 0.9 ? 0.037 : 0.022),
      8,
    ),
    shade(SEA.rope, 0.9),
  );
}

export function addBitts(parts: PartBin, place: SeaPlace, random: () => number): void {
  addPosts(parts, place);
  addChock(parts, place);

  const turns = madeFast();
  const inChock = CHOCK.clone().add(v3(0, 0.03 + LINE, 0));
  const overEdge = [
    inChock,
    v3(-0.445, RAFT.beam.top + 0.02 + LINE, -0.045),
    v3(-0.465, RAFT.beam.top - 0.005, LINE * 1.35),
    v3(-0.475, RAFT.beam.bottom + 0.08, LINE * 1.9),
  ];
  const last = turns.at(-1)!;
  const lead = smooth([last, last.clone().lerp(inChock, 0.5), ...overEdge], 5);
  const knot = v3(POT.x, POT.knot, POT_Z * 0.86);
  const strands = { radius: LINE, strands: true, lay: 0.5 };
  layRope(
    parts,
    [...turns, ...lead.slice(1), ...resampled([lead.at(-1)!, knot], 0.2).slice(1)],
    strands,
  );
  chafeGuard(parts, resampled(lead.slice(-11, -3), 0.03), {
    radius: LINE,
    color: blend(PALETTE.ink, PALETTE.canvas, 0.45),
  });
  addBridle(parts, knot);
  addPot(parts, place, random);

  // What hands have hauled in lies where it fell.
  const loose = heap(
    { center: v3(0.88, 0, POST.z - 0.02), reach: 0.36, radius: LINE, loops: 4 },
    random,
  );
  const tail = smooth([loose.at(-1)!, loose.at(-1)!.clone().lerp(turns[0]!, 0.5), turns[0]!], 4);
  layRope(parts, [...loose, ...tail.slice(1)], strands);
}

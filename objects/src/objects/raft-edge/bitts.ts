/** Two bollards on one plate, and the line that somebody made fast there. It leads down to an anchor. */
import { Vector3 } from 'three';
import { blend, PALETTE } from '../../kit/palette';
import {
  bollard,
  bolt,
  castBeam,
  chafeGuard,
  heap,
  layRope,
  RAFT,
  resampled,
  SEA,
  type SeaPlace,
  seaworn,
  smooth,
  wetUpTo,
  weedTuft,
} from '../../kit/sea';
import { type PartBin, smoothstep, softBox } from '../../kit/shapes';

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

const LINE = 0.024;
/** The posts: how far they stand from the middle, where, and how thick they are, in meters. */
const POST = { x: 0.24, z: -0.8, radius: 0.072, height: 0.4 };
const PLATE = 0.035;
/** Half turns around the posts, one after the other. */
const HALF_TURNS = 5;
/** Where the line leaves the raft. */
const CHOCK = v3(-0.42, RAFT.beam.top, -0.11);
const GOES_UNDER = v3(-1.5, -RAFT.deck - 0.4, 1.75);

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

export function addBitts(parts: PartBin, place: SeaPlace, random: () => number): void {
  addPosts(parts, place);
  addChock(parts, place);

  const turns = madeFast();
  const inChock = CHOCK.clone().add(v3(0, 0.03 + LINE, 0));
  const overEdge = [
    inChock,
    v3(-0.445, RAFT.beam.top + 0.02 + LINE, -0.045),
    v3(-0.475, RAFT.beam.top - 0.005, 0.025),
    v3(-0.56, RAFT.beam.top - 0.16, 0.12),
  ];
  const last = turns.at(-1)!;
  const lead = smooth([last, last.clone().lerp(inChock, 0.5), ...overEdge], 5);
  const taut = [lead.at(-1)!, GOES_UNDER];
  const strands = { radius: LINE, strands: true };
  layRope(parts, [...turns, ...lead.slice(1)], strands);
  layRope(parts, resampled(taut, 0.3), { ...strands, wetBelow: wetUpTo(place) + 0.12 });
  chafeGuard(parts, resampled(lead.slice(-13), 0.03), {
    radius: LINE,
    color: blend(PALETTE.ink, PALETTE.canvas, 0.3),
  });
  for (const share of [0.79, 0.85])
    weedTuft(
      parts,
      { root: taut[0]!.clone().lerp(GOES_UNDER, share), length: 0.22, count: 5, spread: 0.03 },
      random,
    );

  // What is left of the line lies where it fell.
  const loose = heap(
    { center: v3(0.88, 0, POST.z - 0.02), reach: 0.36, radius: LINE, loops: 4 },
    random,
  );
  const tail = smooth([loose.at(-1)!, loose.at(-1)!.clone().lerp(turns[0]!, 0.5), turns[0]!], 4);
  layRope(parts, [...loose, ...tail.slice(1)], strands);
}

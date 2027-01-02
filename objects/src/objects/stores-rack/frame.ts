import { Vector3 } from 'three';
import { plainBag } from '../../../../buildings/power-kit/plain';
import type { Footing } from '../../contract';
import { blend, PALETTE, shade } from '../../kit/palette';
import { chamferedOutline, lerp, loftLoops, type PartBin, rod } from '../../kit/shapes';
import { sweepFrames } from '../../kit/soft-strap';
import { dune, sheet } from '../../kit/yard';
import { band, beam, slab } from '../house/plain';
import {
  ALONG,
  BACK,
  clothAt,
  HANGING,
  hangingAt,
  hemAt,
  RACK,
  ridgeAt,
  ROWS,
  shareAt,
  SIDE,
  STRAPS,
  xAt,
} from './form';

const at3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const POSTS = [-SIDE, 0, SIDE] as const;
const ASH = blend(PALETTE.wood, PALETTE.linen, 0.42);
const DARK = PALETTE.shellDark;
/** The seam of the cloth on which the ladder leans, as a share of the way along the shelf. */
const LADDER_AT = 0.75;

/** The shelf stays when it is empty. That is how one sees what is missing. */
export function addFrame(parts: PartBin): void {
  const { width, depth, shelves, roof } = RACK;
  for (const x of POSTS) {
    const top = ridgeAt(shareAt(x));
    for (const [z, up] of [
      [BACK, top - 0.09],
      [-BACK, top - 0.24],
    ] as const)
      parts.add(
        'hard',
        sweepFrames(
          [0.02, up].map((y) => ({ origin: at3(x, y, z), side: at3(1, 0, 0), up: at3(0, 0, 1) })),
          chamferedOutline(0.11, 0.11, 0.025),
        ),
        DARK,
      );
    // A rafter carries the cloth from the front edge to the beam behind.
    parts.add('hard', beam(at3(x, top - 0.17, 0.84), at3(x, top - 0.03, 0.18), [0.06, 0.07]), DARK);
    parts.add('hard', beam(at3(x, top - 0.05, 0.2), at3(x, top - 0.29, -0.58), [0.06, 0.07]), DARK);
  }
  // One more hoop between two posts, below the seam on which the ladder leans.
  const top = ridgeAt(LADDER_AT);
  const hoop = xAt(LADDER_AT);
  parts.add(
    'hard',
    beam(at3(hoop, top - 0.05, 0.2), at3(hoop, top - 0.28, -0.6), [0.06, 0.07]),
    DARK,
  );
  // The beam behind runs through all hoops, and climbs with the ridge.
  for (const [a, b] of [
    [POSTS[0], POSTS[1]],
    [POSTS[1], hoop],
    [hoop, POSTS[2]],
  ] as const)
    parts.add(
      'hard',
      beam(
        at3(a, ridgeAt(shareAt(a)) - 0.3, -0.57),
        at3(b, ridgeAt(shareAt(b)) - 0.3, -0.57),
        [0.055, 0.075],
      ),
      DARK,
    );
  for (const y of shelves) {
    // A thick nosing in front and behind takes the knocks, and has worn pale in front.
    for (const side of [-1, 1])
      parts.add(
        'hard',
        slab([width, 0.1, 0.07], [0, y - 0.03, side * BACK], { hidden: ['left', 'right'] }),
        side > 0 ? shade(PALETTE.shell, 0.9) : DARK,
      );
    for (let i = 0; i < 10; i += 1)
      parts.add(
        'hard',
        slab([0.5, 0.03, depth - 0.16], [(i - 4.5) * 0.588, y + 0.008, 0], {
          hidden: ['front', 'back'],
        }),
        shade(ASH, 0.72 + 0.08 * ((i * 5) % 4)),
      );
  }
  // One long rail in front carries the lamps, dead level below the cloth that climbs.
  parts.add('hard', slab([width, 0.08, 0.05], [0, roof, BACK + 0.06], {}), DARK);
  for (const x of [-1.5, 1.5]) {
    const z = RACK.depth / 2 + 0.2;
    // The tube hangs below its hood, so that one sees what shines from wherever one stands. It is
    // thin, because its halo by night grows with what one sees of it.
    parts.add('hard', slab([1.66, 0.045, 0.24], [x, roof, z]), DARK);
    parts.add(
      'glow',
      slab([1.46, 0.045, 0.05], [x, roof - 0.045, z], { hidden: ['top', 'left', 'right'] }),
      PALETTE.linen,
    );
    for (const end of [-0.76, 0.76])
      parts.add(
        'hard',
        slab([0.07, 0.065, 0.09], [x + end, roof - 0.05, z], { hidden: ['top'] }),
        PALETTE.fitting,
      );
    for (const dx of [-0.6, 0.6])
      parts.add(
        'hard',
        beam(at3(x + dx, roof + 0.02, BACK + 0.05), at3(x + dx, roof + 0.02, 0.8), [0.03, 0.03]),
        DARK,
      );
  }
  // What came and what went is written on a board at the post that everybody passes.
  const note = at3(0, 1.56, BACK + 0.075);
  parts.add('hard', slab([0.25, 0.36, 0.03], note, { hidden: ['back'] }), PALETTE.linen);
  for (const [up, high, paint] of [
    [0.17, 0.05, PALETTE.accent],
    [0.06, 0.025, PALETTE.ink],
    [-0.01, 0.025, PALETTE.ink],
    [-0.08, 0.025, PALETTE.ink],
  ] as const)
    parts.add(
      'hard',
      slab([up > 0.1 ? 0.13 : 0.18, high, 0.02], note.clone().add(at3(0, up, 0.012)), {
        hidden: ['back', 'left', 'right'],
      }),
      paint,
    );
  // Two rods cross at each end and keep it square.
  for (const x of [-SIDE, SIDE])
    for (const side of [-1, 1])
      parts.add(
        'hard',
        rod(at3(x, 0.3, side * BACK), at3(x, 2.45, -side * BACK), 0.016, 5),
        PALETTE.steel,
      );
}

/** Roof and wall in one cloth. At the end that the wind comes from it reaches around the corner. */
export function addCloth(parts: PartBin): void {
  const rows = Array.from({ length: ROWS }, (_, row) => ALONG.map((u) => clothAt(u, row)));
  const dusty = (row: number): number => [0, 0, 0, 0.06, 0.16, 0.05, 0, 0.3][row] ?? 0;
  parts.add('canvas', sheet(rows, at3(0, 1, -1)), (_point, _normal, index) =>
    PALETTE.canvas
      .clone()
      .lerp(PALETTE.canvasSoil, dusty(Math.floor(index / ALONG.length)))
      .multiplyScalar(ALONG[index % ALONG.length]! % 0.25 === 0 ? 0.88 : 1),
  );
  addEndWall(parts);
  for (const u of STRAPS) addStrap(parts, u);
  addMending(parts);
  // A rope runs in the hem, from the front corner around to the other one.
  const hem = ALONG.map((u) => clothAt(u, ROWS - 1));
  parts.add(
    'canvas',
    band(
      hem.map((p) => p.clone().add(at3(0, 0.03, -0.008))),
      hem.map(() => at3(0, 0, -1)),
      0.09,
    ),
    PALETTE.webbing,
  );
  const front = ALONG.map((u) => clothAt(u, 0));
  parts.add(
    'canvas',
    band(
      front.map((p) => p.clone().add(at3(0, -0.02, 0.008))),
      front.map(() => at3(0, 0, 1)),
      0.09,
    ),
    PALETTE.webbing,
  );
}

function addEndWall(parts: PartBin): void {
  const depths = [0, 0.25, 0.5, 0.75, 1];
  const line = (share: number): Vector3[] =>
    depths.map((d) => {
      // Along the edge of the roof above, and up toward the front below.
      const top = clothAt(0, d < 1 ? [4, 3, 2, 1][Math.floor(d * 4)]! : 0);
      const low = lerp(hemAt(0), top.y - 0.12, d ** 1.5);
      const belly = 0.12 * Math.sin(Math.PI * share) * Math.sin(Math.PI * Math.min(1, d + 0.12));
      return at3(
        xAt(0) - belly,
        lerp(top.y, low, share),
        lerp(-0.67, top.z, Math.min(1, d * 1.02)),
      );
    });
  parts.add('canvas', sheet([0, 0.3, 0.7, 1].map(line), at3(-1, 0, 0)), (_point, _normal, index) =>
    PALETTE.canvas.clone().lerp(PALETTE.canvasSoil, index >= depths.length * 3 ? 0.3 : 0),
  );
  const edge = line(1).map((p) => p.add(at3(-0.008, 0.03, 0)));
  parts.add(
    'canvas',
    band(
      edge,
      edge.map(() => at3(-1, 0, 0)),
      0.09,
    ),
    PALETTE.webbing,
  );
}

/** From the front edge over the roof and down behind, to a peg on the next shelf below the hem. */
function addStrap(parts: PartBin, u: number): void {
  const inside = Math.min(0.992, Math.max(0.008, u));
  const path = Array.from({ length: ROWS }, (_, row) => clothAt(inside, row, 0.012));
  const hem = path[path.length - 1]!;
  const [low, middle, high] = RACK.shelves;
  const peg = hem.y > high + 0.1 ? high : hem.y > middle + 0.1 ? middle : low;
  path.push(at3(hem.x, peg, -BACK - 0.05));
  const normals = path.map((_, i) => (i < HANGING ? at3(0, 1, 0) : at3(0, 0, -1)));
  parts.add('canvas', band(path, normals, 0.07), shade(PALETTE.webbing, 0.95));
}

/** One repair, a hand larger than the tear was. */
function addMending(parts: PartBin): void {
  const rows = [0.26, 0.42, 0.56].map((share) =>
    [0.325, 0.375, 0.425].map((u) => hangingAt(u, share, 0.012)),
  );
  parts.add('canvas', sheet(rows, at3(0, 0, -1)), PALETTE.ballast);
}

/** Dust has to come off the roof, or it tears. The way up leans on a hoop, where the wall is open. */
export function addLadder(parts: PartBin, footing: Footing): void {
  const x = xAt(LADDER_AT);
  const edge = at3(x, ridgeAt(LADDER_AT) - 0.17, -0.7);
  const foot = at3(x, 0, -1.42);
  // It ends a hand above the roof, so that one can hold on and still step over it.
  const head = edge.clone().add(edge.clone().sub(foot).setLength(0.3));
  const count = 9;
  for (const side of [-0.21, 0.21])
    parts.add(
      'hard',
      beam(
        foot.clone().add(at3(side, 0, 0)),
        head.clone().add(at3(side * 0.86, 0, 0)),
        [0.045, 0.075],
      ),
      ASH,
    );
  for (let i = 1; i < count; i += 1)
    parts.add(
      'hard',
      slab([0.4, 0.035, 0.05], foot.clone().lerp(head, i / count), { hidden: ['left', 'right'] }),
      shade(ASH, 0.85),
    );
  // Both legs stand on one plank on edge, dug in, because the ground is nowhere level.
  const low = depthOf(footing);
  parts.add(
    'hard',
    slab([0.56, 0.03 - low, 0.07], [x, (0.03 + low) / 2, foot.z + 0.01], { hidden: ['bottom'] }),
    PALETTE.woodDark,
  );
  // A padded bar takes the pressure off the cloth.
  parts.add(
    'canvas',
    slab([0.62, 0.1, 0.1], edge.clone().add(at3(0, 0, 0.045)), { hidden: ['front'] }),
    PALETTE.webbing,
  );
  // The broom that goes up with whoever climbs stands on its stick, so that its hair stays straight.
  const [end, high] = [at3(x + 0.78, -0.02, -1.02), at3(x + 0.66, 1.62, -0.66)];
  const along = high.clone().sub(end).normalize();
  const lean = Math.atan2(-along.x, along.y);
  parts.add(
    'hard',
    rod(footing === 'deck' ? end : end.clone().addScaledVector(along, -0.35), high, 0.018, 5),
    ASH,
  );
  parts.add('hard', slab([0.44, 0.06, 0.08], high, { rotation: [0.2, 0, lean] }), PALETTE.woodDark);
  parts.add(
    'hard',
    slab([0.42, 0.15, 0.06], high.clone().addScaledVector(along, 0.1), {
      rotation: [0.2, 0, lean],
      hidden: ['bottom'],
    }),
    PALETTE.ballast,
  );
}

/** What carries goes down to where the ground may lie: below the slope, but not through a deck. */
const depthOf = (footing: Footing): number => (footing === 'deck' ? -0.03 : -0.7);

/** A cast block, wider below, in which a post in front stands clear of the soil. */
function addBlock(parts: PartBin, x: number, footing: Footing): void {
  const low = depthOf(footing);
  const loops = [
    [0.2 - low * 0.05, low],
    [0.19, 0.36],
    [0.16, 0.4],
  ].map(([half, y]) =>
    chamferedOutline(half! * 2, half! * 2, 0.04).map(([dx, dz]) => at3(x + dx!, y!, 0.62 + dz!)),
  );
  parts.add('hard', loftLoops(loops, { capEnd: true }), (p) =>
    blend(PALETTE.shellInside, PALETTE.canvasSoil, 0.2 + 0.6 * (p.y < 0.3 ? 1 : 0)),
  );
  // The collar that the post is bolted to.
  parts.add('hard', slab([0.19, 0.07, 0.19], [x, 0.43, BACK], { hidden: ['bottom'] }), DARK);
}

/** The roof is a wing. Sills under the posts reach out behind, and bags lie on them. */
export function addFoot(parts: PartBin, footing: Footing): void {
  for (const x of POSTS) {
    const low = depthOf(footing);
    addBlock(parts, x, footing);
    parts.add(
      'hard',
      slab([0.24, 0.09 - low, 1.5], [x, (0.09 + low) / 2, -0.38], { hidden: ['bottom', 'front'] }),
      DARK,
    );
    parts.add('hard', beam(at3(x, 0.08, -1.05), at3(x, 0.86, -BACK), [0.05, 0.06]), DARK);
  }
  const bags: [number, number, number, number][] = [
    [-SIDE + 0.32, -1.02, 0.9, 0.08],
    [0.12, -1.0, 0.98, -0.1],
    [SIDE - 0.3, -1.04, 0.8, 0.12],
  ];
  for (const [i, [x, z, length, turn]] of bags.entries()) {
    const half = at3(Math.cos(turn), 0, Math.sin(turn)).multiplyScalar(length / 2);
    plainBag(parts, footing, {
      from: at3(x, 0, z).sub(half),
      to: at3(x, 0, z).add(half),
      depth: 0.46,
      height: 0.34,
      seed: i * 1.9 + 2,
      detail: [7, 8],
      soil: false,
    });
    if (footing === 'deck') continue;
    // The course below, for where the ground falls away.
    parts.add(
      'canvas',
      slab([length * 0.8, 0.75, 0.34], [x, -0.33, z], {
        rotation: [0, -turn, 0],
        hidden: ['top', 'bottom'],
      }),
      PALETTE.canvasSoil,
    );
  }
  // Behind the wall of cloth, the wind lets go of what it carried.
  dune(parts, footing, {
    at: at3(-1.75, 0, -0.5),
    reach: [2.3, 1.55, 0.98],
    height: 0.36,
    seed: 2,
  });
}

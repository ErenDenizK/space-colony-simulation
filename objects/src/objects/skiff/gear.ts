/** What belongs to every boat: oars, the steel in which they turn, and the lines that hold her. */
import { type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  fender,
  fenderGirth,
  hanging,
  helix,
  layRope,
  resampled,
  oldSteel,
  SEA,
  smooth,
  tangents,
  tube,
} from '../../kit/sea';
import {
  gridSurface,
  lerp,
  loftLoops,
  orientOutward,
  type Paint,
  type PartBin,
  softBox,
  smoothstep,
  turned,
} from '../../kit/shapes';
import { besideSkin, BOARD, edgeAt, placeOnSkin, roomAt, THWART } from './form';
import { AFLOAT, CANE, mooringPost, v3 } from './hull';

export interface OarShape {
  /** The end that hands hold, and the tip of the blade. */
  grip: Vector3;
  tip: Vector3;
  /** Where the flat side of the blade looks. */
  facing?: Vector3;
  tone?: Color;
  paint?: Color;
  /** Length and width of the blade. */
  blade?: readonly [number, number];
  radius?: number;
  /** Where cord is wound around the shaft, in meters from the grip. */
  collar?: number | null;
}

/** A cane of bamboo and a blade of board, split over its end and bound there. */
export function oar(parts: PartBin, shape: OarShape): void {
  const { grip, tip, facing = v3(0, 1, 0), tone = CANE, paint, radius = 0.0185 } = shape;
  const { blade: [long, wide] = [0.62, 0.135], collar = 0.68 } = shape;
  const axis = tip.clone().sub(grip);
  const length = axis.length();
  axis.normalize();
  const up = facing.clone().addScaledVector(axis, -facing.dot(axis)).normalize();
  const side = axis.clone().cross(up);
  const at = (along: number, x = 0, y = 0): Vector3 =>
    grip.clone().addScaledVector(axis, along).addScaledVector(side, x).addScaledVector(up, y);
  const neck = length - long;
  const hand = radius < 0.018 ? 0.1 : 0.15;
  parts.add('wood', tube([at(hand - 0.01), at(neck + 0.1)], radius, 8), tone);
  // Hands have worn the grip thin and dark.
  parts.add(
    'wood',
    tube([at(0), at(0.012), at(hand)], (t) => radius * (t < 0.1 ? 0.6 : 0.82), 7),
    shade(tone, 0.66),
  );
  const wood = blend(tone, PALETTE.woodDark, 0.3);
  // Paint is gone where the blade meets the water and the raft.
  const coat: Paint = (p) => {
    const share = p.clone().sub(at(neck)).dot(axis) / long;
    const kept = smoothstep(0.24, 0.34, share) * (1 - 0.5 * smoothstep(0.88, 1, share));
    return blend(wood, paint ?? wood, kept);
  };
  addBlade(parts, (along, x, y) => at(neck + along * long, (x * wide) / 2, y * radius), coat);
  wound(parts, at(neck + 0.06), axis, radius * 1.18, 0.05);
  if (collar !== null) wound(parts, at(collar), axis, radius, 0.13, PALETTE.canvas);
}

/** Share of its length, width as a share of the widest place, and thickness in radii of the shaft. */
const BLADE = [
  [-0.02, 0.17, 1.15],
  [0.12, 0.42, 1.05],
  [0.32, 0.82, 0.76],
  [0.62, 1, 0.54],
  [0.92, 0.93, 0.4],
  [1, 0.72, 0.32],
] as const;

type At = (share: number, x: number, y: number) => Vector3;

/** Two faces with a ridge, and an edge between them that catches a thin light. */
function addBlade(parts: PartBin, at: At, coat: Paint): void {
  const face = (sign: number): Vector3[][] =>
    BLADE.map(([share, w, h]) =>
      ([-1, -0.3, 0.3, 1] as const).map((u) =>
        at(share, u * w, sign * (Math.abs(u) < 1 ? h : 0.2)),
      ),
    );
  const [over, under] = [face(1), face(-1)];
  parts.add('wood', gridSurface(over), coat);
  parts.add('wood', gridSurface(under, { flip: true }), coat);
  const rim = (rows: Vector3[][]): Vector3[] => [
    ...rows.map((row) => row[0]!),
    ...rows.at(-1)!.slice(1, 3),
    ...rows.toReversed().map((row) => row[3]!),
    ...rows[0]!.slice(1, 3).toReversed(),
  ];
  parts.add('wood', gridSurface([rim(under), rim(over)], { closed: true }), coat);
}

/** Cord or cloth wound tightly around something round, drawn as one ridged sleeve. */
export function wound(
  parts: PartBin,
  center: Vector3,
  axis: Vector3,
  radius: number,
  long: number,
  color: Color = SEA.rope,
): void {
  const way = axis.clone().normalize();
  let side = way.clone().cross(v3(0, 1, 0));
  if (side.lengthSq() < 0.05) side = way.clone().cross(v3(1, 0, 0));
  side.normalize();
  const other = way.clone().cross(side);
  const count = Math.max(3, Math.round(long / (radius > 0.03 ? 0.036 : 0.027)));
  const sides = Math.round(6 + radius * 70);
  const loops = Array.from({ length: count * 2 + 1 }, (_, i) => {
    const r = radius + (i % 2 === 0 ? 0.0045 : 0.0095) * (radius > 0.03 ? 1.3 : 1);
    return Array.from({ length: sides }, (_, k) => {
      const angle = (k / sides) * Math.PI * 2;
      return center
        .clone()
        .addScaledVector(way, (i / (count * 2) - 0.5) * long)
        .addScaledVector(side, Math.cos(angle) * r)
        .addScaledVector(other, Math.sin(angle) * r);
    });
  });
  parts.add('rope', loftLoops(loops, { capStart: true, capEnd: true }), color);
}

/**
 * Steel in which an oar turns. Nobody here can make another, so it hangs on a cord of its own, and what
 * falls out does not sink.
 */
export function rowlock(parts: PartBin, z: number, side: 1 | -1): void {
  const x = side * (roomAt(z, edgeAt(z) - 0.01) + 0.006);
  const y = edgeAt(z);
  parts.add('cast', softBox([0.064, 0.03, 0.12], [x, y + 0.012, z], 0.011), SEA.magnesium);
  const horns = smooth(
    [
      v3(x, y + 0.125, z - 0.04),
      v3(x, y + 0.085, z - 0.036),
      v3(x, y + 0.05, z),
      v3(x, y + 0.085, z + 0.036),
      v3(x, y + 0.125, z + 0.04),
    ],
    3,
  );
  parts.add(
    'steel',
    tube(horns, (t) => lerp(0.0075, 0.0105, Math.sin(Math.PI * t)), 6),
    oldSteel,
  );
  parts.add('steel', tube([v3(x, y + 0.02, z), v3(x, y + 0.046, z)], 0.012, 7), SEA.steel);
  const inner = v3(x - side * 0.045, y - 0.03, z + 0.13);
  parts.add(
    'rope',
    tube(hanging(v3(x - side * 0.01, y + 0.042, z + 0.008), inner, 0.05, 7), 0.0042, 4),
    SEA.rope,
  );
}

/** Where the boat is tied up: a post on the beam of the raft, behind the rail. */
const BEAM = { edge: 0.95, top: 2.3, post: 1.27 };
const LINE = 0.0155;

/** An eye in the end of a rope, laid over a post, and the binding that closes it. */
function eye(parts: PartBin, post: Vector3, radius: number, toward: Vector3): Vector3 {
  const way = toward.clone().sub(post).setY(0).normalize();
  const across = v3(-way.z, 0, way.x);
  const neck = post.clone().addScaledVector(way, radius * 4.2);
  const loop = Array.from({ length: 13 }, (_, i) => {
    const angle = lerp(0.42, Math.PI * 2 - 0.42, i / 12);
    return post
      .clone()
      .addScaledVector(way, Math.cos(angle) * radius)
      .addScaledVector(across, Math.sin(angle) * radius);
  });
  parts.add('rope', tube([neck, ...loop, neck], LINE * 0.94, 6), SEA.rope);
  return neck;
}

/** One line from a post in the boat to the raft. It hangs slack, because the boat has to rise and fall. */
export function mooring(
  parts: PartBin,
  from: Vector3,
  z: number,
  sag: number,
  tone = SEA.rope,
): void {
  const post = v3(BEAM.post, BEAM.top, z);
  mooringPost(parts, post, 0.15, 0.034);
  const start = eye(parts, from, 0.021 + LINE, v3(BEAM.edge, 0, z));
  const y = BEAM.top + LINE;
  const lip = v3(BEAM.edge - LINE * 0.7, BEAM.top - 0.022, z);
  const hung = hanging(start, lip, sag, 14);
  const over = smooth(
    [
      hung.at(-1)!,
      v3(BEAM.edge + 0.014, y + 0.001, z),
      v3(BEAM.edge + 0.1, y, z),
      v3(BEAM.post - 0.1, y + 0.004, z + 0.02),
    ],
    3,
  );
  const turns = helix({
    start: v3(post.x, y + 0.008, z),
    axis: v3(0, 1, 0),
    radius: 0.034 + LINE * 0.9,
    turns: 2.4,
    pitch: LINE * 1.9,
    steps: 10,
    from: 0,
  });
  // Takes up the turns where the line meets the post at a tangent.
  const entry = turns.findIndex((p) => p.x < post.x && p.z > z);
  const rest = turns.slice(Math.max(0, entry));
  const tail = smooth(
    [
      rest.at(-1)!,
      rest
        .at(-1)!
        .clone()
        .add(rest.at(-1)!.clone().sub(rest.at(-2)!).setLength(0.06))
        .setY(y + 0.03),
      v3(post.x - 0.02, y, z - 0.17),
      v3(post.x + 0.03, y, z - 0.27),
    ],
    3,
  );
  layRope(parts, [...hung.slice(0, -1), ...over], { radius: LINE, color: tone });
  layRope(parts, [over.at(-1)!, ...rest], { radius: LINE, color: tone });
  layRope(parts, tail, { radius: LINE, color: tone });
  sleeve(parts, [hung.at(-2)!.clone().lerp(hung.at(-1)!, 0.4), ...over.slice(0, 7)]);
  const axis = hung[1]!.clone().sub(hung[0]!).normalize();
  wound(parts, start.clone().addScaledVector(axis, 0.01), axis, LINE * 1.25, 0.07, SEA.oldRope);
}

/** Cloth around the line where it runs over the edge of the raft. Only there does it chafe. */
function sleeve(parts: PartBin, path: readonly Vector3[]): void {
  const line = resampled(path, 0.021);
  const along = tangents(line);
  const last = line.length - 1;
  const rows = line.map((point, i) => {
    const across = v3(0, 0, 1);
    const up = across.clone().cross(along[i]!).normalize();
    const isBound = i === 1 || i === last - 1;
    const radius = LINE + (isBound ? 0.0035 : i % 2 === 0 ? 0.006 : 0.0105);
    return Array.from({ length: 9 }, (_, k) => {
      const angle = (k / 9) * Math.PI * 2;
      return point
        .clone()
        .addScaledVector(across, Math.cos(angle) * radius)
        .addScaledVector(up, Math.sin(angle) * radius);
    });
  });
  parts.add(
    'cloth',
    orientOutward(loftLoops(rows, { capStart: true, capEnd: true })),
    (_p, _n, index) => {
      const row = index / (rows.length * 18);
      return shade(
        row < 0.12 || (row > 0.86 && row < 0.98) ? PALETTE.webbing : PALETTE.canvas,
        0.95,
      );
    },
  );
}

/** How far the hull reaches out toward +x, at a place along it and a height. */
function hullAt(z: number, y: number): number {
  const { t, s } = placeOnSkin(z, y);
  return s < 0.02 ? 0 : besideSkin(t, s, 1, BOARD).x;
}

/**
 * A sausage of old rope between the boat and the pipe, which is rough with crust and would saw through
 * a strake in a month. Both have pressed it flat. Its line goes over the edge to the strip below the
 * thwarts.
 */
export function sausage(
  parts: PartBin,
  { z, length, radius, tone }: { z: number; length: number; radius: number; tone: Color },
  random: () => number,
): void {
  const edge = edgeAt(z);
  const top = edge - 0.06;
  const middle = Math.max(
    ...Array.from({ length: 9 }, (_, i) => {
      const share = i / 8;
      return hullAt(z, top - share * length) + radius * (fenderGirth(share) - 0.4);
    }),
  );
  const pressed = (p: Vector3): Vector3 =>
    p.setX(Math.min(Math.max(p.x, hullAt(p.z, p.y) + 0.004), middle + radius * 0.72));
  fender(parts, { top: v3(middle, top, z), length, radius, pressed }, AFLOAT, tone, random);
  const wale = besideSkin(placeOnSkin(z, 9).t, 1, 1, BOARD * 0.5 + 0.02).x;
  const line = smooth(
    [
      v3(middle, top - 0.02, z),
      v3(Math.max(middle, wale + 0.034), top + 0.03, z),
      v3(wale + 0.032, edge - 0.004, z),
      v3(wale + 0.008, edge + 0.026, z),
      v3(wale - 0.062, edge + 0.02, z),
      v3(wale - 0.075, edge - 0.03, z),
      v3(roomAt(z, THWART - 0.043) - 0.012, THWART - 0.034, z),
    ],
    2,
  );
  parts.add('rope', tube(line, 0.0095, 5), SEA.rope);
}

/** A cup of cane with a handle. Every boat leaks, and a sewn one leaks at every seam until it swells. */
export function bailer(parts: PartBin, at: Vector3, turn: number): void {
  const cup: [number, number][] = [
    [0.05, 0],
    [0.062, 0.01],
    [0.066, 0.12],
    [0.058, 0.12],
    [0.052, 0.02],
  ];
  parts.add('wood', turned(cup, [at.x, at.y, at.z], 11), ({ y }, n) =>
    shade(CANE, n.y > 0.8 && y < at.y + 0.05 ? 0.5 : 0.95),
  );
  const way = v3(Math.sin(turn), 0, Math.cos(turn));
  const from = at
    .clone()
    .addScaledVector(way, 0.055)
    .add(v3(0, 0.1, 0));
  const to = from
    .clone()
    .addScaledVector(way, 0.17)
    .add(v3(0, 0.035, 0));
  parts.add('wood', tube([from, to], 0.011, 6), SEA.oldBamboo);
}

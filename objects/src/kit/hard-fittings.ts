import { ExtrudeGeometry, Shape, Vector2, Vector3 } from 'three';
import type { Footing } from '../contract';
import {
  Bench,
  bolt,
  flat,
  hexagon,
  OUT,
  type PartOptions,
  type Point,
  smoothTurned,
  stepsFor,
  stud,
  toVector,
} from './hard-space';
import { blend, PALETTE, shade, wornEdges } from './palette';
import {
  gridSurface,
  lerp,
  type Paint,
  type PartBin,
  place,
  profileRing,
  rod,
  rope,
  roundedRectangle,
  softBox,
} from './shapes';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

export interface HingeOptions extends PartOptions {
  height?: number;
  /** Lengths of the two plates; 0 leaves a plate out, for hinges between hidden edges. */
  leafReach?: number;
  frameReach?: number;
  /** How much lower than the frame the leaf lies. */
  leafDrop?: number;
  pinRadius?: number;
}

/** Two plates on one pin. Origin: on the frame under the pin; the leaf is at +x, the pin along y. */
export function hinge(parts: PartBin, options: HingeOptions): void {
  const { height = 0.2, leafReach = 0.13, frameReach = 0.075, leafDrop = 0 } = options;
  const { pinRadius = 0.022 } = options;
  const bench = new Bench(parts, options);
  const thick = 0.016;
  if (frameReach > 0) {
    const size: [number, number, number] = [frameReach, height * 0.9, thick];
    bench.add('hard', softBox(size, [-frameReach / 2, 0, thick / 2], 0.009), PALETTE.fitting);
    for (const side of [-1, 1])
      bench.add(
        'fittings',
        bolt(-frameReach * 0.62, side * height * 0.28, thick, 0.012),
        PALETTE.steel,
      );
  }
  if (leafReach > 0) {
    const size: [number, number, number] = [leafReach, height * 0.46, leafDrop + thick];
    bench.add(
      'hard',
      softBox(size, [leafReach / 2, 0, (thick - leafDrop) / 2], 0.01),
      PALETTE.fitting,
    );
    for (const share of [0.45, 0.8])
      bench.add('fittings', bolt(leafReach * share, 0, thick, 0.012), PALETTE.steel);
  }
  // Three knuckles with thin gaps: the outer two belong to the frame, the middle one to the leaf.
  const z = pinRadius;
  for (const [middle, length] of [
    [-0.36, 0.26],
    [0, 0.43],
    [0.36, 0.26],
  ] as const)
    bench.add(
      'fittings',
      rod(
        v(0, (middle - length / 2) * height, z),
        v(0, (middle + length / 2) * height, z),
        pinRadius,
        18,
      ),
      PALETTE.steel,
    );
  const end = height * 0.49;
  bench.add('fittings', rod(v(0, -end, z), v(0, end, z), pinRadius * 0.6, 8), PALETTE.fitting);
  for (const side of [-1, 1])
    bench.add(
      'fittings',
      stud(v(0, side * end, z), v(0, side, 0), pinRadius * 0.85, 0.009, 14),
      PALETTE.steel,
    );
}

export interface GaugeOptions extends PartOptions {
  radius?: number;
  /** Reading from 0 to 1. The green field runs from 0.55 to 0.8. */
  reading?: number;
  /** Above 1 the rim gets more sides, for a dial that is read from an arm's length. */
  detail?: number;
}

/** A round pressure gauge on a short neck. Origin: on the face it is screwed into. */
export function pressureGauge(parts: PartBin, options: GaugeOptions): void {
  const { radius = 0.04, reading = 0.68, detail = 1 } = options;
  const sides = Math.round(32 * detail);
  const bench = new Bench(parts, options);
  const depth = radius * 0.75;
  bench.add(
    'fittings',
    smoothTurned(
      [
        [radius * 0.8, 0],
        [radius, 0.004],
        [radius, depth - 0.003],
        [radius * 0.97, depth],
        [radius * 0.88, depth],
        [radius * 0.85, depth - 0.003],
        [radius * 0.85, depth - 0.009],
      ],
      sides,
    ),
    PALETTE.steel,
  );
  const face = depth - 0.008;
  bench.add(
    'hard',
    stud(v(0, 0, face - 0.004), OUT, radius * 0.87, 0.004, sides),
    shade(PALETTE.linen, 1.05),
  );
  const direction = (share: number): Vector2 => {
    const angle = lerp(225, -45, share) * (Math.PI / 180);
    return new Vector2(Math.cos(angle), Math.sin(angle));
  };
  const arc = (inner: number, outer: number, from: number, to: number): Vector3[][] =>
    [outer, inner].map((r) =>
      Array.from({ length: 13 }, (_, i) => {
        const p = direction(lerp(to, from, i / 12)).multiplyScalar(r * radius);
        return v(p.x, p.y, face + 0.0008);
      }),
    );
  bench.add('hard', gridSurface(arc(0.64, 0.78, 0.55, 0.8)), PALETTE.leaf);
  for (let tick = 0; tick <= 8; tick += 1) {
    const p = direction(tick / 8).multiplyScalar(radius * 0.7);
    const size: [number, number, number] = [radius * (tick % 4 === 0 ? 0.2 : 0.12), 0.0016, 0.0016];
    bench.add(
      'hard',
      softBox(size, [p.x, p.y, face + 0.001], 0, [0, 0, Math.atan2(p.y, p.x)]),
      PALETTE.rubber,
    );
  }
  const tip = direction(reading).multiplyScalar(radius * 0.66);
  bench.add(
    'hard',
    rod(v(-tip.x * 0.25, -tip.y * 0.25, face + 0.002), v(tip.x, tip.y, face + 0.002), 0.0014, 6),
    PALETTE.wool,
  );
  bench.add('fittings', stud(v(0, 0, face), OUT, radius * 0.11, 0.005, 14), PALETTE.fitting);
}

/** A small valve that evens out pressure before a door opens. Its handle lies across: closed. */
export function equalizingValve(
  parts: PartBin,
  options: PartOptions & {
    /** Above 1 the body is a turned one with a flange, for a valve that is seen from up close. */
    detail?: number;
  },
): void {
  const bench = new Bench(parts, options);
  const isFine = (options.detail ?? 1) > 1;
  if (isFine)
    bench.add(
      'fittings',
      smoothTurned(
        [
          [0.031, 0],
          [0.031, 0.005],
          [0.029, 0.007],
          [0.0225, 0.0075],
          [0.0225, 0.025],
          [0.0205, 0.0285],
          [0.016, 0.03],
          [0, 0.03],
        ],
        28,
      ),
      PALETTE.steel,
    );
  else bench.add('fittings', hexagon(v(0, 0, 0), OUT, 0.026, 0.03), PALETTE.steel);
  // The mouth looks down, so that dust does not settle in it.
  bench.add('fittings', rod(v(0, -0.052, 0.014), v(0, 0, 0.014), 0.012, 16), PALETTE.steel);
  bench.add(
    'fittings',
    rod(v(0, -0.058, 0.014), v(0, -0.036, 0.014), 0.016, isFine ? 20 : 6),
    PALETTE.steel,
  );
  bench.add('fittings', rod(v(0, 0, 0.028), v(0, 0, 0.046), 0.008, 12), PALETTE.steel);
  bench.add(
    'grip',
    softBox([0.074, 0.017, 0.012], [0, 0, 0.05], 0.0085, [0, 0, 0], 2),
    PALETTE.accent,
  );
}

export interface JackFootOptions extends PartOptions {
  /** Below 1 the thread gets fewer ridges and sides, for feet that nobody bends down to. */
  detail?: number;
  /** Height of the collar that carries the load. */
  height?: number;
  /** Side of the square plate. */
  plate?: number;
  footing?: Footing;
  /** Distance from the stem to a wall behind it (-z). Above 0, a bolted bracket reaches there. */
  bracketTo?: number;
  stemRadius?: number;
  /** `screw`: the stem passes the collar and ends in a square head. `plate`: a load rests on it. */
  head?: 'screw' | 'plate';
}

/** A screw foot that levels a load. Origin: on the ground under the stem. */
export function jackFoot(parts: PartBin, options: JackFootOptions): void {
  const {
    height = 0.4,
    plate = 0.3,
    footing = 'soil',
    bracketTo = 0,
    stemRadius = 0.024,
    detail = 1,
  } = options;
  const isScrew = (options.head ?? 'screw') === 'screw';
  const collar = isScrew ? height : height - 0.014;
  const bench = new Bench(parts, options);
  const up = v(0, 1, 0);
  // On soil the plate sinks in. On ice it rides on a pad, so that a warm house does not melt its
  // own ground. On a deck a thin rubber sheet is enough.
  const pad = { soil: 0, ice: 0.05, deck: 0.008 }[footing];
  const base = footing === 'soil' ? -0.012 : pad;
  const thick = 0.018;
  const top = base + thick;
  const corner = plate * 0.16;
  const slab = (size: number, from: number, to: number, paint: Paint): void => {
    bench.add(
      'hard',
      profileRing(
        { width: size, height: size, radius: corner, cornerSteps: 5 },
        [
          [0, from],
          [0, to - 0.004],
          [-0.004, to],
        ],
        (x, y, z) => v(x, z, -y),
        { capEnd: true, orient: false },
      ),
      paint,
    );
  };
  if (pad > 0)
    slab(
      plate + (footing === 'ice' ? 0.05 : 0.012),
      -0.01,
      pad,
      {
        ice: PALETTE.ballast,
        deck: PALETTE.rubber,
        soil: PALETTE.rubber,
      }[footing],
    );
  slab(plate, base - 0.03, top, (_position, normal) =>
    shade(PALETTE.fitting, normal.y > 0.3 && normal.y < 0.95 ? 2 : 1.15),
  );
  const boltAt = plate / 2 - corner * 0.95;
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      const at = v(x * boltAt, top - 0.001, z * boltAt);
      bench.add('fittings', stud(at, up, 0.021, 0.004), PALETTE.steel);
      bench.add('fittings', hexagon(at.clone().setY(top + 0.003), up, 0.014, 0.012), PALETTE.steel);
    }
  // A socket takes the end of the stem, and four gussets spread its load over the plate.
  const socket = Math.min(0.1, height * 0.36);
  bench.add(
    'hard',
    rod(v(0, base, 0), v(0, top + socket, 0), stemRadius + 0.014, 18),
    PALETTE.fitting,
  );
  const web = new Shape([
    new Vector2(stemRadius + 0.01, 0),
    new Vector2(plate / 2 - 0.02, 0),
    new Vector2(plate / 2 - 0.02, 0.012),
    new Vector2(stemRadius + 0.014, socket * 0.86),
    new Vector2(stemRadius + 0.01, socket * 0.86),
  ]);
  for (let quarter = 0; quarter < 4; quarter += 1)
    bench.add(
      'hard',
      place(
        new ExtrudeGeometry(web, {
          depth: 0.008,
          bevelSize: 0.002,
          bevelThickness: 0.002,
          bevelSegments: 1,
        }).translate(0, 0, -0.004),
        [0, top, 0],
        [0, (quarter * Math.PI) / 2, 0],
      ),
      PALETTE.fitting,
    );
  // Thread: its ridges catch light as a row of thin lines.
  const from = top + socket;
  const to = isScrew ? height + 0.075 : height - 0.006;
  const ridges = Math.max(3, Math.round(((to - from) / 0.013) * detail));
  const thread: [number, number][] = [];
  for (let i = 0; i <= ridges * 2; i += 1)
    thread.push([stemRadius - (i % 2 ? 0.0055 : 0), lerp(from - 0.004, to, i / (ridges * 2))]);
  thread.push([0.001, to]);
  bench.add(
    'fittings',
    place(
      smoothTurned(thread, Math.max(6, Math.round(10 * detail))),
      [0, 0, 0],
      [-Math.PI / 2, 0, 0],
    ),
    (_position, normal) => shade(PALETTE.steel, normal.y < 0 ? 0.55 : 1),
  );
  // The nut that sets the height, and a square head for a wrench.
  bench.add(
    'fittings',
    hexagon(v(0, collar - 0.036, 0), up, stemRadius + 0.021, 0.034),
    PALETTE.steel,
  );
  if (isScrew)
    bench.add(
      'fittings',
      softBox([stemRadius * 1.5, 0.04, stemRadius * 1.5], [0, to + 0.014, 0], 0.009),
      PALETTE.steel,
    );
  else
    bench.add(
      'hard',
      softBox([0.13, 0.016, 0.13], [0, height - 0.006, 0], 0.0085),
      PALETTE.fitting,
    );
  if (bracketTo > 0) {
    const reach = bracketTo + 0.055;
    bench.add(
      'hard',
      softBox([0.115, 0.055, reach], [0, height + 0.026, 0.055 - reach / 2], 0.014, [0, 0, 0], 2),
      PALETTE.fitting,
    );
    const back = -bracketTo + 0.008;
    bench.add(
      'hard',
      softBox([0.115, 0.26, 0.018], [0, height + 0.07, back], 0.009),
      PALETTE.fitting,
    );
    for (const y of [0.105, 0.165])
      for (const x of [-1, 1])
        bench.add('fittings', bolt(x * 0.032, height + y, back + 0.009, 0.013), PALETTE.steel);
  }
  if (footing === 'soil') addSoilLip(bench, plate, corner);
}

/** Soil pushed up by the sinking plate. It covers the edge, unevenly, and runs out level. */
function addSoilLip(bench: Bench, plate: number, corner: number): void {
  const profile = [
    [-0.03, 0],
    [-0.014, 0.014],
    [0.006, 0.021],
    [0.035, 0.016],
    [0.075, 0.005],
    [0.12, -0.003],
  ] as const;
  const rows = profile.map(([offset, height], row) =>
    roundedRectangle(plate + offset * 2, plate + offset * 2, corner + offset + 0.02, 5, 5).map(
      (p) => {
        const angle = Math.atan2(p.y, p.x);
        const uneven = 1 + 0.3 * Math.sin(angle * 3 + 1) + 0.16 * Math.sin(angle * 7 + 2);
        const wander = row === 0 || row === 5 ? 1 : 1 + 0.02 * Math.sin(angle * 5);
        return v(p.x * wander, height > 0 ? height * uneven : height - 0.002, -p.y * wander);
      },
    ),
  );
  const soil = gridSurface(rows, { closed: true, flip: true });
  const normal = soil.getAttribute('normal');
  // The outermost points take the light of level ground, so that no edge shows.
  const count = rows[0]!.length;
  for (let i = count * 4; i < count * 6; i += 1) normal.setXYZ(i, 0, 1, 0);
  // Seen from above, the first row must face up as well.
  for (let i = 0; i < count * 6; i += 1)
    if (normal.getY(i) < 0) normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));
  bench.add('ground', soil, PALETTE.linen);
}

export interface GasStrutOptions extends Omit<PartOptions, 'at'> {
  at?: PartOptions['at'];
  /** Points on the two faces that the brackets are bolted to. */
  from: Point;
  to: Point;
  /** Directions out of those faces. */
  fromFacing: Point;
  toFacing: Point;
  radius?: number;
}

/** A gas strut between two bolted brackets. The barrel is at `from`. */
export function gasStrut(parts: PartBin, options: GasStrutOptions): void {
  const { radius = 0.024 } = options;
  const bench = new Bench(parts, { ...options, at: options.at ?? flat });
  const stand = radius * 1.75;
  const ends = [
    { face: toVector(options.from), out: toVector(options.fromFacing).normalize() },
    { face: toVector(options.to), out: toVector(options.toFacing).normalize() },
  ] as const;
  const pins = ends.map(({ face, out }) => face.clone().addScaledVector(out, stand));
  const [a, b] = [pins[0]!, pins[1]!];
  const along = b.clone().sub(a).normalize();
  for (const { face, out } of ends) {
    // The pin lies across the strut, so that both ends can swing.
    const pin = along.clone().cross(out).normalize();
    const up = out.clone().cross(pin);
    const bracket = new Bench(parts, bench.inside({ position: face, facing: out, up }));
    bracket.add(
      'hard',
      softBox([radius * 2.7, radius * 6.4, 0.012], [0, 0, 0.005], 0.009),
      PALETTE.fitting,
    );
    for (const side of [-1, 1])
      bracket.add('fittings', bolt(0, side * radius * 2.4, 0.011, radius * 0.5), PALETTE.steel);
    const ear = new Shape();
    const r = radius * 0.95;
    ear.moveTo(-r * 1.25, 0);
    ear.lineTo(r * 1.25, 0);
    ear.lineTo(r, stand);
    ear.absarc(0, stand, r, 0, Math.PI, false);
    ear.closePath();
    const thick = radius * 0.3;
    for (const side of [-1, 1]) {
      const x = side * radius * 0.85;
      bracket.add(
        'hard',
        place(
          new ExtrudeGeometry(ear, { depth: thick, bevelEnabled: false, curveSegments: 14 }),
          [x - thick / 2, 0, 0.008],
          // The outline's height becomes the direction out of the wall.
          [Math.PI / 2, Math.PI / 2, 0],
        ),
        PALETTE.fitting,
      );
      bracket.add(
        'fittings',
        hexagon(v(x + side * (thick / 2), 0, stand), v(side, 0, 0), radius * 0.55, radius * 0.3),
        PALETTE.steel,
      );
    }
    // The eye of the strut turns between the two ears.
    bracket.add(
      'fittings',
      rod(v(-radius * 0.6, 0, stand), v(radius * 0.6, 0, stand), radius * 0.82, 20),
      PALETTE.steel,
    );
  }
  const length = a.distanceTo(b);
  const at = (meters: number): Vector3 => a.clone().addScaledVector(along, meters);
  const barrel = length * 0.55;
  const piece = (from: number, to: number, r: number, paint: Paint): void =>
    bench.add('fittings', rod(at(from), at(to), r, 20), paint);
  piece(0, radius * 2.6, radius * 0.5, PALETTE.steel);
  piece(radius * 2.1, radius * 2.7, radius * 1.02, PALETTE.steel);
  piece(radius * 2.6, barrel, radius, PALETTE.fitting);
  piece(barrel - 0.004, barrel + radius * 0.8, radius * 0.9, PALETTE.steel);
  piece(barrel, length, radius * 0.5, PALETTE.steel);
  piece(length - radius * 2.4, length - radius * 0.7, radius * 0.72, PALETTE.steel);
}

export interface GrabRailOptions extends PartOptions {
  /** Between the two feet. */
  length?: number;
  /** Clearance for a gloved hand. */
  stand?: number;
  radius?: number;
  paint?: Paint;
  /** Above 1 it gets more sides, for a rail that is seen from an arm's length. */
  detail?: number;
}

/** A bar for a gloved hand. Origin: its middle, on the wall. It runs along y; `turn` lays it down. */
export function grabRail(parts: PartBin, options: GrabRailOptions): void {
  const { length = 0.7, stand = 0.085, radius = 0.02, paint = PALETTE.accent } = options;
  const { detail = 1 } = options;
  const turns = Math.round(8 * detail);
  const bench = new Bench(parts, options);
  const bend = Math.min(stand * 0.65, 0.055);
  const path: Vector3[] = [];
  for (const side of [-1, 1]) {
    const half = [v(0, (side * length) / 2, -0.01)];
    for (let i = 0; i <= turns; i += 1) {
      const angle = (i / turns) * (Math.PI / 2);
      half.push(
        v(
          0,
          side * (length / 2 - bend * (1 - Math.cos(angle))),
          stand - bend + bend * Math.sin(angle),
        ),
      );
    }
    path.push(...(side < 0 ? half : half.reverse()));
  }
  bench.add('grip', rope(path, radius, Math.round(14 * detail)), paint);
  for (const side of [-1, 1]) {
    const y = (side * length) / 2;
    bench.add(
      'fittings',
      stud(v(0, y, 0), OUT, radius * 2.4, 0.011, Math.round(24 * detail)),
      PALETTE.steel,
    );
    for (const x of [-1, 1])
      bench.add('fittings', bolt(x * radius * 1.65, y, 0.011, 0.0075), PALETTE.steel);
  }
}

export interface LampStripOptions extends PartOptions {
  length?: number;
  width?: number;
  height?: number;
  paint?: Paint;
}

/** A light sunk into a housing with round ends. Origin: its middle, on the surface; shines to +z. */
export function lampStrip(parts: PartBin, options: LampStripOptions): void {
  const { length = 0.56, width = 0.13, height = 0.045 } = options;
  const bench = new Bench(parts, options);
  const radius = width / 2;
  const shape = { width: length, height: width, radius, cornerSteps: 10 };
  const edge = Math.min(0.022, width * 0.2);
  bench.add(
    'hard',
    profileRing(
      shape,
      [
        [0, -0.004],
        [0, height - 0.01],
        [-0.004, height - 0.003],
        [-0.01, height],
        [-edge, height],
        [-edge - 0.004, height - 0.014],
      ],
      flat,
      { orient: false },
    ),
    options.paint ?? wornEdges(PALETTE.fitting),
  );
  // Set back, so that it does not blind somebody who stands beside it.
  bench.add(
    'glow',
    profileRing(shape, [[-edge - 0.002, height - 0.012]], flat, { capEnd: true, orient: false }),
    PALETTE.linen,
  );
}

export interface SlattedDeckOptions extends PartOptions {
  width: number;
  depth: number;
  /** Distance from board to board. */
  pitch?: number;
  thickness?: number;
  /** Corners at the wall and at the free edge. */
  innerRadius?: number;
  outerRadius?: number;
  /** Width of the frame at the sides, and at the front and back. */
  sideRim?: number;
  endRim?: number;
  /** Place across the deck where boots have worn a paler path. */
  wornAt?: number;
  framePaint?: Paint;
}

/**
 * Boards of one length inside a frame, flush with it. Origin: middle of the edge at the wall, at
 * the height of the top. The deck lies along +z, y is up. Sand falls through its gaps.
 */
export function slattedDeck(parts: PartBin, options: SlattedDeckOptions): void {
  const { width, depth, thickness = 0.075, innerRadius = 0.03, outerRadius = 0.03 } = options;
  const { pitch = 0.17, sideRim = 0.1, endRim = 0.1, wornAt } = options;
  const { framePaint = PALETTE.shell } = options;
  const bench = new Bench(parts, options);
  const bevel = 0.008;
  const frame = new Shape();
  const half = width / 2 - bevel;
  const [near, far] = [bevel, depth - bevel];
  const [ri, ro] = [Math.max(0.004, innerRadius), Math.max(0.004, outerRadius)];
  frame.absarc(half - ri, near + ri, ri, -Math.PI / 2, 0, false);
  frame.absarc(half - ro, far - ro, ro, 0, Math.PI / 2, false);
  frame.absarc(-half + ro, far - ro, ro, Math.PI / 2, Math.PI, false);
  frame.absarc(-half + ri, near + ri, ri, Math.PI, Math.PI * 1.5, false);
  frame.closePath();
  const inner = { width: width - sideRim * 2, depth: depth - endRim * 2 };
  frame.holes.push(
    new Shape(
      roundedRectangle(inner.width + bevel * 2, inner.depth + bevel * 2, 0.02, 3)
        .map((p) => p.add(new Vector2(0, depth / 2)))
        .reverse(),
    ),
  );
  // The outline is drawn from above, so its y axis is the depth of the deck.
  bench.add(
    'hard',
    place(
      new ExtrudeGeometry(frame, {
        depth: thickness - bevel * 2,
        bevelSize: bevel,
        bevelThickness: bevel,
        bevelSegments: 2,
        curveSegments: stepsFor(Math.max(ri, ro)),
      }),
      [0, -bevel, 0],
      [Math.PI / 2, 0, 0],
    ),
    framePaint,
  );
  const gap = 0.016;
  const count = Math.max(1, Math.round(inner.depth / pitch));
  const step = (inner.depth - gap) / count;
  for (let i = 0; i < count; i += 1) {
    const z = endRim + gap + i * step + (step - gap) / 2;
    const board = shade(PALETTE.canvasSoil, 0.66 + 0.07 * Math.sin(i * 2.4));
    bench.add(
      'hard',
      softBox([inner.width - 0.016, 0.034, step - gap], [0, -0.02, z], 0.009),
      (position) =>
        wornAt === undefined
          ? board
          : blend(
              board,
              PALETTE.canvasSoil,
              0.55 * Math.exp(-(((position.x - wornAt) / 0.5) ** 2)),
            ),
    );
    // One screw at each end, over the bearers.
    for (const side of [-1, 1])
      bench.add(
        'fittings',
        stud(v(side * (inner.width / 2 - 0.06), -0.0035, z), v(0, 1, 0), 0.009, 0.0025, 8),
        PALETTE.steel,
      );
  }
  for (const side of [-1, 1])
    bench.add(
      'hard',
      softBox(
        [0.05, 0.03, inner.depth + 0.03],
        [side * (inner.width / 2 - 0.06), -0.052, depth / 2],
        0.006,
      ),
      PALETTE.fitting,
    );
}

export interface StepsOptions extends PartOptions {
  /** From the ground to the floor that the steps lead to. */
  height: number;
  width?: number;
  /** Treads between the ground and the floor. By default, no step is higher than 20 cm. */
  count?: number;
  run?: number;
  handrail?: 'left' | 'right' | 'both' | 'none';
  paint?: Paint;
}

/** Steps between two cheeks. Origin: on the ground below the upper edge; they go down toward +z. */
export function steps(parts: PartBin, options: StepsOptions): void {
  const { height, width = 1.1, run = 0.3, handrail = 'none', paint = PALETTE.shell } = options;
  const { count = Math.max(1, Math.ceil(height / 0.2) - 1) } = options;
  const bench = new Bench(parts, options);
  const rise = height / (count + 1);
  const end = count * run + 0.02;
  // Each tread is a shallow tray with a rolled nose.
  for (let i = 1; i <= count; i += 1) {
    const y = height - i * rise;
    const z = (i - 0.5) * run;
    bench.add(
      'hard',
      softBox([width - 0.06, 0.04, run + 0.01], [0, y - 0.02, z], 0.014, [0, 0, 0], 2),
      PALETTE.canvasSoil,
    );
    bench.add(
      'hard',
      softBox([width - 0.06, 0.05, 0.03], [0, y - 0.022, i * run], 0.013, [0, 0, 0], 2),
      paint,
    );
  }
  const band = 0.22;
  const slope = rise / run;
  const foot = -0.03;
  const cheek = new Shape();
  cheek.moveTo(0.006, height - 0.03);
  cheek.lineTo(end, height - 0.03 - slope * (end - 0.006) + 0.05);
  cheek.lineTo(end, foot);
  const under = height - 0.03 - band - slope * (end * 0.45);
  if (under > 0.02) {
    const meets = Math.min(end - 0.12, (height - 0.03 - band - foot) / slope);
    cheek.lineTo(meets, foot);
    cheek.lineTo(0.006, height - 0.03 - band);
  } else {
    cheek.lineTo(end * 0.45, foot);
    cheek.lineTo(0.006, Math.max(0.05, height - 0.03 - band));
  }
  cheek.closePath();
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - 0.015);
    // The outline's x axis is the way down. A quarter turn lays it along z.
    bench.add(
      'hard',
      place(
        new ExtrudeGeometry(cheek, {
          depth: 0.022,
          bevelSize: 0.004,
          bevelThickness: 0.004,
          bevelSegments: 2,
        }).translate(0, 0, -0.011),
        [x, 0, 0],
        [0, -Math.PI / 2, 0],
      ),
      paint,
    );
    for (let i = 1; i <= count; i += 1)
      for (const dz of [-0.07, 0.07])
        bench.add(
          'fittings',
          hexagon(
            v(x + side * 0.0145, height - i * rise - 0.022, (i - 0.5) * run + dz),
            v(side, 0, 0),
            0.012,
            0.009,
          ),
          PALETTE.steel,
        );
    if (handrail === 'both' || handrail === (side < 0 ? 'left' : 'right'))
      addHandrail(bench, x + side * 0.035, side, { height, slope, end });
  }
}

/** Posts bolted to the outside of a cheek, and one bent tube that a hand can follow down. */
function addHandrail(
  bench: Bench,
  x: number,
  side: number,
  stairs: { height: number; slope: number; end: number },
): void {
  const { height, slope, end } = stairs;
  const line = (z: number): number => height + 0.92 - slope * z;
  const [first, last] = [0.05, end - 0.06];
  for (const z of [first, last]) {
    const low = height - 0.03 - slope * z - 0.13;
    bench.add('hard', rod(v(x, low, z), v(x, line(z), z), 0.017, 16), PALETTE.fitting);
    bench.add(
      'hard',
      softBox([0.03, 0.12, 0.055], [x - side * 0.008, low + 0.055, z], 0.012, [0, 0, 0], 2),
      PALETTE.fitting,
    );
    for (const dy of [0.028, 0.082])
      bench.add(
        'fittings',
        hexagon(v(x + side * 0.014, low + dy, z), v(side, 0, 0), 0.011, 0.012),
        PALETTE.steel,
      );
  }
  const low = line(end + 0.1);
  bench.add(
    'grip',
    rope(
      [
        v(x, line(0) - 0.1, -0.03),
        v(x, line(0) - 0.05, -0.038),
        v(x, line(0) - 0.01, -0.025),
        v(x, line(0), 0),
        v(x, line(end * 0.5), end * 0.5),
        v(x, low + 0.004, end + 0.1),
        v(x, low - 0.02, end + 0.122),
        v(x, low - 0.055, end + 0.125),
        v(x, low - 0.09, end + 0.105),
      ],
      0.02,
      18,
    ),
    PALETTE.accent,
  );
}

export interface BottleOptions extends PartOptions {
  /** Below 1 round pieces get fewer sides, for a bottle that stands back in a bay. */
  detail?: number;
  /** To the top of the valve. */
  height?: number;
  radius?: number;
  paint?: Paint;
  /** Heights of the straps. */
  straps?: readonly number[];
  /** Distance from the axis to the wall behind it (-z), where the straps are fixed. */
  strapTo?: number;
}

/** A gas bottle with its valve, strapped to a wall. Origin: middle of its foot; y is up. */
export function bottle(parts: PartBin, options: BottleOptions): void {
  const { height = 0.96, radius = 0.155, paint = PALETTE.linen, detail = 1 } = options;
  const sides = (full: number): number => Math.max(6, Math.round(full * detail));
  const { straps = [height * 0.2, height * 0.58], strapTo = radius + 0.03 } = options;
  const bench = new Bench(parts, options);
  const shoulder = height - 0.17 - radius * 0.75;
  const outline: [number, number][] = [
    ...Array.from({ length: 7 }, (_, i): [number, number] => {
      const angle = (i / 6) * (Math.PI / 2);
      return [radius * (0.62 + 0.38 * Math.sin(angle)), radius * 0.45 * (1 - Math.cos(angle))];
    }),
    [radius, shoulder * 0.5],
    [radius, shoulder],
  ];
  for (let i = 1; i <= 8; i += 1) {
    const angle = (i / 8) * (Math.PI / 2) * 0.86;
    outline.push([radius * Math.cos(angle), shoulder + radius * 0.75 * Math.sin(angle)]);
  }
  const neck = shoulder + radius * 0.75;
  const upright = (z: number): [number, number, number] => [0, z, 0];
  bench.add(
    'hard',
    place(smoothTurned(outline, sides(40)), upright(0), [-Math.PI / 2, 0, 0]),
    (position) => (typeof paint === 'function' ? paint(position, OUT, 0) : paint),
  );
  // Foot ring, neck ring, valve body, and outlet.
  bench.add('hard', rod(v(0, -0.004, 0), v(0, 0.018, 0), radius * 0.8, sides(28)), PALETTE.fitting);
  bench.add('fittings', rod(v(0, neck - 0.02, 0), v(0, neck + 0.03, 0), 0.036, 20), PALETTE.steel);
  bench.add('fittings', rod(v(0, neck, 0), v(0, height - 0.03, 0), 0.02, 16), PALETTE.steel);
  bench.add('fittings', hexagon(v(0, neck + 0.045, 0), v(0, 1, 0), 0.03, 0.04), PALETTE.steel);
  bench.add(
    'fittings',
    rod(v(0, neck + 0.066, 0), v(0, neck + 0.066, 0.062), 0.013, 14),
    PALETTE.steel,
  );
  bench.add('fittings', hexagon(v(0, neck + 0.066, 0.05), OUT, 0.019, 0.018), PALETTE.steel);
  // A hand wheel with five lobes, so that a glove does not slip.
  const wheel = (scale: number): Vector3[] =>
    Array.from({ length: sides(30) }, (_, i) => {
      const angle = (i / sides(30)) * Math.PI * 2;
      const r = (0.041 + 0.0045 * Math.cos(angle * 5)) * scale;
      return v(Math.cos(angle) * r, 0, Math.sin(angle) * r);
    });
  bench.add(
    'grip',
    gridSurface(
      [
        [0.001, -0.026],
        [0.9, -0.026],
        [1, -0.021],
        [1, -0.007],
        [0.9, 0],
        [0.45, 0],
        [0.4, -0.005],
        [0.001, -0.005],
      ].map(([scale, y]) => wheel(scale!).map((p) => p.setY(height + y!))),
      { closed: true, flip: true },
    ),
    PALETTE.accent,
  );
  const out = radius + 0.001;
  for (const y of straps) {
    // The band leaves the wall, runs around the front, and returns.
    const loops: Vector3[][] = [[], []];
    const lay = (x: number, z: number, nx: number, nz: number): void => {
      loops[0]!.push(v(x, y - 0.022, z), v(x, y + 0.022, z));
      loops[1]!.push(v(nx, 0, nz));
    };
    lay(-out, -strapTo, -1, 0);
    for (let i = 0; i <= sides(24); i += 1) {
      const angle = Math.PI - (i / sides(24)) * Math.PI;
      lay(Math.cos(angle) * out, Math.sin(angle) * out, Math.cos(angle), Math.sin(angle));
    }
    lay(out, -strapTo, 1, 0);
    const outward = loops[1]!;
    const row = (offset: number, lift: number): Vector3[] =>
      outward.map((n, i) => loops[0]![i * 2 + offset]!.clone().addScaledVector(n, lift));
    bench.add(
      'hard',
      gridSurface([row(0, -0.004), row(0, 0.007), row(1, 0.007), row(1, -0.004)], { flip: true }),
      PALETTE.webbing,
    );
    for (const side of [-1, 1])
      bench.add(
        'hard',
        softBox([0.034, 0.06, 0.014], [side * (out + 0.01), y, -strapTo + 0.007], 0.0085),
        PALETTE.fitting,
      );
    bench.add(
      'fittings',
      softBox([0.05, 0.056, 0.012], [0, y, out + 0.009], 0.0085),
      PALETTE.steel,
    );
  }
}

export interface HoseReelOptions extends PartOptions {
  /** Below 1 the hose and the rims get fewer steps, for a reel that hangs back in a bay. */
  detail?: number;
  radius?: number;
  /** From the wall to the front rim. */
  depth?: number;
  hosePaint?: Paint;
  /** How far below the hub the hose ends in its coupling; 0 leaves the end out. */
  tail?: number;
}

/** A hose on a reel: back plate, drum, coils, open front rim, hub, and crank. Origin: hub, on the wall. */
export function hoseReel(parts: PartBin, options: HoseReelOptions): void {
  const { radius = 0.19, depth = 0.17, hosePaint = PALETTE.wool, detail = 1 } = options;
  const lap = Math.round(26 * detail);
  const sides = Math.max(5, Math.round(8 * detail));
  const { tail = radius + 0.05 } = options;
  const bench = new Bench(parts, options);
  const back = 0.045;
  const front = depth - 0.008;
  const hose = 0.0145;
  bench.add('hard', stud(v(0, 0, 0), OUT, radius * 0.42, 0.012, 32), PALETTE.fitting);
  bench.add('hard', rod(v(0, 0, 0), v(0, 0, back), radius * 0.2, 20), PALETTE.fitting);
  bench.add('hard', stud(v(0, 0, back - 0.006), OUT, radius, 0.01, 48), PALETTE.shellDark);
  bench.add('hard', rod(v(0, 0, back), v(0, 0, front), radius * 0.5, 32), PALETTE.fitting);
  // Hose in one screw line over an inner layer.
  const width = front - back - 0.016;
  const turns = Math.max(2, Math.floor(width / (hose * 2.04)));
  const wound = radius * 0.8;
  const coil: Vector3[] = [];
  for (let i = 0; i <= turns * lap; i += 1) {
    const angle = -(i / lap) * Math.PI * 2;
    const z = back + 0.008 + hose + (width - hose * 2) * (i / (turns * lap));
    coil.push(v(Math.cos(angle) * wound, Math.sin(angle) * wound, z));
  }
  // The layers below it show at the front as a spiral.
  const laps = Math.max(1, Math.ceil((wound - hose * 0.5 - radius * 0.5) / (hose * 2.04)));
  const spiral = Array.from({ length: laps * lap + 1 }, (_, i) => {
    const angle = -(i / lap) * Math.PI * 2;
    // It comes out of the drum and ends where the outer layer leaves for the coupling.
    const buried = Math.max(0, 1 - i / 7) * hose * 2;
    const r = wound - hose * 2.04 * (laps - i / lap) - buried;
    return v(Math.cos(angle) * r, Math.sin(angle) * r, back + 0.008 + width - hose * 1.15);
  });
  bench.add('hard', rope(spiral, hose, sides), hosePaint);
  bench.add('hard', rod(v(0, 0, back), v(0, 0, back + width * 0.8), wound - 0.006, 32), (p, n, i) =>
    shade(typeof hosePaint === 'function' ? hosePaint(p, n, i) : hosePaint, 0.4),
  );
  // The end leaves the drum at the side and hangs down behind the front rim, coupling below.
  const z = back + 0.008 + width - hose;
  if (tail > 0) coil.push(...[0.03, 0.06, radius, tail].map((down) => v(wound, -down, z)));
  bench.add('hard', rope(coil, hose, sides), hosePaint);
  const rim = smoothTurned(
    Array.from({ length: 9 }, (_, i) => {
      const angle = Math.PI + (i / 8) * Math.PI * 2;
      return [radius * 0.985 + Math.cos(angle) * 0.0085, front + Math.sin(angle) * 0.0085] as const;
    }),
    48,
  );
  // The front rim is open, so that one sees how much hose is left.
  bench.add('fittings', rim, PALETTE.steel);
  for (let spoke = 0; spoke < 3; spoke += 1) {
    const angle = Math.PI / 2 + (spoke / 3) * Math.PI * 2;
    bench.add(
      'fittings',
      rod(
        v(0, 0, front),
        v(Math.cos(angle) * radius * 0.98, Math.sin(angle) * radius * 0.98, front),
        0.0075,
        10,
      ),
      PALETTE.steel,
    );
  }
  bench.add('fittings', stud(v(0, 0, front - 0.012), OUT, radius * 0.24, 0.026, 28), PALETTE.steel);
  bench.add('fittings', bolt(0, 0, front + 0.014, radius * 0.08), PALETTE.steel);
  // A knob on one spoke turns the reel.
  const knob = v(-Math.cos(Math.PI / 6) * radius * 0.7, -radius * 0.35, front);
  bench.add('grip', rod(knob, knob.clone().setZ(front + 0.05), 0.013, 16), PALETTE.rubber);
  if (tail > 0) {
    const at = (down: number): Vector3 => v(wound, -down, z);
    bench.add('fittings', rod(at(tail - 0.02), at(tail + 0.014), hose * 1.3, 18), PALETTE.steel);
    bench.add('grip', rod(at(tail + 0.012), at(tail + 0.066), hose * 1.6, 10), PALETTE.accent);
    bench.add('fittings', rod(at(tail + 0.066), at(tail + 0.08), hose * 1.2, 18), PALETTE.steel);
  }
}

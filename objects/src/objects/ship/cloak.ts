import {
  BufferAttribute,
  type BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  LinearFilter,
  Mesh,
  RGBAFormat,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { SurfaceKit } from '../../kit/surfaces';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, rope, smoothstep } from '../../kit/shapes';
import { deltaRing, lacing, type Spot, stitches, strap } from '../../kit/soft-parts';
import { basePoint, cloakAt, creaseAt, NECK_Y, SEAMS_V, STRAPS_U } from './cloak-form';
import { eyePlate, leadTo } from './fittings';
import { at3, FRAME, MAST } from './layout';

const SCORCH = new Color(0x6b4a33);

/** Grid lines that crowd toward each line, with a pair along the edges of its strap. */
function crowded(lines: readonly number[], steps: number): number[] {
  const stops = [lines[0]!];
  for (let bay = 0; bay + 1 < lines.length; bay += 1)
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      stops.push(
        lerp(lines[bay]!, lines[bay + 1]!, t - (Math.sin(t * Math.PI * 2) / (Math.PI * 2)) * 0.62),
      );
    }
  return stops;
}

/** The tip met the air first. The burn thins out downward in tongues between the straps. */
function burnt(point: Vector3, u: number, wear: number): number {
  const tongue = 0.5 + 0.5 * Math.sin(u * 41 + 2 * Math.sin(u * 17));
  const reach = NECK_Y - lerp(1.3, 2.9, wear) - tongue * 0.9;
  return smoothstep(reach, NECK_Y - 0.2, point.y) * lerp(0.45, 0.8, wear);
}

const US = crowded(STRAPS_U, 10);
const VS = crowded(SEAMS_V, 13);

/** Where the cloth goes into the roll, its hem is drawn up, so that it does not show in the cut end. */
const tucked = (u: number, v: number): number =>
  v - 0.05 * (1 - smoothstep(0.015, 0.075, u)) * smoothstep(0.82, 1, v);

/** Light behind the cloth: a lamp under the neck. Crates block it lower down, seams everywhere. */
function glowAt(u: number, v: number): number {
  const { y } = basePoint(u, v);
  const lamp = Math.exp(-(((y - 9.75) / 0.95) ** 2));
  return lamp * (1 - 0.85 * creaseAt(u, v)) * (0.6 + 0.4 * smoothstep(0, 0.12, u));
}

/** The cloth itself: painted per vertex by the burn and the seams, and lit from behind at night. */
export function createCloth(surfaces: SurfaceKit, wear: number, dust: number, glow: number): Mesh {
  const cloth = gridSurface(
    US.map((u) => VS.map((v) => cloakAt(u, tucked(u, v)).point)),
    { flip: true },
  );
  const position = cloth.getAttribute('position');
  const [colors, uvs] = [
    new Float32Array(position.count * 3),
    new Float32Array(position.count * 2),
  ];
  const size = 128;
  const texels = new Uint8Array(size * size * 4);
  const point = new Vector3();
  for (let i = 0; i < position.count; i += 1) {
    const [u, v] = [US[Math.floor(i / VS.length)]!, VS[i % VS.length]!];
    point.fromBufferAttribute(position, i);
    shade(blend(PALETTE.canvas, SCORCH, burnt(point, u, wear)), 1 - 0.2 * creaseAt(u, v)).toArray(
      colors,
      i * 3,
    );
    uvs.set([u, v], i * 2);
  }
  const [deep, bright] = [new Color(0.42, 0.13, 0.035), new Color(1, 0.56, 0.2)];
  for (let y = 0; y < size; y += 1)
    for (let x = 0; x < size; x += 1) {
      const light = glowAt((x + 0.5) / size, (y + 0.5) / size);
      const color = deep.clone().lerp(bright, light).multiplyScalar(light).convertLinearToSRGB();
      texels.set([color.r * 255, color.g * 255, color.b * 255, 255], (y * size + x) * 4);
    }
  const map = new DataTexture(texels, size, size, RGBAFormat);
  map.colorSpace = SRGBColorSpace;
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  cloth.setAttribute('color', new BufferAttribute(colors, 3));
  cloth.setAttribute('uv', new BufferAttribute(uvs, 2));
  const mesh = new Mesh(
    cloth,
    surfaces.createSurface({
      vertexColors: true,
      side: DoubleSide,
      roughness: 0.86,
      dust,
      dustBandMeters: 0.5,
      variation: 0.18,
      emissive: new Color(1, 1, 1),
      emissiveMap: map,
      emissiveIntensity: glow,
    }),
  );
  mesh.name = 'cloak';
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** What is sewn to the cloth: the rolled half, the straps, and the corded hem. */
export function addCloak(parts: PartBin, wear: number, seed: number): void {
  addRoll(parts, wear);
  addLacing(parts);
  addStraps(parts);
  addRepair(parts, seed);
  // The hem is sewn over a cord, which gives the cloth its thickness.
  parts.add(
    'canvas',
    rope(
      US.map((u) => cloakAt(u, tucked(u, 1)).point),
      0.035,
      10,
    ),
    PALETTE.rope,
  );
  parts.add(
    'canvas',
    rope(
      VS.map((v) => cloakAt(1, v).point),
      0.03,
      8,
    ),
    PALETTE.rope,
  );
}

const ROLL_TIES = [0.3, 0.445, 0.59, 0.735, 0.9] as const;
/** The roll is oval: it lies on the load and sags. */
const OVAL = { out: 0.88, aside: 1.08 };
/** Length of the roll, for distances along it. */
const ROLL_METERS = 9.8;

interface RollSection {
  center: Vector3;
  radius: number;
  out: Vector3;
  aside: Vector3;
}

/** Middle line of the roll: it lies on the edge of the cloak and thickens with the cloth in it. */
function rollAt(v: number): RollSection {
  const { point, normal } = cloakAt(0, v);
  const next = cloakAt(0, Math.min(1, v + 0.01)).point;
  const before = cloakAt(0, Math.max(0, v - 0.01)).point;
  const along = next.sub(before).normalize();
  const aside = along.clone().cross(normal).normalize();
  const radius = lerp(0.022, 0.36, smoothstep(0.01, 0.78, v)) * (1 - 0.06 * smoothstep(0.88, 1, v));
  return { center: point.addScaledVector(normal, radius * 0.6), radius, out: normal, aside };
}

const onRoll = ({ center, out, aside }: RollSection, angle: number, radius: number): Vector3 =>
  center
    .clone()
    .addScaledVector(out, Math.sin(angle) * radius * OVAL.out)
    .addScaledVector(aside, Math.cos(angle) * radius * OVAL.aside);

/**
 * Surface of the roll. A tie bites into it over a hand's width; creases run out from the bite and
 * die away, and slack folds wind around the whole roll as the cloth was turned.
 */
function rollRadius(v: number, angle: number, radius: number): number {
  let away = Infinity;
  let index = 0;
  ROLL_TIES.forEach((tie, i) => {
    const meters = Math.abs(v - tie) * ROLL_METERS;
    if (meters < away) [away, index] = [meters, i];
  });
  const full = smoothstep(0.08, 0.3, radius);
  // Round at the strap itself, and a long slack swelling beyond it: cloth never kinks.
  const bite = 0.1 * Math.exp(-((away / 0.19) ** 2)) + 0.13 * Math.exp(-((away / 0.46) ** 2));
  const phase = index * 1.9;
  const creases =
    0.075 *
    smoothstep(0.02, 0.14, away) *
    Math.exp(-((away / 0.34) ** 2)) *
    (Math.sin(angle * 7 + phase) + 0.45 * Math.sin(angle * 11 + phase * 2.3));
  const winding =
    0.05 * Math.sin(angle * 2 + v * 21) +
    0.03 * Math.sin(angle * 3 - v * 34 + phase) +
    0.018 * Math.sin(angle * 5 + v * 58);
  const slack = 0.03 * Math.sin(v * 26 + 1);
  const free = 1 - Math.exp(-away / 0.16);
  // The seams of the quilting run on around the roll.
  const seam = Math.min(...SEAMS_V.slice(1, -1).map((line) => Math.abs(v - line))) * ROLL_METERS;
  const pressed = 0.05 * Math.exp(-((seam / 0.035) ** 2)) * free;
  return radius * (1 - bite + full * (creases + (winding + slack) * free) - pressed);
}

/** Thickness of one turn of the quilt, and the place of its edge around the roll. */
const LAP = 0.075;
const lapAngle = (v: number): number => lerp(0.2, 0.72, smoothstep(0.2, 1, v)) * Math.PI;

/** Folded back, the cloak shows its lining. */
const LINING = blend(PALETTE.canvas, PALETTE.ballast, 0.75);

/** The last turn lies on the one below it, so the roll loses one thickness on the way around. */
const lapLift = (section: RollSection, share: number): number =>
  LAP * smoothstep(0.1, 0.34, section.radius) * (1 - share);

/** The end is cut at a slant, so that it looks outward and shows how the quilt is wound. */
const SLANT = 0.62;
const slantOf = (v: number): number => SLANT * smoothstep(0.915, 1, v);

function addRoll(parts: PartBin, wear: number): void {
  const ties = [0, ...ROLL_TIES, 1];
  // Under the shoulder the roll is no thicker than an arm and needs fewer rings.
  const vs = ties
    .slice(0, -1)
    .flatMap((tie, i) => crowded([tie, ties[i + 1]!], i === 0 ? 7 : 13).slice(i === 0 ? 0 : 1));
  const sides = 34;
  // The last turn ends in a corded edge, which winds slowly around the front of the roll.
  const rows = vs.map((v) => {
    const section = rollAt(v);
    const along = alongRoll(section);
    return Array.from({ length: sides + 2 }, (_, i) => {
      const share = Math.max(0, i - 1) / sides;
      const angle = lapAngle(v) - share * Math.PI * 2;
      const lift = i === 0 ? -0.01 : lapLift(section, share);
      const radius = rollRadius(v, angle, section.radius) + lift;
      return onRoll(section, angle, radius).addScaledVector(
        along,
        -slantOf(v) * Math.sin(angle) * radius,
      );
    });
  });
  parts.add('roll', gridSurface(rows), (point) => blend(LINING, SCORCH, burnt(point, 0.02, wear)));
  const cord = shade(PALETTE.rope, 0.95);
  const edge = rows.map((row) => row[1]!);
  parts.add(
    'canvas',
    rope(edge.slice(5), (t) => 0.02 * smoothstep(0, 0.12, t) + 0.002, 7),
    cord,
  );
  addRollEnd(parts);
  for (const tie of ROLL_TIES) addRollTie(parts, tie);
}

/** Down along the roll. */
function alongRoll({ out, aside }: RollSection): Vector3 {
  const along = out.clone().cross(aside).normalize();
  return along.y > 0 ? along.negate() : along;
}

/** The cut end: the quilt lies in tight turns, each one a cushion between two corded seams. */
function addRollEnd(parts: PartBin): void {
  const end = rollAt(1);
  const along = alongRoll(end);
  const turns = (end.radius + LAP) / LAP - 1.15;
  const steps = Math.round(turns * 24);
  /** `across` runs from the outer face of a turn (0) to its inner face (1). */
  const place = (turn: number, across: number, depth: number): Vector3 => {
    const angle = lapAngle(1) - turn * Math.PI * 2;
    const scale = rollRadius(1, angle, end.radius) / end.radius;
    const radius = Math.max(0.004, scale * (end.radius + LAP * (1 - turn - across)));
    return onRoll(end, angle, radius).addScaledVector(
      along,
      -SLANT * Math.sin(angle) * radius - depth,
    );
  };
  const profile = [
    [0, 0.0],
    [0.1, -0.012],
    [0.28, -0.026],
    [0.5, -0.031],
    [0.72, -0.024],
    [0.88, -0.004],
    [0.97, 0.035],
    [1, 0.05],
  ] as const;
  const stops = Array.from({ length: steps + 1 }, (_, i) => (i / steps) * turns);
  parts.add(
    'roll',
    orientAlong(
      stops.map((turn) => profile.map(([across, depth]) => place(turn, across, depth))),
      along,
    ),
    (_p, _n, index) =>
      shade(LINING, [0.8, 0.95, 1.04, 1.06, 1, 0.82, 0.5, 0.36][index % profile.length]!),
  );
  parts.add(
    'canvas',
    rope(
      stops.map((turn) => place(turn, 0.03, -0.006)),
      0.0135,
      7,
    ),
    shade(PALETTE.rope, 0.95),
  );
  holdRoll(parts, end, along);
}

/** A grid of rows whose faces look the way `out` points. */
function orientAlong(rows: Vector3[][], out: Vector3): BufferGeometry {
  const [a, b, c] = [rows[0]![2]!, rows[1]![2]!, rows[0]![3]!];
  const face = c.clone().sub(a).cross(b.clone().sub(a));
  return gridSurface(rows, { flip: face.dot(out) < 0 });
}

/** A strap from under the last tie holds the roll down on the block of the front leg. */
function holdRoll(parts: PartBin, end: RollSection, along: Vector3): void {
  const angle = -Math.PI * 0.45;
  const spots = [0.885, 0.915, 0.945, 0.975].map((v): Spot => {
    const section = rollAt(v);
    const share = (lapAngle(v) - angle) / (Math.PI * 2);
    const radius = rollRadius(v, angle, section.radius) + lapLift(section, share) + 0.004;
    return {
      point: onRoll(section, angle, radius).addScaledVector(
        along,
        -slantOf(v) * Math.sin(angle) * radius,
      ),
      normal: section.out
        .clone()
        .multiplyScalar(Math.sin(angle))
        .addScaledVector(section.aside, Math.cos(angle)),
    };
  });
  const foot = at3(-FRAME.halfX - 0.095, FRAME.top - 0.12, 1.42);
  const pull = spots[3]!.point.clone().sub(foot);
  const ring = eyePlate(parts, {
    at: foot,
    facing: at3(-1, 0, 0),
    pull,
    across: end.out,
    strapWidth: 0.07,
    scale: 1.2,
    detail: 1,
  });
  strap(parts, leadTo(spots, ring, 0.12), {
    ring,
    stitched: false,
    buckle: 'cam',
    buckleMeters: 0.3,
    bendMeters: 0.06,
  });
}

/** Webbing around the roll, tightened in a buckle in front. The rest of it hangs down. */
function addRollTie(parts: PartBin, tie: number): void {
  const section = rollAt(tie);
  const from = Math.PI / 2 + 0.25;
  const overlap = 0.12 / section.radius;
  const total = Math.PI * 2 + overlap;
  const steps = 20;
  const loop: Spot[] = Array.from({ length: steps + 1 }, (_, i) => {
    const turn = (i / steps) * total;
    const angle = from - turn;
    // Where it overlaps, it lies on its own first turn.
    const lift = 0.003 + 0.013 * smoothstep(Math.PI * 2 - 0.35, Math.PI * 2, turn);
    const around = (lapAngle(tie) - angle) / (Math.PI * 2);
    const lap = lapLift(section, around - Math.floor(around));
    const point = onRoll(section, angle, rollRadius(tie, angle, section.radius) + lap + lift);
    const normal = section.out
      .clone()
      .multiplyScalar(Math.sin(angle) / OVAL.out)
      .addScaledVector(section.aside, Math.cos(angle) / OVAL.aside)
      .normalize();
    return { point, normal };
  });
  const last = loop[steps]!;
  const leaving = last.point
    .clone()
    .sub(loop[steps - 1]!.point)
    .normalize();
  const tail = 0.27;
  const down = at3(0, -1, 0);
  let point = last.point.clone();
  for (let i = 1; i <= 8; i += 1) {
    // It swings clear of the roll before it falls.
    const way = leaving
      .clone()
      .addScaledVector(last.normal, 0.75 * (1 - i / 8))
      .lerp(down, smoothstep(0, 0.85, i / 8))
      .normalize();
    point = point.clone().addScaledVector(way, tail / 8);
    const normal = last.normal.clone().addScaledVector(way, -last.normal.dot(way)).normalize();
    loop.push({ point, normal });
  }
  strap(parts, loop, {
    stitched: false,
    widthMeters: 0.07,
    buckle: 'cam',
    buckleMeters: tail + 0.07,
  });
}

/** Down the first meters, both edges of the cloak are laced to the mast, like skin to the ridge. */
function addLacing(parts: PartBin): void {
  const half = MAST.width / 2;
  const count = 9;
  const share = (i: number): number => i / (count - 1);
  const edge = Array.from({ length: count }, (_, i): Spot => {
    const v = lerp(0.055, 0.29, share(i));
    const section = rollAt(v);
    const angle = Math.PI - 0.7;
    const normal = section.out
      .clone()
      .multiplyScalar(Math.sin(angle))
      .addScaledVector(section.aside, Math.cos(angle))
      .normalize();
    return { point: onRoll(section, angle, section.radius + 0.004), normal };
  });
  const pins = edge.slice(0, -1).map(({ point }, i): Spot => ({
    point: at3(-half + 0.05, lerp(point.y, edge[i + 1]!.point.y, 0.5) + 0.05, half),
    normal: at3(0, 0, 1),
  }));
  lacing(parts, edge, pins, { cordRadius: 0.013, toHoles: 'pin', detail: 0.4 });
  const rear = Array.from({ length: count }, (_, i) =>
    cloakAt(0.985, lerp(0.055, 0.25, share(i)), 0.004),
  );
  const rearPins = rear.slice(0, -1).map(({ point }, i): Spot => ({
    point: at3(half - 0.05, lerp(point.y, rear[i + 1]!.point.y, 0.5) + 0.05, -half),
    normal: at3(0, 0, -1),
  }));
  lacing(parts, rear, rearPins, { cordRadius: 0.013, toHoles: 'pin', detail: 0.3 });
}

function addStraps(parts: PartBin): void {
  for (const u of STRAPS_U.slice(1, -1)) {
    const isFront = u < 0.35;
    const steps = isFront ? 28 : 20;
    const path = Array.from({ length: steps + 1 }, (_, i) =>
      cloakAt(u, i / steps, isFront ? 0.013 : 0.012),
    );
    const hem = path[steps]!;
    // From the hem each strap runs on to the edge of the frame, so the cloak is stretched, not hung.
    const foot = new Vector3(
      Math.max(-FRAME.halfX - 0.02, Math.min(0, hem.point.x + 0.6)),
      FRAME.top - 0.12,
      Math.max(-FRAME.halfZ - 0.02, Math.min(FRAME.halfZ + 0.02, hem.point.z)),
    );
    const pull = hem.point.clone().sub(foot);
    const across = pull.clone().cross(hem.normal);
    const ring = deltaRing(parts, { foot, pull, across, detail: 0.4 });
    strap(parts, leadTo(path, ring, 0.1), {
      stitched: false,
      ring,
      ...(isFront ? { buckle: 'cam' } : { foldBackMeters: 0 }),
      bendMeters: 0.05,
      buckleMeters: 0.42,
    });
  }
}

/** One tear from an earlier landing, closed with a patch of webbing cloth. */
function addRepair(parts: PartBin, seed: number): void {
  const u0 = 0.165 + 0.05 * seed;
  const v0 = 0.65 + 0.05 * seed;
  const [u1, v1] = [u0 + 0.037, v0 + 0.05];
  const patch = (a: number, b: number, lift: number): Spot =>
    cloakAt(lerp(u0, u1, a), lerp(v0, v1, b), lift);
  const cuts = Array.from({ length: 9 }, (_, i) => i / 8);
  parts.add(
    'canvas',
    gridSurface(
      cuts.map((a) => cuts.map((b) => patch(a, b, 0.008).point)),
      { flip: true },
    ),
    PALETTE.ballast,
  );
  const edge = [
    ...cuts.map((a) => patch(a, 0, 0.006)),
    ...cuts.map((b) => patch(1, b, 0.006)),
    ...cuts.map((a) => patch(1 - a, 1, 0.006)),
    ...cuts.map((b) => patch(0, 1 - b, 0.006)),
  ];
  parts.add(
    'canvas',
    rope(
      edge.map(({ point }) => point),
      0.006,
      6,
      true,
    ),
    shade(PALETTE.ballast, 0.85),
  );
  const inset = [
    ...cuts.map((a) => patch(lerp(0.07, 0.93, a), 0.07, 0.009)),
    ...cuts.map((b) => patch(0.93, lerp(0.07, 0.93, b), 0.009)),
    ...cuts.map((a) => patch(lerp(0.93, 0.07, a), 0.93, 0.009)),
    ...cuts.map((b) => patch(0.07, lerp(0.93, 0.07, b), 0.009)),
  ];
  stitches(parts, inset);
}

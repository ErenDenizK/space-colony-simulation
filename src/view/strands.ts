/**
 * Lines of light for an eye that sees rays and fields: where something comes from, which way it
 * goes, and where it ends. All places are in meters around the settlement, with y up.
 *
 * Every line stands for many. How far one gets is drawn from the values of the simulation, so
 * the share of lines that reach a height is the share of the dose that is left there.
 */

import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { clamp, smoothstep } from '../core/math.ts';
import { cosmicDose } from '../core/planet/physics.ts';
import type { Unseen } from '../core/planet/unseen.ts';
import { RandomStream } from '../core/random.ts';

type Color = readonly [number, number, number];

/** What comes from outside and does harm. */
const COMING: Color = [0.42, 0.2, 1];
/** The same where it strikes something. */
const STRIKING: Color = [1, 0.72, 1];
/** What holds it off. */
const HOLDING: Color = [0.06, 0.8, 0.62];

/** A house that people live in, as something that stands in the way of rays. */
export interface Home {
  middle: Vector3;
  /** Where a ray from a place in a direction hits it first, or null if it passes. */
  struck(from: Vector3, way: Vector3): Vector3 | null;
}

/** What the lines have to know about a planet as it is pictured. */
export interface Globe {
  radius: number;
  /** Distance of the settlement from the middle of the planet. */
  distance: number;
  /** Height at which the pictured air ends. */
  airTop: number;
  /** Share of the rays outside that is left at a height of the picture, in meters. */
  shareAt(height: number): number;
  /** Height of the ground above `radius`, in a direction from the middle of the planet. */
  groundIn(direction: Vector3): number;
}

function mix(a: Color, b: Color, share: number, strength: number): Color {
  return [0, 1, 2].map((i) => (a[i]! + (b[i]! - a[i]!) * share) * strength) as unknown as Color;
}

/** Collects soft ribbons that turn to the eye, and round spots that lie on the ground. */
class Ribbons {
  private readonly places: number[] = [];
  private readonly ways: number[] = [];
  private readonly forms: number[] = [];
  private readonly lights: number[] = [];
  private readonly corners: number[] = [];
  private lines = 0;

  /** A line is `angle` radians wide, however far away it is. */
  line(
    points: readonly Vector3[],
    angle: number,
    light: (share: number, index: number) => Color,
  ): void {
    const last = points.length - 1;
    if (last < 1) return;
    // Tells one line from the next, so that no two are woven alike.
    const own = (this.lines += 1) % 97;
    points.forEach((point, i) => {
      const way = points[Math.min(i + 1, last)]!.clone().sub(points[Math.max(i - 1, 0)]!);
      way.normalize();
      const color = light(i / last, i);
      for (const side of [-1, 1]) this.corner(point, way, [side, i / last, own, angle], color);
      if (i > 0) this.square(this.places.length / 3 - 4);
    });
  }

  spot(middle: Vector3, up: Vector3, size: number, color: Color): void {
    const aside = new Vector3(0.3, 0.1, 0.9).cross(up).normalize().multiplyScalar(size);
    const along = up.clone().cross(aside);
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const)
      this.corner(
        middle.clone().addScaledVector(aside, u).addScaledVector(along, v),
        up,
        [u, v, 0, 0],
        color,
      );
    this.square(this.places.length / 3 - 4);
  }

  /** A soft ball of light. A negative width tells the shader to turn it to the eye. */
  puff(middle: Vector3, size: number, color: Color): void {
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const)
      this.corner(middle, middle, [u, v, -size, 0], color);
    this.square(this.places.length / 3 - 4);
  }

  private corner(place: Vector3, way: Vector3, form: readonly number[], color: Color): void {
    this.places.push(place.x, place.y, place.z);
    this.ways.push(way.x, way.y, way.z);
    this.forms.push(...form);
    this.lights.push(...color);
  }

  private square(first: number): void {
    this.corners.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    const set = (name: string, values: number[], size: number): void => {
      geometry.setAttribute(name, new BufferAttribute(new Float32Array(values), size));
    };
    set('position', this.places, 3);
    set('way', this.ways, 3);
    set('form', this.forms, 4);
    set('light', this.lights, 3);
    geometry.setIndex(this.corners);
    return geometry;
  }
}

/** Some direction within a cone around another one. */
function within(random: RandomStream, middle: Vector3, sine: number): Vector3 {
  const u = new Vector3(0.31, 0.12, 0.94).cross(middle).normalize();
  const v = middle.clone().cross(u);
  const turn = random.between(0, 2 * Math.PI);
  const off = sine * Math.sqrt(random.uniform());
  return middle
    .clone()
    .multiplyScalar(Math.sqrt(1 - off * off))
    .addScaledVector(u, Math.cos(turn) * off)
    .addScaledVector(v, Math.sin(turn) * off);
}

/** Height below which only some share of the rays gets. */
function heightOf(share: number, globe: Globe): number {
  let [low, high] = [0, globe.airTop * 1.4];
  for (let i = 0; i < 24; i += 1) {
    const middle = (low + high) / 2;
    if (globe.shareAt(middle) < share) low = middle;
    else high = middle;
  }
  return low;
}

/** What a ray ends in, or nothing if the picture catches it on its way. */
type End = 'ground' | 'roof' | 'air' | null;

interface Ray {
  /** Straight up from where it ends, and back along the way it came. */
  up: Vector3;
  from: Vector3;
  head: Vector3;
  end: End;
  /** Length of the part that is drawn, and size of what happens at its end. */
  length: number;
  burst: number;
}

/** Sparks that fly off where a ray hits something solid. */
function drawSparks(
  ribbons: Ribbons,
  random: RandomStream,
  { up, head, burst }: Ray,
  color: Color,
  strength: number,
): void {
  for (let k = 0; k < 6; k += 1) {
    const way = within(random, up, 0.92).multiplyScalar(burst * random.between(0.25, 0.8));
    ribbons.line(
      [head, head.clone().addScaledVector(way, 0.5), head.clone().add(way)],
      0.001,
      (share) => mix(STRIKING, color, Math.min(1, share * 1.5), strength * (1 - share) ** 1.3),
    );
  }
}

/** What is left of a ray in air: lesser ones, which break in turn until nothing is left. */
function drawShower(
  ribbons: Ribbons,
  random: RandomStream,
  at: Vector3,
  way: Vector3,
  size: number,
  strength: number,
  age: number,
): void {
  const count = age === 0 ? random.integer(3, 6) : 2;
  for (let k = 0; k < count; k += 1) {
    const on = within(random, way, age === 0 ? 0.2 : 0.3);
    const far = at.clone().addScaledVector(on, size * random.between(0.35, 1));
    const split = age < 2 && random.uniform() < 0.75;
    ribbons.line([at, at.clone().lerp(far, 0.5), far], 0.0009, (share) =>
      mix(
        STRIKING,
        HOLDING,
        Math.min(1, (age + share) * 0.8),
        strength * (1 - share * (split ? 0.5 : 1)),
      ),
    );
    if (split) drawShower(ribbons, random, far, on, size * 0.62, strength * 0.45, age + 1);
  }
}

/**
 * One ray. Its head is bright and its trail thins out, so that one sees which way it flies. In air
 * it breaks into a shower of lesser ones. Without air it ends in the ground, which lights up, or
 * on a roof, which holds it off.
 */
function drawRay(ribbons: Ribbons, random: RandomStream, ray: Ray, close: boolean): void {
  const { up, from, head, end, length, burst } = ray;
  const strength = random.between(0.3, 1) ** 1.8;
  const start = head.clone().addScaledVector(from, length);
  const points = [0, 0.3, 0.6, 0.8, 0.93, 1].map((share) => start.clone().lerp(head, share));
  ribbons.line(points, 0.0014, (share) =>
    mix(COMING, STRIKING, share ** 6, strength * 1.5 * share ** 2.2),
  );
  if (end === null) return;
  if (end === 'air') {
    ribbons.puff(head, burst * 0.22, mix(COMING, HOLDING, 0.55, strength * 0.16));
    const way = from.clone().negate();
    if (close) drawShower(ribbons, random, head, way, burst, strength * 0.7, 0);
    return;
  }
  const above = head.clone().addScaledVector(up, burst * 0.03);
  if (end === 'roof') {
    ribbons.puff(above, burst * 0.75, mix(HOLDING, STRIKING, 0.15, 0.25 + strength * 0.5));
    ribbons.puff(above, burst * 0.2, mix(HOLDING, STRIKING, 0.7, 0.5 + strength));
    drawSparks(ribbons, random, ray, HOLDING, 0.5 + strength);
    return;
  }
  ribbons.spot(above, up, burst, mix(COMING, STRIKING, 0.1, strength * 0.4));
  ribbons.spot(above, up, burst * 0.3, mix(COMING, STRIKING, 0.7, strength * 0.8));
  if (close) drawSparks(ribbons, random, { ...ray, burst: burst * 0.35 }, COMING, strength);
}

/** Lowest place in the sky, as the sine of its height, where the end of a ray is shown. */
const LOWEST_BURST = 0.2;

/** The rays as somebody sees them who stands in the settlement. */
export function raysOverTown(unseen: Unseen, globe: Globe, homes: readonly Home[]): BufferGeometry {
  const ribbons = new Ribbons();
  const random = new RandomStream('rays over the town');
  const middle = new Vector3(0, -globe.distance, 0);
  const open = globe.shareAt(0);
  const fall = (head: Vector3, up: Vector3): void => {
    const from = within(random, up, 0.55);
    // A house in its way ends it early.
    let roof: Vector3 | null = null;
    for (const home of homes) {
      const hit = home.struck(head.clone().addScaledVector(from, 60), from.clone().negate());
      if (hit && (!roof || hit.dot(from) > roof.dot(from))) roof = hit;
    }
    const size = Math.hypot(head.x, head.z) + 110;
    drawRay(
      ribbons,
      random,
      {
        up,
        from,
        head: roof ?? head,
        end: roof ? 'roof' : 'ground',
        length: size * random.logBetween(0.4, 1.6),
        burst: roof ? random.between(1.6, 2.6) : size * random.logBetween(0.012, 0.05),
      },
      true,
    );
  };
  const count = Math.round((open > 0.5 ? 200 : 560) * Math.min(1.5, unseen.doseInSpace / 336));
  for (let i = 0; i < count; i += 1) {
    const share = random.uniform();
    const turn = random.between(0, 2 * Math.PI);
    const landed = share < open;
    const height = landed ? 0 : heightOf(share, globe);
    // Closer together near the town than far away, so that a picture of it is evenly full.
    const away = landed
      ? 10 + 2_400 * random.uniform() ** 1.6
      : random.logBetween(0.4, 2.5) * Math.max(height, 500);
    const up = new Vector3(Math.cos(turn) * away, globe.distance, Math.sin(turn) * away);
    up.normalize();
    const head = middle.clone().addScaledVector(up, globe.radius + globe.groundIn(up) + height);
    if (landed) {
      fall(head, up);
      continue;
    }
    const size = head.length();
    // One that ends low over the horizon would look as if it came down behind the hills.
    if (head.y < size * LOWEST_BURST) continue;
    drawRay(
      ribbons,
      random,
      {
        up,
        from: within(random, up, 0.6),
        head,
        end: 'air',
        length: size * random.logBetween(0.4, 1.5),
        // Straight overhead, a shower would rain past the eye and fill the picture.
        burst: size * random.logBetween(0.04, 0.12) * (1 - 0.8 * (head.y / size) ** 2),
      },
      true,
    );
  }
  // Rays fall on houses as on any other ground. Those are the ones that matter to people.
  for (const { middle: inside } of homes)
    if (random.uniform() < open) fall(inside.clone(), new Vector3(0, 1, 0));
  return ribbons.build();
}

/** Some direction, all of them equally likely. */
function anywhere(random: RandomStream): Vector3 {
  const y = random.between(-1, 1);
  const turn = random.between(0, 2 * Math.PI);
  const flat = Math.sqrt(1 - y * y);
  return new Vector3(Math.cos(turn) * flat, y, Math.sin(turn) * flat);
}

/** The rays as somebody sees them who looks at the whole planet. */
export function raysOverGlobe(unseen: Unseen, globe: Globe): BufferGeometry {
  const ribbons = new Ribbons();
  const random = new RandomStream('rays over the globe');
  const { radius } = globe;
  const middle = new Vector3(0, -globe.distance, 0);
  const count = Math.round(1_500 * Math.min(1.5, unseen.doseInSpace / 336));
  for (let i = 0; i < count; i += 1) {
    const up = anywhere(random);
    const share = random.uniform();
    const landed = share < globe.shareAt(0);
    const height = landed ? 0 : heightOf(share, globe);
    // They come from the whole sky, not only from straight above.
    const from = within(random, up, 0.96);
    const head = middle.clone().addScaledVector(up, radius + globe.groundIn(up) + height);
    const flying = random.uniform() < 0.4;
    if (flying) head.addScaledVector(from, radius * random.logBetween(0.15, 2));
    drawRay(
      ribbons,
      random,
      {
        up,
        from,
        head,
        end: flying ? null : landed ? 'ground' : 'air',
        length: radius * random.logBetween(0.12, 0.8),
        burst: radius * (landed ? random.logBetween(0.012, 0.05) : random.between(0.03, 0.07)),
      },
      false,
    );
  }
  // Most miss the planet and fly on. They tell that the rays are there with or without it.
  for (let i = 0; i < count * 0.7; i += 1) {
    const at = anywhere(random).multiplyScalar(random.between(1.1, 2.8));
    const from = anywhere(random);
    if (at.clone().addScaledVector(from, -at.dot(from)).length() < 1.08) continue;
    const head = middle.clone().addScaledVector(at, radius);
    const length = radius * random.logBetween(0.1, 0.5);
    drawRay(ribbons, random, { up: from, from, head, end: null, length, burst: 0 }, false);
  }
  return ribbons.build();
}

/** The rays that the field turns away before they reach the planet, most of them over the equator. */
export function raysTurned(unseen: Unseen, globe: Globe): BufferGeometry {
  const ribbons = new Ribbons();
  const random = new RandomStream('rays that turn away');
  const { radius } = globe;
  const middle = new Vector3(0, -globe.distance, 0);
  const turned = 1 - unseen.doseInSpace / cosmicDose(0, 0, unseen.standoffRadii !== null);
  const axis = new Vector3(...unseen.axis);
  for (let i = 0; i < 560 * turned; i += 1) {
    const up = anywhere(random);
    if (random.uniform() > (1 - up.dot(axis) ** 2) ** 2) continue;
    const aside = within(random, up, 0.9).cross(up).normalize();
    const bend = up.clone().multiplyScalar(random.between(1.5, 2.6));
    const [before, after] = [random.between(0.7, 1.5), random.between(0.35, 0.8)];
    const start = bend
      .clone()
      .addScaledVector(up, before)
      .addScaledVector(aside, -before * 0.7);
    const last = bend
      .clone()
      .addScaledVector(up, after * 0.8)
      .addScaledVector(aside, after);
    const points = Array.from({ length: 17 }, (_, k) => {
      const t = k / 16;
      return start
        .clone()
        .multiplyScalar((1 - t) ** 2)
        .addScaledVector(bend, 2 * t * (1 - t))
        .addScaledVector(last, t * t)
        .multiplyScalar(radius)
        .add(middle);
    });
    const strength = 2.2 * random.between(0.35, 1) ** 1.8;
    ribbons.line(points, 0.0015, (t) => {
      const near = Math.exp(-(((t - 0.52) / 0.13) ** 2));
      return mix(
        COMING,
        [0.35, 1, 0.85],
        near ** 2,
        strength * (4.4 * t * (1 - t) * (1 - 0.6 * t) + 0.5 * near),
      );
    });
    ribbons.puff(points[8]!, radius * 0.05, mix(HOLDING, STRIKING, 0.1, strength * 0.22));
  }
  return ribbons.build();
}

/** A field like that of a bar magnet, in radii and relative to its strength at the equator. */
function dipole(at: Vector3, moment: Vector3): Vector3 {
  const r = at.length();
  const out = at.clone().multiplyScalar(1 / r);
  return out
    .multiplyScalar(3 * moment.dot(out))
    .sub(moment)
    .multiplyScalar(1 / (r * r * r));
}

/**
 * The field in the wind of a star, after Chapman and Ferraro: a second magnet, mirrored at the
 * place where the wind is held, presses the lines flat on that side. On the other side the wind
 * draws them out into two lobes.
 */
function fieldAt(at: Vector3, axis: Vector3, star: Vector3, edge: number): Vector3 {
  const moment = axis.clone().negate();
  const mirrored = moment.clone().addScaledVector(star, -2 * moment.dot(star));
  const sum = dipole(at, moment).add(dipole(at.clone().addScaledVector(star, -2 * edge), mirrored));
  const north = axis.clone().addScaledVector(star, -axis.dot(star));
  if (north.lengthSq() < 1e-4) return sum;
  const lobe = Math.tanh(at.dot(north.normalize()) / (0.35 * edge));
  const behind = smoothstep(0.2 * edge, -1.1 * edge, at.dot(star));
  return sum.addScaledVector(star, (1.3 / edge ** 3) * lobe * behind);
}

/** Follows the field from the ground until it comes back or is lost behind the planet. */
function follow(from: Vector3, axis: Vector3, star: Vector3, edge: number, fine = 1): Vector3[] {
  const points = [from.clone()];
  const at = from.clone();
  // Out of the ground, whichever way the field points there.
  const sense = fieldAt(at, axis, star, edge).dot(at) > 0 ? 1 : -1;
  for (let i = 0; i < 420; i += 1) {
    const step = clamp(at.length() * 0.045, 0.03, 0.4) * fine * sense;
    const half = at.clone().addScaledVector(fieldAt(at, axis, star, edge).normalize(), step * 0.5);
    at.addScaledVector(fieldAt(half, axis, star, edge).normalize(), step);
    points.push(at.clone());
    if (at.length() < 1 || at.length() > 5 * edge) break;
  }
  return points;
}

/** How hard the star's wind blows, from 0 to 1, as brightness. It differs by powers of ten. */
export function windLight(windPressure: number): number {
  return clamp(0.5 + 0.22 * Math.log10(Math.max(windPressure, 1e-4)), 0, 1);
}

/** Where the outermost closed line meets the ground: how far out it crosses the equator, in radii. */
function ringReach(outward: Vector3, star: Vector3, edge: number): number {
  const night = smoothstep(-0.9, 0.5, -outward.dot(star));
  return Math.exp(Math.log(edge) * (1 - 0.33 * night));
}

/** Hands a place in radii around the planet over to the frame of the settlement. */
function placer({ radius, distance }: Globe): (p: Vector3) => Vector3 {
  return (p) =>
    p
      .clone()
      .multiplyScalar(radius)
      .setY(p.y * radius - distance);
}

/**
 * The lines of the field. From space, those that run through noon and midnight stand out, because
 * there the wind presses them flat and draws them out. From the settlement, it is the arches that
 * stand over it.
 */
export function fieldLines(
  unseen: Unseen,
  globe: Globe,
  star: Vector3,
  from: 'space' | 'town',
): BufferGeometry {
  const ribbons = new Ribbons();
  const edge = unseen.standoffRadii ?? 0;
  if (edge <= 1) return ribbons.build();
  const axis = new Vector3(...unseen.axis);
  const place = placer(globe);
  const strength = clamp(0.55 + 0.5 * unseen.field, 0, 1);
  const flat = (toward: Vector3): Vector3 =>
    toward.clone().addScaledVector(axis, -toward.dot(axis)).normalize();
  // Meridians are counted from noon, or from the one of the settlement.
  const first = flat(from === 'space' ? star : new Vector3(0, 1, 0));
  const second = axis.clone().cross(first);

  const meridian = (turn: number, reaches: (ring: number) => number[], light: number): void => {
    const outward = first
      .clone()
      .multiplyScalar(Math.cos(turn))
      .addScaledVector(second, Math.sin(turn));
    const ring = ringReach(outward, star, edge);
    const footAt = (reach: number, side: number): Vector3 => {
      const cosine = Math.sqrt(1 / reach);
      return outward
        .clone()
        .multiplyScalar(cosine)
        .addScaledVector(axis, side * Math.sqrt(1 - cosine * cosine));
    };
    // Closed lines, one around the other: the roof over the planet.
    for (const reach of reaches(ring)) {
      const points = follow(footAt(reach, 1), axis, star, edge, Math.min(1, (reach - 1) * 2.2));
      const line = points.map(place);
      ribbons.line(line, 0.0012, () => mix(HOLDING, HOLDING, 0, light * 0.8));
      // Around each hangs a veil of finer ones.
      ribbons.line(line, from === 'space' ? 0.035 : 0.06, () =>
        mix(HOLDING, HOLDING, 0, light * (from === 'space' ? 0.13 : 0.2)),
      );
    }
    // The last closed lines carry what gets in down to the auroras.
    for (const side of from === 'space' ? [1, -1] : []) {
      const points = follow(footAt(ring, side), axis, star, edge);
      const line = points.map(place);
      const near = points.map((point) => Math.exp(-(point.length() - 1) * 1.6));
      ribbons.line(line, 0.0015, (_, i) =>
        mix(HOLDING, [0.6, 1, 0.85], near[i]! * 0.5, light * 0.6 + strength * 0.2 * near[i]!),
      );
      ribbons.line(line, 0.022, (_, i) => mix(HOLDING, HOLDING, 0, light * 0.22 + 0.05 * near[i]!));
    }
  };

  if (from === 'space') {
    const shells = (ring: number): number[] => {
      const out: number[] = [];
      for (let reach = 1.32; reach < ring * 0.97; reach *= 1.32) out.push(reach);
      return out;
    };
    for (const middle of [0, Math.PI])
      for (const aside of [-0.5, -0.25, 0, 0.25, 0.5])
        meridian(middle + aside, shells, strength * 0.95 * Math.exp(-((aside / 0.24) ** 2)));
    for (let turn = 0.8; turn < Math.PI - 0.7; turn += 0.2)
      for (const side of [1, -1]) meridian(turn * side, () => [], 0.02);
  } else arches(ribbons, unseen, place, strength);
  return ribbons.build();
}

/** Near a pole the lines stand upright and are lost to sight. There is no arch to see. */
function archesOverhead({ siteLatitudeDegrees }: Unseen): number {
  const cosine = Math.cos((siteLatitudeDegrees * Math.PI) / 180);
  return smoothstep(2, 1.4, 1 / Math.max(cosine * cosine, 1e-3));
}

/** How far around the planet the arches stand that are shown over the settlement. */
const ARCH_TURN = 1.04;

/** Straight up under those arches, on one side of the settlement or the other. */
function underArches(axis: Vector3, side: number, more = 0): Vector3 {
  const up = new Vector3(0, 1, 0).addScaledVector(axis, -axis.y).normalize();
  return up.applyAxisAngle(axis, side * (ARCH_TURN + more));
}

/**
 * The closed lines as somebody sees them who stands below: arch behind arch, the outermost one
 * highest, just inside the place where the wind is held. Each is a bundle of fine threads.
 */
function arches(
  ribbons: Ribbons,
  unseen: Unseen,
  place: (p: Vector3) => Vector3,
  strength: number,
): void {
  const overhead = archesOverhead(unseen);
  if (overhead <= 0) return;
  const axis = new Vector3(...unseen.axis);
  const random = new RandomStream('arches over the town');
  const arch = (reach: number, side: number, more: number): Vector3[] => {
    const outward = underArches(axis, side, more);
    const foot = Math.acos(Math.sqrt(1 / reach));
    return Array.from({ length: 81 }, (_, k) => {
      const latitude = foot * (k / 40 - 1);
      const away = reach * Math.cos(latitude) ** 2;
      return place(
        outward
          .clone()
          .multiplyScalar(away * Math.cos(latitude))
          .addScaledVector(axis, away * Math.sin(latitude)),
      );
    });
  };
  const outermost = unseen.standoffRadii! * 0.94;
  for (const side of [1, -1])
    for (let reach = outermost, k = 0; reach > 1.9; reach *= 0.83, k += 1) {
      const light = strength * overhead * 0.8 ** k;
      ribbons.line(arch(reach, side, 0), 0.03, () => mix(HOLDING, HOLDING, 0, light * 0.16));
      for (let i = 0; i < 16; i += 1) {
        const [first, second] = [random.between(0, 6.3), random.between(0, 6.3)];
        const own = light * random.between(0.15, 1) ** 2;
        const line = arch(
          reach * (1 - Math.abs(random.normal(0, 0.035))),
          side,
          random.normal(0, 0.012),
        );
        ribbons.line(line, 0.0016, (share) => {
          // Light runs along the threads in places, as in an aurora.
          const lit = 0.5 + 0.5 * Math.sin(share * 17 + first) * Math.sin(share * 7 + second);
          return mix(HOLDING, [0.6, 1, 0.85], lit * 0.35, own * (0.15 + 1.1 * lit));
        });
      }
    }
}

/** The wind of the star. Where a field holds it off, it has to go around. */
export function starWind(
  unseen: Unseen,
  globe: Globe,
  star: Vector3,
  from: 'space' | 'town',
): BufferGeometry {
  const ribbons = new Ribbons();
  const edge = unseen.standoffRadii ?? 0;
  // Held far outside, or beside a pole, the wind passes where nobody in the picture would see it.
  const seen = from === 'town' ? archesOverhead(unseen) : smoothstep(10, 7, edge);
  const push = windLight(unseen.windPressure) * seen;
  if (edge <= 1 || push <= 0) return ribbons.build();
  const place = placer(globe);
  const random = new RandomStream('the wind of the star');
  const axis = new Vector3(...unseen.axis);
  const nose = edge * 1.08;
  const near = from === 'town';
  for (let i = 0; i < (near ? 900 : 1100); i += 1) {
    // Over the settlement the wind is drawn where it meets the arches, as if head on.
    const toward = near ? underArches(axis, random.pick([1, -1]), random.normal(0, 0.05)) : star;
    const north = axis.clone().addScaledVector(toward, -axis.dot(toward)).normalize();
    const across = toward.clone().cross(north);
    // From space, only the lanes over the poles are drawn. One sees from the side how they part, and
    // others would cross the planet in the picture although they pass far behind it.
    const turn = random.pick([0, Math.PI]) + random.normal(0, near ? 0.1 : 0.16);
    const aside = north
      .clone()
      .multiplyScalar(Math.cos(turn))
      .addScaledVector(across, Math.sin(turn));
    const lane = edge * (0.01 + 1.9 * random.uniform() ** 1.3);
    const head = edge * random.between(-3, 2.6);
    const length = edge * random.between(0.8, 2.2);
    const steps = 48;
    const along = Array.from({ length: steps + 1 }, (_, k) => head + length * (1 - k / steps));
    const points = along.map((s) => {
      // The edge of the field is close to a paraboloid. The wind keeps its lanes around it.
      const held = 0.17 * edge * edge * Math.log1p(Math.exp((nose - s) / (0.13 * edge)));
      return toward
        .clone()
        .multiplyScalar(s)
        .addScaledVector(aside, Math.sqrt(lane * lane + held));
    });
    const own = random.between(0.25, 1) ** 1.8 * push;
    const line = points.map(place);
    const light = (share: number, index: number): Color => {
      // It is dammed up where it is met head on, and glows there.
      const at = along[index]! / edge;
      const met = Math.exp(-(((at - 0.95) / 0.45) ** 2)) * Math.exp((-1.6 * lane) / edge);
      // Its trail is thin and its head bright. Behind the planet it runs on, fainter and fainter.
      const shape = share ** 1.3 * (1 - share ** 16);
      return mix(
        COMING,
        STRIKING,
        clamp(met * 0.9 + share ** 8 * 0.25, 0, 1),
        own * (0.8 * Math.exp(Math.min(at - 0.4, 0) / 1.1) + 1.7 * met) * shape,
      );
    };
    ribbons.line(line, 0.0016, light);
    // Some draw a soft body of light along.
    if (i % 5 === 0)
      ribbons.line(line, near ? 0.02 : 0.022, (share, index) =>
        mix(light(share, index), [0, 0, 0], 0.93, 1),
      );
  }
  return ribbons.build();
}

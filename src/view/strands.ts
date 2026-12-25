/**
 * Lines of light for an eye that sees rays and fields: where something comes from, which way it
 * goes, and where it ends. All places are in meters around the settlement, with y up.
 *
 * Every line stands for many. How far one gets is drawn from the values of the simulation, so
 * the share of lines that reach a height is the share of the dose that is left there.
 */

import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { clamp, smoothstep } from '../core/math.ts';
import type { Unseen } from '../core/planet/unseen.ts';
import { RandomStream } from '../core/random.ts';

type Color = readonly [number, number, number];

/** What comes from outside and does harm. */
const COMING: Color = [0.42, 0.2, 1];
/** The same where it strikes something. */
const STRIKING: Color = [1, 0.72, 1];
/** What holds it off. */
const HOLDING: Color = [0.06, 0.8, 0.62];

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

  /** A line is at least `meters` and at least `angle` radians wide, however far away it is. */
  line(
    points: readonly Vector3[],
    meters: number,
    angle: number,
    light: (share: number, index: number) => Color,
  ): void {
    const last = points.length - 1;
    if (last < 1) return;
    points.forEach((point, i) => {
      const way = points[Math.min(i + 1, last)]!.clone().sub(points[Math.max(i - 1, 0)]!);
      way.normalize();
      const color = light(i / last, i);
      for (const side of [-1, 1]) this.corner(point, way, [side, i / last, meters, angle], color);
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

interface Ray {
  /** Straight up from where it ends. */
  up: Vector3;
  end: Vector3;
  /** Whether it got all the way down. */
  landed: boolean;
  /** Length of the part that is drawn, and size of what happens at its end. */
  length: number;
  burst: number;
}

/**
 * One ray that comes from the sky. In air it hits a molecule and breaks into a shower of lesser
 * ones, which soon die out. Without air it ends in the ground, which lights up.
 */
function drawRay(ribbons: Ribbons, random: RandomStream, ray: Ray, meters: number): void {
  const { up, end, landed, length, burst } = ray;
  // Rays come from everywhere, but steep ones cross the least air and are the ones that get far.
  const from = within(random, up, 0.55);
  const strength = random.between(0.35, 1) ** 1.6;
  const start = end.clone().addScaledVector(from, length);
  const points = [0, 0.35, 0.7, 0.9, 1].map((share) => start.clone().lerp(end, share));
  ribbons.line(points, meters, 0.0011, (share) =>
    mix(COMING, STRIKING, share ** 5, strength * (0.02 + 0.98 * share ** 2.4)),
  );
  if (landed) {
    const above = end.clone().addScaledVector(up, burst * 0.03);
    ribbons.spot(above, up, burst, mix(COMING, STRIKING, 0.12, strength * 0.34));
    ribbons.spot(above, up, burst * 0.2, mix(COMING, STRIKING, 0.8, strength * 0.7));
    return;
  }
  ribbons.puff(end, burst * 0.2, mix(COMING, HOLDING, 0.4, strength * 0.12));
  const down = from.clone().negate();
  for (let k = 0; k < 7; k += 1) {
    const way = within(random, down, 0.2);
    const far = end.clone().addScaledVector(way, burst * random.between(0.35, 1));
    ribbons.line([end, end.clone().lerp(far, 0.5), far], meters * 0.4, 0.0007, (share) =>
      mix(STRIKING, HOLDING, Math.min(1, share * 1.6), strength * 0.4 * (1 - share) ** 1.5),
    );
  }
}

/** The rays as somebody sees them who stands in the settlement. */
export function raysOverTown(unseen: Unseen, globe: Globe): BufferGeometry {
  const ribbons = new Ribbons();
  const random = new RandomStream('rays over the town');
  const middle = new Vector3(0, -globe.distance, 0);
  const count = Math.round(360 * Math.min(1.5, unseen.doseInSpace / 336));
  for (let i = 0; i < count; i += 1) {
    const share = random.uniform();
    const landed = share < globe.shareAt(0);
    const height = landed ? 0 : heightOf(share, globe);
    // Closer together near the town than far away, so that a picture of it is evenly full.
    const away = landed
      ? 10 + 2_400 * random.uniform() ** 1.6
      : random.logBetween(0.4, 2.5) * Math.max(height, 500);
    const turn = random.between(0, 2 * Math.PI);
    const up = new Vector3(Math.cos(turn) * away, globe.distance, Math.sin(turn) * away);
    up.normalize();
    const end = middle.clone().addScaledVector(up, globe.radius + globe.groundIn(up) + height);
    const size = landed ? away + 110 : Math.hypot(away, height);
    drawRay(
      ribbons,
      random,
      {
        up,
        end,
        landed,
        length: size * random.between(0.6, 1.5),
        burst: size * (landed ? random.logBetween(0.01, 0.04) : random.between(0.08, 0.16)),
      },
      landed ? 0.02 : 1,
    );
  }
  return ribbons.build();
}

/** The rays as somebody sees them who looks at the whole planet. */
export function raysOverGlobe(unseen: Unseen, globe: Globe): BufferGeometry {
  const ribbons = new Ribbons();
  const random = new RandomStream('rays over the globe');
  const middle = new Vector3(0, -globe.distance, 0);
  const count = Math.round(2_600 * Math.min(1.5, unseen.doseInSpace / 336));
  for (let i = 0; i < count; i += 1) {
    const y = random.between(-1, 1);
    const turn = random.between(0, 2 * Math.PI);
    const flat = Math.sqrt(1 - y * y);
    const up = new Vector3(Math.cos(turn) * flat, y, Math.sin(turn) * flat);
    const share = random.uniform();
    const landed = share < globe.shareAt(0);
    const height = landed ? 0 : heightOf(share, globe);
    drawRay(
      ribbons,
      random,
      {
        up,
        end: middle.clone().addScaledVector(up, globe.radius + globe.groundIn(up) + height),
        landed,
        length: globe.radius * random.logBetween(0.18, 0.9),
        burst:
          globe.radius * (landed ? random.logBetween(0.005, 0.03) : random.between(0.025, 0.06)),
      },
      globe.radius * 0.0002,
    );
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

const EQUATOR = Math.PI / 2;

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
      ribbons.line(line, 0, 0.0012, () => mix(HOLDING, HOLDING, 0, light * 0.8));
      // Around each hangs a veil of finer ones.
      ribbons.line(line, 0, from === 'space' ? 0.035 : 0.06, () =>
        mix(HOLDING, HOLDING, 0, light * (from === 'space' ? 0.13 : 0.2)),
      );
    }
    // The last closed lines carry what gets in down to the auroras.
    for (const side of from === 'space' ? [1, -1] : []) {
      const points = follow(footAt(ring, side), axis, star, edge);
      const line = points.map(place);
      const near = points.map((point) => Math.exp(-(point.length() - 1) * 1.6));
      ribbons.line(line, 0, 0.0015, (_, i) =>
        mix(HOLDING, [0.6, 1, 0.85], near[i]!, light + strength * 0.7 * near[i]!),
      );
      ribbons.line(line, 0, 0.022, (_, i) =>
        mix(HOLDING, HOLDING, 0, light * 0.22 + 0.05 * near[i]!),
      );
    }
  };

  if (from === 'space') {
    const shells = (ring: number): number[] => {
      const out: number[] = [];
      for (let reach = 1.32; reach < ring * 0.85; reach *= 1.32) out.push(reach);
      return out;
    };
    for (const middle of [0, Math.PI])
      for (const aside of [-0.5, -0.25, 0, 0.25, 0.5])
        meridian(middle + aside, shells, strength * 0.95 * Math.exp(-((aside / 0.24) ** 2)));
    for (let turn = 0.8; turn < Math.PI - 0.7; turn += 0.2)
      for (const side of [1, -1]) meridian(turn * side, () => [], 0.02);
  } else {
    // Near a pole the lines stand upright and are lost to sight. There is no arch to see.
    const overhead = smoothstep(
      2,
      1.4,
      1 / Math.cos((unseen.siteLatitudeDegrees * Math.PI) / 180) ** 2,
    );
    for (let k = -7; k <= 7; k += 1)
      meridian(
        (k / 7) * EQUATOR * 0.75,
        () => [1.03, 1.065, 1.12, 1.2].filter((reach) => reach < edge * 0.85),
        strength * 0.42 * overhead,
      );
  }
  return ribbons.build();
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
  const push = windLight(unseen.windPressure);
  if (edge <= 1 || push <= 0) return ribbons.build();
  const place = placer(globe);
  const random = new RandomStream('the wind of the star');
  const axis = new Vector3(...unseen.axis);
  const north = axis.addScaledVector(star, -axis.dot(star)).normalize();
  const across = star.clone().cross(north);
  const nose = edge * 1.06;
  for (let i = 0; i < 1500; i += 1) {
    // From space, only the lanes over the poles are drawn. One sees from the side how they part, and
    // others would cross the planet in the picture although they pass far behind it.
    const turn = random.pick([0, Math.PI]) + random.normal(0, from === 'space' ? 0.2 : 1.6);
    const aside = north
      .clone()
      .multiplyScalar(Math.cos(turn))
      .addScaledVector(across, Math.sin(turn));
    const lane = edge * (0.03 + 1.2 * random.uniform() ** 1.7);
    const head = edge * random.between(-2.6, 2.4);
    const length = edge * random.between(0.4, 1.3);
    const steps = 40;
    const along = Array.from({ length: steps + 1 }, (_, k) => head + length * (1 - k / steps));
    const points = along.map((s) => {
      // The edge of the field is close to a paraboloid, drawn in over the poles, where the lines
      // open. The wind keeps its lanes around it.
      const held = 0.18 * edge * edge * Math.log1p(Math.exp((nose - s) / (0.15 * edge)));
      return star
        .clone()
        .multiplyScalar(s)
        .addScaledVector(aside, Math.sqrt(lane * lane + held));
    });
    const own = random.between(0.3, 1) ** 1.5 * push;
    const line = points.map(place);
    const light = (share: number, index: number): Color => {
      // It is dammed up where it is met head on, and glows there.
      const at = along[index]! / edge;
      const met = Math.exp(-(((at - 1.1) / 0.8) ** 2)) * Math.exp((-0.7 * lane) / edge);
      // Behind the planet it runs on, thinner and thinner.
      const shape = share ** 1.5 * (1 - share ** 10);
      return mix(
        COMING,
        STRIKING,
        clamp(met * 1.1, 0, 1),
        own * (0.7 * Math.exp(Math.min(at, 0) / 1.5) + 2.6 * met) * shape,
      );
    };
    ribbons.line(line, 0, 0.0014, light);
    // Some draw a veil along, so that the stream has a body.
    if (from === 'space' && i % 4 === 0)
      ribbons.line(line, 0, 0.03, (share, index) => mix(light(share, index), [0, 0, 0], 0.88, 1));
  }
  return ribbons.build();
}

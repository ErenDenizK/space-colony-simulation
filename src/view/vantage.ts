/**
 * Finds places to stand from which a town, or something that happened there, makes a picture.
 *
 * Nothing here draws or knows of a planet. It is told how the ground lies, what stands on it, who
 * passes, and where the star is, and looks through many eyes at a coarse copy of that. All lengths are
 * in meters, with x to the east, y up, and z to the south.
 */

import { clamp, lerp, smoothstep } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';

/** Something that hides what is behind it: a box on the ground, turned around its middle. */
export interface Solid {
  x: number;
  /** Its foot. */
  y: number;
  z: number;
  /** Direction that its front looks toward, as an angle around y: 0 is south, a quarter turn east. */
  heading: number;
  width: number;
  height: number;
  depth: number;
  kind: 'home' | 'work' | 'rock' | 'heap' | 'other';
  /** Whether light falls out of its front windows at this moment. */
  lit: boolean;
  /** Solids with the same number belong together, like the parts of a ship. -1 stands alone. */
  group: number;
}

/** Where the feet of somebody are who is outside. */
export interface Passer {
  x: number;
  y: number;
  z: number;
}

/** What the picture is about: a town as a whole, or a place at which something happened. */
export interface Subject {
  x: number;
  y: number;
  z: number;
  /** How far it reaches around that place. */
  reach: number;
}

/** A place at one moment. */
export interface Scene {
  groundAt: (x: number, z: number) => { y: number; wet: boolean };
  solids: readonly Solid[];
  passers: readonly Passer[];
  /** Direction to the star, of length 1, or null without one. Below the horizon, y is negative. */
  star: readonly [x: number, y: number, z: number] | null;
  /** Whether air catches the light of the star, from 0 for none to 1. Without it, nothing glows. */
  air: number;
  subject: Subject;
  /** Where no new eye may stand. */
  taken: readonly { x: number; z: number; reach: number }[];
}

/** An eye that stands somewhere and looks somewhere. */
export interface Eye {
  from: readonly [x: number, y: number, z: number];
  to: readonly [x: number, y: number, z: number];
  /** How much its picture shows from top to bottom, in degrees. */
  fov: number;
}

/** What a ray can meet. */
export const MET = ['sky', 'ground', 'water', 'home', 'work', 'rock', 'heap', 'other'] as const;
type Met = (typeof MET)[number];
const SKY = 0;
const GROUND = 1;
const WATER = 2;

/** Rays from left to right and from top to bottom. A picture is 1.6 times as wide as high. */
export const RAYS = { across: 48, down: 30 } as const;
const ASPECT = 1.6;

/** What an eye sees, ray by ray, from the top left. */
export interface Seen {
  /** Index in `MET`. */
  met: Uint8Array;
  /** Distance in meters, and infinite for the sky. */
  far: Float32Array;
  /** Which solid it is, or -1. */
  solid: Int16Array;
  /** How much light of the star falls on it, from 0 to 1. In shade it is 0. */
  lit: Float32Array;
  /** Whether the eye looks at the front of a home, where its windows are. */
  front: Uint8Array;
}

/** Cells of the two maps of the ground, and how large they are in meters. */
const CLOSE = { cells: 192, size: 4 };
const MIDDLE = { cells: 180, size: 14 };
const WIDE = { cells: 160, size: 45 };
/** Neither rays nor eyes go farther than this, in meters. */
const SIGHT = (WIDE.cells * WIDE.size) / 2 - 200;

class Heights {
  readonly y: Float32Array;
  private readonly wet: Uint8Array;
  private readonly cells: number;
  private readonly size: number;
  private readonly x0: number;
  private readonly z0: number;

  constructor(scene: Scene, { cells, size }: { cells: number; size: number }) {
    this.cells = cells;
    this.size = size;
    this.x0 = scene.subject.x - (cells * size) / 2;
    this.z0 = scene.subject.z - (cells * size) / 2;
    this.y = new Float32Array(cells * cells);
    this.wet = new Uint8Array(cells * cells);
    for (let row = 0; row < cells; row += 1)
      for (let i = 0; i < cells; i += 1) {
        const found = scene.groundAt(this.x0 + i * size, this.z0 + row * size);
        this.y[row * cells + i] = found.y;
        this.wet[row * cells + i] = found.wet ? 1 : 0;
      }
  }

  /** 1 well inside of the map, and 0 at its edge and beyond. The next map takes over in between. */
  within(x: number, z: number): number {
    const [i, row] = [(x - this.x0) / this.size, (z - this.z0) / this.size];
    return clamp((Math.min(i, row, this.cells - 1 - i, this.cells - 1 - row) - 1) / 10, 0, 1);
  }

  at(x: number, z: number): number {
    const [u, v] = [(x - this.x0) / this.size, (z - this.z0) / this.size];
    const i = clamp(Math.floor(u), 0, this.cells - 2);
    const row = clamp(Math.floor(v), 0, this.cells - 2);
    const [a, b] = [clamp(u - i, 0, 1), clamp(v - row, 0, 1)];
    const at = row * this.cells + i;
    const { y, cells } = this;
    return (
      (y[at]! * (1 - a) + y[at + 1]! * a) * (1 - b) +
      (y[at + cells]! * (1 - a) + y[at + cells + 1]! * a) * b
    );
  }

  isWet(x: number, z: number): boolean {
    const i = clamp(Math.round((x - this.x0) / this.size), 0, this.cells - 1);
    const row = clamp(Math.round((z - this.z0) / this.size), 0, this.cells - 1);
    return this.wet[row * this.cells + i] === 1;
  }
}

/** The ground of a scene, looked up once, and what stands on it, ready to be asked many times. */
export class Surroundings {
  readonly scene: Scene;
  private readonly close: Heights;
  private readonly middle: Heights;
  private readonly wide: Heights;
  private readonly boxes: readonly Box[];
  private readonly all: readonly number[];

  constructor(scene: Scene) {
    this.scene = scene;
    this.close = new Heights(scene, CLOSE);
    this.middle = new Heights(scene, MIDDLE);
    this.wide = new Heights(scene, WIDE);
    this.boxes = scene.solids.map((solid) => ({
      ...solid,
      sin: Math.sin(solid.heading),
      cos: Math.cos(solid.heading),
      round: Math.hypot(solid.width, solid.height, solid.depth) / 2,
    }));
    this.all = this.boxes.map((_, which) => which);
  }

  heightAt(x: number, z: number): number {
    const { close, middle, wide } = this;
    const [near, far] = [close.within(x, z), middle.within(x, z)];
    if (near >= 1) return close.at(x, z);
    const rest = far >= 1 ? middle.at(x, z) : lerp(wide.at(x, z), middle.at(x, z), far);
    return near > 0 ? lerp(rest, close.at(x, z), near) : rest;
  }

  isWet(x: number, z: number): boolean {
    const { close, middle, wide } = this;
    const map = close.within(x, z) > 0 ? close : middle.within(x, z) > 0 ? middle : wide;
    return map.isWet(x, z);
  }

  /** Room between a place and the nearest wall around it, in meters. Below 0, it is inside. */
  roomAt(x: number, y: number, z: number): number {
    let room = Infinity;
    for (const box of this.boxes) {
      const [dx, dz] = [x - box.x, z - box.z];
      const right = Math.abs(dx * box.cos - dz * box.sin) - box.width / 2;
      const ahead = Math.abs(dx * box.sin + dz * box.cos) - box.depth / 2;
      const over = y - box.y - box.height;
      const beside = Math.max(right, ahead) < 0 ? Math.max(right, ahead) : outside(right, ahead);
      room = Math.min(room, over > 0 ? Math.max(over, beside) : beside);
    }
    return room;
  }

  /** The nearest box on a ray and how far it is, no farther than `most`. */
  private boxOn(
    from: Vector,
    ray: Vector,
    most: number,
    among: readonly number[],
  ): { which: number; far: number; face: Face } | null {
    let best: { which: number; far: number; face: Face } | null = null;
    for (const which of among) {
      const box = this.boxes[which]!;
      const met = meet(box, from, ray, best ? best.far : most);
      if (met) best = { which, ...met };
    }
    return best;
  }

  /** How far the ground is on a ray, or infinity. */
  private groundOn(from: Vector, ray: Vector, most: number): number {
    let far = 0.4;
    let before = 0;
    while (far < most) {
      const [x, y, z] = [from[0] + ray[0] * far, from[1] + ray[1] * far, from[2] + ray[2] * far];
      const over = y - this.heightAt(x, z);
      if (over < 0) {
        let [low, high] = [before, far];
        for (let i = 0; i < 6; i += 1) {
          const middle = (low + high) / 2;
          const y = from[1] + ray[1] * middle;
          if (y < this.heightAt(from[0] + ray[0] * middle, from[2] + ray[2] * middle))
            high = middle;
          else low = middle;
        }
        return high;
      }
      before = far;
      far += Math.max(0.4, 0.09 * far, Math.min(0.5 * over, 0.3 * far));
    }
    return Infinity;
  }

  /** Whether nothing stands between a place and another one `far` meters along a ray. */
  isFree(at: Vector, ray: Vector, far: number): boolean {
    if (this.boxOn(at, ray, far, this.all)) return false;
    return this.groundOn(at, ray, far) === Infinity;
  }

  /** Whether the star shines on a place. */
  private isSunny(at: Vector, star: Vector, around: readonly number[]): boolean {
    if (this.boxOn(at, star, 400, around)) return false;
    return this.groundOn(at, star, SIGHT) === Infinity;
  }

  /** Everything that an eye sees. */
  look(eye: Eye): Seen {
    const { across, down } = RAYS;
    const count = across * down;
    const seen: Seen = {
      met: new Uint8Array(count),
      far: new Float32Array(count).fill(Infinity),
      solid: new Int16Array(count).fill(-1),
      lit: new Float32Array(count),
      front: new Uint8Array(count),
    };
    const { ahead, right, up, half } = lensOf(eye);
    const { star } = this.scene;
    // Only what can be in the picture at all.
    const wide = Math.atan(half * Math.hypot(1, ASPECT));
    const among = this.boxes.flatMap((box, which) => {
      const to: Vector = [
        box.x - eye.from[0],
        box.y + box.height / 2 - eye.from[1],
        box.z - eye.from[2],
      ];
      const away = Math.hypot(...to);
      if (away < box.round) return [which];
      const aside = Math.acos(clamp(dot(to, ahead) / away, -1, 1));
      return aside < wide + Math.asin(box.round / away) ? [which] : [];
    });
    for (let row = 0; row < down; row += 1)
      for (let i = 0; i < across; i += 1) {
        const u = ((i + 0.5) / across - 0.5) * 2 * half * ASPECT;
        const v = (0.5 - (row + 0.5) / down) * 2 * half;
        const ray = unit([
          ahead[0] + right[0] * u + up[0] * v,
          ahead[1] + right[1] * u + up[1] * v,
          ahead[2] + right[2] * u + up[2] * v,
        ]);
        const at = row * across + i;
        const box = this.boxOn(eye.from, ray, SIGHT, among);
        const ground = this.groundOn(eye.from, ray, box ? box.far : SIGHT);
        let normal: Vector;
        if (ground < Infinity) {
          const [x, z] = [eye.from[0] + ray[0] * ground, eye.from[2] + ray[2] * ground];
          seen.met[at] = this.isWet(x, z) ? WATER : GROUND;
          seen.far[at] = ground;
          normal = this.slopeAt(x, z, Math.max(2, 0.02 * ground));
        } else if (box) {
          const solid = this.boxes[box.which]!;
          seen.met[at] = MET.indexOf(solid.kind as Met);
          seen.far[at] = box.far;
          seen.solid[at] = box.which;
          seen.front[at] = solid.kind === 'home' && box.face === 'front' ? 1 : 0;
          normal = normalOf(solid, box.face);
        } else continue;
        if (!star || star[1] <= 0) continue;
        const slant = dot(normal, star);
        if (slant <= 0) continue;
        const far = seen.far[at]! - 0.05;
        const place: Vector = [
          eye.from[0] + ray[0] * far + normal[0] * 0.3,
          eye.from[1] + ray[1] * far + normal[1] * 0.3,
          eye.from[2] + ray[2] * far + normal[2] * 0.3,
        ];
        if (this.isSunny(place, star, this.all)) seen.lit[at] = slant;
      }
    return seen;
  }

  private slopeAt(x: number, z: number, step: number): Vector {
    return unit([
      this.heightAt(x - step, z) - this.heightAt(x + step, z),
      2 * step,
      this.heightAt(x, z - step) - this.heightAt(x, z + step),
    ]);
  }
}

type Vector = readonly [number, number, number];
type Face = 'front' | 'back' | 'right' | 'left' | 'top';
type Box = Solid & { sin: number; cos: number; round: number };

const dot = (a: Vector, b: Vector): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function unit([x, y, z]: Vector): Vector {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
}
const outside = (a: number, b: number): number => Math.hypot(Math.max(a, 0), Math.max(b, 0));

function lensOf({ from, to, fov }: Eye): {
  ahead: Vector;
  right: Vector;
  up: Vector;
  half: number;
} {
  const ahead = unit([to[0] - from[0], to[1] - from[1], to[2] - from[2]]);
  const right = unit([-ahead[2], 0, ahead[0]]);
  const up: Vector = [
    right[1] * ahead[2] - right[2] * ahead[1],
    right[2] * ahead[0] - right[0] * ahead[2],
    right[0] * ahead[1] - right[1] * ahead[0],
  ];
  return { ahead, right, up, half: Math.tan((fov * Math.PI) / 360) };
}

function normalOf({ sin, cos }: Box, face: Face): Vector {
  if (face === 'top') return [0, 1, 0];
  if (face === 'front') return [sin, 0, cos];
  if (face === 'back') return [-sin, 0, -cos];
  return face === 'right' ? [cos, 0, -sin] : [-cos, 0, sin];
}

/** Where a ray goes into a box, if that is nearer than `most`. */
function meet(
  box: Box,
  from: Vector,
  ray: Vector,
  most: number,
): { far: number; face: Face } | null {
  const [dx, dy, dz] = [from[0] - box.x, from[1] - box.y - box.height / 2, from[2] - box.z];
  // A ball around the box is quicker to miss.
  const along = -(dx * ray[0] + dy * ray[1] + dz * ray[2]);
  const off = dx * dx + dy * dy + dz * dz - along * along;
  if (off > box.round * box.round || along < -box.round) return null;
  const { sin, cos } = box;
  const at = [dx * cos - dz * sin, dy, dx * sin + dz * cos];
  const way = [ray[0] * cos - ray[2] * sin, ray[1], ray[0] * sin + ray[2] * cos];
  const half = [box.width / 2, box.height / 2, box.depth / 2];
  let [near, far] = [0, most];
  let face: Face | null = null;
  for (let axis = 0; axis < 3; axis += 1) {
    const [p, d, h] = [at[axis]!, way[axis]!, half[axis]!];
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(p) > h) return null;
      continue;
    }
    const [a, b] = [(-h - p) / d, (h - p) / d];
    const into = Math.min(a, b);
    if (into > near) {
      near = into;
      face =
        axis === 1 ? 'top' : axis === 0 ? (d < 0 ? 'right' : 'left') : d < 0 ? 'front' : 'back';
    }
    far = Math.min(far, Math.max(a, b));
  }
  return near < far && face ? { far: near, face } : null;
}

/** Where somebody stands, told by what is around the feet and never by how well it scores. */
export const PLACES = [
  'waterline',
  'high ground',
  'behind a rock',
  'street',
  'before a home',
  'among the works',
  'gap in town',
  'edge of town',
  'out on the plain',
] as const;
export type PlaceKind = (typeof PLACES)[number];

/** An eye with what it earned. */
export interface Vantage {
  eye: Eye;
  place: PlaceKind;
  /** From 0 to 1. */
  score: number;
  /** What each rule gave, from 0 to 1. */
  marks: Readonly<Record<Rule, number>>;
  /** Distance to the nearest thing in the picture and to what it is about, in meters. */
  nearest: number;
  focus: number;
}

const RULES = ['large', 'depth', 'star', 'shade', 'sky', 'ground', 'few', 'life'] as const;
type Rule = (typeof RULES)[number];

/** What each rule weighs under a low star and at noon. Between them, the two lists blend. */
const WEIGHTS: Record<Rule, readonly [low: number, noon: number]> = {
  large: [0.22, 0.24],
  depth: [0.13, 0.16],
  star: [0.22, 0],
  shade: [0, 0.08],
  sky: [0.13, 0.16],
  ground: [0.1, 0.2],
  few: [0.08, 0.08],
  life: [0.12, 0.08],
};

/** Height of the eyes of somebody who stands, in meters. */
const STANDING = 1.65;
/** Room that somebody needs around the eyes, in meters. */
const ROOM = 1.2;
/** So many eyes are looked through, each with its own place and direction. */
const EYES = 200;
/** Nobody who looks for a view of a town walks farther away from it than this, in meters. */
const FARTHEST = 1200;

/** Rises from 0 at `a` to 1 at `b`, and falls from 1 at `c` to 0 at `d`. */
function tent(value: number, a: number, b: number, c: number, d: number): number {
  return Math.min(clamp((value - a) / (b - a), 0, 1), clamp((d - value) / (d - c), 0, 1));
}

const angleBetween = (a: number, b: number): number =>
  Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** Draws eyes by lot around what a scene is about. The same key always gives the same eyes. */
export function eyesAround(around: Surroundings, key: string, count = EYES): Eye[] {
  const { scene } = around;
  const { subject, solids, star } = scene;
  const random = new RandomStream(key, 'vantage');
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random.uniform() * list.length)]!;
  const homes = solids.filter(({ kind }) => kind === 'home');
  const rocks = solids.filter(
    ({ kind, height, x, z }) =>
      kind === 'rock' && height > 1.2 && Math.hypot(x - subject.x, z - subject.z) < FARTHEST / 2,
  );
  const goals: readonly (Solid | Subject)[] = homes.length > 0 ? homes : [subject];
  const nearestGoal = (x: number, z: number): { x: number; y: number; z: number } =>
    goals.reduce((best, goal) =>
      Math.hypot(goal.x - x, goal.z - z) < Math.hypot(best.x - x, best.z - z) ? goal : best,
    );
  const ways = [
    // Around one home, more often before its front than behind it.
    () => {
      const home = pick(goals);
      const front = 'heading' in home ? (home as Solid).heading : random.between(0, 6.283);
      const angle = front + random.between(-1, 1) * (random.uniform() < 0.7 ? 1.3 : 3.14);
      return [home, angle, random.between(8, 42)] as const;
    },
    // Around the town, near its edge.
    () =>
      [subject, random.between(0, 6.283), subject.reach * random.between(0.9, 1.3) + 15] as const,
    // Away from it, twice as far as often as half as far.
    () =>
      [
        subject,
        random.between(0, 6.283),
        subject.reach + 40 * (FARTHEST / 40) ** random.uniform(),
      ] as const,
  ];
  const found: Eye[] = [];
  for (let attempt = 0; attempt < count * 30 && found.length < count; attempt += 1) {
    let [x, z] = [0, 0];
    const way = random.uniform();
    if (way > 0.88 && rocks.length > 0) {
      // Behind a rock, with the town beyond it.
      const rock = pick(rocks);
      const goal = nearestGoal(rock.x, rock.z);
      const angle = Math.atan2(rock.x - goal.x, rock.z - goal.z) + random.between(-0.5, 0.5);
      const away = rock.width / 2 + random.between(2, 9);
      [x, z] = [rock.x + Math.sin(angle) * away, rock.z + Math.cos(angle) * away];
    } else {
      const [middle, angle, away] = ways[way < 0.5 ? 0 : way < 0.66 ? 1 : 2]!();
      [x, z] = [middle.x + Math.sin(angle) * away, middle.z + Math.cos(angle) * away];
    }
    if (around.isWet(x, z)) continue;
    if (scene.taken.some((spot) => Math.hypot(x - spot.x, z - spot.z) < spot.reach)) continue;
    const y = scene.groundAt(x, z).y + STANDING;
    if (around.roomAt(x, y, z) < ROOM) continue;
    // Toward a home, which then stands off the middle, or between it and the light.
    const goal = random.uniform() < 0.6 ? nearestGoal(x, z) : pick(goals);
    const away = Math.hypot(goal.x - x, goal.z - z);
    const fov = random.between(30, 46);
    const halfWidth = Math.atan(Math.tan((fov * Math.PI) / 360) * ASPECT);
    let side = random.uniform() < 0.5 ? -1 : 1;
    if (star && random.uniform() < 0.6) {
      const off = Math.atan2(star[0], star[2]) - Math.atan2(goal.x - x, goal.z - z);
      side = Math.sin(off) < 0 ? -1 : 1;
    }
    const heading =
      Math.atan2(goal.x - x, goal.z - z) + side * halfWidth * random.between(0.1, 0.65);
    const tilt = clamp(Math.atan2(goal.y + 2 - y, away), -0.2, 0.2) + random.between(-0.05, 0.1);
    found.push({
      from: [x, y, z],
      to: [x + Math.sin(heading) * away, y + Math.tan(tilt) * away, z + Math.cos(heading) * away],
      fov,
    });
  }
  return found;
}

/** What kind of place somebody stands at. */
export function placeOf(around: Surroundings, eye: Eye, seen: Seen): PlaceKind {
  const { solids } = around.scene;
  const [x, y, z] = eye.from;
  const feet = y - STANDING;
  const homes = solids.filter(({ kind }) => kind === 'home');
  const wayTo = (solid: Solid): number => Math.atan2(solid.x - x, solid.z - z);
  const awayFrom = (solid: Solid): number =>
    Math.max(0, Math.hypot(solid.x - x, solid.z - z) - Math.min(solid.width, solid.depth) / 2);
  const share = (is: (at: number) => boolean): number =>
    seen.met.reduce((sum, _, at) => sum + (is(at) ? 1 : 0), 0) / seen.met.length;
  const nearestOf = (list: readonly Solid[]): Solid | null =>
    list.reduce<Solid | null>((a, b) => (a && awayFrom(a) <= awayFrom(b) ? a : b), null);
  const home = nearestOf(homes);
  const homeAway = home ? awayFrom(home) : Infinity;

  const ring = (reach: number): number[] =>
    Array.from({ length: 16 }, (_, i) => [
      x + Math.sin((i * Math.PI) / 8) * reach,
      z + Math.cos((i * Math.PI) / 8) * reach,
    ]).map(([a, b]) => around.heightAt(a!, b!));
  const isBeside = Array.from({ length: 16 }, (_, i) =>
    around.isWet(x + Math.sin((i * Math.PI) / 8) * 20, z + Math.cos((i * Math.PI) / 8) * 20),
  ).some(Boolean);
  if (isBeside && share((at) => seen.met[at] === WATER) >= 0.05) return 'waterline';

  const middle = (list: number[]): number =>
    list.sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? feet;
  const level = middle(homes.map((solid) => solid.y));
  if (feet - level >= 6 && feet - middle(ring(60)) >= 4 && homeAway >= 20) return 'high ground';

  const rock = nearestOf(solids.filter(({ kind, height }) => kind === 'rock' && height >= 1.2));
  if (rock && awayFrom(rock) < Math.min(15, homeAway)) {
    const covers = share((at) => solids[seen.solid[at]!] === rock);
    if (covers >= 0.03 && covers <= 0.3) return 'behind a rock';
  }

  const ahead = Math.atan2(eye.to[0] - x, eye.to[2] - z);
  const beside = homes
    .filter((solid) => awayFrom(solid) < 25)
    .map((solid) => {
      const off = wayTo(solid) - ahead;
      return Math.atan2(Math.sin(off), Math.cos(off));
    });
  const [left, right] = [-1, 1].map((side) =>
    beside.some((off) => off * side > 0.44 && off * side < 2.27),
  );
  const isOpen = solids.every(
    (solid) => awayFrom(solid) > 50 || angleBetween(wayTo(solid), ahead) > 0.17,
  );
  if (left && right && isOpen) return 'street';

  const thing = nearestOf(solids.filter(({ kind }) => kind === 'home' || kind === 'work'));
  if (thing && home && thing === home && homeAway < 30) {
    const isBefore = angleBetween(home.heading, wayTo(home) + Math.PI) < 1.31;
    if (isBefore && share((at) => solids[seen.solid[at]!] === home) >= 0.05) return 'before a home';
  }
  if (thing?.kind === 'work' && awayFrom(thing) < 30) return 'among the works';

  if (homeAway > 90) return 'out on the plain';
  const ways = homes.map(wayTo).sort((a, b) => a - b);
  const gaps = ways.map((way, i) =>
    i > 0 ? way - ways[i - 1]! : way + 2 * Math.PI - ways.at(-1)!,
  );
  // From inside a town, one sees homes all around.
  return Math.max(...gaps) < Math.PI ? 'gap in town' : 'edge of town';
}

/** What a picture earns by each rule, or null if nobody would take it at all. */
export function marksOf(
  around: Surroundings,
  eye: Eye,
  seen: Seen,
): Pick<Vantage, 'marks' | 'score' | 'nearest' | 'focus'> | null {
  const { across, down } = RAYS;
  const count = across * down;
  const { solids, star, passers, air } = around.scene;
  const { met, far, lit } = seen;
  const { ahead, right, up, half } = lensOf(eye);

  // Rays by what they meet. Parts of one thing count together.
  const rays = new Map<number, number>();
  /** Rays that meet a front with light behind its windows, and those at the edge of the picture. */
  const inviting = new Map<number, number>();
  const cut = new Map<number, number>();
  let [nearest, sky, homes, fronts, blind] = [Infinity, 0, 0, 0, 0];
  const groupOf = (which: number): number => {
    const { group } = solids[which]!;
    return group < 0 ? which : 100_000 + group;
  };
  for (let at = 0; at < count; at += 1) {
    nearest = Math.min(nearest, far[at]!);
    if (met[at] === SKY) sky += 1;
    const which = seen.solid[at]!;
    if (which < 0) continue;
    const solid = solids[which]!;
    const countUp = (of: Map<number, number>): unknown =>
      of.set(groupOf(which), (of.get(groupOf(which)) ?? 0) + 1);
    countUp(rays);
    if (seen.front[at] && solid.lit) countUp(inviting);
    if (at % across === 0 || at % across === across - 1) countUp(cut);
    if (solid.kind === 'home') homes += 1;
    if (seen.front[at] && solid.lit && far[at]! < 150) fronts += 1;
    if (!seen.front[at] && far[at]! < 25) blind += 1;
  }
  // Somebody who came to see a town sees some of it, and no wall in the face.
  if (homes < 5 || nearest < 1.4 || blind > 0.3 * count) return null;

  let [largest, focus] = [0, Infinity];
  for (const [group, size] of rays) {
    const parts = solids.flatMap((solid, which) => (groupOf(which) === group ? [solid] : []));
    const { kind } = parts[0]!;
    const share = size / count;
    // A home invites by its lit front. Its back is a wall like any other.
    const front = (inviting.get(group) ?? 0) / size;
    const worth =
      kind === 'home'
        ? lerp(0.45, 1, clamp(front / 0.5, 0, 1))
        : kind === 'work' || kind === 'other'
          ? 0.4
          : 0.7;
    const whole = lerp(1, 0.6, clamp((cut.get(group) ?? 0) / 5, 0, 1));
    const value = tent(share, 0.01, 0.08, 0.3, 0.48) * worth * whole;
    if (value <= largest) continue;
    largest = value;
    focus = Math.min(
      ...parts.map((solid) => Math.hypot(solid.x - eye.from[0], solid.z - eye.from[2])),
    );
  }

  // Near, middle, and far count only by what rises above the level ground.
  const bands = [0, 0, 0];
  const isEdge = new Uint8Array(count);
  let [steps, edges, dark, near] = [0, 0, 0, 0];
  for (let i = 0; i < across; i += 1) {
    let steepest = 1;
    for (let row = 0; row < down; row += 1) {
      const at = row * across + i;
      const here = far[at]!;
      const isBody = seen.solid[at]! >= 0;
      const v = (0.5 - (row + 0.5) / down) * 2 * half;
      const falls = -(ahead[1] + up[1] * v) / Math.hypot(1, v);
      const level = falls > 0.001 ? STANDING / falls : Infinity;
      const isRaised = met[at] !== SKY && (isBody || met[at] === WATER || here < 0.6 * level);
      if (isRaised) bands[here < 25 ? 0 : here < 250 ? 1 : 2]! += 1;
      if (here < 60 && met[at] !== SKY) {
        near += 1;
        if (lit[at] === 0 && !isBody) dark += 1;
      }
      if (row === 0) continue;
      const over = far[at - across]!;
      const jump = over / here;
      const isStep = jump > 2 && (isBody || (here > 30 && over < Infinity && isRaised));
      if (isStep) steepest = Math.max(steepest, jump);
      if (isStep) isEdge[at] = 1;
      if (i > 0 && lit[at]! > 0.05 !== lit[at - 1]! > 0.05 && !isBody) edges += 1;
    }
    if (steepest > 1) steps += 1;
  }
  const layers = bands.filter((rays) => rays > 0.03 * count).length;
  const depth = (Math.max(0, layers - 1) / 2) * clamp(steps / (0.3 * across), 0, 1);

  // Where land and sky meet, in columns that no thing closes.
  const horizons: number[] = [];
  for (let i = 0; i < across; i += 1) {
    let row = 0;
    while (row < down && met[row * across + i] === SKY) row += 1;
    if (row === down || seen.solid[row * across + i]! < 0) horizons.push(row / down);
  }
  horizons.sort((a, b) => a - b);
  const horizon = horizons[Math.floor(horizons.length / 2)] ?? 0.45;

  // The largest piece of ground on which nothing happens.
  const isBare = new Uint8Array(count);
  for (let at = 0; at < count; at += 1) {
    if (met[at] !== GROUND) continue;
    const [i, row] = [at % across, Math.floor(at / across)];
    let isPlain = true;
    for (let b = Math.max(0, row - 2); b <= Math.min(down - 1, row + 2) && isPlain; b += 1)
      for (let a = Math.max(0, i - 2); a <= Math.min(across - 1, i + 2); a += 1) {
        const other = b * across + a;
        if (isEdge[other] || (met[other] !== GROUND && met[other] !== SKY)) isPlain = false;
      }
    if (isPlain) isBare[at] = 1;
  }
  const bare = largestPiece(isBare) / count;

  const height = star ? Math.asin(clamp(star[1], -1, 1)) : Math.PI / 2;
  const isNoon = smoothstep(0.26, 0.7, height);
  let aside = Math.PI;
  let toStar = 0;
  if (star && star[1] > 0) {
    aside = angleBetween(Math.atan2(star[0], star[2]), Math.atan2(ahead[0], ahead[2]));
    const edge = Math.atan(half * ASPECT);
    toStar =
      aside < edge
        ? 0.6 + 0.4 * smoothstep(0.75 * edge, edge, aside)
        : aside < edge + 0.52
          ? 1
          : lerp(1, 0, clamp((aside - edge - 0.52) / 0.75, 0, 1));
  }
  // Without air, whatever faces away from the star is black, so light has to come from the side.
  const plainly =
    star && star[1] > 0
      ? Math.min(smoothstep(0.3, 1.1, aside), lerp(1, 0.5, smoothstep(2.2, 3, aside)))
      : 0;
  toStar = lerp(plainly, toStar, air);
  // Low light from the side draws every ripple, so ground then says something by itself.
  const raked = aside < 1.3 ? lerp(0.65, 1, isNoon) : 1;

  let walking = 0;
  for (const { x, y, z } of passers) {
    const to: Vector = [x - eye.from[0], y + 1.2 - eye.from[1], z - eye.from[2]];
    const away = Math.hypot(...to);
    const deep = dot(to, ahead);
    if (deep <= 0) continue;
    const [u, v] = [dot(to, right) / deep / (half * ASPECT), dot(to, up) / deep / half];
    if (Math.abs(u) > 0.95 || Math.abs(v) > 0.95 || !around.isFree(eye.from, unit(to), away - 0.5))
      continue;
    const tall = 1.75 / (deep * 2 * half);
    // Nobody wants a stranger in front of the lens.
    if (tall > 0.35) return null;
    walking = Math.max(walking, tent(tall, 0.02, 0.05, 0.22, 0.35));
  }

  const things = [...rays.values()].filter((rays) => rays >= 3).length;
  const marks = {
    large: largest,
    depth,
    star: toStar,
    shade:
      tent(dark / Math.max(1, near), 0.02, 0.1, 0.5, 0.85) * clamp(edges / (0.01 * count), 0, 1),
    sky: Math.min(tent(sky / count, 0.08, 0.2, 0.5, 0.75), tent(horizon, 0.12, 0.3, 0.64, 0.82)),
    ground: 1 - clamp((bare * raked - 0.12) / 0.38, 0, 1),
    few: 1 - clamp((things - 12) / 25, 0, 1),
    life: Math.max(walking, (1 - isNoon) * clamp(fronts / 12, 0, 1)),
  } satisfies Record<Rule, number>;
  let [sum, most] = [0, 0];
  for (const rule of RULES) {
    const weight = lerp(...WEIGHTS[rule], isNoon);
    sum += weight * marks[rule];
    most += weight;
  }
  return { marks, score: sum / most, nearest, focus };
}

/** How many cells the largest connected piece has. */
function largestPiece(cells: Uint8Array): number {
  const { across, down } = RAYS;
  const isLeft = cells.slice();
  let largest = 0;
  for (let start = 0; start < isLeft.length; start += 1) {
    if (!isLeft[start]) continue;
    const open = [start];
    isLeft[start] = 0;
    let size = 0;
    while (open.length > 0) {
      const at = open.pop()!;
      size += 1;
      const [i, row] = [at % across, Math.floor(at / across)];
      for (const [a, b] of [
        [i - 1, row],
        [i + 1, row],
        [i, row - 1],
        [i, row + 1],
      ] as const) {
        const next = b * across + a;
        if (a < 0 || b < 0 || a >= across || b >= down || !isLeft[next]) continue;
        isLeft[next] = 0;
        open.push(next);
      }
    }
    largest = Math.max(largest, size);
  }
  return largest;
}

/** All eyes that somebody would take, the best one first. */
export function vantagesOf(scene: Scene, key: string): Vantage[] {
  const around = new Surroundings(scene);
  return eyesAround(around, key)
    .flatMap((eye) => {
      const seen = around.look(eye);
      const found = marksOf(around, eye, seen);
      return found ? [{ eye, place: placeOf(around, eye, seen), ...found }] : [];
    })
    .sort((a, b) => b.score - a.score);
}

/**
 * The eye to show: the best one after each place has paid for how often it would win otherwise. Where a
 * place is rarely the best one and almost as good, a visitor would rather see that one.
 */
export function chooseVantage(found: readonly Vantage[]): Vantage | null {
  const worth = ({ score, place }: Vantage): number => score - (COMMON[place] ?? 0);
  return found.reduce<Vantage | null>((a, b) => (a && worth(a) >= worth(b) ? a : b), null);
}

/**
 * What places pay that would win too often. On 17 worlds drawn by lot, a home's front won 14 of 34
 * moments. With these it wins 7 of 34, and the average eye that is shown earns 0.007 less.
 */
const COMMON: Partial<Record<PlaceKind, number>> = { 'before a home': 0.06, 'gap in town': 0.02 };

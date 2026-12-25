/**
 * Draws the skin of the ground near the eye into three maps, each five times as wide as the one
 * before, and presses the prints of the people who live there into it.
 *
 * What the ground feels like decides what wind and boots leave behind, and for how long. The maps
 * are drawn again only when the eye has gone some way or the settlement has changed.
 */

import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  GLSL3,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MinEquation,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  RGBAFormat,
  RawShaderMaterial,
  Scene,
  Vector3,
  Vector4,
  WebGLArrayRenderTarget,
  ZeroFactor,
  type IUniform,
  type WebGLRenderer,
} from 'three';
import { clamp, smoothstep } from '../core/math.ts';
import type { Footing } from '../core/planet/footing.ts';
import { RandomStream } from '../core/random.ts';
import { doorstepOf } from './doors.ts';
import { objectModel } from './objects/catalog.ts';
import type { Placement } from './settlement.ts';
import {
  CONTACT_FRAGMENT,
  CONTACT_VERTEX,
  FLOOR_FRAGMENT,
  FLOOR_VERTEX,
  PRINT_FRAGMENT,
  PRINT_VERTEX,
} from './shaders/floor.ts';
import type { Way } from './ways.ts';

/** Half the width of each map, in meters. */
const HALVES = [12, 62, 325] as const;
/** Prints are too small for the widest map. */
const PRINTED = 2;
/** Above this height nobody sees the skin of the ground. */
const SEEN_FROM = 420;
/** Length of a step, half the distance between both feet, and half the length of a boot, in meters. */
const STEP = 0.66;
const ASIDE = 0.11;
const BOOT = 0.16;
/** Distance from the middle of a rover to its wheels. */
const WHEEL_ASIDE = 0.95;
const FLAT = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

/** Writes the footing of a world into the uniforms of `FEEL` in the shaders. */
export function feelUniforms(footing: Footing, bar: number): [Vector4, Vector4, Vector4] {
  // A print that is gone tomorrow and one that lasts for ages are both common, so days count as powers.
  const lasts = clamp((Math.log10(footing.printDays) + 1) / 5, 0, 1);
  return [
    new Vector4(footing.loose, footing.frozen, footing.wet, footing.snow),
    new Vector4(footing.crusted, footing.sinkMillimeters / 1000, footing.holdsEdges, lasts),
    new Vector4(
      footing.windReach,
      footing.rippleMeters,
      footing.grainMillimeters / 1000,
      bar > 1e-4 ? 1 : 0,
    ),
  ];
}

/** Where people walked: a line with a number of walkers, and whether a rover drove there too. */
interface Walk {
  points: readonly (readonly [number, number])[];
  walkers: number;
  spread: number;
  rover: boolean;
}

function walksOf(
  placements: readonly Placement[],
  ways: readonly Way[],
  lasts: number,
  deep: number,
): Walk[] {
  // Nobody breaks a new way through deep snow while there is an old one.
  const many = 4 * lasts * (1 - 0.6 * deep);
  const walks = ways.map(({ ends, points, used, half }): Walk => ({
    points,
    walkers: 1 + Math.round(many * Math.min(used, 1)),
    spread: Math.max(half, 0.6) * (0.9 - 0.5 * deep),
    // A rover brought most houses to their place.
    rover: half > 0.5 || (ends.length === 1 && ends[0]! % 3 === 0),
  }));
  const random = new RandomStream('errands');
  placements.forEach((p) => {
    if (p.kind !== 'house') return;
    const { width, depth } = objectModel(p.kind, p.variant);
    const s = Math.sin(p.heading);
    const c = Math.cos(p.heading);
    const at = (x: number, z: number): [number, number] => [
      p.x + c * x + s * z,
      p.z - s * x + c * z,
    ];
    const w = width / 2;
    const d = depth / 2;
    const step = doorstepOf(p)!;
    const [stepX, stepZ] = [step.x - p.x, step.z - p.z];
    const [door, front] = [c * stepX - s * stepZ, s * stepX + c * stepZ];
    // The way around the house begins at the side where the door is.
    const side = door < 0 ? -1 : 1;
    // Some doors lie deeper than the rest of the front.
    const before = Math.max(front, d + 0.3);
    // Whoever lives here walks around the house and looks after its ropes and its skin.
    walks.push({
      points: [
        at(door, front),
        at(0, before + random.between(0, 0.8)),
        at(-side * 3.1, before + random.between(-0.3, 0.8)),
        at(-side * (w + 1.8), d * 0.7),
        at(-side * (w + 2.1), -d * 0.6),
        at(-side * w * 0.4, -d - 1.9),
        at(side * (w + 1.9), -d * 0.8),
        at(side * (w + 1.7), d * 0.8),
        at(door, front + 0.4),
      ],
      walkers: 1 + Math.round(lasts * 1.4 * (1 - deep)),
      spread: 0.35,
      rover: false,
    });
    for (let i = 0; i < 1 + Math.round((1 + lasts * 4) * (1 - deep)); i += 1) {
      const angle = random.between(-1.25, 1.25);
      const far = random.between(5, 17);
      const bend = random.between(-2.5, 2.5);
      walks.push({
        points: [
          at(door, front),
          at(door * 0.6 + Math.sin(angle) * far * 0.5 + bend, front + Math.cos(angle) * far * 0.5),
          at(door + Math.sin(angle) * far, front + Math.cos(angle) * far),
        ],
        walkers: 1 + (random.chance(0.4) ? 1 : 0),
        spread: 0.5,
        rover: false,
      });
    }
  });
  return walks;
}

/** Rounds the corners of a line. */
function rounded(points: Walk['points']): [number, number][] {
  let line = points.map((p): [number, number] => [p[0], p[1]]);
  for (let round = 0; round < 2; round += 1) {
    const next: [number, number][] = [line[0]!];
    for (let i = 0; i + 1 < line.length; i += 1) {
      const [ax, az] = line[i]!;
      const [bx, bz] = line[i + 1]!;
      next.push(
        [ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25],
        [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75],
      );
    }
    next.push(line[line.length - 1]!);
    line = next;
  }
  return line;
}

interface Prints {
  spots: number[];
  presses: number[];
}

/** Every print, the oldest first, because a later one wipes out what lies under it. */
function printsOf(walks: readonly Walk[], footing: Footing, lasts: number): Prints {
  const spots: number[] = [];
  const presses: number[] = [];
  const random = new RandomStream('prints');
  // Drawn a little deeper than they are. On a small screen, a centimeter would not be seen.
  const sink =
    Math.max(footing.sinkMillimeters / 1000, 0.002) +
    0.012 * smoothstep(0.001, 0.008, footing.sinkMillimeters / 1000);
  const wheelSink = Math.min(sink * 0.8 + 0.004, 0.16);
  // Wind fills prints where it can lift grains, and the few that are left are fresh.
  const oldest = 1 - clamp(lasts * 1.6, 0.25, 0.95);
  const along = (
    line: readonly [number, number][],
    step: number,
    each: (x: number, z: number, heading: number, at: number) => void,
  ): void => {
    let left = 0;
    let gone = 0;
    for (let i = 0; i + 1 < line.length; i += 1) {
      const [ax, az] = line[i]!;
      const [bx, bz] = line[i + 1]!;
      const length = Math.hypot(bx - ax, bz - az);
      if (length < 1e-4) continue;
      const heading = Math.atan2(bx - ax, bz - az);
      let t = left;
      for (; t < length; t += step)
        each(ax + ((bx - ax) * t) / length, az + ((bz - az) * t) / length, heading, gone + t);
      left = t - length;
      gone += length;
    }
  };
  for (const { points, rover } of walks) {
    if (!rover) continue;
    const aside = random.normal(0, 0.5);
    const age = random.between(0.1, 0.4 + oldest * 0.5);
    along(rounded(points), 0.42, (x, z, heading, at) => {
      for (const side of [-WHEEL_ASIDE, WHEEL_ASIDE]) {
        const o = side + aside;
        spots.push(x + Math.cos(heading) * o, z - Math.sin(heading) * o, heading, 0.27);
        presses.push(0, wheelSink, age, at % 100);
      }
    });
  }
  for (const { points, walkers, spread } of walks) {
    const line = rounded(points);
    for (let walker = 0; walker < walkers; walker += 1) {
      const aside = random.normal(0, spread);
      const back = random.chance(0.5) ? Math.PI : 0;
      const age = random.between(0, 0.25 + oldest);
      const step = STEP * random.between(0.9, 1.08) * (sink > 0.12 ? 0.8 : 1);
      const sway = random.between(0, 6);
      let foot = 1;
      along(line, step, (x, z, heading, at) => {
        foot = -foot;
        const o =
          aside + foot * (ASIDE + (sink > 0.12 ? 0.03 : 0)) + Math.sin(at * 0.35 + sway) * 0.22;
        const turn = heading + back + foot * 0.12 + random.normal(0, 0.06);
        spots.push(
          x + Math.cos(heading) * o,
          z - Math.sin(heading) * o,
          turn,
          BOOT * (sink > 0.12 ? 1.2 : 1),
        );
        presses.push(
          foot,
          sink * random.between(0.75, 1.05),
          clamp(age + random.normal(0, 0.08), 0, 1),
          random.uniform() * 10,
        );
      });
    }
  }
  return { spots, presses };
}

/** One square for each thing that is drawn into a map. */
function squares(): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute(
    'corner',
    new BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

export class Floor {
  /** Three maps in one image, because graphics cards read few images at once. */
  readonly target: WebGLArrayRenderTarget;
  /** Middle and half the width of each map, for the shaders. */
  readonly tiles = HALVES.map(() => new Vector3());
  private readonly size: number;
  private readonly scene = new Scene();
  private readonly printScene = new Scene();
  private readonly contactScene = new Scene();
  private readonly material: RawShaderMaterial;
  private readonly printMaterial: RawShaderMaterial;
  private readonly contacts: Mesh<InstancedBufferGeometry>;
  private readonly own: Record<string, IUniform> = {
    uTile: { value: new Vector3() },
    uTexel: { value: 1 },
  };
  private prints: { spots: Float32Array; presses: Float32Array } | null = null;
  private stale = true;

  constructor(shared: Record<string, IUniform>, size: number) {
    this.size = size;
    this.target = new WebGLArrayRenderTarget(size, size, HALVES.length, {
      type: HalfFloatType,
      format: RGBAFormat,
      depthBuffer: false,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: true,
      anisotropy: 8,
    });
    this.target.texture.name = 'ground';
    const uniforms = { ...shared, ...this.own };
    this.material = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: FLOOR_VERTEX,
      fragmentShader: FLOOR_FRAGMENT,
      uniforms,
      depthTest: false,
      depthWrite: false,
    });
    this.printMaterial = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: PRINT_VERTEX,
      fragmentShader: PRINT_FRAGMENT,
      uniforms,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      // The last channel holds stones, and a boot pushes them out of the way.
      blendSrcAlpha: ZeroFactor,
      blendDstAlpha: OneMinusSrcAlphaFactor,
    });
    const contactMaterial = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: CONTACT_VERTEX,
      fragmentShader: CONTACT_FRAGMENT,
      uniforms,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: CustomBlending,
      blendSrc: ZeroFactor,
      blendDst: OneFactor,
      blendEquation: AddEquation,
      blendEquationAlpha: MinEquation,
    });
    this.contacts = new Mesh(squares(), contactMaterial);
    this.contacts.frustumCulled = false;
    this.contacts.visible = false;
    this.contactScene.add(this.contacts);
    const triangle = new BufferGeometry();
    triangle.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
    );
    const screen = new Mesh(triangle, this.material);
    screen.frustumCulled = false;
    this.scene.add(screen);
  }

  /** Something on the ground has changed. */
  forget(): void {
    this.stale = true;
  }

  /** Takes the ways on which people go and the things that stand there. */
  setWalks(ways: readonly Way[], placements: readonly Placement[], footing: Footing): void {
    const lasts = clamp((Math.log10(footing.printDays) + 1) / 5, 0, 1);
    const { spots, presses } = printsOf(
      walksOf(placements, ways, lasts, smoothstep(60, 220, footing.sinkMillimeters)),
      footing,
      lasts,
    );
    this.prints = { spots: Float32Array.from(spots), presses: Float32Array.from(presses) };
    this.stale = true;
  }

  /** Takes the stones near the eye that are bodies. The next map darkens the ground at their feet. */
  setStones(stones: readonly Pick<Placement, 'x' | 'z' | 'scale'>[]): void {
    const { geometry } = this.contacts;
    // Or the graphics card would keep the old ones.
    geometry.dispose();
    geometry.setAttribute(
      'stone',
      new InstancedBufferAttribute(
        Float32Array.from(stones.flatMap(({ x, z, scale }) => [x, z, scale])),
        3,
      ),
    );
    geometry.instanceCount = stones.length;
    this.contacts.visible = stones.length > 0;
  }

  /**
   * Draws the maps that the eye has left behind, or all of them after a change. The eye looks at
   * `target`, and `ground` is the height of the ground below it.
   */
  prepare(renderer: WebGLRenderer, eye: Vector3, target: Vector3, ground: number): void {
    const height = Math.max(eye.y - ground, 1);
    if (height > SEEN_FROM) return;
    const ahead = { x: target.x - eye.x, z: target.z - eye.z };
    const level = Math.hypot(ahead.x, ahead.z) || 1;
    HALVES.forEach((half, layer) => {
      const tile = this.tiles[layer]!;
      // The lower edge of a picture shows ground about three times as far away as the eye is high.
      const far = Math.min(Math.max(half * 0.55, height * 3.2), half * 0.55 + height * 2.6);
      const x = eye.x + (ahead.x / level) * far;
      const z = eye.z + (ahead.z / level) * far;
      if (!this.stale && tile.z > 0 && Math.hypot(tile.x - x, tile.y - z) < half * 0.22) return;
      const texel = (2 * half) / this.size;
      tile.set(Math.round(x / texel) * texel, Math.round(z / texel) * texel, half);
      this.draw(renderer, layer, texel);
    });
    this.stale = false;
  }

  private draw(renderer: WebGLRenderer, layer: number, texel: number): void {
    const tile = this.tiles[layer]!;
    (this.own.uTile!.value as Vector3).copy(tile);
    this.own.uTexel!.value = texel;
    this.printScene.clear();
    const mesh = layer < PRINTED ? this.printsNear(tile) : null;
    if (mesh) this.printScene.add(mesh);
    const steps = [this.scene];
    if (layer < PRINTED && this.contacts.visible) steps.push(this.contactScene);
    if (mesh) steps.push(this.printScene);
    renderer.setRenderTarget(this.target, layer);
    // Coarser copies are made once, after the last step.
    const { texture } = this.target;
    steps.forEach((step, i) => {
      texture.generateMipmaps = i === steps.length - 1;
      renderer.render(step, FLAT);
    });
    mesh?.geometry.dispose();
  }

  private printsNear({ x, y, z: half }: Vector3): Mesh | null {
    if (!this.prints) return null;
    const { spots, presses } = this.prints;
    const near: number[] = [];
    const how: number[] = [];
    for (let i = 0; i < spots.length; i += 4) {
      if (Math.abs(spots[i]! - x) > half + 1 || Math.abs(spots[i + 1]! - y) > half + 1) continue;
      for (let k = 0; k < 4; k += 1) {
        near.push(spots[i + k]!);
        how.push(presses[i + k]!);
      }
    }
    if (near.length === 0) return null;
    const geometry = squares();
    geometry.setAttribute('spot', new InstancedBufferAttribute(new Float32Array(near), 4));
    geometry.setAttribute('press', new InstancedBufferAttribute(new Float32Array(how), 4));
    geometry.instanceCount = near.length / 4;
    const mesh = new Mesh(geometry, this.printMaterial);
    mesh.frustumCulled = false;
    return mesh;
  }
}

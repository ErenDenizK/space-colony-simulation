/**
 * Draws the map of what has settled around the things of a town. See `shaders/settled.ts`.
 *
 * Both halves of the map come from the same list and the same formula. The half around the eye is
 * drawn again only when the eye has moved on by some meters.
 */

import {
  AddEquation,
  BufferAttribute,
  CustomBlending,
  GLSL3,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  MaxEquation,
  MinEquation,
  Mesh,
  OneFactor,
  OrthographicCamera,
  RawShaderMaterial,
  RGBAFormat,
  Scene,
  SrcColorFactor,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  ZeroFactor,
  type IUniform,
  type WebGLRenderer,
} from 'three';
import { ContactImages } from './contact.ts';
import type { Bank, Doorstep, Obstacle, Settling, Treading } from './settling.ts';
import { SETTLING_FRAGMENT, SETTLING_VERTEX } from './shaders/settled.ts';
import { TRACE_CODES } from './traces.ts';
import type { Ring } from './warmth.ts';
import type { Stretch } from './ways.ts';

/** Half the width of the fine map around the eye, and how far the eye goes before it follows. */
export const NEAR_HALF = 40;
export const NEAR_STEP = 4;
/** From this height above the ground on, the map of the whole town is fine enough. */
const NEAR_BELOW = 60;
/** Widest half of the map of the town, in meters. */
const TOWN_HALF = 640;
/** Warmth ends at this share of a ring's radius, and is a half at 1. */
const WARM_REACH = 1.45;

/** An empty place. */
export const NOTHING: Settling = {
  fresh: [],
  pads: [],
  obstacles: [],
  doorsteps: [],
  touching: [],
  sills: [],
  traces: [],
  isRough: false,
  vague: [],
};

const FLAT = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

export class GroundMap {
  /** What the shaders read. The town that is shown puts them into the shared ones. */
  readonly uniforms: {
    uSettled: WebGLRenderTarget['texture'];
    uSettledTown: Vector4;
    uSettledNear: Vector4;
    uTread: Vector4;
  };
  private readonly renderer: WebGLRenderer;
  private readonly target: WebGLRenderTarget;
  private readonly scene = new Scene();
  private readonly heaped: Mesh;
  private readonly laid: Mesh;
  /** What lies around the stones that only the eye's surroundings have. */
  private readonly strewn: Mesh;
  private readonly thawed: Mesh;
  private readonly pads: Mesh;
  /** What each foot of a thing does to the ground: drifts, a wall of what gave way, and steps. */
  private readonly feet: readonly Mesh[];
  private readonly bowls: readonly Mesh[];
  private readonly sills: readonly Mesh[];
  private readonly indoors: Mesh;
  private readonly contacts = new ContactImages();
  private readonly contactImages: IUniform<ContactImages['texture']> = {
    value: this.contacts.texture,
  };
  private readonly press: IUniform<Vector3> = { value: new Vector3() };
  /** Each is drawn to clear drifts away, and to mark where people walk. */
  private readonly doors: readonly Mesh[];
  private readonly ways: readonly Mesh[];
  private readonly tile = new Vector4();
  private readonly rain: IUniform<number> = { value: 0 };
  private readonly bank: IUniform<Vector3> = { value: new Vector3() };
  private standing: Settling = NOTHING;
  private treaded: readonly Stretch[] = [];
  private warm: readonly Ring[] = [];
  private townStale = true;
  private nearStale = true;

  constructor(renderer: WebGLRenderer, shared: Record<string, IUniform>, size: number) {
    this.renderer = renderer;
    this.target = new WebGLRenderTarget(size * 2, size, {
      type: HalfFloatType,
      format: RGBAFormat,
      depthBuffer: false,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
    });
    this.uniforms = {
      uSettled: this.target.texture,
      uSettledTown: new Vector4(0, 0, 1, 0),
      uSettledNear: new Vector4(0, 0, 1, 0),
      uTread: new Vector4(),
    };
    const uniforms = {
      uNoise: shared.uNoise!,
      uWind: shared.uWind!,
      uTile: { value: this.tile },
      uRain: this.rain,
      uBank: this.bank,
      uTread: { value: this.uniforms.uTread },
      uPress: this.press,
      uContact: this.contactImages,
    };
    const layer = (
      order: number,
      defines: Record<string, number>,
      blend: 'adds' | 'clears' | 'joins' | 'limits',
    ): Mesh => {
      const shape = new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: SETTLING_VERTEX,
        fragmentShader: SETTLING_FRAGMENT,
        uniforms,
        defines: {
          ...{ ...defines, TILE: size },
          ...(blend === 'clears' && { CLEARS: 1 }),
          ...(blend === 'limits' && { LIMITS: 1 }),
        },
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: CustomBlending,
        // Drifts add up. Where two ways meet, the ground is not pressed twice.
        blendEquation:
          blend === 'joins' ? MaxEquation : blend === 'limits' ? MinEquation : AddEquation,
        blendSrc: blend === 'clears' ? ZeroFactor : OneFactor,
        blendDst: blend === 'clears' ? SrcColorFactor : OneFactor,
        blendSrcAlpha: blend === 'clears' ? ZeroFactor : OneFactor,
        blendDstAlpha: OneFactor,
      });
      const mesh = new Mesh(rectangles([]), shape);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      this.scene.add(mesh);
      return mesh;
    };
    // People heap soil against a wall but not before its door. Only then the wind comes.
    this.heaped = layer(0, { HEAPED: 1 }, 'adds');
    const gaps = layer(1, { SWEPT: 1, EVER: 1 }, 'clears');
    this.laid = layer(2, {}, 'adds');
    this.strewn = layer(2, {}, 'adds');
    this.thawed = layer(2, { THAWED: 1 }, 'adds');
    const both = (defines: Record<string, number>): Mesh[] => [
      layer(3, defines, 'clears'),
      layer(5, defines, 'joins'),
    ];
    this.doors = [gaps, ...both({ SWEPT: 1 })];
    this.ways = both({ WAYS: 1 });
    // The level of a pad stays, also where people walk on it.
    this.pads = layer(4, { PAD: 1 }, 'adds');
    // Nobody clears away the ground that a foot has pushed up, or it would stand on a table again.
    this.feet = [
      layer(2, { CONTACT: 1 }, 'adds'),
      layer(3.1, { CONTACT: 1, CLOSE: 1 }, 'adds'),
      layer(4, { CONTACT: 1, PRESSED: 1 }, 'adds'),
      layer(5, { CONTACT: 1, VISITED: 1 }, 'joins'),
      layer(5.1, { CONTACT: 1, CLOSE: 1 }, 'clears'),
    ];
    // Feet clear and tread the ground before a step, whatever lies along the wall beside it.
    this.bowls = [
      layer(3.2, { BOWL: 1 }, 'clears'),
      layer(4, { BOWL: 1 }, 'adds'),
      layer(5.2, { BOWL: 1, WORN: 1 }, 'joins'),
    ];
    // Last of all, so that nothing lies over a sill or a floor that comes after them.
    this.sills = [layer(4, { SILL: 1 }, 'adds'), layer(9, { SILL: 1 }, 'limits')];
    this.indoors = layer(9, { CONTACT: 1, INDOORS: 1 }, 'limits');
  }

  /** Pieces of all ways on which people go, for whoever draws their prints. */
  get stretches(): readonly Stretch[] {
    return this.treaded;
  }

  /** Where people step out of a door, for the same. */
  get doorsteps(): readonly Doorstep[] {
    return this.standing.doorsteps;
  }

  /** How much is left of the last prints before each thing, from 0 to 1. */
  get fresh(): readonly number[] {
    return this.standing.fresh;
  }

  /**
   * Takes what stands in the town. `tread` holds what `treadOf` says of its ground, for the shaders,
   * and `treading` all of it.
   */
  set(
    settling: Settling,
    rain: number,
    tread: Vector4,
    { height, reach, snow }: Bank,
    { sink, walks, bowl }: Treading,
  ): void {
    const { pads, obstacles, doorsteps, touching, sills, traces } = settling;
    this.press.value.set(sink, walks, bowl);
    this.standing = settling;
    this.rain.value = rain;
    this.uniforms.uTread.copy(tread);
    this.bank.value.set(height, reach, snow);
    fill(
      [this.pads],
      pads.map((p) => [
        ...[p.x, p.z, Math.sin(p.heading), Math.cos(p.heading)],
        ...[p.halfWidth, p.halfDepth, 0, Math.abs(p.x * 0.37 + p.z * 0.61) % 1],
        ...[p.slope[0], p.slope[1], p.sunk, 0],
      ]),
    );
    fill(
      [this.laid],
      [
        ...obstacles.map(rowOf),
        ...traces.map((t) => [
          ...[t.x, t.z, Math.sin(t.heading), Math.cos(t.heading)],
          ...[t.halfWidth, t.halfDepth, t.depth, t.chance],
          ...[t.left, 0, TRACE_CODES[t.kind], 0],
        ]),
      ],
    );
    fill(
      [this.heaped],
      obstacles.filter(({ banked, isStone }) => banked > 0 && !isStone).map(rowOf),
    );
    fill(
      this.doors,
      doorsteps.map((d) => [
        ...[d.x, d.z, Math.sin(d.heading), Math.cos(d.heading)],
        ...[d.radius, d.radius, 1, Math.abs(d.x * 0.37 + d.z * 0.61) % 1],
        ...[d.used, d.worn, 0, 0],
      ]),
    );
    const steps = doorsteps.filter(({ worn, isStep }) => isStep && worn > 0.02);
    fill(
      this.bowls,
      steps.map((d) => [
        ...[d.x, d.z, Math.sin(d.heading), Math.cos(d.heading)],
        ...[0.95, 0, 0, Math.abs(d.x * 0.37 + d.z * 0.61) % 1],
        ...[d.used, d.worn, 0, 0],
      ]),
    );
    const images = this.contacts.numbers(touching.map(({ contact }) => contact));
    this.contactImages.value = this.contacts.texture;
    fill(
      this.sills,
      sills.map(({ x, z, heading, halfWidth, halfDepth, most, slope, heap }) => [
        ...[x, z, Math.sin(heading), Math.cos(heading)],
        ...[halfWidth, halfDepth, most, Math.abs(x * 0.37 + z * 0.61) % 1],
        ...[...slope, heap, 0],
      ]),
    );
    fill(
      [this.indoors],
      touching.flatMap(({ x, z, heading, scale, contact, indoors }, i) =>
        indoors
          ? [
              [
                ...[x, z, heading, indoors.most],
                ...[...contact.half, images[i]!, scale],
                ...[...contact.middle, ...indoors.slope],
              ],
            ]
          : [],
      ),
    );
    fill(
      this.feet,
      touching.map(({ x, z, heading, scale, contact, grown, visited }, i) => [
        ...[x, z, Math.sin(heading), Math.cos(heading)],
        ...[...contact.half, images[i]!, scale],
        ...[...contact.middle, grown, visited],
      ]),
    );
    this.measure();
  }

  /** Takes the stones around the eye. */
  setStones(stones: readonly Obstacle[]): void {
    fill([this.strewn], stones.map(rowOf));
    this.nearStale = true;
  }

  /** Takes the ways on which people go. */
  setWays(stretches: readonly Stretch[]): void {
    this.treaded = stretches;
    fill(
      this.ways,
      stretches.map(({ from, to, half, load }) => [
        ...[from[0], from[1], to[0], to[1]],
        ...[half, load, 0, 0.37],
        ...[0, 0, 0, 0],
      ]),
    );
    this.measure();
  }

  /** Clears the frost around whatever is warm. */
  setWarmth(rings: readonly Ring[]): void {
    const same = ({ x, z, radius }: Ring, i: number): boolean => {
      const old = this.warm[i];
      return old?.x === x && old.z === z && old.radius === radius;
    };
    if (rings.length === this.warm.length && rings.every(same)) return;
    this.warm = rings;
    fill(
      [this.thawed],
      rings.map(({ x, z, radius }) => [
        ...[x, z, 0, 1],
        ...[radius, radius, 0, 0],
        ...[0, 0, 0, 0],
      ]),
    );
    this.measure();
  }

  /** Makes the map of the town as wide as it has to be. */
  private measure(): void {
    let half = 0;
    const reach = (x: number, z: number, beyond: number): void => {
      half = Math.max(half, Math.abs(x) + beyond, Math.abs(z) + beyond);
    };
    for (const { x, z, isStone } of this.standing.obstacles) if (!isStone) reach(x, z, 30);
    for (const { from } of this.treaded) reach(...from, 20);
    for (const { x, z, radius } of this.warm) reach(x, z, radius * WARM_REACH);
    const isEmpty = half === 0 && this.standing.obstacles.length === 0;
    // The map fades out before its edge.
    this.uniforms.uSettledTown.set(
      0,
      0,
      Math.min(Math.max(half * 1.2, 60), TOWN_HALF),
      isEmpty ? 0 : 1,
    );
    this.forget();
  }

  /** Whether anything on the map has changed since it was last drawn. */
  get isStale(): boolean {
    return this.townStale;
  }

  /** The next frame draws the map anew. */
  forget(): void {
    this.townStale = this.nearStale = true;
  }

  /**
   * Brings the map up to date for an eye that looks at a place, both in the town's own frame.
   * `ground` is the height of the ground below the eye.
   */
  prepare(eye: Vector3, target: Vector3, ground: number): void {
    const { uSettledNear: near, uSettledTown: town } = this.uniforms;
    const isLow = town.w > 0 && eye.y - ground < NEAR_BELOW;
    if (!isLow) near.w = 0;
    else {
      const [x, z] = nearMiddle(eye, target);
      if (near.w === 0 || near.x !== x || near.y !== z || near.z !== NEAR_HALF)
        this.nearStale = true;
      near.set(x, z, NEAR_HALF, 1);
    }
    if (this.townStale && town.w > 0) this.drawTile(this.uniforms.uSettledTown, 0);
    if (this.nearStale && isLow) this.drawTile(near, 1);
    this.townStale = false;
    if (isLow) this.nearStale = false;
  }

  private drawTile({ x, y, z }: Vector4, right: 0 | 1): void {
    const { renderer, target, tile } = this;
    tile.set(x, y, z, right);
    this.strewn.visible = right === 1;
    target.scissorTest = true;
    target.scissor.set((right * target.width) / 2, 0, target.width / 2, target.height);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
    renderer.render(this.scene, FLAT);
  }
}

/** Middle of the fine map and the fine mesh: a little ahead of the eye, on an even grid. */
export function nearMiddle(eye: Vector3, target: Vector3): [x: number, z: number] {
  const ahead = new Vector3().subVectors(target, eye).setY(0);
  const far = Math.min(ahead.length(), NEAR_HALF * 0.5);
  if (far > 0) ahead.setLength(far);
  const on = (value: number): number => Math.round(value / NEAR_STEP) * NEAR_STEP;
  return [on(eye.x + ahead.x), on(eye.z + ahead.z)];
}

const rowOf = (o: Obstacle): number[] => [
  ...[o.x, o.z, Math.sin(o.heading), Math.cos(o.heading)],
  ...[o.halfWidth, o.halfDepth, o.height, o.chance],
  ...[o.grown, o.buried, o.isStone ? 1 : 0.4 * o.round, o.banked],
];

/** Gives layers new rectangles. */
function fill(layers: readonly Mesh[], rows: readonly (readonly number[])[]): void {
  const geometry = rectangles(rows);
  for (const layer of layers) {
    layer.geometry.dispose();
    layer.geometry = geometry;
  }
}

/** One rectangle for each row of twelve numbers. */
function rectangles(rows: readonly (readonly number[])[]): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  const corners = new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]);
  geometry.setAttribute('corner', new BufferAttribute(corners, 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const count = Math.max(rows.length, 1);
  for (const [i, name] of ['spot', 'size', 'life'].entries()) {
    const values = new Float32Array(count * 4);
    rows.forEach((row, k) => values.set(row.slice(i * 4, i * 4 + 4), k * 4));
    geometry.setAttribute(name, new InstancedBufferAttribute(values, 4));
  }
  geometry.instanceCount = rows.length;
  return geometry;
}

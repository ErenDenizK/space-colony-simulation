/**
 * Draws the skin of the land into pages and hands them to the shaders. See `shaders/pages.ts` for
 * what stands in a page, and `pages.ts` for which ones there are.
 */

import {
  DataArrayTexture,
  DataTexture,
  DoubleSide,
  Frustum,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  RGBAFormat,
  RawShaderMaterial,
  Scene,
  Sphere,
  UnsignedByteType,
  Vector3,
  Vector4,
  WebGLArrayRenderTarget,
  type BufferGeometry,
  type IUniform,
  type PerspectiveCamera,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { drawnGround } from './drawn-ground.ts';
import type { Floor } from './floor.ts';
import type { GroundMap } from './ground-map.ts';
import {
  PageBook,
  onMap,
  parentOf,
  squareAt,
  texelOf,
  widthOf,
  type Page,
  type Square,
} from './pages.ts';
import {
  PAGE_LEVELS,
  PAGE_SIDE,
  PAGE_STRETCH,
  PAGE_VERTEX,
  SKETCHED_TO,
  SKETCH_SIDE,
  TABLE_SIDE,
} from './shaders/pages.ts';
import { TERRAIN_FRAGMENT } from './shaders/terrain.ts';
import type { TerrainMeshData } from './terrain-mesh.ts';

/** Reliefs that are drawn before the pages that need them. */
const SKETCHES = 8;
/** Pages with finer texels than this show what the light of the hour does to small relief, in meters. */
const SHADED_TO = 1.3;
/** The star moves on by this angle before pages are drawn anew, in radians. */
const TURNS = 0.044;
/**
 * Pages with texels up to this width need what has settled finer than the map of the town has it, in
 * meters. Each of them lies within the good part of a square of this half width on such a grid.
 */
const SETTLED_TO = 0.17;
const SETTLED_HALF = 40;

const FLAT = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

/** A rectangle in which the ground has changed. */
export type Changed = readonly [minX: number, minZ: number, maxX: number, maxZ: number];

/** What the pages have to know about the town that they lie under. */
export interface Skin {
  floor: Floor;
  settled: GroundMap;
  /** What has changed since the last picture. */
  changed: readonly Changed[];
}

type Corner = [x: number, z: number];

export class GroundPages {
  /** Draws all pages at once, however long that takes, instead of a few in each picture. */
  isPatient = false;
  /** Pages in each picture. */
  most = 10;
  private readonly renderer: WebGLRenderer;
  private readonly shared: Record<string, IUniform>;
  private readonly book: PageBook;
  private readonly target: WebGLArrayRenderTarget;
  private readonly sketches: WebGLArrayRenderTarget;
  private readonly table: DataTexture;
  private readonly scene = new Scene();
  private readonly materials: Record<'land' | 'shore', RawShaderMaterial>;
  private readonly own = {
    uPage: { value: new Vector4() },
    uSketch: { value: null as Texture | null },
    uSketchLayer: { value: 0 },
  };
  /** Direction of the star, or of a lamp, that the relief of each page is shaded from. */
  private readonly shades = new Map<number, number>();
  /** Edges of each patch of the mesh on the map. */
  private patches: { mesh: Mesh; low: Corner; high: Corner }[] = [];
  private written = -1;
  private isSetUp = false;

  /** `room` is how many pages there can be. */
  constructor(renderer: WebGLRenderer, shared: Record<string, IUniform>, room: number) {
    this.renderer = renderer;
    this.shared = shared;
    this.book = new PageBook(room);
    this.target = new WebGLArrayRenderTarget(PAGE_SIDE, PAGE_SIDE, room, { depthBuffer: false });
    this.target.textures = [UnsignedByteType, HalfFloatType].map((type) => {
      const texture = new DataArrayTexture(null, PAGE_SIDE, PAGE_SIDE, room);
      texture.format = RGBAFormat;
      texture.type = type;
      // There is only one size of each page. But three.js looks along long pixels only with this filter.
      texture.minFilter = LinearMipmapLinearFilter;
      texture.magFilter = LinearFilter;
      texture.anisotropy = PAGE_STRETCH;
      texture.generateMipmaps = false;
      Object.assign(texture, { isRenderTargetTexture: true });
      texture.name = 'pages';
      return texture;
    });
    this.sketches = new WebGLArrayRenderTarget(SKETCH_SIDE, SKETCH_SIDE, SKETCHES, {
      type: HalfFloatType,
      format: RGBAFormat,
      depthBuffer: false,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: true,
    });
    this.sketches.texture.name = 'sketches';
    this.table = new DataTexture(
      this.book.table,
      TABLE_SIDE,
      TABLE_SIDE * PAGE_LEVELS,
      RGBAFormat,
      UnsignedByteType,
    );
    this.table.minFilter = this.table.magFilter = NearestFilter;
    shared.uPageTable!.value = this.table;
    shared.uPageColor!.value = this.target.textures[0]!;
    shared.uPageShape!.value = this.target.textures[1]!;
    this.own.uSketch.value = this.sketches.texture;
    const material = (defines: Record<string, number>): RawShaderMaterial =>
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: PAGE_VERTEX,
        fragmentShader: TERRAIN_FRAGMENT,
        uniforms: { ...shared, ...this.own },
        defines: { PAGE: 1, ...defines },
        side: DoubleSide,
        depthTest: false,
        depthWrite: false,
      });
    this.materials = { land: material({}), shore: material({ SEA: 1 }) };
  }

  /**
   * Takes the ground of another planet. `patches` are the parts of its mesh, and `isLand` says
   * whether anything in a square is read from pages. Only worlds with a sea need it.
   */
  setGround(
    mesh: TerrainMeshData,
    { radius, distance }: { radius: number; distance: number },
    patches: readonly BufferGeometry[],
    isLand?: (square: Square) => boolean,
  ): void {
    this.scene.clear();
    const { indices } = mesh;
    const corners = cornersOnMap(mesh, distance);
    this.patches = patches.map((geometry) => {
      const low: Corner = [Infinity, Infinity];
      const high: Corner = [-Infinity, -Infinity];
      const { start, count } = geometry.drawRange;
      for (let i = start; i < start + count; i += 1)
        for (const axis of [0, 1] as const) {
          const value = corners[indices[i]! * 2 + axis]!;
          if (value < low[axis]) low[axis] = value;
          if (value > high[axis]) high[axis] = value;
        }
      const patch = new Mesh(geometry, isLand ? this.materials.shore : this.materials.land);
      patch.frustumCulled = false;
      patch.matrixAutoUpdate = false;
      this.scene.add(patch);
      return { mesh: patch, low, high };
    });
    const heightAt = drawnGround(mesh, radius * 0.88);
    this.book.setGround({ radius, distance, heightAt, ...(isLand && { isLand }) });
    this.shades.clear();
  }

  /** The graphics card has lost everything, or the whole ground has changed. */
  forget(): void {
    this.book.clear();
    this.shades.clear();
    this.isSetUp = false;
  }

  /** Draws what this picture needs, or a part of it. The uniforms are those of the town. */
  prepare(camera: PerspectiveCamera, perRadian: number, skin: Skin): void {
    this.setUp();
    this.wear(skin.changed);
    const frustum = new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    const ball = new Sphere();
    const shade = this.shadeFrom();
    const pages = this.book.turn(
      {
        eye: camera.position.toArray(),
        perRadian,
        sees: (middle, radius) => {
          ball.center.set(...middle);
          ball.radius = radius;
          return frustum.intersectsSphere(ball);
        },
      },
      performance.now() / 1000,
      this.isPatient ? Infinity : this.most,
      (page) => this.isWorn(page, shade),
    );
    for (let i = 0; i < pages.length; i += SKETCHES)
      this.draw(pages.slice(i, i + SKETCHES), shade, skin);
    this.shared.uPageBias!.value = this.book.bias;
    if (this.written === this.book.version) return;
    this.written = this.book.version;
    this.table.needsUpdate = true;
  }

  /** three.js expects smaller copies of an image that is read along long pixels. There are none. */
  private setUp(): void {
    if (this.isSetUp) return;
    this.isSetUp = true;
    const { renderer, target } = this;
    renderer.initRenderTarget(target);
    const gl = renderer.getContext() as WebGL2RenderingContext;
    for (const texture of target.textures) {
      const { __webglTexture: handle } = renderer.properties.get(texture) as {
        __webglTexture: WebGLTexture;
      };
      renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, handle);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAX_LEVEL, 0);
      renderer.state.unbindTexture();
    }
  }

  /**
   * By night, small relief shows in the light of the lamp behind the window, and else in that of the
   * star. Returns a number that says from where, and not a number if there is no such light.
   */
  private shadeFrom(): number {
    const { uStarDirection, uShadowOn, uLampPosition, uShadeFrom } = this.shared;
    const star = uStarDirection!.value as Vector3;
    const lamp = uLampPosition!.value as Vector4;
    const from = uShadeFrom!.value as Vector4;
    const isNight = uShadowOn!.value === 0 || star.y < -0.03;
    from.set(lamp.x, lamp.y, lamp.z, isNight && lamp.w > 0 ? 1 : 0);
    if (from.w > 0) return 10 + Math.abs(lamp.x * 0.37 + lamp.y * 1.3 + lamp.z * 0.71);
    return isNight ? NaN : Math.atan2(star.z, star.x);
  }

  /** Whether the light has moved on since a page was drawn. */
  private isWorn(page: Page, shade: number): boolean {
    const before = this.shades.get(page.key);
    if (before === undefined) return true;
    if (texelOf(page.level) > SHADED_TO || Number.isNaN(shade)) return false;
    if (shade >= 10 || before >= 10 || Number.isNaN(before)) return before !== shade;
    const turned = Math.abs(shade - before) % (2 * Math.PI);
    return Math.min(turned, 2 * Math.PI - turned) > TURNS;
  }

  /** Marks what has changed. */
  private wear(changed: readonly Changed[]): void {
    if (changed.length === 0) return;
    for (const page of this.book.pages.values()) {
      const width = widthOf(page.level);
      // Its relief reaches beyond its edges.
      const more = 0.25 * width;
      const [x, z] = [page.x * width, page.z * width];
      page.isStale ||= changed.some(
        ([minX, minZ, maxX, maxZ]) =>
          // What is far smaller than a texel changes nothing.
          Math.max(maxX - minX, maxZ - minZ) > 4 * texelOf(page.level) &&
          minX < x + width + more &&
          maxX > x - more &&
          minZ < z + width + more &&
          maxZ > z - more,
      );
    }
  }

  private draw(pages: readonly Page[], shade: number, skin: Skin): void {
    const { renderer, own } = this;
    const sketched = pages.filter(({ level }) => texelOf(level) < SKETCHED_TO);
    const place = new Vector3();
    sketched.forEach((page, i) => {
      const texel = texelOf(page.level);
      const [x, z] = middleOf(page);
      this.settle(page, skin);
      place.set(x, z, (SKETCH_SIDE / 2) * texel);
      skin.floor.sketch(renderer, this.sketches, i, place, texel, i === sketched.length - 1);
    });
    for (const page of pages) {
      const texel = texelOf(page.level);
      const half = (PAGE_SIDE / 2) * texel;
      const [x, z] = middleOf(page);
      this.settle(page, skin);
      own.uPage.value.set(x, z, half, texel);
      own.uSketchLayer.value = Math.max(sketched.indexOf(page), 0);
      for (const { mesh, low, high } of this.patches)
        mesh.visible =
          low[0] < x + half && high[0] > x - half && low[1] < z + half && high[1] > z - half;
      renderer.setRenderTarget(this.target, page.layer);
      renderer.render(this.scene, FLAT);
      this.shades.set(page.key, shade);
    }
    this.show(skin.settled.uniforms);
  }

  /** Chooses the map of what has settled that is fine enough for a page. */
  private settle(page: Page, { settled }: Skin): void {
    const { uniforms } = settled;
    const { uSettledTown: town } = uniforms;
    const [x, z] = middleOf(page);
    const isNear = Math.max(Math.abs(x), Math.abs(z)) - widthOf(page.level) < town.z;
    if (town.w === 0 || !isNear || texelOf(page.level) > SETTLED_TO) {
      this.show(uniforms);
      return;
    }
    const on = (value: number): number => Math.round(value / SETTLED_HALF) * SETTLED_HALF;
    const square = settled.squareAround(on(x), on(z), SETTLED_HALF);
    this.show({
      uSettled: square.texture,
      uSettledTown: square.town,
      uSettledNear: square.near,
    });
  }

  private show(
    maps: Pick<GroundMap['uniforms'], 'uSettled' | 'uSettledTown' | 'uSettledNear'>,
  ): void {
    this.shared.uSettled!.value = maps.uSettled;
    this.shared.uSettledTown!.value = maps.uSettledTown;
    this.shared.uSettledNear!.value = maps.uSettledNear;
  }
}

function middleOf({ level, x, z }: Square): Corner {
  const width = widthOf(level);
  return [(x + 0.5) * width, (z + 0.5) * width];
}

/** Where each corner of the mesh lies on the map, two numbers for each. */
export function cornersOnMap(
  { positions }: Pick<TerrainMeshData, 'positions'>,
  distance: number,
): Float32Array {
  const corners = new Float32Array((positions.length / 3) * 2);
  for (let i = 0; i < positions.length / 3; i += 1)
    corners.set(
      onMap(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!, distance),
      i * 2,
    );
  return corners;
}

/**
 * Finds the squares that hold land, from triangles. `add` takes the corners of one on the map, and
 * `has` says whether a square holds any of them.
 */
export function landSquares(): {
  add: (low: Readonly<Corner>, high: Readonly<Corner>) => void;
  has: (square: Square) => boolean;
} {
  /** Squares that a triangle of their own size reaches, and squares with smaller ones in them. */
  const reached = new Set<number>();
  const holding = new Set<number>();
  const widest = PAGE_LEVELS - 1;
  return {
    add: (low, high) => {
      const wide = Math.max(high[0] - low[0], high[1] - low[1]);
      let level = 0;
      while (widthOf(level) < wide && level < widest) level += 1;
      const width = widthOf(level);
      for (let x = Math.floor(low[0] / width); x <= Math.floor(high[0] / width); x += 1)
        for (let z = Math.floor(low[1] / width); z <= Math.floor(high[1] / width); z += 1) {
          let square = squareAt(level, x, z);
          if (reached.has(square.key)) continue;
          reached.add(square.key);
          while (!holding.has(square.key)) {
            holding.add(square.key);
            if (square.level === widest) break;
            square = parentOf(square);
          }
        }
    },
    has: (square) => {
      if (holding.has(square.key)) return true;
      let one = square;
      while (one.level < widest) {
        one = parentOf(one);
        if (reached.has(one.key)) return true;
      }
      return false;
    },
  };
}

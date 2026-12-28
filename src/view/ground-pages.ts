/**
 * Draws the skin of the land into pages and hands them to the shaders. See `shaders/pages.ts` for
 * what stands in a page, and `pages.ts` for which ones there are.
 */

import {
  Color,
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
import { smoothstep } from '../core/math.ts';
import { drawnGround } from './drawn-ground.ts';
import { SKETCHED_PRINTS } from './floor.ts';
import { touches, type GroundMap } from './ground-map.ts';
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
  SKETCHES,
  SKETCH_SIDE,
  TABLE_SIDE,
  packedPage,
} from './shaders/pages.ts';
import { TERRAIN_FRAGMENT } from './shaders/terrain.ts';
import { GROUND_PATCHES, type TerrainMeshData } from './terrain-mesh.ts';
import type { Town } from './town.ts';

/** Pages with finer texels than this show what the light of the hour does to small relief, in meters. */
const SHADED_TO = 1.3;
/**
 * The star moves on by this angle before pages are drawn anew, in radians. The tip of a shadow then moves
 * by a texel or so. Under a high star shadows are short, and the angle grows with its height.
 */
const TURNS = 0.044;
const TURNS_HIGH = 0.4;
/** After so many of these angles the shade in a page begins to count less, and after so many it is gone. */
const OLD_FROM = 2;
const OLD_AT = 6;
const EVERY_PAGE = { missing: Infinity, worn: Infinity };
/**
 * Pages up to this level need what has settled finer than the map of the town has it. They read it from a map
 * around the page of this level that they are part of.
 */
const SETTLED_IN = 4;
/**
 * Share of such a map that is good, and how far beyond its own edge a page looks, in meters: for shade, and for
 * people who have cleared the ground, see `yardAt`. A map that ends sooner shows its edge as a line.
 */
const SETTLED_GOOD = 0.8;
const SETTLED_BEYOND = 10.5;
const SETTLED_HALF = (widthOf(SETTLED_IN) / 2 + SETTLED_BEYOND) / SETTLED_GOOD;
/**
 * The map around the eye also knows what stones have done to the ground. Pages this close to the eye take
 * it, in meters, unless its texels are so many times wider than those of a map of their own.
 */
const STONES_WITHIN = 52;
const STONES_COARSER = 1.6;

const FLAT = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

/** What the pages have to know about the town that they lie under. */
export type Skin = Pick<Town, 'floor' | 'settled'>;

type Corner = [x: number, z: number];

export class GroundPages {
  /** Draws all pages at once, however long that takes, instead of a few in each picture. */
  isPatient = false;
  /** Most pages in each picture: those that were missing, and those whose light or ground has changed. */
  most = { missing: 24, worn: 10 };
  /** Seconds, for pages that appear little by little. A tool that films gives its own. */
  now = (): number => performance.now() / 1000;
  /** Pages drawn since the start. */
  drawn = 0;
  private readonly renderer: WebGLRenderer;
  private readonly shared: Record<string, IUniform>;
  private readonly book: PageBook;
  private readonly target: WebGLArrayRenderTarget;
  private readonly sketches: WebGLArrayRenderTarget;
  private readonly table: DataTexture;
  private readonly scene = new Scene();
  readonly materials: Record<'land' | 'dryLand', RawShaderMaterial>;
  private readonly own = {
    uPage: { value: new Vector4() },
    uSketch: { value: null as Texture | null },
    uSketchLayer: { value: 0 },
  };
  /** Direction of the star, or of a lamp, that the relief of each page is shaded from. */
  private readonly shades = new Map<number, number>();
  /** Pages that know the stones on them. */
  private readonly stony = new Set<number>();
  /** Where the eye of this picture is. */
  private eye = new Vector3();
  /** The whole ground. Its groups are the pieces that the next page needs. */
  private readonly ground = new Mesh();
  private pieces: Piece[] = [];
  /** The town whose ground the pages show, and up to which change of it. */
  private town: { settled: GroundMap; version: number } | null = null;
  /** What the pages were last chosen for. */
  private last: { toClip: Matrix4; perRadian: number; shade: number } | null = null;
  private written = -1;
  private isSetUp = false;

  /** `most` is how many pages there can be. A graphics card may have fewer layers in an image. */
  constructor(renderer: WebGLRenderer, shared: Record<string, IUniform>, most: number) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const room = Math.min(most, gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS) as number);
    this.renderer = renderer;
    this.shared = shared;
    this.book = new PageBook(room);
    this.target = new WebGLArrayRenderTarget(PAGE_SIDE, PAGE_SIDE, room, { depthBuffer: false });
    this.target.textures = [0, 1].map(() => {
      const texture = new DataArrayTexture(null, PAGE_SIDE, PAGE_SIDE, room);
      texture.format = RGBAFormat;
      texture.type = UnsignedByteType;
      // There is only one size of each page. But three.js looks along long pixels only with this filter.
      texture.minFilter = LinearMipmapLinearFilter;
      texture.magFilter = LinearFilter;
      texture.anisotropy = PAGE_STRETCH;
      texture.generateMipmaps = false;
      Object.assign(texture, { isRenderTargetTexture: true });
      texture.name = 'pages';
      return texture;
    });
    this.sketches = new WebGLArrayRenderTarget(SKETCH_SIDE, SKETCH_SIDE, 2 * SKETCHES, {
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
        fragmentShader: packedPage(TERRAIN_FRAGMENT),
        uniforms: { ...shared, ...this.own },
        defines: { PAGE: 1, ...defines },
        side: DoubleSide,
        depthTest: false,
        depthWrite: false,
      });
    this.materials = { land: material({}), dryLand: material({ DRY: 1 }) };
    this.ground.frustumCulled = false;
    this.ground.matrixAutoUpdate = false;
    this.scene.add(this.ground);
  }

  /**
   * Takes the ground of another planet: `geometry` holds the corners and indices of its mesh. Of a
   * world with a sea, only the land that no wave reaches is read from pages.
   */
  setGround(
    mesh: TerrainMeshData,
    { radius, distance }: { radius: number; distance: number },
    geometry: BufferGeometry,
  ): void {
    const corners = cornersOnMap(mesh, distance);
    const isAtSea = mesh.patches.some(({ kinds }) => kinds);
    const isLand = isAtSea ? dryPlaces(mesh, corners) : null;
    this.pieces = piecesOf(mesh, corners, radius);
    // three.js would keep the whole ground of the world before, 30 MB here and as much on the card.
    this.ground.geometry.dispose();
    this.ground.geometry = geometry;
    this.ground.material = [isAtSea ? this.materials.dryLand : this.materials.land];
    const heightAt = drawnGround(mesh, radius * 0.88);
    this.last = null;
    this.book.setGround({ radius, distance, heightAt, ...(isLand && { isLand }) });
    this.shades.clear();
    this.stony.clear();
  }

  /** How many pages there are now. */
  get kept(): number {
    return this.book.pages.size;
  }

  /** The graphics card has lost everything, or the whole ground has changed. */
  forget(): void {
    this.forgetPages();
    this.isSetUp = false;
  }

  private forgetPages(): void {
    this.last = null;
    this.book.clear();
    this.shades.clear();
    this.stony.clear();
  }

  /**
   * Draws what this picture needs, or a part of it. The uniforms are those of the town. Returns
   * whether nothing is left to do for the same picture.
   */
  prepare(camera: PerspectiveCamera, perRadian: number, skin: Skin): boolean {
    const shade = this.shadeFrom();
    const toClip = new Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    // While nothing moves, looking for pages would only find the same ones.
    const isSame =
      this.last !== null &&
      this.last.toClip.equals(toClip) &&
      this.last.perRadian === perRadian &&
      Object.is(this.last.shade, shade);
    const hasWorn = this.wear(skin);
    if (isSame && !hasWorn && this.book.isWhole) return true;
    this.last = { toClip, perRadian, shade };
    this.eye.copy(camera.position);
    const climb = this.climbs();
    const frustum = new Frustum().setFromProjectionMatrix(toClip);
    const ball = new Sphere();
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
      this.now(),
      this.isPatient ? EVERY_PAGE : this.most,
      (page) => this.isWorn(page, shade, climb, skin),
      (page) => this.lightOf(page, shade, climb),
    );
    this.drawn += pages.length;
    // Neighbors share a map of what has settled.
    pages.sort((a, b) => settledSquare(a).key - settledSquare(b).key);
    for (let i = 0; i < pages.length; i += SKETCHES)
      this.draw(pages.slice(i, i + SKETCHES), shade, skin);
    this.shared.uPageBias!.value = this.book.bias;
    if (this.written !== this.book.version) this.table.needsUpdate = true;
    this.written = this.book.version;
    return this.book.isWhole;
  }

  /**
   * Asks the graphics card for the room that the pages need. Returns false if it does not have that much, and
   * then nobody can use them.
   */
  setUp(): boolean {
    if (this.isSetUp) return true;
    const { renderer, target } = this;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    // Errors of others must not count.
    while (![gl.NO_ERROR, gl.CONTEXT_LOST_WEBGL].includes(gl.getError() as 0));
    renderer.initRenderTarget(target);
    if (gl.getError() !== gl.NO_ERROR) return false;
    this.isSetUp = true;
    // three.js expects smaller copies of an image that is read along long pixels. There are none.
    for (const texture of target.textures) {
      const { __webglTexture: handle } = renderer.properties.get(texture) as {
        __webglTexture: WebGLTexture;
      };
      renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, handle);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAX_LEVEL, 0);
      renderer.state.unbindTexture();
    }
    return true;
  }

  /** Gives the room back. */
  dispose(): void {
    for (const one of [this.target, this.sketches, this.table]) one.dispose();
    for (const one of Object.values(this.materials)) one.dispose();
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

  /** How steeply one looks up to the star, as rise over way. */
  private climbs(): number {
    const { x, y, z } = this.shared.uStarDirection!.value as Vector3;
    return Math.max(y, 0) / Math.max(Math.hypot(x, z), 1e-3);
  }

  /** How far the light has moved on since a page was drawn, where 1 is as much as nobody sees. */
  private ageOf(page: Page, shade: number, climb: number): number {
    const before = this.shades.get(page.key);
    if (before === undefined) return Infinity;
    if (texelOf(page.level) > SHADED_TO || Object.is(before, shade)) return 0;
    if (shade >= 10 || before >= 10 || Number.isNaN(before) || Number.isNaN(shade)) return Infinity;
    const turned = Math.abs(shade - before) % (2 * Math.PI);
    return Math.min(turned, 2 * Math.PI - turned) / Math.max(TURNS, TURNS_HIGH * climb);
  }

  /** How much of the shade in a page counts. Under a light that hurries, relief keeps its slopes alone. */
  private lightOf(page: Page, shade: number, climb: number): number {
    return 1 - smoothstep(OLD_FROM, OLD_AT, this.ageOf(page, shade, climb));
  }

  /** Whether a page has to be drawn anew, for its light or for the stones that the eye has come close to. */
  private isWorn(page: Page, shade: number, climb: number, skin: Skin): boolean {
    const age = this.ageOf(page, shade, climb);
    // Shade that would jump to another side fades away first.
    if (age > OLD_AT ? page.fresh <= 0 || this.isPatient : age > 1) return true;
    return !this.stony.has(page.key) && this.knowsStones(page, skin);
  }

  /** Whether the map around the eye holds all of a page, and finely enough. */
  private knowsStones(page: Square, { settled }: Skin): boolean {
    const { uSettledNear: near } = settled.uniforms;
    if (near.w === 0 || page.level > SETTLED_IN) return false;
    const [x, z] = middleOf(page);
    const half = 0.55 * widthOf(page.level);
    if (Math.hypot(x - this.eye.x, z - this.eye.z) > STONES_WITHIN) return false;
    // It has twice as many texels along each side as a map of their own.
    if (near.z > 2 * STONES_COARSER * SETTLED_HALF) return false;
    return Math.max(Math.abs(x - near.x), Math.abs(z - near.y)) + half < SETTLED_GOOD * near.z;
  }

  /** Marks what has changed. Returns whether anything may have. */
  private wear({ floor, settled }: Skin): boolean {
    const isOther = this.town?.settled !== settled;
    const areas = isOther ? [] : settled.changedSince(this.town!.version);
    const isTouched = floor.takeChanges();
    this.town = { settled, version: settled.version };
    if (isOther) this.forgetPages();
    if (areas.length === 0 && !isTouched) return isOther;
    const place = new Vector3();
    // While years pass, all pages are looked at many times in a second, so nothing is made for each.
    for (const page of this.book.pages.values()) {
      if (page.isStale) continue;
      const texel = texelOf(page.level);
      const [x, z] = middleOf(page);
      // Its relief reaches beyond its edges.
      const half = 0.6 * widthOf(page.level);
      for (const area of areas) {
        // What is far smaller than a texel changes nothing.
        const isSeen = Math.max(area[2] - area[0], area[3] - area[1]) > 4 * texel;
        if (!isSeen || !touches(area, x, z, half)) continue;
        page.isStale = true;
        break;
      }
      if (texel <= SKETCHED_PRINTS) page.isStale ||= isTouched?.(place.set(x, z, half)) ?? false;
    }
    return true;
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
      skin.floor.sketch(
        renderer,
        this.sketches,
        i,
        place,
        texel,
        i === sketched.length - 1,
        this.isPatient,
      );
    });
    // Where a page reaches beyond all ground, that is level and gray.
    renderer.setClearColor(new Color(0.5, 0.5, 0.5), 0.5);
    for (const page of pages) {
      const texel = texelOf(page.level);
      const half = (PAGE_SIDE / 2) * texel;
      const [x, z] = middleOf(page);
      this.settle(page, skin);
      own.uPage.value.set(x, z, half, texel);
      own.uSketchLayer.value = Math.max(sketched.indexOf(page), 0);
      this.chooseGround([x - half, z - half], [x + half, z + half]);
      renderer.setRenderTarget(this.target, page.layer);
      renderer.clear(true, false, false);
      renderer.render(this.scene, FLAT);
      this.shades.set(page.key, shade);
    }
    renderer.setClearColor(0x000000, 0);
    this.show(skin.settled.uniforms);
  }

  /** Leaves out all ground but what may lie in a part of the map. */
  private chooseGround(low: Readonly<Corner>, high: Readonly<Corner>): void {
    const { geometry } = this.ground;
    geometry.clearGroups();
    for (const piece of this.pieces) {
      if (piece.low[0] > high[0] || piece.high[0] < low[0]) continue;
      if (piece.low[1] > high[1] || piece.high[1] < low[1]) continue;
      const last = geometry.groups.at(-1);
      // Neighbors go to the graphics card together.
      if (last && last.start + last.count === piece.start) last.count += piece.count;
      else geometry.addGroup(piece.start, piece.count, 0);
    }
  }

  /** Chooses the map of what has settled that is fine enough for a page. */
  private settle(page: Page, skin: Skin): void {
    const { settled } = skin;
    const { uniforms } = settled;
    const { uSettledTown: town } = uniforms;
    const [x, z] = middleOf(page);
    const isNear = Math.max(Math.abs(x), Math.abs(z)) - widthOf(page.level) < town.z;
    const isStony = this.knowsStones(page, skin);
    if (isStony) this.stony.add(page.key);
    else this.stony.delete(page.key);
    if (town.w === 0 || !isNear || page.level > SETTLED_IN || isStony) {
      this.show(uniforms);
      return;
    }
    const square = settled.squareAround(...middleOf(settledSquare(page)), SETTLED_HALF);
    this.show({
      uSettled: square.texture,
      // Without a map of the town, the shaders take it that nobody lives here, and rock would lie in yards that
      // have been cleared. All that a page reads lies where the near map alone counts, so this adds nothing else.
      uSettledTown: square.near.w > 0 ? square.near : square.town,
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

/** The square around whose middle a page finds the map of what has settled. */
function settledSquare(page: Square): Square {
  let around = page;
  while (around.level < SETTLED_IN) around = parentOf(around);
  return around;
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
  for (let i = 0; i < positions.length / 3; i += 1) {
    const spot = onMap(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!, distance);
    corners[i * 2] = spot[0];
    corners[i * 2 + 1] = spot[1];
  }
  return corners;
}

/** Some neighboring triangles of the mesh, and their edges on the map. */
export interface Piece {
  /** First index, and how many follow. */
  start: number;
  count: number;
  low: Corner;
  high: Corner;
}

/** Indices in each piece. A page near the town needs only some of the triangles in a whole patch. */
const PIECE = 3 * 256;

/**
 * Cuts the ground into pieces. The point opposite the town has no place on the map: it is the whole
 * rim. The triangles around it would cover all pages, so they are left out.
 */
export function piecesOf(
  { indices, patches }: Pick<TerrainMeshData, 'indices' | 'patches'>,
  corners: Float32Array,
  radius: number,
): Piece[] {
  const pieces: Piece[] = [];
  for (const { start, count } of patches.slice(0, GROUND_PATCHES)) {
    let piece: Piece | null = null;
    // A world has a million triangles, and this runs while the page opens. So it makes no lists.
    for (let i = start; i < start + count; i += 3) {
      const a = indices[i]! * 2;
      const b = indices[i + 1]! * 2;
      const c = indices[i + 2]! * 2;
      const lowX = Math.min(corners[a]!, corners[b]!, corners[c]!);
      const highX = Math.max(corners[a]!, corners[b]!, corners[c]!);
      const lowZ = Math.min(corners[a + 1]!, corners[b + 1]!, corners[c + 1]!);
      const highZ = Math.max(corners[a + 1]!, corners[b + 1]!, corners[c + 1]!);
      if (Math.max(highX - lowX, highZ - lowZ) > radius) {
        piece = null;
        continue;
      }
      if (!piece || piece.count >= PIECE) {
        piece = { start: i, count: 0, low: [lowX, lowZ], high: [highX, highZ] };
        pieces.push(piece);
      }
      piece.count += 3;
      piece.low[0] = Math.min(piece.low[0], lowX);
      piece.low[1] = Math.min(piece.low[1], lowZ);
      piece.high[0] = Math.max(piece.high[0], highX);
      piece.high[1] = Math.max(piece.high[1], highZ);
    }
  }
  return pieces;
}

/** Tells whether a square of the map holds any land that no wave reaches. */
function dryPlaces(
  { indices, patches }: Pick<TerrainMeshData, 'indices' | 'patches'>,
  corners: Float32Array,
): (square: Square) => boolean {
  const squares = landSquares();
  for (const { start, count, kinds } of patches.slice(0, GROUND_PATCHES))
    for (let i = start; i < start + (kinds?.[0] ?? count); i += 3) {
      const a = indices[i]! * 2;
      const b = indices[i + 1]! * 2;
      const c = indices[i + 2]! * 2;
      squares.add(
        Math.min(corners[a]!, corners[b]!, corners[c]!),
        Math.min(corners[a + 1]!, corners[b + 1]!, corners[c + 1]!),
        Math.max(corners[a]!, corners[b]!, corners[c]!),
        Math.max(corners[a + 1]!, corners[b + 1]!, corners[c + 1]!),
      );
    }
  return squares.has;
}

/**
 * Finds the squares that hold land, from triangles. `add` takes the box around one on the map, and
 * `has` says whether a square holds any of them.
 */
export function landSquares(): {
  add: (lowX: number, lowZ: number, highX: number, highZ: number) => void;
  has: (square: Square) => boolean;
} {
  /** Squares that a triangle of their own size reaches, and squares with smaller ones in them. */
  const reached = new Set<number>();
  const holding = new Set<number>();
  const widest = PAGE_LEVELS - 1;
  const widths = Array.from({ length: PAGE_LEVELS }, (_, level) => widthOf(level));
  /** What the triangle before has reached. The next one mostly lies in the same squares. */
  const last = { level: -1, west: 0, north: 0, east: 0, south: 0 };
  return {
    add: (lowX, lowZ, highX, highZ) => {
      const wide = Math.max(highX - lowX, highZ - lowZ);
      let level = 0;
      while (widths[level]! < wide && level < widest) level += 1;
      const width = widths[level]!;
      const west = Math.floor(lowX / width);
      const east = Math.floor(highX / width);
      const north = Math.floor(lowZ / width);
      const south = Math.floor(highZ / width);
      if (
        level === last.level &&
        west >= last.west &&
        east <= last.east &&
        north >= last.north &&
        south <= last.south
      )
        return;
      Object.assign(last, { level, west, north, east, south });
      for (let x = west; x <= east; x += 1)
        for (let z = north; z <= south; z += 1) {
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

/**
 * Decides which pages of the land there are.
 *
 * The map of the ground, see `ON_MAP` in the shaders, is cut into squares, each of them into four
 * smaller ones, and so on down to a texel of a centimeter. Wanted are the squares in view whose
 * texels are as large as a pixel, and all that they are part of, so that something is there while
 * the finer ones are drawn. There is only room for some hundreds, so those that nobody has looked at
 * for the longest time make way.
 */

import { clamp } from '../core/math.ts';
import { FINEST_TEXEL, PAGE_LEVELS, PAGE_STRETCH, PAGE_TEXELS, TABLE_SIDE } from './page-sizes.ts';

type Triple = readonly [x: number, y: number, z: number];

/** A square of the map. */
export interface Square {
  key: number;
  level: number;
  /** Which one it is, counted from the town. */
  x: number;
  z: number;
}

/** A square and where its ground lies, in the frame of the site. */
interface Place extends Square {
  middle: Triple;
  up: Triple;
  /** Radius of a ball around it, and how far the ground reaches above the middle, in meters. */
  radius: number;
  top: number;
  /** How steep the ground in it is as a whole. */
  steep: number;
}

/** A square that is drawn and kept. */
export interface Page extends Square {
  /** Where it lies in the image. */
  layer: number;
  /** When it was first drawn, in seconds. */
  born: number;
  /** The last picture that wanted it. */
  used: number;
  /** The last picture that drew it. */
  drawn: number;
  /** How much of the shade in it still counts, from 0 to 1. Light that has moved on makes it old. */
  fresh: number;
  /** Has to be drawn anew. Until then it shows what was there before. */
  isStale: boolean;
}

export interface Ground {
  /** Radius of the planet, and distance of its center below the town, in meters. */
  radius: number;
  distance: number;
  /** Height of the ground at x and z, up to some distance from the town, in the frame of the site. */
  heightAt: (x: number, z: number) => number;
  /** Whether a square holds any land. Without this, all do. */
  isLand?: (square: Square) => boolean;
}

export interface Sight {
  eye: Triple;
  /** Whether a ball is in the picture. */
  sees: (middle: Triple, radius: number) => boolean;
  /** Pixels in a radian. */
  perRadian: number;
}

/** Widest share of the planet's radius from the town within which heights are asked for. */
const KNOWN = 0.8;
/**
 * Texels are wider than half a pixel times two to this power, and at most twice that. A little more
 * than a pixel is as sharp as other images are read, and takes half as many pages as a little less.
 */
const LEAST_BIAS = 0.4;
/** Seconds until a new page has fully appeared. */
const APPEARS = 0.25;
/** Nobody sees more of a planet than this below its smooth surface, as a share of its radius. */
const DEEP = 0.985;
/** Steps in which the table says how much of the shade in a page counts. */
const FRESH_STEPS = 63;

const HALF_KEYS = 2 ** 20;
const TABLE_BITS = Math.log2(TABLE_SIDE);

export function texelOf(level: number): number {
  return FINEST_TEXEL * 2 ** level;
}

/** Width of a page of a level, in meters. */
export function widthOf(level: number): number {
  return PAGE_TEXELS * texelOf(level);
}

/** The number by which a square is known. */
export function keyAt(level: number, x: number, z: number): number {
  return (level * 2 * HALF_KEYS + x + HALF_KEYS) * 2 * HALF_KEYS + z + HALF_KEYS;
}

export function squareAt(level: number, x: number, z: number): Square {
  return { key: keyAt(level, x, z), level, x, z };
}

/** The square twice as wide that a square is part of. */
export function parentOf({ level, x, z }: Square): Square {
  return squareAt(level + 1, Math.floor(x / 2), Math.floor(z / 2));
}

/** Where a place in the frame of the site lies on the map. Matches `onMap` in the shaders. */
export function onMap(x: number, y: number, z: number, distance: number): [x: number, z: number] {
  const down = y + distance;
  const up = down / Math.hypot(x, down, z);
  const t = clamp((1 - up - 0.004) / 0.036, 0, 1);
  const far = Math.sqrt(2 / Math.max(1 + up, 1e-6));
  const share = 1 + (far - 1) * t * t * (3 - 2 * t);
  return [x * share, z * share];
}

export class PageBook {
  /**
   * For each level and cell: the layer in ten bits, how much of its shade counts in six, which page it
   * is, and how much of it shows.
   */
  readonly table = new Uint8Array(TABLE_SIDE * TABLE_SIDE * PAGE_LEVELS * 4);
  /** Changes whenever the table does. */
  version = 0;
  /** Levels by which everything is read coarser, because not all pages would fit. */
  bias = LEAST_BIAS;
  readonly pages = new Map<number, Page>();
  private readonly room: number;
  private readonly free: number[];
  private readonly places = new Map<number, Place | null>();
  private ground: Ground | null = null;
  private picture = 0;
  /** When the last picture was, in seconds. */
  private before = 0;
  /** Whether the last picture had all of its pages, and none was still appearing. */
  isWhole = false;

  /** `room` is how many pages there can be. */
  constructor(room: number) {
    this.room = room;
    this.free = Array.from({ length: room }, (_, i) => room - 1 - i);
  }

  setGround(ground: Ground): void {
    this.ground = ground;
    this.places.clear();
    this.clear();
  }

  /** Forgets all pages. */
  clear(): void {
    for (const { layer } of this.pages.values()) this.free.push(layer);
    this.pages.clear();
    this.table.fill(0);
    this.version += 1;
  }

  /**
   * Says which pages to draw for a picture, the widest first, and at most `most` of them: so many in all, and
   * those that have worn only as long as there are fewer than `most.worn`. They count as
   * drawn. `isWorn` finds pages that need to be drawn anew, and `now` is a time in seconds. `lightOf`
   * says how much of the shade in a page should count, which then changes little by little.
   */
  turn(
    sight: Sight,
    now: number,
    most: Readonly<Record<'missing' | 'worn', number>>,
    isWorn: (page: Page) => boolean,
    lightOf: (page: Page) => number = () => 1,
  ): Page[] {
    this.picture += 1;
    const isPatient = most.missing === Infinity;
    const step = isPatient ? 1 : clamp((now - this.before) / APPEARS, 0, 1);
    this.before = now;
    let wanted = this.wanted(sight);
    // More than there is room for would push each other out. So texels grow a little, and shrink again.
    const full = this.room * 0.96;
    if (isPatient) {
      this.bias = LEAST_BIAS;
      while ((wanted = this.wanted(sight)).length > full) this.bias += 0.1;
    } else if (wanted.length > full) this.bias = Math.min(this.bias + 0.08, 6);
    else if (this.bias > LEAST_BIAS && wanted.length < this.room * 0.8)
      this.bias = Math.max(this.bias - 0.02, LEAST_BIAS);

    const missing: Square[] = [];
    const worn: Page[] = [];
    for (const place of wanted) {
      const page = this.pages.get(place.key);
      if (!page) missing.push(place);
      else {
        page.used = this.picture;
        if (page.isStale || isWorn(page)) worn.push(page);
      }
    }
    missing.sort((a, b) => b.level - a.level);
    const drawn: Page[] = [];
    for (const { key, level, x, z } of missing) {
      if (drawn.length >= most.missing) break;
      const layer = this.free.pop() ?? this.makeRoom();
      if (layer === null) break;
      const born = isPatient ? -Infinity : now;
      const page: Page = {
        ...{ key, level, x, z, layer, born, used: this.picture },
        ...{ drawn: this.picture, fresh: 1, isStale: false },
      };
      this.pages.set(key, page);
      drawn.push(page);
    }
    // Whatever waits longest comes first, or the same few would be drawn again and again.
    worn.sort((a, b) => a.drawn - b.drawn || b.level - a.level);
    for (const page of worn) {
      if (drawn.length >= most.worn) break;
      page.isStale = false;
      page.drawn = this.picture;
      drawn.push(page);
    }
    const isSettled = this.write(wanted, now, (page) => {
      const light = page.drawn === this.picture ? 1 : lightOf(page);
      page.fresh += clamp(light - page.fresh, -step, step);
      return page.fresh === light;
    });
    this.isWhole = isSettled && drawn.length === missing.length + worn.length;
    return drawn;
  }

  /** Takes the place of the page that nobody has wanted for the longest time. */
  private makeRoom(): number | null {
    let oldest: Page | null = null;
    for (const page of this.pages.values())
      if (page.used < this.picture && (!oldest || page.used < oldest.used)) oldest = page;
    if (!oldest) return null;
    this.pages.delete(oldest.key);
    const at = cellOf(oldest);
    if (this.table[at]! + (this.table[at + 1]! & 3) * 256 === oldest.layer) {
      this.table[at + 3] = 0;
      this.version += 1;
    }
    return oldest.layer;
  }

  /**
   * Brings the table up to date. Returns whether all pages have fully appeared. `freshen` changes how much
   * the shade of a page counts, and says whether that is done.
   */
  private write(wanted: readonly Square[], now: number, freshen: (page: Page) => boolean): boolean {
    const { table } = this;
    let changed = false;
    let isSettled = true;
    for (const { key } of wanted) {
      const page = this.pages.get(key);
      if (!page) continue;
      const at = cellOf(page);
      const tag = ((page.x >> TABLE_BITS) & 15) | (((page.z >> TABLE_BITS) & 15) << 4);
      const shown = Math.round(clamp((now - page.born) / APPEARS, 0, 1) * 254) + 1;
      isSettled = freshen(page) && shown === 255 && isSettled;
      const fresh = Math.round(page.fresh * FRESH_STEPS);
      const entry = [page.layer & 255, (page.layer >> 8) | (fresh << 2), tag, shown];
      for (let i = 0; i < 4; i += 1)
        if (table[at + i] !== entry[i]) {
          table[at + i] = entry[i]!;
          changed = true;
        }
    }
    if (changed) this.version += 1;
    return isSettled;
  }

  /** All squares in view, from the widest down to those that are as fine as the picture. */
  private wanted(sight: Sight): Place[] {
    const found: Place[] = [];
    if (this.places.size > 30_000) this.places.clear();
    const coarser = 2 ** this.bias;
    const visit = (level: number, x: number, z: number): void => {
      const place = this.placeOf(level, x, z);
      if (!place || !this.isSeen(place, sight)) return;
      found.push(place);
      if (level === 0 || texelOf(level) <= neededAt(place, sight) * coarser) return;
      for (let i = 0; i < 4; i += 1) visit(level - 1, x * 2 + (i & 1), z * 2 + (i >> 1));
    };
    for (let i = 0; i < 4; i += 1) visit(PAGE_LEVELS - 1, (i & 1) - 1, (i >> 1) - 1);
    return found;
  }

  /** Leaves out what lies outside of the picture or beyond the horizon. */
  private isSeen({ middle, up, radius, top }: Place, { eye, sees }: Sight): boolean {
    if (!sees(middle, radius)) return false;
    const { distance, radius: planet } = this.ground!;
    const low = planet * DEEP;
    const away = Math.hypot(eye[0], eye[1] + distance, eye[2]);
    if (radius >= low || away <= low) return true;
    const between = angleTo(up, [eye[0], eye[1] + distance, eye[2]], away);
    const reach = Math.acos(low / away) + Math.acos(Math.min(low / (planet + Math.max(top, 0)), 1));
    return between - Math.asin(Math.min(radius / low, 1)) <= reach;
  }

  private placeOf(level: number, x: number, z: number): Place | null {
    const square = squareAt(level, x, z);
    const known = this.places.get(square.key);
    if (known !== undefined) return known;
    const place = this.survey(square);
    this.places.set(square.key, place);
    return place;
  }

  /** Finds out where the ground of a square lies. Null for one without land. */
  private survey(square: Square): Place | null {
    const { radius: planet, distance, isLand } = this.ground!;
    const width = widthOf(square.level);
    const reach = 2 * planet;
    const nearest = Math.hypot(
      Math.max(square.x * width, -(square.x + 1) * width, 0),
      Math.max(square.z * width, -(square.z + 1) * width, 0),
    );
    if (nearest > reach || (isLand && !isLand(square))) return null;
    const points: Triple[] = [];
    for (let i = 0; i < 9; i += 1) {
      const x = (square.x + (i % 3) / 2) * width;
      const z = (square.z + Math.floor(i / 3) / 2) * width;
      const from = Math.hypot(x, z);
      const share = from > reach ? reach / from : 1;
      points.push(this.surfaceAt(x * share, z * share));
    }
    const middle = points[4]!;
    const far = Math.hypot(middle[0], middle[1] + distance, middle[2]);
    const up: Triple = [middle[0] / far, (middle[1] + distance) / far, middle[2] / far];
    let radius = 0;
    let top = 0;
    let bottom = 0;
    for (const point of points) {
      const to = between(middle, point);
      const above = dot(to, up);
      radius = Math.max(radius, Math.hypot(...to));
      top = Math.max(top, above);
      bottom = Math.min(bottom, above);
    }
    // Between these nine points, the ground may be a little higher or lower.
    const more = 0.1 * width + 0.5;
    const steep = Math.min((1.5 * (top - bottom)) / width, 1);
    return { ...square, middle, up, radius: radius * 1.05 + more, top: top + 0.3 * more, steep };
  }

  /** The ground at a place on the map, in the frame of the site. */
  private surfaceAt(x: number, z: number): Triple {
    const { radius, distance, heightAt } = this.ground!;
    const from = Math.hypot(x, z);
    const angle = 2 * Math.asin(Math.min(from / (2 * radius), 1));
    const level = from > 0 ? (radius * Math.sin(angle)) / from : 1;
    const [px, pz] = [x * level, z * level];
    if (angle < 1.2 && Math.hypot(px, pz) < radius * KNOWN) return [px, heightAt(px, pz), pz];
    return [px, radius * Math.cos(angle) - distance, pz];
  }
}

function between(from: Triple, to: Triple): Triple {
  return [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
}

function dot(a: Triple, b: Triple): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** First byte of the entry in the table that a square has. */
function cellOf({ level, x, z }: Square): number {
  const mask = TABLE_SIDE - 1;
  return (((z & mask) + level * TABLE_SIDE) * TABLE_SIDE + (x & mask)) * 4;
}

function angleTo(up: Triple, to: Triple, length: number): number {
  return Math.acos(clamp(dot(up, to) / length, -1, 1));
}

/** Width of the widest texel that is fine enough for all pixels in a square, in meters. Matches `landOf`. */
function neededAt({ middle, up, radius, top, steep }: Place, { eye, perRadian }: Sight): number {
  const to = between(middle, eye);
  const above = dot(to, up) - top;
  const away = Math.max(Math.hypot(...to) - radius, above, 0.3);
  // Along the ground, a pixel is many times as long as it is wide, and the card reads only so many
  // samples along it.
  const sine = clamp(above / away, 0, 1) + steep;
  return (away / perRadian) * Math.max(1, 1 / (PAGE_STRETCH * Math.max(sine, 1e-3)));
}

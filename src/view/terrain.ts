/**
 * The shape of the ground: one height for every direction from the planet's center.
 *
 * Mesas with layered walls, craters where the air is thin, dunes where it is
 * windy and dry, seas and ice plains, or the top of a cloud deck. Heights are
 * in meters of the picture. The simulation never reads them.
 */

import { RandomStream } from '../core/random.ts';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import { climateAt, type Look } from './look.ts';
import { Noise } from './noise.ts';

export type Vector = readonly [number, number, number];

/** What the ground is like at one point, next to its height. */
export interface GroundSample {
  height: number;
  /** 0 is open ground, 1 is bare rock wall. */
  rock: number;
  /** 0 to 1, how much of a dune crest this is, or of a seam in the ice. */
  dune: number;
  /** Height above the sea, or a large number without one. */
  aboveSea: number;
  /** Soft patches of a second ground color. */
  patch: number;
}

interface Crater {
  direction: Vector;
  radius: number;
  depth: number;
}

interface Seam {
  /** The seam follows the circle where a plane with this normal cuts the planet. */
  axis: Vector;
  offset: number;
  wide: number;
  rise: number;
  /** Middle of the drawn arc, and how much of the circle it leaves out. */
  middle: Vector;
  reach: number;
}

interface Volcano {
  direction: Vector;
  radius: number;
  rise: number;
}

interface Step {
  threshold: number;
  rise: number;
}

/** Fades out detail that is too small for the mesh at hand. */
function visible(wavelength: number, spacing: number): number {
  return smoothstep(2.2, 5, wavelength / Math.max(spacing, 0.01));
}

export class Terrain {
  readonly look: Look;
  readonly seaLevel: number;
  private readonly broad: Noise;
  private readonly fine: Noise;
  private readonly steps: Step[];
  private readonly craters: Crater[];
  private readonly craterCells = new Map<number, number[]>();
  private readonly craterCell: number;
  private readonly volcanoes: Volcano[];
  private readonly seams: Seam[];
  /** Flat ground prepared for the settlement. */
  private pad: { direction: Vector; height: number; inner: number; outer: number } | null = null;

  constructor(look: Look) {
    this.look = look;
    this.broad = new Noise(look.key, 'broad');
    this.fine = new Noise(look.key, 'fine');
    const random = new RandomStream(look.key, 'terrain');
    const shift = random.between(-0.03, 0.05);
    const shares = [random.between(0.2, 0.3), random.between(0.24, 0.36), random.between(0.2, 0.3)];
    this.steps = [
      { threshold: 0.17 + shift, rise: look.relief * shares[0]! },
      { threshold: 0.215 + shift, rise: look.relief * shares[1]! },
      { threshold: 0.33 + shift, rise: look.relief * shares[2]! },
    ];
    this.volcanoes = this.scatterVolcanoes();
    this.seams = this.look.landforms.plates > 0.01 ? this.layOutSeams() : [];
    this.craters = this.scatterCraters();
    this.craterCell = Math.max(1, ...this.craters.map((crater) => crater.radius * 2.6));
    this.indexCraters();
    this.seaLevel = this.findSeaLevel();
  }

  private layOutSeams(): Seam[] {
    const random = new RandomStream(this.look.key, 'seams');
    const anywhere = (): Vector => {
      const z = random.between(-1, 1);
      const angle = random.between(0, Math.PI * 2);
      const flat = Math.sqrt(1 - z * z);
      return [Math.cos(angle) * flat, Math.sin(angle) * flat, z];
    };
    return Array.from({ length: 46 }, () => {
      const size = random.uniform() ** 2;
      return {
        axis: anywhere(),
        offset: random.between(-0.5, 0.5),
        wide: lerp(22, 120, size),
        rise: lerp(8, 46, size),
        middle: anywhere(),
        reach: random.between(-0.4, 0.5),
      };
    });
  }

  private scatterVolcanoes(): Volcano[] {
    const random = new RandomStream(this.look.key, 'volcanoes');
    const { volcanoes, span } = this.look.landforms;
    const most = 14;
    return Array.from({ length: most }, (_, i) => {
      const z = random.between(-1, 1);
      const angle = random.between(0, Math.PI * 2);
      const flat = Math.sqrt(1 - z * z);
      const size = random.uniform();
      return {
        direction: [Math.cos(angle) * flat, Math.sin(angle) * flat, z] as const,
        radius: lerp(2600, 7200, size * size) * span,
        // They rise one after the other as the interior gets warmer.
        rise:
          this.look.relief * lerp(0.7, 1.7, size) * smoothstep(i / most, (i + 2) / most, volcanoes),
      };
    }).filter((volcano) => volcano.rise > 1);
  }

  private scatterCraters(): Crater[] {
    const random = new RandomStream(this.look.key, 'craters');
    const { pits } = this.look.grain;
    const count = Math.round(this.look.craters * lerp(420, 950, pits));
    const craters: Crater[] = [];
    for (let i = 0; i < count; i += 1) {
      const z = random.between(-1, 1);
      const angle = random.between(0, Math.PI * 2);
      const flat = Math.sqrt(1 - z * z);
      // Small craters are far more common than large ones.
      const radius = Math.min(this.look.radius * 0.13, 170 * Math.pow(1 - random.uniform(), -0.62));
      craters.push({
        direction: [Math.cos(angle) * flat, Math.sin(angle) * flat, z],
        radius,
        // Where wind and water never filled them, they are deep.
        depth:
          Math.min(radius * 0.2, lerp(90, 150, pits) + radius * lerp(0.05, 0.09, pits)) *
          random.between(0.45, 1),
      });
    }
    return craters;
  }

  private cellKey(x: number, y: number, z: number): number {
    return (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512);
  }

  private indexCraters(): void {
    this.craters.forEach((crater, index) => {
      const reach = crater.radius * 1.9;
      const center = crater.direction.map((c) => c * this.look.radius) as [number, number, number];
      const low = center.map((c) => Math.floor((c - reach) / this.craterCell));
      const high = center.map((c) => Math.floor((c + reach) / this.craterCell));
      for (let x = low[0]!; x <= high[0]!; x += 1)
        for (let y = low[1]!; y <= high[1]!; y += 1)
          for (let z = low[2]!; z <= high[2]!; z += 1) {
            const key = this.cellKey(x, y, z);
            const list = this.craterCells.get(key);
            if (list) list.push(index);
            else this.craterCells.set(key, [index]);
          }
    });
  }

  /** The sea covers the stated share of the planet, so its level follows from the terrain. */
  private findSeaLevel(): number {
    if (this.look.sea.kind === 'none') return -1e6;
    const heights: number[] = [];
    const count = 1500;
    for (let i = 0; i < count; i += 1) {
      const y = 1 - (2 * (i + 0.5)) / count;
      const angle = i * 2.399963229728653;
      const flat = Math.sqrt(1 - y * y);
      heights.push(this.landHeight([Math.cos(angle) * flat, y, Math.sin(angle) * flat], 400));
    }
    heights.sort((a, b) => a - b);
    return heights[Math.floor(this.look.sea.coverage * (count - 1))]!;
  }

  private rock = 0;
  private dune = 0;
  /** Dark seam between plates of ice, from 0 to 1. */
  private seam = 0;

  /** Height of the solid ground, before the sea fills the low parts. */
  private landHeight(d: Vector, spacing: number): number {
    const look = this.look;
    const R = look.radius;
    const x = d[0] * R;
    const y = d[1] * R;
    const z = d[2] * R;
    const { broad, fine } = this;

    // Broad basins and highlands.
    const k0 = 1 / (R * 0.62);
    let base = broad.sample(x * k0 + 7.1, y * k0, z * k0) * 1.1;
    base += broad.sample(x * k0 * 2.1, y * k0 * 2.1 + 3.7, z * k0 * 2.1) * 0.5;
    let height = base * look.relief * 0.75;

    if (look.cloudWorld) return this.cloudTop(x, y, z, height, spacing);

    // Mesas stand where one smooth field passes a few thresholds. Dividing by its slope
    // turns the field into a distance, so that every wall is equally steep.
    const { mesas, plates, ranges, span } = look.landforms;
    const k1 = 1 / (5200 * span);
    const k2 = 1 / (2100 * span);
    const k3 = 1 / 820;
    let v = broad.sample(x * k1, y * k1, z * k1);
    let gx = broad.dx * k1;
    let gy = broad.dy * k1;
    let gz = broad.dz * k1;
    v += fine.sample(x * k2, y * k2 + 11.3, z * k2) * 0.36;
    gx += fine.dx * k2 * 0.36;
    gy += fine.dy * k2 * 0.36;
    gz += fine.dz * k2 * 0.36;
    v += broad.sample(x * k3 + 5.9, y * k3, z * k3) * 0.1 * visible(820, spacing);
    v += base * 0.22;
    const slope = Math.max(Math.sqrt(gx * gx + gy * gy + gz * gz), 0.00006);

    this.rock = 0;
    this.seam = 0;
    const first = (v - this.steps[0]!.threshold) / slope;
    if (mesas > 0.01 && first > -900) {
      // Gullies cut into the walls.
      const flute = visible(190, spacing);
      const flutes = fine.sample(x / 190, y / 190, z / 190);
      const bays = broad.sample(x / 520 + 2.3, y / 520, z / 520);
      const cut = (Math.abs(flutes) - 0.25) * 62 * flute + bays * 75;
      for (const step of this.steps) {
        const distance = (v - step.threshold) / slope + cut;
        const rise = step.rise * mesas;
        height += rise * this.wall(distance, rise, spacing);
      }
      this.rock *= smoothstep(0, 0.3, mesas);
    }
    if (ranges > 0.01) height += this.rangeHeight(x, y, z, spacing) * ranges;
    if (plates > 0.01) height += this.plateHeight(x, y, z, spacing) * plates;
    height += this.volcanoHeight(x, y, z);

    // Rolling ground.
    height += fine.sample(x / 1400 + 1.7, y / 1400, z / 1400) * 34;
    const s1 = visible(330, spacing);
    if (s1 > 0) height += broad.sample(x / 330, y / 330 + 9.2, z / 330) * 5.5 * s1;
    const s2 = visible(75, spacing);
    if (s2 > 0) height += fine.sample(x / 75, y / 75, z / 75 + 4.4) * 0.9 * s2;

    height += this.craterHeight(x, y, z);

    // Dunes gather in open ground, in fields with bare gaps between them.
    this.dune = 0;
    if (look.dunes > 0.01) {
      const field = smoothstep(0.02, 0.3, broad.sample(x / 2600, y / 2600 + 31, z / 2600));
      const strength = look.dunes * field * (1 - this.rock) * visible(105, spacing);
      if (strength > 0.01) {
        const bend = fine.sample(x / 420, y / 420, z / 420) * 2.6;
        const phase = (x * 0.8 + z * 0.35 + y * 0.45) / 105 + bend;
        const wave = phase - Math.floor(phase);
        // A long windward slope and a short steep lee.
        const crest = wave < 0.72 ? smoothstep(0, 0.72, wave) : 1 - smoothstep(0.72, 1, wave);
        height += crest * 6.5 * strength;
        this.dune = crest * strength;
      }
    }
    return height;
  }

  /** Mountains: sharp crests that gather in chains, with open country between them. */
  private rangeHeight(x: number, y: number, z: number, spacing: number): number {
    const { relief, landforms } = this.look;
    const size = 6800 * landforms.span;
    const chain = this.broad.sample(x / (size * 2.4) + 4.2, y / (size * 2.4), z / (size * 2.4));
    const mask = smoothstep(-0.06, 0.34, chain);
    if (mask <= 0) return 0;
    let height = 0;
    let share = 1;
    let carried = 1;
    let wave = size;
    for (let octave = 0; octave < 5; octave += 1) {
      const keep = visible(wave, spacing);
      if (keep <= 0) break;
      const noise = octave % 2 === 0 ? this.fine : this.broad;
      const n = noise.sample(x / wave + octave * 3.3, y / wave, z / wave - octave * 1.7);
      const crest = Math.max(0, 1 - Math.abs(n) * 2.1);
      const sharp = crest * crest;
      height += sharp * share * carried * keep;
      // Smaller crests grow on the flanks of large ones, and valleys stay smooth.
      carried = clamp(sharp * 1.6, 0, 1);
      share *= 0.46;
      wave *= 0.47;
    }
    return height * mask * relief * 1.25;
  }

  /** Dark seams with a ridge on both sides, where a shell of ice pulls apart. */
  private plateHeight(x: number, y: number, z: number, spacing: number): number {
    const R = this.look.radius;
    // Tides pull cracks into long arcs. A slow bend keeps them from looking drawn with a ruler.
    const far = R * 0.09;
    const bendX =
      this.broad.sample(x / 9000, y / 9000 + 21, z / 9000) * 1500 +
      this.broad.sample(x / far + 3, y / far, z / far) * R * 0.035;
    const bendZ =
      this.fine.sample(x / 9000 + 8, y / 9000, z / 9000) * 1500 +
      this.broad.sample(x / far, y / far + 5, z / far) * R * 0.035;
    const fray = this.fine.sample(x / 700, y / 700, z / 700) * 26;
    let height = 0;
    for (const { axis, offset, wide, rise, middle, reach } of this.seams) {
      const side = (x + bendX) * axis[0] + y * axis[1] + (z + bendZ) * axis[2] - offset * R + fray;
      const drawn = Math.max(wide, spacing * 1.3);
      if (Math.abs(side) > drawn * 3) continue;
      // Each arc covers a part of its circle and tapers off at its ends.
      const along = (x * middle[0] + y * middle[1] + z * middle[2]) / R;
      const keep = smoothstep(reach, reach + 0.25, along);
      if (keep <= 0) continue;
      const thin = wide / drawn;
      const ridge = Math.exp(-(((Math.abs(side) - drawn * 0.9) / (drawn * 0.45)) ** 2));
      const groove = Math.exp(-((side / (drawn * 0.4)) ** 2));
      height += (ridge - groove * 0.5) * rise * thin * keep;
      const stain = Math.exp(-((side / (drawn * 1.05)) ** 2)) * thin ** 0.8 * keep;
      this.seam = Math.max(this.seam, stain);
    }
    return height;
  }

  /** Wide, gentle cones. The top has fallen in where the lava drained away. */
  private volcanoHeight(x: number, y: number, z: number): number {
    const R = this.look.radius;
    let height = 0;
    for (const { direction, radius, rise } of this.volcanoes) {
      const dx = x - direction[0] * R;
      const dy = y - direction[1] * R;
      const dz = z - direction[2] * R;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > radius * radius) continue;
      const r = Math.sqrt(d2) / radius;
      const flank = Math.pow(1 - r, 1.7);
      const gullies =
        1 + 0.1 * this.fine.sample(x / 900, y / 900, z / 900) * smoothstep(0.1, 0.4, r);
      const top = Math.pow(1 - 0.15, 1.7);
      height += rise * (Math.min(flank * gullies, top) - 0.2 * smoothstep(0.15, 0.11, r));
    }
    return height;
  }

  /** Profile of a rock wall from 0 at its foot to 1 on top: talus, cliff, and a worn edge. */
  private wall(distance: number, rise: number, spacing: number): number {
    const talus = rise * 1.35;
    if (distance < -talus) return 0;
    const width = Math.max(9, spacing * 1.6);
    if (distance > width + 60) return 1;
    let level: number;
    if (distance < 0) {
      const u = (distance + talus) / talus;
      level = 0.36 * u * u;
      this.rock = Math.max(this.rock, 0.55 * smoothstep(0.35, 1, u));
    } else {
      level = 0.36 + 0.56 * smoothstep(0, width, distance);
      level += 0.08 * smoothstep(width, width + 60, distance);
      this.rock = Math.max(this.rock, 1 - smoothstep(width, width + 22, distance));
    }
    return level;
  }

  private craterHeight(x: number, y: number, z: number): number {
    if (this.craters.length === 0) return 0;
    const cell = this.craterCell;
    const key = this.cellKey(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell));
    const list = this.craterCells.get(key);
    if (!list) return 0;
    const R = this.look.radius;
    let height = 0;
    for (const index of list) {
      const crater = this.craters[index]!;
      const dx = x - crater.direction[0] * R;
      const dy = y - crater.direction[1] * R;
      const dz = z - crater.direction[2] * R;
      const r = Math.sqrt(dx * dx + dy * dy + dz * dz) / crater.radius;
      if (r > 1.9) continue;
      // A bowl with a flat floor, a raised rim, and a thin apron.
      const bowl = -crater.depth * (1 - smoothstep(0.42, 1, r));
      const rim = crater.depth * 0.32 * Math.exp(-((r - 1.03) * (r - 1.03)) / 0.022);
      const apron = crater.depth * 0.1 * (1 - smoothstep(1, 1.9, r)) * smoothstep(0.9, 1.05, r);
      height += bowl + rim + apron;
      // The ground springs back in the middle of large impacts.
      if (crater.radius > 1100 && r < 0.3)
        height += crater.depth * 0.5 * (1 - smoothstep(0.03, 0.26, r));
    }
    return height;
  }

  /** Billows of a cloud deck, from slow swells down to towers. The shader adds the small ones. */
  private cloudTop(x: number, y: number, z: number, swell: number, spacing: number): number {
    const { broad, fine } = this;
    // Winds draw the deck out along the equator, more so at large scales.
    const large = fine.sample(x / 5200, y / 2300, z / 5200);
    let height = swell * 0.35 + large * 170;
    const billow = (noise: Noise, size: number, tall: number): number => {
      const keep = visible(size, spacing);
      if (keep <= 0) return 0;
      const n = noise.sample(x / size, y / (size * 0.8), z / size + size * 0.013);
      // Round tops with creases between them, as warm air rises in bubbles.
      return (Math.sqrt(n * n * 2.4 + 0.035) - 0.5) * 1.3 * tall * keep;
    };
    const lively = 0.35 + 0.9 * smoothstep(-0.25, 0.35, large);
    const tall = billow(broad, 2300, 150) + billow(fine, 860, 58);
    height += tall * lively;
    this.seam = 0;
    // The picture reads how high a billow stands from here, because a deck has no rock.
    this.rock = clamp(0.45 + (tall * lively) / 190, 0, 1);
    this.dune = clamp(0.5 + large, 0, 1);
    return height;
  }

  /** Levels the ground for a settlement around one direction. */
  prepare(direction: Vector, inner: number, outer: number): void {
    this.pad = null;
    if (this.look.cloudWorld) return;
    this.pad = { direction, height: this.sample(direction, 1).height, inner, outer };
  }

  /** The ground in one direction. `spacing` is the distance between samples, in meters. */
  sample(d: Vector, spacing: number): GroundSample {
    const R = this.look.radius;
    let height = this.landHeight(d, spacing);
    let rock = this.rock;
    let dune = Math.max(this.dune, this.seam * this.look.landforms.plates);
    const pad = this.pad;
    if (pad) {
      const dx = (d[0] - pad.direction[0]) * R;
      const dy = (d[1] - pad.direction[1]) * R;
      const dz = (d[2] - pad.direction[2]) * R;
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (distance < pad.outer) {
        const keep = smoothstep(pad.inner, pad.outer, distance);
        // Streets need gentle ground, though not a table.
        height = lerp(pad.height + (height - pad.height) * 0.2, height, keep);
        rock *= keep;
        dune *= keep;
      }
    }
    const patchNoise = this.broad.sample(
      (d[0] * R) / 1700,
      (d[1] * R) / 1700,
      (d[2] * R) / 1700 + 17,
    );
    const wide = this.fine.sample(d[0] * 3.1, d[1] * 3.1 + 8, d[2] * 3.1);
    const aboveSea = height - this.seaLevel;
    const sea = this.look.sea.kind;
    if (sea !== 'none' && aboveSea < 0) {
      // Water is level. Ice is nearly so, with pressure ridges.
      let surface = this.seaLevel;
      const frozen = climateAt(this.look.climate.ice, d[1]);
      if (frozen > 0) surface += this.iceRidges(d, spacing) * smoothstep(0, -25, aboveSea) * frozen;
      height = surface;
      rock = 0;
      dune = 0;
    }
    return {
      height,
      rock,
      dune,
      aboveSea: sea === 'none' ? 1e4 : aboveSea,
      patch: clamp(0.5 + patchNoise * 0.9 + wide * 0.8, 0, 1),
    };
  }

  private iceRidges(d: Vector, spacing: number): number {
    const R = this.look.radius;
    const keep = visible(900, spacing);
    if (keep <= 0) return 0;
    const n = this.broad.sample((d[0] * R) / 900, (d[1] * R) / 900, (d[2] * R) / 900 + 3);
    const m = this.fine.sample((d[0] * R) / 260, (d[1] * R) / 260, (d[2] * R) / 260);
    const ridge = smoothstep(0.09, 0, Math.abs(n + m * 0.12));
    return ridge * 7 * keep;
  }
}

/** Three axes at a place on the planet: east, up, and south, in the planet's own frame. */
export interface SiteFrame {
  east: Vector;
  up: Vector;
  south: Vector;
  /** Distance from the planet's center to the settlement's ground. */
  distance: number;
}

function normalize(v: Vector): Vector {
  const length = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  return [v[0] / length, v[1] / length, v[2] / length];
}

function cross(a: Vector, b: Vector): Vector {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** Builds the frame at a direction. The planet's axis is its y axis. */
export function frameAt(up: Vector, distance: number): SiteFrame {
  const east = normalize(cross([0, 1, 0], up));
  return { east, up, south: cross(east, up), distance };
}

/** A direction from the planet's center, given a position in the site's own frame. */
export function directionFromSite(frame: SiteFrame, x: number, y: number, z: number): Vector {
  const h = frame.distance + y;
  return normalize([
    frame.east[0] * x + frame.up[0] * h + frame.south[0] * z,
    frame.east[1] * x + frame.up[1] * h + frame.south[1] * z,
    frame.east[2] * x + frame.up[2] * h + frame.south[2] * z,
  ]);
}

/**
 * Finds the place for the settlement: flat ground with rock walls in sight.
 *
 * The latitude comes from the planet's parameters. Only the longitude, which
 * the simulation leaves open, is chosen for the view.
 */
export function findSite(terrain: Terrain, angleDegrees: number, tidallyLocked: boolean): Vector {
  const latitude = ((tidallyLocked ? 90 - angleDegrees : angleDegrees) * Math.PI) / 180;
  const R = terrain.look.radius;
  let best: Vector = [1, 0, 0];
  let bestScore = -Infinity;
  for (let i = 0; i < 260; i += 1) {
    const longitude = (i * 2.399963229728653) % (Math.PI * 2);
    const lat = latitude + (((i % 7) - 3) / 3) * 0.05;
    const flat = Math.cos(lat);
    const up: Vector = [flat * Math.cos(longitude), Math.sin(lat), flat * Math.sin(longitude)];
    const frame = frameAt(up, R);
    const center = terrain.sample(up, 60);
    if (terrain.look.cloudWorld) return up;
    let score = -Math.max(0, 14 - center.aboveSea) * 4 - center.rock * 40;
    // Low, open ground reads better than a ledge.
    let rough = 0;
    for (let a = 0; a < 8; a += 1) {
      for (const r of [170, 380, 620]) {
        const angle = (a / 8) * Math.PI * 2 + r;
        const s = terrain.sample(
          directionFromSite(frame, Math.cos(angle) * r, 0, Math.sin(angle) * r),
          60,
        );
        rough += Math.abs(s.height - center.height) * (r < 400 ? 1 : 0.5) + s.rock * 25;
        if (s.aboveSea < 6) rough += r < 400 ? 60 : 8;
      }
    }
    score -= rough * 0.09;
    let walls = 0;
    for (let a = 0; a < 16; a += 1) {
      let highest = 0;
      for (const r of [950, 1400, 1950, 2600]) {
        const angle = (a / 16) * Math.PI * 2;
        const s = terrain.sample(
          directionFromSite(frame, Math.cos(angle) * r, 0, Math.sin(angle) * r),
          120,
        );
        // The planet curves away, so distant walls have to be taller.
        const seen = (s.height - center.height - (r * r) / (2 * R)) / r;
        highest = Math.max(highest, seen);
      }
      // Walls frame the view best when they stay low enough to leave room for sky.
      walls += (highest < 0.13 ? highest : 0.13 - (highest - 0.13) * 2.2) * 8;
    }
    // A coast in reach gives a place an edge that can be seen from space.
    if (terrain.look.sea.kind !== 'none') {
      let water = 0;
      for (let a = 0; a < 12; a += 1)
        for (const r of [2200, 4200, 7000]) {
          const angle = (a / 12) * Math.PI * 2;
          const d = directionFromSite(frame, Math.cos(angle) * r, 0, Math.sin(angle) * r);
          if (terrain.sample(d, 250).aboveSea < 0) water += 1 / 36;
        }
      score += 26 * Math.min(water, 0.45) - 60 * Math.max(0, water - 0.6);
    }
    // Walls on some sides and an open view on the others.
    score += Math.min(walls, 8) * 5 - Math.max(0, walls - 10) * 5;
    if (score > bestScore) {
      bestScore = score;
      best = up;
    }
  }
  return best;
}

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

export interface Volcano {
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

/** As many as `uVent` in the shader of the ground holds. */
const MOST_VOLCANOES = 14;
/** Radius of the lava lake in the top of a volcano, as a share of its foot. The shader agrees. */
export const LAVA_LAKE = 0.1;
/** Height of a volcano with its top fallen in, as a share of the cone that it would be. */
const VOLCANO_TOP = Math.pow(1 - 0.15, 1.7);
/** Height of the ground below a town that stands by the water, in meters. */
const PLAIN_ABOVE_SEA = 7;
/** How much lower the ground beside the water lies where the waves have leveled it, in meters. */
const BEACH_DROP = 2;
/** How fast the beach of a town rises, in meters per meter. */
const BEACH_SLOPE = 0.17;
/** Height of the cliffs beside a town that people can still dig away, in meters. */
const CLIFF_LIMIT = 150;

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
  private pad: {
    direction: Vector;
    height: number;
    inner: number;
    outer: number;
    /** Whether the town stands by the water. */
    shore: boolean;
  } | null = null;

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
    const most = MOST_VOLCANOES;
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
  /** Height of the broad basins and highlands, from about -1 to 1. */
  private basin = 0;
  private dune = 0;
  /** Dark seam between plates of ice, from 0 to 1. */
  private seam = 0;

  /** Volcanoes from which lava runs today. */
  get vents(): readonly Volcano[] {
    const { lava } = this.look.ground;
    return this.volcanoes.slice(0, Math.ceil(lava * MOST_VOLCANOES));
  }

  /**
   * Moves the liveliest volcano to where the town sees it from afar. Which places a planet has is
   * luck anyway, and whoever may choose settles where the ground gives heat, off the flows.
   * `bearing` is an angle around y.
   */
  bringVolcano(frame: SiteFrame, bearing: number): void {
    const volcano = this.vents[0];
    if (!volcano) return;
    const radius = Math.min(volcano.radius, 2700);
    const away = radius * 1.32;
    const direction = directionFromSite(
      frame,
      Math.sin(bearing) * away,
      0,
      Math.cos(bearing) * away,
    );
    // The planet of the picture is small, so a mountain that is far sinks behind its curve. It
    // also may stand in the sea.
    const sunk = (away * away) / (2 * this.look.radius);
    const foot = this.sample(direction, 200).height - this.sample(frame.up, 200).height;
    const rise = (sunk - foot + radius * 0.2) / VOLCANO_TOP;
    this.moveVolcano({ direction, radius, rise: Math.max(volcano.rise, rise) });
  }

  /** Puts another volcano in the place of the first. */
  moveVolcano(volcano: Volcano): void {
    this.volcanoes[0] = volcano;
  }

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
    let base = broad.value(x * k0 + 7.1, y * k0, z * k0) * 1.1;
    base += broad.value(x * k0 * 2.1, y * k0 * 2.1 + 3.7, z * k0 * 2.1) * 0.5;
    this.basin = base;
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
    v += broad.value(x * k3 + 5.9, y * k3, z * k3) * 0.1 * visible(820, spacing);
    v += base * 0.22;
    const slope = Math.max(Math.sqrt(gx * gx + gy * gy + gz * gz), 0.00006);

    this.rock = 0;
    this.seam = 0;
    const first = (v - this.steps[0]!.threshold) / slope;
    if (mesas > 0.01 && first > -900) {
      // Gullies cut into the walls.
      const flute = visible(190, spacing);
      const flutes = fine.value(x / 190, y / 190, z / 190);
      const bays = broad.value(x / 520 + 2.3, y / 520, z / 520);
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
    height += fine.value(x / 1400 + 1.7, y / 1400, z / 1400) * 34;
    const s1 = visible(330, spacing);
    if (s1 > 0) height += broad.value(x / 330, y / 330 + 9.2, z / 330) * 5.5 * s1;
    const s2 = visible(75, spacing);
    if (s2 > 0) height += fine.value(x / 75, y / 75, z / 75 + 4.4) * 0.9 * s2;

    height += this.craterHeight(x, y, z);

    // Dunes gather in open ground, in fields with bare gaps between them.
    this.dune = 0;
    if (look.dunes > 0.01) {
      const field = smoothstep(0.02, 0.3, broad.value(x / 2600, y / 2600 + 31, z / 2600));
      const strength = look.dunes * field * (1 - this.rock) * visible(105, spacing);
      if (strength > 0.01) {
        // Crests swing, rise and sink along their length, and break off where they are lowest.
        const bend =
          fine.value(x / 780, y / 780, z / 780) * 2.2 +
          broad.value(x / 210, y / 210 + 5, z / 210) * 0.7;
        const tall = smoothstep(-0.3, 0.42, fine.value(x / 300 + 8, y / 300, z / 300));
        const phase = (x * 0.8 + z * 0.35 + y * 0.45) / 105 + bend;
        const wave = phase - Math.floor(phase);
        // A long windward slope and a short steep lee.
        const crest = wave < 0.72 ? smoothstep(0, 0.72, wave) : 1 - smoothstep(0.72, 1, wave);
        height += crest * 9 * tall * strength;
        this.dune = crest * tall * strength;
      }
    }
    return height;
  }

  /** Mountains: sharp crests that gather in chains, with open country between them. */
  private rangeHeight(x: number, y: number, z: number, spacing: number): number {
    const { relief, landforms } = this.look;
    const size = 6800 * landforms.span;
    const chain = this.broad.value(x / (size * 2.4) + 4.2, y / (size * 2.4), z / (size * 2.4));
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
      const n = noise.value(x / wave + octave * 3.3, y / wave, z / wave - octave * 1.7);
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
      this.broad.value(x / 9000, y / 9000 + 21, z / 9000) * 1500 +
      this.broad.value(x / far + 3, y / far, z / far) * R * 0.035;
    const bendZ =
      this.fine.value(x / 9000 + 8, y / 9000, z / 9000) * 1500 +
      this.broad.value(x / far, y / far + 5, z / far) * R * 0.035;
    const fray = this.fine.value(x / 700, y / 700, z / 700) * 26;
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
      if (d2 > radius * radius * 1.7) continue;
      const round = Math.sqrt(d2) / radius;
      // No foot is a circle: old flows reach out, and bays lie between them.
      const lobes = this.broad.value((x / radius) * 1.9, (y / radius) * 1.9, (z / radius) * 1.9);
      const r = round * (1 + 0.42 * lobes * smoothstep(0.14, 0.7, round));
      if (r >= 1) continue;
      const flank = Math.pow(1 - r, 1.7);
      const gullies =
        1 + 0.1 * this.fine.value(x / 900, y / 900, z / 900) * smoothstep(0.1, 0.4, r);
      height += rise * (Math.min(flank * gullies, VOLCANO_TOP) - 0.2 * smoothstep(0.15, 0.11, r));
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

  /**
   * Some of the larger craters, which are young enough to have rays. Air and weather would have
   * covered those long ago.
   */
  rayedCraters(count: number): [number, number, number, number][] {
    if (this.look.surfaceBar > 1e-4) return [];
    return this.craters
      .filter(({ radius }) => radius > 500)
      .filter((_, index) => index % 3 === 2)
      .sort((a, b) => b.radius - a.radius)
      .slice(1, count + 1)
      .map(({ direction, radius }) => [...direction, radius]);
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
    const large = fine.value(x / 5200, y / 2300, z / 5200);
    let height = swell * 0.35 + large * 170;
    const billow = (noise: Noise, size: number, tall: number): number => {
      const keep = visible(size, spacing);
      if (keep <= 0) return 0;
      const n = noise.value(x / size, y / (size * 0.8), z / size + size * 0.013);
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
    const { height } = this.sample(direction, 1);
    const plain = this.plainHeight(direction);
    const shore = plain < Infinity;
    this.pad = { direction, height: Math.min(height, plain), inner, outer, shore };
  }

  /**
   * Mean height over a few steps around a place, and how steep it is there. A cliff in the sea
   * would leave a ragged edge.
   */
  private softened(d: Vector, height: number, spacing: number): { mean: number; slope: number } {
    const frame = frameAt(d, this.look.radius);
    let sum = height * 2;
    let across = 0;
    let along = 0;
    for (let i = 0; i < 8; i += 1) {
      const angle = (i / 8) * Math.PI * 2;
      const reach = i % 2 === 0 ? 8 : 15;
      const [x, z] = [Math.sin(angle), Math.cos(angle)];
      const there = this.landHeight(directionFromSite(frame, x * reach, 0, z * reach), spacing);
      sum += there;
      across += (there * x) / reach / 4;
      along += (there * z) / reach / 4;
    }
    return { mean: sum / 10, slope: Math.sqrt(across * across + along * along) };
  }

  /** Towns by the water stand on a low plain, so that the ground meets the water gently. */
  private plainHeight(direction: Vector): number {
    if (this.look.sea.kind === 'none') return Infinity;
    const frame = frameAt(direction, this.look.radius);
    for (let i = 0; i < 16; i += 1) {
      const angle = (i / 16) * Math.PI * 2;
      for (const reach of [140, 260, 380]) {
        const [x, z] = [Math.sin(angle) * reach, Math.cos(angle) * reach];
        if (this.sample(directionFromSite(frame, x, 0, z), 20).aboveSea < 0) {
          return this.seaLevel + PLAIN_ABOVE_SEA;
        }
      }
    }
    return Infinity;
  }

  /** The ground in one direction. `spacing` is the distance between samples, in meters. */
  sample(d: Vector, spacing: number): GroundSample {
    const R = this.look.radius;
    let height = this.landHeight(d, spacing);
    let rock = this.rock;
    const basin = this.basin;
    let dune = Math.max(this.dune, this.seam * this.look.landforms.plates);
    const pad = this.pad;
    let shore = 0;
    if (pad) {
      const dx = (d[0] - pad.direction[0]) * R;
      const dy = (d[1] - pad.direction[1]) * R;
      const dz = (d[2] - pad.direction[2]) * R;
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (distance < pad.outer) {
        const keep = smoothstep(pad.inner, pad.outer, distance);
        const natural = height - this.seaLevel;
        if (this.look.sea.kind !== 'none' && Math.abs(natural) < (pad.shore ? CLIFF_LIMIT : 45)) {
          const { mean, slope } = this.softened(d, height, spacing);
          height = mean;
          if (pad.shore && mean > this.seaLevel) {
            // People dig a cliff by the water down to a beach. The slope tells how far the water is.
            const inland = (mean - this.seaLevel) / Math.max(slope, 1e-3);
            const beach =
              this.seaLevel + 0.4 + inland * lerp(BEACH_SLOPE, 4, smoothstep(0, 0.35, keep));
            const dug = smoothstep(CLIFF_LIMIT, CLIFF_LIMIT * 0.6, natural);
            height = lerp(mean, Math.min(mean, beach), dug);
          }
        }
        // Streets need gentle ground, though not a table. Nobody moves the water's edge.
        const beach = smoothstep(this.seaLevel + 11, this.seaLevel, height);
        const above = (height - pad.height) * 0.2;
        // A town by the water stays low, however high the cliff once was.
        const rest = pad.shore && above > 0 ? (6 * above) / (6 + above) : above;
        height = lerp(pad.height + rest, height, Math.max(keep, beach));
        rock *= keep;
        dune *= keep;
        shore = 1 - keep;
      }
    }
    const aboveSea = height - this.seaLevel;
    const sea = this.look.sea.kind;
    const patchNoise = this.broad.value(
      (d[0] * R) / 1700,
      (d[1] * R) / 1700,
      (d[2] * R) / 1700 + 17,
    );
    const wide = this.fine.value(d[0] * 3.1, d[1] * 3.1 + 8, d[2] * 3.1);
    const ragged = this.fine.value((d[0] * R) / 640, (d[1] * R) / 640, (d[2] * R) / 640);
    if (sea !== 'none' && aboveSea < 0) {
      // Water is level. Ice is nearly so, with pressure ridges.
      let surface = this.seaLevel;
      const frozen = climateAt(this.look.climate.ice, d[1]);
      if (frozen > 0) surface += this.iceRidges(d, spacing) * smoothstep(0, -25, aboveSea) * frozen;
      height = surface;
      rock = 0;
      dune = 0;
    } else if (sea !== 'none' && shore > 0) {
      // A town's beach runs out level, so that coarse triangles still meet the water in one line.
      height -= (shore * (BEACH_DROP * aboveSea)) / (aboveSea + BEACH_DROP);
    }
    return {
      height,
      rock,
      dune,
      aboveSea: sea === 'none' ? 1e4 : aboveSea,
      // The basins have a floor of their own, with an edge that can be seen from space.
      patch: clamp(
        0.9 * smoothstep(0.16, -0.08, basin + patchNoise * 0.13 + wide * 0.12 + ragged * 0.05) +
          0.12 +
          patchNoise * 0.18,
        0,
        1,
      ),
    };
  }

  private iceRidges(d: Vector, spacing: number): number {
    const R = this.look.radius;
    const keep = visible(900, spacing);
    if (keep <= 0) return 0;
    const n = this.broad.value((d[0] * R) / 900, (d[1] * R) / 900, (d[2] * R) / 900 + 3);
    const m = this.fine.value((d[0] * R) / 260, (d[1] * R) / 260, (d[2] * R) / 260);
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

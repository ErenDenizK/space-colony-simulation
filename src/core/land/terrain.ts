/**
 * The shape of the ground: one height for every direction from the planet's center.
 *
 * Mesas with layered walls, craters where the air is thin, dunes where it is
 * windy and dry, seas and ice plains, or the top of a cloud deck. Heights are
 * in meters of the picture. The simulation never reads them.
 */

import { RandomStream } from '../random.ts';
import {
  PI,
  asin,
  atan2,
  clamp,
  cos,
  exp,
  hypot,
  lerp,
  power,
  sin,
  smoothstep,
  squared,
} from '../math.ts';
import { Craters } from './craters.ts';
import { climateAt, highestReach, safeHeight, type LandShape } from './shape.ts';
import { Noise } from './noise.ts';
import { bedAt, type TideBed } from './tide-bed.ts';

export type Vector = readonly [number, number, number];

/** What the ground is like at one point, next to its height. */
export interface GroundSample {
  height: number;
  /** The part of the height that craters add. Light on them is worked out by itself. */
  crater: number;
  /** The part of the height by which mesas and volcanoes stand on the land around them. */
  raised: number;
  /** 0 is open ground, 1 is bare rock wall. */
  rock: number;
  /** 0 to 1, how much of a dune crest this is, or of a seam in the ice. */
  dune: number;
  /** Height above the sea, or a large number without one. */
  aboveSea: number;
  /** Soft patches of a second ground color. */
  patch: number;
  /** Meters of loose ground over the rock, before wind and stones make it uneven. */
  deep: number;
  /** What the slopes above have dropped here: 0 is dust or sand, 0.5 gravel, 1 blocks. */
  coarse: number;
  /** A number from 0 to 1 that stays the same down a slope, so that rills can follow it. */
  fall: number;
}

/** Loose blocks of rock at a place: how they came there, how likely one is, and how large. */
export interface Blocks {
  /** 0 is a place without any, 1 is a heap of nothing else. */
  likely: number;
  /** Width of a usual block. Single ones may be three times as wide. */
  meters: number;
  /** Fallen from a wall above, or loosened from the rock right below. */
  from: 'wall' | 'rock';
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

/** What water, wind, and slides have made of the land between a town and the walls around it. */
interface Grade {
  /** Meters by which the swell of the ground changes: rings outward, one row per direction. */
  change: Float32Array;
}

/** Dust over the rock of a world without air, in meters. */
const REGOLITH = 6;

/** Directions and rings of a grade, and where the last ring lies, in meters. */
const GRADE_TURNS = 72;
const GRADE_RINGS = 90;
const GRADE_TO = 4500;
/** Where the slope toward a wall begins, how far away a wall may stand, and how high its foot. */
const GRADE_FROM = 300;
const GRADE_WALL = 2800;
const GRADE_FOOT = 0.045;
/** Where the level ground of a town has gone over into the land where no wall stands, in meters. */
const GRADE_EASE = 1200;
/** The most that the slope may take from the land, and add to it, in meters. */
const GRADE_CUT = 25;
const GRADE_FILL = 60;
/** Height above the sea from which on all of that change counts, in meters (invented). */
const COAST_RISE = 12;

/**
 * A piece of the high ground that was left standing when its wall wore back. Hard rock on top has
 * kept the weather off what lies below it.
 */
interface Butte {
  /** Where it stands, in meters east and south of a town. */
  x: number;
  z: number;
  /** Half its width, and how much longer it is than wide, along a direction. */
  radius: number;
  long: number;
  along: readonly [number, number];
  rise: number;
}
/** From one place where a butte may stand to the next, in meters. */
const BUTTE_APART = 560;
/** None stands nearer to the middle of a town, nor farther away, in meters. */
const BUTTE_FROM = 800;
const BUTTE_TO = 4400;
/** How far before their wall the last ones stand, and the share of places that have one (invented). */
const BUTTE_REACH = 1500;
const BUTTE_SHARE = 0.55;
/** Within this distance of a town, walls keep the form that its plan was made for, in meters. */
const SPARED = 600;
/** Height of a layer of rock that holds as one ledge, in meters. */
const LEDGE = 38;

interface Step {
  threshold: number;
  rise: number;
}

/** Where the water around a town is. */
interface Coastline {
  /** Distance from the water's edge on land, and below 0 in the water, in meters, row by row. */
  inland: Float32Array;
  /** Half the width of that map, in meters. */
  half: number;
  frame: SiteFrame;
  /** How high storms climb an open beach, in meters. */
  reach: number;
}

/** The smaller of two numbers. Where they differ by less than `round`, one goes over into the other. */
function lower(a: number, b: number, round: number): number {
  if (round <= 0) return Math.min(a, b);
  const share = clamp(0.5 + (b - a) / (2 * round), 0, 1);
  return lerp(b, a, share) - round * share * (1 - share);
}

/** Flank of a massif: `up` is 0 at its foot and 1 on its crest, and so is the height. */
function roundFlank(up: number): number {
  if (up <= 0) return 0;
  if (up >= 1) return 1;
  if (up < MASSIF_FOOT) return (MASSIF_MIDDLE * up * up) / (2 * MASSIF_FOOT);
  if (up < 1 - MASSIF_TOP) return MASSIF_MIDDLE * (up - MASSIF_FOOT / 2);
  return 1 - (MASSIF_MIDDLE * squared(1 - up)) / (2 * MASSIF_TOP);
}

/** Fades out detail that is too small for the mesh at hand. */
function visible(wavelength: number, spacing: number): number {
  return smoothstep(2.2, 5, wavelength / Math.max(spacing, 0.01));
}

/** As many as `uVent` in the shader of the ground holds. */
const MOST_VOLCANOES = 14;
/** Radius of the lava lake in the top of a volcano, as a share of its foot. The shader agrees. */
export const LAVA_LAKE = 0.1;
/** From this much lava on, the volcano that a town sees has its full size. */
const GROWN_LAVA = 0.25;
/** Height of a volcano with its top fallen in, as a share of the cone that it would be. */
const VOLCANO_TOP = power(1 - 0.15, 1.7);
/** How far a wall spreads what it sheds over the plain, in meters, where walls are of usual width. */
const APRON_REACH = 1500;
/** Height of that apron at the foot of the wall, as a share of all that the wall rises. */
const APRON_RISE = 0.24;
/** Slope of the field of the mesas below which distances from it would run away, per meter. */
const APRON_SLOPE = 1.7e-4;
/** Height of the heap of broken rock right under a wall, as a share of the wall, and its slope. */
const TALUS_RISE = 0.26;
const TALUS_SLOPE = 0.6;
/**
 * Massifs follow long lines, as the rims of basins do: from one line to the next, in meters, and the
 * height of a usual one as a share of the relief. The front that faces the basin is as steep as loose
 * dust lies, and the back sinks slowly, as the Apennines of the Moon do toward the south.
 */
const MASSIF_APART = 8600;
const MASSIF_RISE = 1.35;
const MASSIF_FRONT = 0.38;
const MASSIF_BACK = 2;
/** Shares of a flank that its hollow foot and its round top take up. */
const MASSIF_FOOT = 0.2;
const MASSIF_TOP = 0.35;
/** Mean slope between them, where the whole flank rises by 1 on a length of 1. */
const MASSIF_MIDDLE = 1 / (1 - MASSIF_FOOT / 2 - MASSIF_TOP / 2);

/** From one long dune to the next, its height, and half its width as a share of that distance, in meters. */
const ROW_APART = 1700;
const ROW_HEIGHT = 100;
const ROW_HALF = 0.33;

/** How much lower the ground beside the water lies where the waves have leveled it, in meters. */
const BEACH_DROP = 1.2;
/** Height at which half of that is reached, in meters. */
const BEACH_BEND = 2;
/** Share of its depth that shallow water has over the shelf that the waves have built (invented). */
const SHELF_SHARE = 0.42;
/** Depth below which waves no longer move the bed, in meters (invented). */
const SHELF_DEPTH = 30;
/** How fast the beach of a town rises, in meters per meter. */
const BEACH_SLOPE = 0.12;
/** Slope of the bank behind the beach. Loose soil that is cut from below holds no steeper one. */
const BANK_SLOPE = 0.62;
/** The highest storm that the picture shows climbs so far, in meters. See `shore.ts`. */
const BANK_FOOT = 1.9;
/**
 * Depth of a sandy bed that waves have worked on: a share of the distance from the shore to the power
 * of 2/3, in meters. The share is the one for fine sand (Dean 1991).
 */
const SAND_SHARE = 0.1;
/** Where that bed ends on the way out of a town, as shares of the radius of its ground (invented). */
const SAND_ENDS = [0.68, 1] as const;
/** Cells on each side of the map of distances to the water. */
const COAST_CELLS = 72;
/** Depth of the water over the highest mountain of a world without land, in meters. */
const DROWNED_METERS = 200;
/** People fill up at most so much, in meters. */
const FILL_METERS = 1.5;
/** Height of the cliffs beside a town that people can still dig away, in meters. */
const CLIFF_LIMIT = 150;

/**
 * Waves wear the land down and lay it out again as a shelf that sinks slowly, so they arrive over
 * shallow water. Without it, they would stand right in front of the beach.
 */
function shelved(aboveSea: number): number {
  return aboveSea >= 0
    ? aboveSea
    : aboveSea * lerp(SHELF_SHARE, 1, smoothstep(0, -SHELF_DEPTH, aboveSea));
}

export class Terrain<Shape extends LandShape = LandShape> {
  readonly look: Shape;
  readonly seaLevel: number;
  private readonly broad: Noise;
  private readonly fine: Noise;
  private readonly steps: Step[];
  readonly craters: Craters;
  private readonly volcanoes: Volcano[];
  /** All that stand, also what is left of the one that has been brought to the town. */
  private cones: readonly Volcano[];
  private readonly seams: Seam[];
  /** Flat ground prepared for the settlement. */
  private pad: {
    direction: Vector;
    height: number;
    inner: number;
    outer: number;
    /** Where the water is, for a town that stands beside it. */
    coast: Coastline | null;
  } | null = null;

  private grade: Grade | null = null;
  private frame: SiteFrame | null = null;
  /** What the tide bares in front of the town, and how far it has fallen now. */
  bed: { map: TideBed; frame: SiteFrame } | null = null;
  /**
   * What the picture changes of this land, or null for the land as it is: meters for a direction, a distance
   * between samples, and a height above the sea, both in meters.
   */
  change: ((d: Vector, spacing: number, above: number) => number) | null = null;
  private buttes: readonly Butte[] = [];
  /** Meters from the lowest wall to the last place that was asked for, below 0 before its foot. */
  private outside = -Infinity;
  /** From 0 near a town to 1 far from it, for the last place that was asked for. */
  private apart = 1;
  /** Whether nobody has touched the ground. */
  private wild = false;

  constructor(look: Shape) {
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
    this.cones = this.volcanoes;
    this.seams = this.look.landforms.plates > 0.01 ? this.layOutSeams() : [];
    this.craters = new Craters(look);
    this.seaLevel = this.findSeaLevel();
  }

  private layOutSeams(): Seam[] {
    const random = new RandomStream(this.look.key, 'seams');
    const anywhere = (): Vector => {
      const z = random.between(-1, 1);
      const angle = random.between(0, PI * 2);
      const flat = Math.sqrt(1 - z * z);
      return [cos(angle) * flat, sin(angle) * flat, z];
    };
    return Array.from({ length: 46 }, () => {
      const size = squared(random.uniform());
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
    // Under kilometers of water, nobody sees one.
    if (this.look.landless) return [];
    const { volcanoes, span } = this.look.landforms;
    const most = MOST_VOLCANOES;
    return Array.from({ length: most }, (_, i) => {
      const z = random.between(-1, 1);
      const angle = random.between(0, PI * 2);
      const flat = Math.sqrt(1 - z * z);
      const size = random.uniform();
      return {
        direction: [cos(angle) * flat, sin(angle) * flat, z] as const,
        radius: lerp(2600, 7200, size * size) * span,
        // They rise one after the other as the interior gets warmer.
        rise:
          this.look.relief * lerp(0.7, 1.7, size) * smoothstep(i / most, (i + 2) / most, volcanoes),
      };
    }).filter((volcano) => volcano.rise > 1);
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
      heights.push(this.landHeight([cos(angle) * flat, y, sin(angle) * flat], 400, true));
    }
    heights.sort((a, b) => a - b);
    // No rock pierces a sea without a shore, also none that lies between two of these places.
    if (this.look.landless) return heights.at(-1)! + DROWNED_METERS;
    return heights[Math.floor(this.look.sea.coverage * (count - 1))]!;
  }

  private rock = 0;
  /** Height without walls, craters, and dunes: the swell of the ground and the aprons on it. */
  private plain = 0;
  private raised = 0;
  private deep = 0;
  private coarse = 0;
  private fall = 0.5;
  /** Height of the broad basins and highlands, from about -1 to 1. */
  private basin = 0;
  private dune = 0;
  /** How much of a massif this is, from 0 to 1. */
  private massif = 0;
  /** Dark seam between plates of ice, from 0 to 1. */
  private seam = 0;

  /** Volcanoes from which lava runs today. */
  get vents(): readonly Volcano[] {
    const { lava } = this.look.ground;
    return this.volcanoes.slice(0, Math.ceil(lava * MOST_VOLCANOES));
  }

  /** How much of its size the volcano that a town sees has reached: lava builds it up. */
  private get grown(): number {
    return smoothstep(0, GROWN_LAVA, this.look.ground.lava);
  }

  /**
   * Moves the liveliest volcano to where the town sees it from afar. Which places a planet has is
   * luck anyway, and whoever may choose settles where the ground gives heat, off the flows. With the
   * first lava it is a low shield. As the planet gets warmer, it grows, and the one far away sinks.
   * `bearing` is an angle around y.
   */
  bringVolcano(frame: SiteFrame, bearing: number): void {
    const volcano = this.vents[0];
    if (!volcano) return;
    const radius = Math.min(volcano.radius, 2700);
    const away = radius * 1.32;
    const direction = directionFromSite(frame, sin(bearing) * away, 0, cos(bearing) * away);
    // The planet of the picture is small, so a mountain that is far sinks behind its curve. It
    // also may stand in the sea.
    const sunk = (away * away) / (2 * this.look.radius);
    const foot = this.sample(direction, 200).height - this.sample(frame.up, 200).height;
    const rise = (sunk - foot + radius * 0.2) / VOLCANO_TOP;
    const { grown } = this;
    this.moveVolcano({
      direction,
      // Young ones are flatter.
      radius: radius * power(grown, 0.4),
      rise: Math.max(volcano.rise, rise * this.look.landforms.rugged) * grown,
    });
  }

  /** Puts another volcano in the place of the first. Once for each terrain. */
  moveVolcano(volcano: Volcano): void {
    const first = this.volcanoes[0];
    this.volcanoes[0] = volcano;
    this.cones =
      first && this.grown < 1
        ? [...this.volcanoes, { ...first, rise: first.rise * (1 - this.grown) }]
        : this.volcanoes;
  }

  /**
   * Height of the solid ground, before the sea fills the low parts. A `rough` shape
   * has the walls and leaves out what they have shed.
   */
  private landHeight(d: Vector, spacing: number, rough = false): number {
    const look = this.look;
    const R = look.radius;
    const x = d[0] * R;
    const y = d[1] * R;
    const z = d[2] * R;
    const { broad, fine } = this;

    const swell = this.swell(x, y, z);
    let height = swell;
    const base = this.basin;

    if (look.cloudWorld) return this.cloudTop(x, y, z, height, spacing);

    // Mesas stand where one smooth field passes a few thresholds. Dividing by its slope
    // turns the field into a distance, so that every wall is equally steep.
    const { mesas, plates, ranges, massifs, rugged, span } = look.landforms;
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

    // While a place for the town is looked for, walls have the form near a town everywhere. Otherwise
    // deeper gullies would move whole towns.
    const { frame } = this;
    this.apart = this.wild
      ? 1
      : frame
        ? smoothstep(
            SPARED,
            2 * SPARED,
            hypot(d[0] - frame.up[0], d[1] - frame.up[1], d[2] - frame.up[2]) * look.radius,
          )
        : 0;
    this.rock = 0;
    this.raised = 0;
    this.seam = 0;
    this.deep = 1.9;
    this.coarse = 0;
    this.fall = 0.5;
    let foot = 0;
    const beyond = v - this.steps[0]!.threshold;
    const reach = APRON_REACH * span;
    this.outside = mesas > 0.01 ? beyond / Math.max(slope, APRON_SLOPE / span) : -Infinity;
    // Far from a wall, the slope of the field may vanish, and with it every notion of distance.
    const outside = Math.min(0, beyond / Math.max(slope, APRON_SLOPE / span));
    if (mesas > 0.01 && outside > -reach) {
      // Gullies cut into the walls.
      const flute = visible(190, spacing);
      const flutes = fine.value(x / 190, y / 190, z / 190);
      const bays = broad.value(x / 520 + 2.3, y / 520, z / 520);
      const ribs = rough ? 0 : visible(80, spacing * 1.8);
      const rib = ribs === 0 ? 0 : Math.abs(broad.value(x / 80, y / 80 + 8.8, z / 80));
      // The search for a site knows only shallow ones, and so does the ground near a town, where
      // deeper ones would move its streets.
      const [wide, narrow] = rough ? [62, 0] : [lerp(62, 96, this.apart), lerp(24, 44, this.apart)];
      const cut =
        (Math.abs(flutes) - 0.25) * wide * flute +
        bays * 75 +
        (rib - 0.1 * this.apart) * narrow * ribs;
      const lowest = this.steps[0]!.rise * mesas;
      let all = 0;
      for (const step of this.steps) all += step.rise * mesas;
      const near = clamp(1 + (outside + Math.min(0, cut)) / reach, 0, 1);
      const high = Math.min(APRON_RISE * all, 0.62 * lowest);
      if (!rough) {
        // Everything on the apron came down from one place on the wall: straight up the slope.
        const up = -outside / slope;
        const [qx, qy, qz] = [x + gx * up, y + gy * up, z + gz * up];
        const mouth = broad.value(qx / 640 + 6.1, qy / 640, qz / 640);
        const spread = 0.16 + 0.5 * (1 - near);
        const fan = Math.max(0, 1 - squared(mouth / spread));
        const far = 1 - near * near * near;
        foot = high * near * near * (1 - 0.2 * far + 0.45 * fan * far);
        const rills = fine.value(qx / 170, qy / 170 + 3.4, qz / 170) * visible(170, spacing);
        this.fall = clamp(0.5 + mouth * 0.6 + rills * 0.22, 0, 1);
        // Large pieces stay under the wall, and only gravel and sand reach the far end.
        this.coarse = near * near * (0.6 + 0.3 * fan) * smoothstep(150, 0, beyond / slope);
        this.deep = 1.5 + 5 * near * (1 - near) * 4;
      }
      for (const [i, step] of this.steps.entries()) {
        const distance = (v - step.threshold) / slope + cut;
        const rise = step.rise * mesas;
        if (rough) {
          height += rise * this.roughWall(distance, rise, spacing);
          continue;
        }
        // Rubble piles up in cones, one below each gully, and their fronts form a ragged line.
        const up = Math.max(0, -distance) / slope;
        const cone =
          distance < -rise || distance > rise
            ? 0
            : fine.value((x + gx * up) / 120, (y + gy * up) / 120 + 7.7, (z + gz * up) / 120);
        const piled = clamp(0.8 + 1.1 * cone * visible(120, spacing), 0.35, 1.5);
        height += rise * this.wall(distance, rise, spacing, i === 0 ? high / rise : 0, piled);
      }
      this.raised = height - swell;
      this.rock *= smoothstep(0, 0.3, mesas);
    }
    if (ranges > 0.01) {
      const crest = this.rangeHeight(x, y, z, spacing);
      height += crest * look.relief * 1.25 * ranges;
      if (!rough) this.coverRange(crest * ranges);
    }
    this.massif = 0;
    if (massifs > 0) height += this.massifHeight(x, y, z, spacing);
    if (plates > 0.01) height += this.plateHeight(x, y, z, spacing) * plates * rugged;
    const cone = this.volcanoHeight(x, y, z);
    height += cone;
    this.raised += cone;

    this.dune = 0;
    if (look.longDunes > 0.01) height += this.longDune(d, x, y, z, spacing, ranges);

    const s1 = visible(330, spacing);
    if (s1 > 0) {
      const roll = broad.value(x / 330, y / 330 + 9.2, z / 330) * s1;
      height += roll * 5.5;
      // Wind and rain strip what stands high, and hollows collect it.
      this.deep -= roll * 3.2;
    }
    const s2 = visible(75, spacing);
    if (s2 > 0) height += fine.value(x / 75, y / 75, z / 75 + 4.4) * 0.9 * s2;

    // Waves carry off what reaches them, so an apron never moves a coast.
    if (foot > 0) foot *= smoothstep(2, 40, height - this.seaLevel);
    height += foot;
    this.plain = swell + foot;

    // Dunes gather in open ground, in fields with bare gaps between them.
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
        this.dune = Math.max(this.dune, crest * tall * strength);
      }
    }
    return height;
  }

  /** Broad basins and highlands, and the rolling ground between them. */
  private swell(x: number, y: number, z: number): number {
    const { relief, radius } = this.look;
    const k = 1 / (radius * 0.62);
    this.basin =
      this.broad.value(x * k + 7.1, y * k, z * k) * 1.1 +
      this.broad.value(x * k * 2.1, y * k * 2.1 + 3.7, z * k * 2.1) * 0.5;
    return this.basin * relief * 0.75 + this.rolling(x, y, z);
  }

  private rolling(x: number, y: number, z: number): number {
    if (this.look.cloudWorld) return 0;
    const high = lerp(14, 34, this.look.landforms.rugged);
    return this.fine.value(x / 1400 + 1.7, y / 1400, z / 1400) * high;
  }

  /**
   * Mountains: sharp crests that gather in chains, with open country between them. As a share of the
   * planet's relief, where a usual crest is 1.
   */
  private rangeHeight(x: number, y: number, z: number, spacing: number): number {
    const { landforms } = this.look;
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
    return height * mask;
  }

  /**
   * Mountains that no weather has cut: rims of basins and steps of faults, in long lines with passes
   * between them. Small impacts have rounded them and covered them with dust, so they have no crests.
   */
  private massifHeight(x: number, y: number, z: number, spacing: number): number {
    const { relief, landforms } = this.look;
    const { broad, fine } = this;
    const size = MASSIF_APART * landforms.span;
    const line = broad.sample(x / size + 2.6, y / size, z / size - 7.3);
    // As with mesas, the slope of the field turns it into a distance, here from the line of crests.
    const slope = hypot(hypot(broad.dx, broad.dy, broad.dz), 0.7) / size;
    const peaks =
      broad.value(x / 5600, y / 5600 + 14.8, z / 5600) +
      0.35 * fine.value(x / 2600, y / 2600 + 7.9, z / 2600);
    const chain = fine.value(x / (size * 2.3), y / (size * 2.3) + 3.1, z / (size * 2.3));
    const tall =
      MASSIF_RISE *
      relief *
      landforms.massifs *
      lerp(0.15, 1, smoothstep(-0.38, 0.42, peaks)) *
      smoothstep(-0.4, -0.05, chain);
    if (tall < 1) return 0;
    // Slides have left bays in the flanks, with broad buttresses between them.
    const bays =
      fine.value(x / 1600 + 4.4, y / 1600, z / 1600) * 220 +
      broad.value(x / 560, y / 560 + 2.2, z / 560) * 70 * visible(560, spacing);
    const away = line / slope + bays;
    const wide = (tall * MASSIF_MIDDLE) / MASSIF_FRONT;
    const share = roundFlank(1 - Math.abs(away) / (away < 0 ? wide : wide * MASSIF_BACK));
    this.massif = smoothstep(0, 0.35, share) * smoothstep(0, 120, tall);
    return tall * share;
  }

  /**
   * Dunes in rows from east to west, as on Titan: about 100 m high, with level ground between them. They
   * gather on wide plains and leave out walls, what walls have shed, and mountains.
   */
  private longDune(
    d: Vector,
    x: number,
    y: number,
    z: number,
    spacing: number,
    ranges: number,
  ): number {
    const { broad, fine, look } = this;
    const field = smoothstep(-0.3, 0, broad.value(x / 9000, y / 9000 + 13.1, z / 9000));
    const open = (1 - smoothstep(0, 0.25, Math.max(this.coarse, this.rock))) * (1 - ranges);
    const strength = look.longDunes * field * open * visible(ROW_APART, spacing);
    if (strength <= 0.01) return 0;
    // Each row swings a little, and rises and sinks along its length.
    const bend =
      fine.value(x / 3100, y / 3100 + 2.9, z / 3100) * 0.3 +
      broad.value(x / 820 + 6.6, y / 820, z / 820) * 0.07;
    const row = (asin(clamp(d[1], -1, 1)) * look.radius) / ROW_APART + bend;
    const aside = Math.abs(row - Math.floor(row) - 0.5) / ROW_HALF;
    if (aside >= 1) return 0;
    const tall = lerp(0.45, 1.1, smoothstep(-0.4, 0.4, fine.value(x / 1900, y / 1900, z / 1900)));
    // Gentle at the foot and steeper toward the crest. A lower crest runs along each side, so that one
    // line stands behind the other. A crest without any width would show as a row of dashes.
    const rest = 1 - aside;
    const second = broad.value(x / 1300 + 1.4, y / 1300, z / 1300);
    const beside = Math.max(0, 1 - Math.abs(aside - 0.56 - 0.1 * second) / 0.3);
    const share = Math.max(
      0.6 * rest * rest * (3 - 2 * rest) + 0.4 * power(rest, 1.4),
      (0.52 + 0.3 * second) * smoothstep(0, 1, beside),
    );
    // Whatever lay there before is deep under sand.
    this.deep = lerp(this.deep, 9, smoothstep(0, 0.12, share * strength));
    this.coarse *= 1 - smoothstep(0, 0.12, share * strength);
    this.dune = strength * smoothstep(0.08, 0.6, share);
    return share * tall * strength * ROW_HEIGHT;
  }

  /** Crests stand bare. Frost breaks them, what falls lies on the flanks, and soil fills the valleys. */
  private coverRange(crest: number): void {
    if (crest <= 0) return;
    const stands = smoothstep(0.62, 1.05, crest);
    const flank = smoothstep(0.12, 0.5, crest) * (1 - 0.6 * stands);
    this.rock = Math.max(this.rock, 0.85 * stands);
    this.deep = lerp(
      this.deep,
      lerp(5, -0.8, smoothstep(0.2, 1, crest)),
      smoothstep(0, 0.2, crest),
    );
    this.coarse = Math.max(this.coarse, 0.62 * flank);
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
      const ridge = exp(-squared((Math.abs(side) - drawn * 0.9) / (drawn * 0.45)));
      const groove = exp(-squared(side / (drawn * 0.4)));
      height += (ridge - groove * 0.5) * rise * thin * keep;
      const stain = exp(-squared(side / (drawn * 1.05))) * power(thin, 0.8) * keep;
      this.seam = Math.max(this.seam, stain);
    }
    return height;
  }

  /** Wide, gentle cones. The top has fallen in where the lava drained away. */
  private volcanoHeight(x: number, y: number, z: number): number {
    const R = this.look.radius;
    let height = 0;
    for (const { direction, radius, rise } of this.cones) {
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
      const flank = power(1 - r, 1.7);
      const gullies =
        1 + 0.1 * this.fine.value(x / 900, y / 900, z / 900) * smoothstep(0.1, 0.4, r);
      height += rise * (Math.min(flank * gullies, VOLCANO_TOP) - 0.2 * smoothstep(0.15, 0.11, r));
    }
    return height;
  }

  /**
   * The same wall as somebody would sketch it. Towns choose their places by this shape, so that
   * a change in how walls crumble does not move a town.
   */
  private roughWall(distance: number, rise: number, spacing: number): number {
    const talus = rise * 1.35;
    if (distance < -talus) return 0;
    const width = Math.max(9, spacing * 1.6);
    if (distance > width + 60) return 1;
    if (distance < 0) {
      const u = (distance + talus) / talus;
      this.rock = Math.max(this.rock, 0.55 * smoothstep(0.35, 1, u));
      return 0.36 * u * u;
    }
    this.rock = Math.max(this.rock, 1 - smoothstep(width, width + 22, distance));
    return (
      0.36 + 0.56 * smoothstep(0, width, distance) + 0.08 * smoothstep(width, width + 60, distance)
    );
  }

  /**
   * Profile of a rock wall from 0 at its foot to 1 on top: talus, cliff, and a worn edge. An apron
   * may already bury the lowest share of it. `piled` says how much rubble lies at this foot, where 1 is
   * usual.
   */
  private wall(
    distance: number,
    rise: number,
    spacing: number,
    buried: number,
    piled: number,
  ): number {
    const talus = (rise * TALUS_RISE * piled) / TALUS_SLOPE;
    if (distance < -talus) return 0;
    const width = Math.max(rise * 0.34, spacing * 1.6);
    const open = 1 - buried;
    if (distance > width + 60) return open;
    const low = Math.min(TALUS_RISE * piled, open * 0.75);
    let level: number;
    if (distance < 0) {
      const u = (distance + talus) / talus;
      level = low * power(u, 1.35);
      this.rock = Math.max(this.rock, 0.35 * smoothstep(0.6, 1, u));
      this.coarse = Math.max(this.coarse, lerp(0.5, 0.95, u));
      this.deep = lerp(this.deep, lerp(3, 1.4, u), smoothstep(0, 0.3, u));
    } else {
      // Steepest above the talus, and rounder toward the top, where weather has had more time.
      const u = Math.min(distance / width, 1);
      level = low + (open - low - 0.05) * u * (1.6 - 0.6 * u);
      level += 0.05 * smoothstep(width * 0.8, width + 60, distance);
      // Hard layers stand upright, and what is soft between them has worn back to a narrow shelf.
      const ledges = Math.max(1, Math.round((rise * (open - low)) / LEDGE));
      const shown = visible((2.4 * width) / ledges, spacing);
      if (shown > 0 && u < 1) {
        const t = ((level - low) / (open - low)) * ledges;
        const part = t - Math.floor(t);
        const stepped = Math.floor(t) + 0.12 * part + 0.88 * smoothstep(0.42, 0.95, part);
        level += ((stepped - t) / ledges) * (open - low) * 0.85 * shown * this.apart;
      }
      const rock = 1 - smoothstep(width, width + 22, distance);
      this.rock = Math.max(this.rock, rock);
      // The rubble at the foot reaches up the wall as far as the rock is rough.
      this.deep = lerp(1, lerp(1.4, -1.6, smoothstep(0, 0.5, u)), rock);
      this.coarse = lerp(this.coarse, lerp(0.9, 0.5, u), rock);
    }
    return level;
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

  /**
   * Finds how the land between the settlement and each wall in view has to run so that the foot of the
   * wall can be seen. The planet of the picture is small, and its ground bends away so fast
   * that the edge of any plain is about a kilometer off. A real wall stands on what it has shed, in
   * one long slope that gets steeper toward it. Here, the swell of the ground is replaced by such a slope. If the
   * wall stands too low for that, it rises with its foot. Its shape, craters, and fans stay.
   */
  private gradeAround(direction: Vector): Grade {
    const R = this.look.radius;
    const frame = frameAt(direction, R);
    this.landHeight(direction, 60);
    const level = this.plain;
    const step = GRADE_TO / (GRADE_RINGS - 1);
    const raw = new Float32Array(GRADE_TURNS * GRADE_RINGS);
    for (let i = 0; i < GRADE_TURNS; i += 1) {
      const angle = (i / GRADE_TURNS) * PI * 2;
      const at = (r: number): Vector => directionFromSite(frame, sin(angle) * r, 0, cos(angle) * r);
      const plainAt = (r: number): number => {
        this.landHeight(at(r), 60);
        return this.plain;
      };
      /** How far the planet has bent away at a distance. */
      const bend = (r: number): number => (r * r) / (2 * R);
      let wall = 0;
      let last = this.sample(at(GRADE_FROM), 60).height;
      for (let r = GRADE_FROM + 60; r < GRADE_WALL; r += 60) {
        const { height, aboveSea } = this.sample(at(r), 60);
        if (aboveSea < 4) break;
        if (height - last > 60 * 0.3) {
          wall = r;
          break;
        }
        last = height;
      }
      // Right beside the town, nothing hides the foot of a wall.
      const needed = smoothstep(450, 800, wall);
      if (needed === 0) {
        // Without a wall to climb to, the level ground of the town goes over into the land.
        for (let ring = 0; ring < GRADE_RINGS && ring * step < GRADE_EASE; ring += 1) {
          const r = ring * step;
          const change = (level + bend(r) - plainAt(r)) * smoothstep(GRADE_EASE, GRADE_FROM, r);
          raw[i * GRADE_RINGS + ring] = clamp(change, -GRADE_CUT, GRADE_FILL);
        }
        continue;
      }
      const from = Math.min(GRADE_FROM, wall * 0.5);
      const natural = plainAt(wall);
      const foot = Math.max(natural - bend(wall) - level, wall * GRADE_FOOT);
      const lift = foot + bend(wall) + level - natural;
      for (let ring = 0; ring < GRADE_RINGS; ring += 1) {
        const r = ring * step;
        const along = clamp((r - from) / (wall - from), 0, 1);
        const change =
          r < wall
            ? (level + bend(r) + foot * power(along, 1.7) - plainAt(r)) * Math.min(1, r / from)
            : lift * smoothstep(GRADE_TO, wall + 200, r);
        raw[i * GRADE_RINGS + ring] = needed * clamp(change, -GRADE_CUT, GRADE_FILL);
      }
    }
    // Neighboring directions meet different walls, so their lines are blended.
    const change = new Float32Array(raw.length);
    const reach = 4;
    for (let i = 0; i < GRADE_TURNS; i += 1)
      for (let ring = 0; ring < GRADE_RINGS; ring += 1) {
        let sum = 0;
        let weights = 0;
        for (let k = -reach; k <= reach; k += 1) {
          const weight = 1 + cos((k / (reach + 1)) * PI);
          sum += weight * raw[((i + k + GRADE_TURNS) % GRADE_TURNS) * GRADE_RINGS + ring]!;
          weights += weight;
        }
        change[i * GRADE_RINGS + ring] = sum / weights;
      }
    return { change };
  }

  /**
   * Height of the solid ground with the slopes that lead up to the walls. They end at the coast,
   * because raised ground would turn water into land.
   */
  private gradedHeight(d: Vector, spacing: number, rough = false): number {
    let height = this.landHeight(d, spacing, rough);
    if (!rough && this.buttes.length > 0) height += this.butteHeight(d, spacing, height);
    const change = this.gradeAt(d);
    if (change === 0 || this.look.sea.kind === 'none') return height + change;
    return height + change * smoothstep(this.seaLevel, this.seaLevel + COAST_RISE, height);
  }

  /** Meters by which the ground at a place differs from its natural swell. */
  private gradeAt(d: Vector): number {
    const { grade, frame } = this;
    if (!grade || !frame) return 0;
    const R = this.look.radius;
    const dot = (a: Vector): number => (a[0] * d[0] + a[1] * d[1] + a[2] * d[2]) * R;
    if (dot(frame.up) < 0) return 0;
    const [x, z] = [dot(frame.east), dot(frame.south)];
    const r = Math.sqrt(x * x + z * z);
    if (r >= GRADE_TO) return 0;
    const turn = (atan2(x, z) / (PI * 2) + 1) * GRADE_TURNS;
    const ring = (r / GRADE_TO) * (GRADE_RINGS - 1);
    const [i, j] = [Math.floor(turn), Math.floor(ring)];
    const at = (a: number, b: number): number =>
      grade.change[(a % GRADE_TURNS) * GRADE_RINGS + Math.min(b, GRADE_RINGS - 1)]!;
    return lerp(
      lerp(at(i, j), at(i, j + 1), ring - j),
      lerp(at(i + 1, j), at(i + 1, j + 1), ring - j),
      turn - i,
    );
  }

  /**
   * Finds where buttes stand around a town. A wall wears back, and pieces of it stay behind: high ones
   * close to it, and low ones farther out. It takes weather to do that, so without air there are none.
   */
  private leaveButtes(frame: SiteFrame): readonly Butte[] {
    const { look } = this;
    const { mesas, span } = look.landforms;
    const worn = smoothstep(0.0005, 0.004, look.surfaceBar) * mesas;
    if (worn < 0.05) return [];
    const random = new RandomStream(look.key, 'buttes1');
    const found: Butte[] = [];
    const cells = Math.ceil(BUTTE_TO / BUTTE_APART);
    for (let row = -cells; row <= cells; row += 1)
      for (let column = -cells; column <= cells; column += 1) {
        // Every place takes the same number of lots, or one butte less would move all others.
        const x = (column + random.between(-0.4, 0.4)) * BUTTE_APART;
        const z = (row + random.between(-0.4, 0.4)) * BUTTE_APART;
        const [luck, tall, wide, long, turn] = Array.from({ length: 5 }, () => random.uniform());
        const away = hypot(x, z);
        if (away < BUTTE_FROM || away > BUTTE_TO || luck! > BUTTE_SHARE * worn) continue;
        const height = this.landHeight(directionFromSite(frame, x, 0, z), 60);
        if (height - this.seaLevel < 30) continue;
        const before = -this.outside / (BUTTE_REACH * span);
        if (before < 0.04 || before > 1) continue;
        const wall = this.steps[0]!.rise + 0.5 * this.steps[1]!.rise;
        const rise = wall * mesas * lerp(1, 0.35, before) * lerp(0.5, 1, tall!);
        const angle = turn! * PI;
        found.push({
          x,
          z,
          radius: rise * lerp(0.3, 1.1, squared(wide!)),
          long: lerp(1, 2.6, squared(long!)),
          along: [sin(angle), cos(angle)],
          rise,
        });
      }
    return found;
  }

  /** What the buttes around a town add to the ground at a place. */
  private butteHeight(d: Vector, spacing: number, ground: number): number {
    const frame = this.frame!;
    const R = this.look.radius;
    const dot = (a: Vector): number => (a[0] * d[0] + a[1] * d[1] + a[2] * d[2]) * R;
    if (dot(frame.up) < 0) return 0;
    const [x, z] = [dot(frame.east), dot(frame.south)];
    // On the high ground and in its walls, they would only be lumps.
    const open = smoothstep(0, -120, this.outside) * smoothstep(2, 30, ground - this.seaLevel);
    if (open === 0) return 0;
    const { rock, deep, coarse } = this;
    let height = 0;
    for (const { x: atX, z: atZ, radius, long, along, rise } of this.buttes) {
      const [dx, dz] = [x - atX, z - atZ];
      const most = radius * long + 2.4 * rise;
      if (dx * dx + dz * dz > most * most) continue;
      const lengthwise = (dx * along[0] + dz * along[1]) / long;
      const across = dx * along[1] - dz * along[0];
      const bays = this.broad.value(x / 130, atX, z / 130) * 0.5 * radius;
      // Gullies run down from the top on all sides, and below each of them lies a cone of rubble.
      const out = Math.max(hypot(lengthwise, across), 1);
      const [aroundX, aroundZ] = [(lengthwise / out) * radius, (across / out) * radius];
      const gully = Math.abs(this.fine.value(aroundX / 62, atX + out / 420, aroundZ / 62));
      const small = Math.abs(this.fine.value(aroundX / 27, atZ + out / 260, aroundZ / 27));
      const ribs =
        (gully - 0.2) * 0.6 * radius * visible(62, spacing) +
        (small - 0.2) * 0.24 * radius * visible(27, spacing);
      const edge = radius - out + bays + ribs * smoothstep(0, 0.4 * radius, out);
      // One side has broken off not long ago and stands upright, and another has been wearing down since.
      const side = this.broad.value(aroundX / (1.3 * radius), atZ, aroundZ / (1.3 * radius));
      const distance = edge > 0 ? edge * clamp(1 + 1.3 * side, 0.5, 2) : edge;
      const piled = clamp(1.7 - 1.8 * gully, 0.9, 1.7);
      // Rubble hides the lowest third, and a low skirt of finer stuff runs out from there.
      const skirt = Math.max(0, 1 + distance / (2 * rise));
      const own =
        rise * (this.wall(distance, rise, spacing, 0, piled) + 0.1 * Math.min(1, skirt * skirt));
      height = Math.max(height, own);
    }
    // Where only a part of the butte stands, the ground is only so far what a butte is made of.
    this.rock = lerp(rock, this.rock, open);
    this.deep = lerp(deep, this.deep, open);
    this.coarse = lerp(coarse, this.coarse, open);
    return height * open;
  }

  /** Levels the ground for a settlement around one direction. */
  prepare(direction: Vector, inner: number, outer: number): void {
    this.wild = false;
    this.pad = null;
    this.grade = null;
    this.buttes = [];
    if (this.look.cloudWorld || this.look.landless) return;
    this.frame = frameAt(direction, this.look.radius);
    const { height, crater } = this.sample(direction, 1);
    const shore = this.isByWater(direction);
    // People who know the storms of their sea stand above them, and close to the water.
    const safe = shore ? this.seaLevel + safeHeight(this.look, direction[1]) : Infinity;
    this.grade = this.gradeAround(direction);
    this.buttes = this.leaveButtes(this.frame);
    const coast = shore ? this.coastAround(this.frame, outer) : null;
    this.pad = { direction, height: Math.min(height - crater, safe), inner, outer, coast };
    this.craters.settle(direction);
  }

  /**
   * Leaves the ground as nature made it, for whoever stands in it before a town is there: no level
   * circle, no slope laid out toward the walls, and all craters. The place only says around which
   * direction the mesh is fine, and nothing is moved for it.
   */
  leaveWild(direction: Vector | null = null): this {
    this.pad = null;
    this.grade = null;
    this.buttes = [];
    this.wild = true;
    if (direction) this.craters.settle(direction, false);
    return this;
  }

  /** Mean height over a few steps around a place. A cliff in the sea would leave a ragged edge. */
  private softened(d: Vector, height: number, spacing: number): number {
    const frame = frameAt(d, this.look.radius);
    let sum = height * 2;
    for (let i = 0; i < 8; i += 1) {
      const angle = (i / 8) * PI * 2;
      const reach = i % 2 === 0 ? 8 : 15;
      const place = directionFromSite(frame, sin(angle) * reach, 0, cos(angle) * reach);
      sum += this.gradedHeight(place, spacing);
    }
    return sum / 10;
  }

  private isByWater(direction: Vector): boolean {
    if (this.look.sea.kind === 'none') return false;
    const frame = frameAt(direction, this.look.radius);
    for (let i = 0; i < 16; i += 1) {
      const angle = (i / 16) * PI * 2;
      for (const reach of [140, 260, 380]) {
        const [x, z] = [sin(angle) * reach, cos(angle) * reach];
        if (this.sample(directionFromSite(frame, x, 0, z), 20).aboveSea < 0) return true;
      }
    }
    return false;
  }

  /** Measures how far each place around a town is from the water. */
  private coastAround(frame: SiteFrame, half: number): Coastline {
    const step = (2 * half) / (COAST_CELLS - 1);
    const place = (i: number): number => i * step - half;
    const raw = new Float32Array(COAST_CELLS * COAST_CELLS);
    for (let row = 0; row < COAST_CELLS; row += 1)
      for (let i = 0; i < COAST_CELLS; i += 1)
        raw[row * COAST_CELLS + i] =
          this.gradedHeight(directionFromSite(frame, place(i), 0, place(row)), step) -
          this.seaLevel;
    // About the same mean as in `softened`.
    const heights = raw.map((height, at) => {
      const [i, row] = [at % COAST_CELLS, Math.floor(at / COAST_CELLS)];
      const beside = (di: number, dRow: number): number =>
        raw[
          clamp(row + dRow, 0, COAST_CELLS - 1) * COAST_CELLS + clamp(i + di, 0, COAST_CELLS - 1)
        ]!;
      return (2 * height + beside(1, 0) + beside(-1, 0) + beside(0, 1) + beside(0, -1)) / 6;
    });
    /** Where the water's edge crosses the lines between two places. */
    const edge: [x: number, z: number][] = [];
    const cross = (i: number, row: number, di: number, dRow: number): void => {
      if (i + di >= COAST_CELLS || row + dRow >= COAST_CELLS) return;
      const here = heights[row * COAST_CELLS + i]!;
      const there = heights[(row + dRow) * COAST_CELLS + i + di]!;
      if (here > 0 === there > 0) return;
      const share = here / (here - there);
      edge.push([place(i + di * share), place(row + dRow * share)]);
    };
    for (let row = 0; row < COAST_CELLS; row += 1)
      for (let i = 0; i < COAST_CELLS; i += 1) {
        cross(i, row, 1, 0);
        cross(i, row, 0, 1);
      }
    const inland = heights.map((height, at) => {
      const [x, z] = [place(at % COAST_CELLS), place(Math.floor(at / COAST_CELLS))];
      let nearest = 4 * half * half;
      for (const [ex, ez] of edge)
        nearest = Math.min(nearest, (ex - x) * (ex - x) + (ez - z) * (ez - z));
      return height > 0 ? Math.sqrt(nearest) : -Math.sqrt(nearest);
    });
    return { inland, half, frame, reach: highestReach(this.look, frame.up[1]) };
  }

  /** Distance of a place from the water's edge, in meters, and below 0 out in the water. */
  private inlandAt(d: Vector, { inland, half, frame }: Coastline): number {
    const R = this.look.radius;
    const on = (a: Vector): number =>
      (((a[0] * d[0] + a[1] * d[1] + a[2] * d[2]) * R) / half / 2 + 0.5) * (COAST_CELLS - 1);
    const [u, v] = [on(frame.east), on(frame.south)];
    const i = clamp(Math.floor(u), 0, COAST_CELLS - 2);
    const row = clamp(Math.floor(v), 0, COAST_CELLS - 2);
    const at = (di: number, dRow: number): number => inland[(row + dRow) * COAST_CELLS + i + di]!;
    return lerp(
      lerp(at(0, 0), at(1, 0), clamp(u - i, 0, 1)),
      lerp(at(0, 1), at(1, 1), clamp(u - i, 0, 1)),
      clamp(v - row, 0, 1),
    );
  }

  /**
   * Height above the sea up to which waves have left the ground: a beach, and behind it the bank that
   * storms cut where the highest of them end. Without storms, nothing cuts one. `keep` is 0 in the
   * town and 1 where the land stays as it is.
   */
  private leftByWaves(d: Vector, coast: Coastline, keep: number): number {
    const R = this.look.radius;
    const { reach } = coast;
    const away = this.inlandAt(d, coast);
    const steeper = smoothstep(0, 0.35, keep);
    const slope = lerp(BEACH_SLOPE, 4, steeper);
    // Low enough that the highest wave just reaches it, once the beach has got its hollow shape.
    const foot = 0.3 + Math.min(BANK_FOOT - 0.3, reach);
    const middle = (foot + BEACH_DROP - BEACH_BEND) / 2;
    const height = middle + Math.sqrt(middle * middle + foot * BEACH_BEND);
    const start = (height - 0.4) / slope;
    // Water that runs off cuts small gullies into the bank, and slides leave it uneven.
    const uneven =
      6 * this.fine.value((d[0] * R) / 52, (d[1] * R) / 52, (d[2] * R) / 52) +
      2.4 * this.fine.value((d[0] * R) / 15, (d[1] * R) / 15, (d[2] * R) / 15 + 9);
    const behind = away - start + uneven * smoothstep(0.5 * start, 1.4 * start, away);
    if (behind <= 0) return 0.4 + Math.max(Math.min(away, start), 0) * slope;
    return height + behind * lerp(slope, lerp(BANK_SLOPE, 4, steeper), smoothstep(0.3, 1.2, reach));
  }

  /**
   * The ground in one direction. `spacing` is the distance between samples, in meters. A
   * `rough` answer has the walls and leaves out what they have shed.
   */
  sample(d: Vector, spacing: number, rough = false): GroundSample {
    const R = this.look.radius;
    let height = this.gradedHeight(d, spacing, rough);
    let { rock, deep, coarse } = this;
    const { fall, raised } = this;
    const { basin, massif } = this;
    let dune = Math.max(this.dune, this.seam * this.look.landforms.plates);
    const pad = this.pad;
    let shore = 0;
    /** How much of the bed in front of a town is sand, from 0 to 1. */
    let sand = 0;
    if (pad) {
      const dx = (d[0] - pad.direction[0]) * R;
      const dy = (d[1] - pad.direction[1]) * R;
      const dz = (d[2] - pad.direction[2]) * R;
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (distance < pad.outer) {
        const keep = smoothstep(pad.inner, pad.outer, distance);
        const natural = height - this.seaLevel;
        if (this.look.sea.kind !== 'none' && Math.abs(natural) < (pad.coast ? CLIFF_LIMIT : 45))
          height = this.softened(d, height, spacing);
        const land = height - this.seaLevel;
        // Streets need gentle ground, though not a table.
        const above = (height - pad.height) * 0.2;
        if (!pad.coast) {
          // Nobody moves the water's edge.
          const beach = smoothstep(this.seaLevel + 11, this.seaLevel, height);
          height = lerp(pad.height + above, height, Math.max(keep, beach));
        } else if (land > 0) {
          // A town by the water stays low, however high the cliff once was, and fills up little.
          const rest = above > 0 ? (6 * above) / (6 + above) : above;
          const filled = height + Math.min(FILL_METERS, 0.5 * land);
          const level = lerp(Math.min(pad.height + rest, filled), height, keep);
          const left = this.seaLevel + this.leftByWaves(d, pad.coast, keep);
          // People dig a cliff by the water down to a beach, but not the highest ones.
          const dug = smoothstep(CLIFF_LIMIT, CLIFF_LIMIT * 0.6, natural);
          height = lerp(level, lower(level, left, 0.9 * smoothstep(1, 4, land)), dug);
        }
        if (pad.coast)
          sand = smoothstep(SAND_ENDS[1] * pad.outer, SAND_ENDS[0] * pad.outer, distance);
        rock *= keep;
        dune *= keep;
        deep = lerp(2, deep, keep);
        // People have picked up the stones where they walk and build.
        coarse *= lerp(0.35, 1, keep);
        shore = 1 - keep;
      }
    }
    // Without air, small impacts have ground the top meters of all level ground to dust. On the Moon
    // they are 4 to 5 m deep in the plains and 10 to 15 m in the highlands (McKay and others 1991).
    deep = lerp(deep, Math.max(deep, REGOLITH), this.look.grain.pits * (1 - rock));
    // A crater is a hole in whatever ground there is, so nothing levels it.
    // Whoever looks for a place to settle asks about craters separately, in `site.ts`.
    let crater = pad || this.wild ? this.craters.heightAt(d, spacing) : 0;
    height += crater;
    if (this.change) height += this.change(d, spacing, height - this.seaLevel);
    const sea = this.look.sea.kind;
    let aboveSea = height - this.seaLevel;
    if (sea !== 'none') aboveSea = shelved(aboveSea);
    if (sand > 0 && aboveSea < 0) {
      // People settle where sand has gathered, and over it waves arrive from far out.
      const out = Math.max(-this.inlandAt(d, pad!.coast!), 0);
      const bed = -SAND_SHARE * power(out, 2 / 3) - 0.05;
      aboveSea = lerp(aboveSea, Math.max(aboveSea, bed), sand);
    }
    const ebb = this.bed?.map.ebb ?? 0;
    if (this.bed && aboveSea < 0) {
      const { map, frame } = this.bed;
      const along = (axis: Vector): number =>
        (d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2]) * frame.distance;
      if (along(frame.up) > 0)
        aboveSea = bedAt(map, along(frame.east), along(frame.south)) ?? aboveSea;
    }
    const patchNoise = this.broad.value(
      (d[0] * R) / 1700,
      (d[1] * R) / 1700,
      (d[2] * R) / 1700 + 17,
    );
    const wide = this.fine.value(d[0] * 3.1, d[1] * 3.1 + 8, d[2] * 3.1);
    const ragged = this.fine.value((d[0] * R) / 640, (d[1] * R) / 640, (d[2] * R) / 640);
    if (sea !== 'none' && aboveSea < 0) {
      // Water is level, and so is ice. Below air, the shader draws its ridges. Others in the triangles
      // would throw shadows without a cause. Without air, the sheet lies under dust like the land.
      let surface = this.seaLevel + Math.max(aboveSea, -ebb);
      const dusty = climateAt(this.look.climate.ice, d[1]) * this.look.grain.pits;
      if (dusty > 0) surface += this.iceRidges(d, spacing) * smoothstep(0, -25, aboveSea) * dusty;
      height = surface;
      crater = 0;
      rock = 0;
      dune = 0;
      coarse = 0;
      deep = 9;
    } else if (sea !== 'none' && shore > 0) {
      // A town's beach gets gentler toward the water, as sand does that every wave carries up and back.
      const drop = (shore * (BEACH_DROP * aboveSea)) / (aboveSea + BEACH_BEND);
      height -= drop;
      aboveSea -= drop;
    }
    return {
      height,
      crater,
      raised,
      rock,
      dune,
      aboveSea: sea === 'none' ? 1e4 : aboveSea + ebb,
      deep,
      coarse,
      fall,
      // The basins have a floor of their own, with an edge that can be seen from space. It ends where
      // the older, paler rock of a massif stands up out of it.
      patch:
        (1 - 0.9 * massif) *
        clamp(
          0.9 * smoothstep(0.16, -0.08, basin + patchNoise * 0.13 + wide * 0.12 + ragged * 0.05) +
            0.12 +
            patchNoise * 0.18,
          0,
          1,
        ),
    };
  }

  /**
   * How likely a loose block is at a place, and how large. They lie closest under a wall, and the
   * largest roll farthest beyond its foot. Out on the plain, a few remain of rock that has broken up.
   */
  blocksAt(d: Vector): Blocks {
    const { coarse, deep, rock, aboveSea, fall } = this.sample(d, 4);
    if (aboveSea < (this.bed?.map.ebb ?? 0)) return { likely: 0, meters: 0, from: 'rock' };
    const thrown = this.craters.blocksAt(d);
    if (thrown.likely > Math.max(coarse, 0.02)) return { ...thrown, from: 'rock' };
    if (coarse > 0.08) {
      // One slide leaves its blocks together, along the way that it took.
      const R = this.look.radius;
      const slide =
        this.fine.value(fall * 7, 0.3, 0.7) +
        0.6 * this.broad.value((d[0] * R) / 90, (d[1] * R) / 90, (d[2] * R) / 90);
      const likely =
        coarse * (1 - 0.8 * rock) * smoothstep(0.35, -0.35, 0.9 - coarse - slide * 0.6);
      return { likely, meters: lerp(0.6, 3.2, coarse), from: 'wall' };
    }
    return { likely: 0.08 * smoothstep(3, -0.5, deep), meters: 0.6, from: 'rock' };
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

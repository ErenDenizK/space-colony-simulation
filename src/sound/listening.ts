/**
 * Turns a moment of a world into what an ear hears there: how loud each lasting voice is, how high,
 * and from which side, and which single sounds begin now.
 *
 * Nothing in here knows a loudspeaker or a browser. It keeps only what an ear and a machine keep:
 * what it has got used to, how fast a fan still turns, and what has already been heard.
 */

import { clamp, lerp, smoothstep } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import { dullBy, swallowed, delayOf, weakerBy, type AirSound } from './air.ts';
import { Attention, noiseOf, type Noise } from './attention.ts';
import { Adapting, audible, together } from './ear.ts';
import type { Ear, Machine, Moment, Passer, Room, Spot } from './moment.ts';
import { Practice } from './practice.ts';
import { LASTING, type Lasting } from './recipes.ts';
import {
  BELL_LEVEL,
  BLOW_LEVEL,
  CHOIRS,
  DOOR_LEVEL,
  INDOORS,
  MASK,
  OPEN_DOOR,
  SHIP_LEVEL,
  SHIP_UNDERFOOT,
  STEP_LEVEL,
  STREET_LEVEL,
  STRING_LEVEL,
  SUIT_LEVEL,
  VOICES,
  paceOf,
  rotorLevel,
  runDown,
  slammed,
  talkLevel,
  underfoot,
  type Choir,
} from './town.ts';
import {
  boomTone,
  breakerLevel,
  creaksPerSecond,
  foamLevel,
  rainSound,
  slapLevel,
} from './water.ts';
import type { HitName } from './samples.ts';
import {
  flapLevel,
  flapsPerSecond,
  grainLevel,
  gustAt,
  ropeSong,
  windIn,
  windLevel,
  windTone,
} from './wind.ts';

export { LASTING, type Lasting };

/** Single sounds that begin and end. */
export type Single = 'wave' | HitName;

export interface VoiceState {
  /** Factor for samples of the usual loudness. 0 is silence. */
  gain: number;
  /** From -1 on the left to 1 on the right. */
  pan: number;
  /** What the filter of this voice is set to, in hertz. */
  hertz: number;
  /** How fast its loop is played, and with it how high. */
  rate: number;
}

export interface Stroke extends VoiceState {
  sound: Single;
  /** Seconds until it begins. */
  inSeconds: number;
  /** Seconds that a wave takes. Others last as long as they do. */
  lasts?: number;
}

export interface Score {
  voices: Record<Lasting, VoiceState>;
  strokes: Stroke[];
}

/** A level at the ear before it is played. */
interface Heard {
  decibels: number;
  /** How loud it seems, where that is less because it is so deep. Usually the same. */
  loud?: number;
  pan?: number;
  hertz?: number;
  rate?: number;
  /** How far away somebody does it. Only then does an ear settle on it. */
  meters?: number;
}

/** Height of the ear at which boots stand firmly on the ground, and at which nothing touches it. */
const TOUCHES = [2.2, 4.5] as const;
/** Width of a usual rope, and of the one that holds a kite, in meters. */
const ROPE_METERS = 0.012;
const KITE_ROPE_METERS = 0.02;
/** Rails and stays that every building has, and what is thinner than a rope sings higher (estimate). */
const STAY = { meters: 0.006, decibels: -3 };
/** Meters of rope for which its level is known. A longer one sings along all of its length. */
const ROPE_LENGTH = 3;
/** Above a town in the air, its envelopes hang about so far away, in meters (estimate). */
const CLOTH_METERS = 18;
/** Hammers and doors are heard up to here, in meters. */
const NEAR = 260;
/** Farther away, no machine adds anything to the hum of a town. */
const FARTHEST = 600;
/** Seconds between two looks around while the ear moves. */
const LOOKS_SECONDS = 0.3;
/** What is held by ropes, or is as thin as one. */
const ROPED: ReadonlySet<Machine['kind']> = new Set([
  'lifting-envelope',
  'wind-turbine',
  'high-kite',
]);
/** Seconds between two sounds of what happens while years pass. */
const PLAYED_PAUSE = 5;
/** What never stops on a shore, below the waves that break near the ear, in decibels (estimate). */
const SURF_BED = 19;
/** What whitecaps lose until a shore, in decibels (estimate). */
const FOAM_OFFSHORE = 14;
/** Strokes of the bell when people are called inside, and the seconds between them. */
const BELL = { strokes: 6, seconds: 1.35 };
/** Seconds for which a landing is heard. */
const LANDING_SECONDS = 9;
/** Height at which one begins to hear it, in meters. */
const SHIP_TOP_METERS = 900;
/**
 * Share of what a storm adds to the wind that no ear gets used to (invented). With less, a storm
 * that came within eight seconds was not louder than the calm before it.
 */
const STORM_STAYS = 1;
/** Seconds in which machines run down, and in which they start. */
const DOWN_SECONDS = 2.4;
const UP_SECONDS = 3.5;

/** A storm is heard from about so far away while it comes, in meters (invented). */
const FRONT_METERS = 2_500;
/** Miles of wind roar together, so they are louder than what blows at one ear (estimate). */
const FRONT_LEVEL = 4;
/** What a roof adds to the rain below its edge, in decibels, and how far it is heard (estimates). */
const ROOF = { level: 10, meters: 7 };
/** Joints of a deck under the feet, in decibels, and the wind in which a hanging one is strained. */
const CREAK_LEVEL = 48;
const HANGS_IN = 3;
/** Waves slap against so many edges of a hull near the ear in each of their periods (estimate). */
const SLAPS = 5;
/** People whose steps are heard one by one, and how far away they may be. */
const STEPS = { most: 3, meters: 30 };
/** People who are not farther apart than this talk to each other, in meters. */
const TOGETHER_METERS = 4;
/** What comes from outside, for an ear in a room. */
const OUTSIDE: readonly Lasting[] = [
  'rush',
  'left',
  'right',
  'front',
  'rope',
  'kite',
  'grains',
  'rain',
  'surf',
  'rotor',
  'street',
  'ship',
];

const SILENT: Heard = { decibels: -Infinity };

const metersTo = (ear: Ear, { x, y, z }: Spot): number =>
  Math.hypot(x - ear.x, y - ear.y, z - ear.z);

/** On which side of the ear something is. What is within reach is heard with both. */
export function sideOf(ear: Ear, { x, z }: Spot): number {
  const [dx, dz] = [x - ear.x, z - ear.z];
  const away = Math.hypot(dx, dz);
  if (away < 1e-6) return 0;
  const right = (-dx * Math.cos(ear.facing) + dz * Math.sin(ear.facing)) / away;
  return 0.85 * right * smoothstep(0, 6, away);
}

/** What one choir gives to an ear, as sums of power. */
interface Sum {
  all: number;
  running: number;
  /** Weighted with the side that it comes from. */
  aside: number;
  byGround: number;
  /** Meters to the nearest of them. */
  near: number;
}
const silence = (): Sum => ({ all: 0, running: 0, aside: 0, byGround: 0, near: Infinity });

type Nearest = { machine: Machine; meters: number } | null;

/** The town as the ear last looked around in it. */
interface Around {
  from: Ear;
  at: number;
  of: readonly Machine[] | null;
  sums: Record<Choir, Sum>;
  sheltered: number;
  roped: Nearest;
  kite: Nearest;
  turbine: Nearest;
  hall: Nearest;
  /** What has a roof near the ear. */
  roof: Nearest;
  /** Whether the ear is in a home. */
  indoors: boolean;
}
const NOWHERE: Around = {
  from: { x: 0, y: 0, z: 0, facing: 0, height: 0, airShare: 0 },
  at: -Infinity,
  of: null,
  sums: { fans: silence(), pumps: silence(), works: silence() },
  sheltered: 0,
  roped: null,
  kite: null,
  turbine: null,
  hall: null,
  roof: null,
  indoors: false,
};

export class Listening {
  private around = NOWHERE;
  private readonly random: RandomStream;
  private readonly adapting = new Adapting();
  private readonly attention = new Attention();
  /** What is played in each band just now. */
  private noise: Noise = [];
  private readonly spins: Record<Choir, number | null> = { fans: null, pumps: null, works: null };
  private readonly practice: Practice;
  private readonly heardWaves = new Map<string, number>();
  private readonly doors = new Map<number, number>();
  private heardEvents: ReadonlySet<number> | null = null;
  private last: number | null = null;
  /** How far the ear is down in the air, from 0 to 1. No ear gets used to a sky without sound. */
  private down = 1;
  private lastEvent = -Infinity;
  /** A ship that is heard coming down. */
  private landing: { since: number; at: Spot } | null = null;
  /** Blows that are left of a series, and when the next one falls. */
  private blows = { left: 0, at: 0 };

  constructor(seed: number | string = 'ear') {
    this.random = new RandomStream('sound', seed);
    this.practice = new Practice(this.random);
  }

  /** Hears a moment. `seconds` is a clock that only runs on, such as that of the loudspeaker. */
  hear(moment: Moment, seconds: number): Score {
    const passed = clamp(seconds - (this.last ?? seconds), 0, 1);
    this.last = seconds;
    this.down = smoothstep(0, 0.6, moment.ear.airShare);
    this.lookAround(moment, seconds);
    this.attention.at(moment.ear, passed);
    const levels = {} as Record<Lasting, Heard>;
    for (const name of LASTING) levels[name] = SILENT;
    this.weather(moment, seconds, levels);
    this.machines(moment, passed, levels);
    this.people(moment, levels);
    if (this.around.indoors) this.behindWalls(levels);
    const { density } = moment.world.air;
    const calm = moment.world.windMetersPerSecond;
    // Nobody quite gets used to a storm, so it is played louder than a calm day of the same world.
    const more = windLevel(density, windIn(calm, moment.storm)) - windLevel(density, calm);
    this.adapting.take(
      together(Object.values(levels).map(({ decibels, loud = decibels }) => loud)) -
        STORM_STAYS * (Number.isFinite(more) ? more : 0),
      passed || 0.1,
    );
    const voices = {} as Record<Lasting, VoiceState>;
    for (const name of LASTING) voices[name] = this.played(levels[name]);
    this.noise = noiseOf(voices, ['talk', 'street']);
    for (const name of ['talk', 'street'] as const) {
      const { meters = 0 } = levels[name];
      const voice = voices[name];
      if (voice.gain > 0) voice.gain = this.attention.voice(name, voice, meters, this.noise);
    }
    this.noise = noiseOf(voices);
    return { voices, strokes: this.strokes(moment, seconds, passed) };
  }

  /**
   * Adds up a whole town, which is the only thing here that takes time. It is done anew when
   * something starts or stops, and a few times in a second while the ear moves.
   */
  private lookAround(moment: Moment, seconds: number): void {
    const { ear, machines } = moment;
    const { from, at, of } = this.around;
    const isSame = of === machines;
    if (isSame && seconds - at < LOOKS_SECONDS) return;
    const moved = Math.hypot(ear.x - from.x, ear.y - from.y, ear.z - from.z);
    if (isSame && moved < 0.3 && Math.abs(ear.facing - from.facing) < 0.05) return;
    this.around = {
      from: ear,
      at: seconds,
      of: machines,
      sums: this.sumsOf(moment),
      sheltered: shelter(moment),
      roped: nearest(ear, machines, ({ radius }) => radius >= 2),
      kite: nearest(ear, machines, ({ kind, runs }) => kind === 'high-kite' && runs > 0.2),
      turbine: nearest(
        ear,
        machines,
        ({ kind, speed = 0 }) => kind === 'wind-turbine' && speed > 0,
      ),
      hall: nearest(ear, machines, ({ kind, runs }) => VOICES[kind].busy && runs > 0.3),
      roof: nearest(ear, machines, ({ kind, radius }) => radius >= 2 && !ROPED.has(kind)),
      indoors: isIndoors(ear, machines),
    };
  }

  /** What reaches the ear of all machines that sound alike, through the air and the ground. */
  private sumsOf(moment: Moment): Record<Choir, Sum> {
    const { world, ear, machines } = moment;
    const { air } = world;
    const touch = this.touch(moment);
    const deck = world.footing !== 'ground';
    const lost = weakerBy(air, 'wall') + this.airWay(moment, 1, 220);
    const eaten = swallowed(air, 220);
    const sums: Record<Choir, Sum> = { fans: silence(), pumps: silence(), works: silence() };
    for (const machine of machines) {
      const own = VOICES[machine.kind];
      if (!own.choir) continue;
      const meters = Math.max(1, metersTo(ear, machine) - machine.radius);
      if (meters > FARTHEST) continue;
      const carried = own.decibels - lost - 20 * Math.log10(meters) - eaten * meters;
      const ground = underfoot(own.underfoot, meters, touch, deck);
      const [power, below] = [10 ** (carried / 10), 10 ** (ground / 10)];
      const sum = sums[own.choir];
      sum.all += power + below;
      sum.running += (power + below) * machine.runs;
      sum.aside += power * sideOf(ear, machine);
      sum.byGround += below;
      sum.near = Math.min(sum.near, meters);
    }
    return sums;
  }

  private played({ decibels, loud, pan = 0, hertz = 1000, rate = 1 }: Heard): VoiceState {
    return {
      gain: this.down * this.adapting.gainOf(decibels, loud),
      pan: clamp(pan, -1, 1),
      hertz: clamp(hertz, 20, 18_000),
      rate,
    };
  }

  /** Walls keep out most of what blows and falls, and the high tones first. */
  private behindWalls(levels: Record<Lasting, Heard>): void {
    for (const name of OUTSIDE) {
      const { decibels, loud = decibels, hertz = 1000, ...rest } = levels[name];
      levels[name] = {
        ...rest,
        decibels: decibels - INDOORS.keepsOut,
        loud: loud - INDOORS.keepsOut,
        hertz: hertz * 0.4,
      };
    }
  }

  /** What the way through the air costs a sound of some tone, in decibels. */
  private airWay({ world: { air }, ear }: Moment, meters: number, hertz: number): number {
    const heard = air.carries * Math.sqrt(ear.airShare);
    if (heard < 1e-4) return Infinity;
    return (
      20 * Math.log10(Math.max(meters, 1)) + swallowed(air, hertz) * meters - 20 * Math.log10(heard)
    );
  }

  private touch({ ear }: Moment): number {
    return smoothstep(TOUCHES[1], TOUCHES[0], ear.height);
  }

  /** Wind, ropes, grains, rain, and the surf from afar. */
  private weather(moment: Moment, seconds: number, levels: Record<Lasting, Heard>): void {
    const { world, ear, storm, swell, breakers } = moment;
    const { air } = world;
    const density = air.density * ear.airShare;
    if (air.carries > 0 && density > 0 && world.windMetersPerSecond > 0) {
      const { sheltered } = this.around;
      // The ground slows the wind, so it blows harder higher up.
      const rises = 1 + 0.13 * Math.log(1 + Math.max(0, ear.height - 1.7) / 1.7);
      const mean = windIn(world.windMetersPerSecond, storm) * Math.min(rises, 1.7);
      const here = 20 * Math.log10(air.carries);
      const at = (place: number, lag = 0): { speed: number; tone: number; level: number } => {
        const speed =
          mean * gustAt(seconds - lag, place, storm, world.gusty) * (1 - 0.5 * sheltered);
        const tone = windTone(air, speed);
        return { speed, tone, level: windLevel(density, speed) + here };
      };
      const both = at(1);
      levels.rush = {
        decibels: both.level - 4,
        loud: both.level - 4 + audible(clamp(both.tone * 0.7, 10, 1000)),
        hertz: both.tone * 1.6,
      };
      // Gusts pass one ear before the other, as far as they are apart.
      for (const [name, place, pan] of [
        ['left', 2, -0.7],
        ['right', 3, 0.7],
      ] as const) {
        const { tone, level } = at(place, place * 0.4);
        levels[name] = {
          decibels: level - 4,
          loud: level - 4 + audible(clamp(tone * 1.4, 10, 1000)),
          pan,
          hertz: tone * 1.4,
        };
      }
      // `windReach` counts gusts of twice the mean wind.
      const usual = ((world.windReach / 2) * mean) / world.windMetersPerSecond;
      levels.grains = {
        decibels:
          grainLevel(
            usual,
            gustAt(seconds, 1, storm, world.gusty),
            density,
            world.snow,
            world.gusty,
          ) +
          20 * Math.log10(smoothstep(20, 3, ear.height) + 1e-6),
        hertz: lerp(9_000, 2_600, world.snow),
        pan: 0.2,
      };
      this.front(moment, levels);
      this.ropes(moment, seconds, mean, levels);
      if (world.rain) {
        const falls =
          world.rain.share * smoothstep(0.2, 0.9, storm) * smoothstep(400, 120, ear.height);
        const { decibels, pitch } = rainSound(air, world.rain.drops, falls);
        levels.rain = { decibels, rate: pitch, hertz: clamp(9_000 * pitch, 300, 12_000) };
        const { roof, indoors } = this.around;
        if (roof)
          levels.roof = {
            decibels: decibels + ROOF.level - 20 * Math.log10(1 + roof.meters / ROOF.meters),
            // A skin booms as it is built. Only how hard it is hit depends on the drops.
            rate: lerp(1, clamp(pitch, 0.5, 1.5), 0.6),
            hertz: indoors ? 900 : Math.min(4_000, dullBy(air, roof.meters)),
            pan: 0.7 * sideOf(ear, roof.machine),
          };
      }
    }
    const surf = breakers.map((breaker) => this.surfLevel(moment, breaker) - SURF_BED);
    // Whoever stands on land has the whitecaps far away, behind the surf.
    const off = this.above(ear) + (world.footing === 'ground' ? FOAM_OFFSHORE : 0);
    const foam = swell ? foamLevel(air, swell.whitecaps) - off : -Infinity;
    const [first] = breakers;
    const bed = together([...surf, foam]);
    levels.surf = {
      decibels: bed,
      // The waves that break near the ear are single sounds, but an ear gets used to them as well.
      loud: together([bed, ...surf.map((level) => level + SURF_BED - 2)]),
      hertz: Math.min(2_000, dullBy(air, first ? metersTo(ear, first) : 60)),
      pan: first ? 0.6 * sideOf(ear, first) : 0,
    };
  }

  /** A storm that is still on its way: a low roar from the side from which the wind blows. */
  private front({ world, ear, storm }: Moment, levels: Record<Lasting, Heard>): void {
    const { air, wind, windMetersPerSecond } = world;
    // Once it is here, nothing of it is far away anymore.
    const comes = smoothstep(0.01, 0.15, storm) * smoothstep(1, 0.6, storm);
    if (comes <= 0) return;
    const meters = FRONT_METERS * Math.max(0, 1 - storm);
    const hertz = Math.min(500, dullBy(air, meters));
    const full = windIn(windMetersPerSecond, 1);
    const decibels =
      windLevel(air.density * ear.airShare, full) +
      20 * Math.log10(air.carries * comes) +
      FRONT_LEVEL -
      10 * Math.log10(1 + meters / 300);
    const upwind = {
      x: ear.x - Math.sin(wind) * meters,
      y: ear.y,
      z: ear.z - Math.cos(wind) * meters,
    };
    const deep = audible(clamp(windTone(air, full) * 0.7, 10, hertz));
    levels.front = { decibels, loud: decibels + deep, hertz, pan: sideOf(ear, upwind) };
  }

  /** The sea below an eye that goes up grows quieter once it is higher than wide water is near. */
  private above({ height }: Ear): number {
    return 10 * Math.log10(1 + (Math.max(height, 0) / 25) ** 2);
  }

  private surfLevel({ world, ear }: Moment, breaker: Spot & { heightMeters: number }): number {
    const { air, gravity, seaDensity } = world;
    if (air.carries <= 0 || ear.airShare <= 0) return -Infinity;
    const meters = metersTo(ear, breaker);
    return (
      breakerLevel(air, {
        heightMeters: breaker.heightMeters,
        gravity,
        liquidDensity: seaDensity ?? 1025,
        meters,
      }) -
      swallowed(air, 400) * meters +
      10 * Math.log10(ear.airShare)
    );
  }

  /** Ropes and poles near the ear, and the rope of a kite that brings down the wind from above. */
  private ropes(
    moment: Moment,
    seconds: number,
    mean: number,
    levels: Record<Lasting, Heard>,
  ): void {
    const { world, ear, storm } = moment;
    const { roped, kite } = this.around;
    if (roped) {
      const isRope = ROPED.has(roped.machine.kind);
      const song = ropeSong(
        world.air,
        mean * gustAt(seconds, 5, storm, world.gusty),
        isRope ? ROPE_METERS : STAY.meters,
      );
      const { hertz } = song;
      const decibels = song.decibels + (isRope ? 0 : STAY.decibels);
      levels.rope = {
        decibels: decibels - this.airWay(moment, roped.meters, hertz),
        loud: decibels - this.airWay(moment, roped.meters, hertz) + audible(hertz),
        hertz,
        pan: sideOf(ear, roped.machine),
      };
    }
    if (!kite || !world.highWind) return;
    const { metersPerSecond, airDensity } = world.highWind;
    // The air up there is colder and thinner. Its stickiness hardly matters for a rope this thick.
    const above: AirSound = { ...world.air, density: airDensity };
    const song = ropeSong(
      above,
      metersPerSecond * lerp(1, gustAt(seconds * 0.6, 7, 0), 0.35),
      KITE_ROPE_METERS,
    );
    const level =
      song.decibels +
      10 * Math.log10((Math.PI * kite.meters) / ROPE_LENGTH) -
      weakerBy(world.air, 'wall') -
      this.airWay(moment, kite.meters, song.hertz);
    levels.kite = {
      decibels: level,
      loud: level + audible(song.hertz),
      hertz: song.hertz,
      pan: sideOf(ear, kite.machine),
    };
  }

  /** Fans, pumps, and works, each as one choir, and the blades of turbines. */
  private machines(moment: Moment, passed: number, levels: Record<Lasting, Heard>): void {
    const { world, ear } = moment;
    const { air } = world;
    const { sums, turbine } = this.around;
    for (const choir of CHOIRS) {
      const { all, running, aside, byGround, near } = sums[choir];
      if (all <= 0) continue;
      // Half of the power is half of the machines, and what stops runs down.
      const target = Math.pow(clamp(running / all, 0, 1), 0.2);
      const before = this.spins[choir] ?? target;
      const slow = target < before ? DOWN_SECONDS : UP_SECONDS;
      let spin = before + (target - before) * (1 - Math.exp(-passed / slow));
      if (target === 0 && spin < 0.12) spin = 0;
      this.spins[choir] = spin;
      levels[choir] = {
        decibels: 10 * Math.log10(all) + runDown(spin),
        pan: aside / all,
        // The ground lets only low tones through, and a wall not many high ones.
        hertz: lerp(Math.min(1_600, dullBy(air, near)), 1_300, byGround / all),
        rate: Math.max(spin, 0.1),
      };
    }
    if (turbine && air.carries > 0 && ear.airShare > 0) {
      const { speed = 0, offset = 0 } = turbine.machine;
      const turns = offset + speed * moment.walked;
      const pass = Math.pow(0.5 + 0.5 * Math.cos(2 * Math.PI * 3 * turns), 3);
      levels.rotor = {
        decibels:
          rotorLevel(air.density * ear.airShare, speed, turbine.meters) -
          swallowed(air, 500) * turbine.meters +
          20 * Math.log10(0.16 + 0.84 * pass),
        hertz: 420 + 260 * pass,
        pan: sideOf(ear, turbine.machine),
      };
    }
  }

  /** Voices behind a wall, one's own suit, and a ship in flight. */
  private people(moment: Moment, levels: Record<Lasting, Heard>): void {
    const { world, ear, playing } = moment;
    const { air } = world;
    const room = playing ? null : nearestRoom(ear, moment.rooms);
    if (room && room.meters < 40)
      levels.talk = this.fromRoom(moment, room, talkLevel(room.room.people), 250, 800);
    if (!playing && world.suit !== 'pressure') levels.street = this.street(moment);
    // Whoever hears nothing outside hears what keeps them alive.
    const suit = this.around.indoors ? 0 : (1 - air.carries) * smoothstep(60, 4, ear.height);
    if (suit > 0) levels.suit = { decibels: SUIT_LEVEL + 20 * Math.log10(suit), hertz: 4_000 };
    const { landing } = this;
    if (!landing) return;
    // Days pass within seconds while years play. So a ship comes down in the time of a breath or
    // two, and its engines stop on the ground.
    const past = (this.last! - landing.since) / LANDING_SECONDS;
    if (past >= 1) {
      this.landing = null;
      return;
    }
    const at = { ...landing.at, y: landing.at.y + SHIP_TOP_METERS * (1 - past) ** 2 };
    const meters = Math.max(20, metersTo(ear, at));
    const near = smoothstep(60, 5, at.y - landing.at.y);
    levels.ship = {
      decibels:
        together([
          SHIP_LEVEL + 40 - weakerBy(air, 'power') - this.airWay(moment, meters, 90),
          underfoot(SHIP_UNDERFOOT + 30, meters / 4, this.touch(moment) * near, false),
        ]) +
        20 * Math.log10(Math.max(1e-3, smoothstep(0, 0.25, past))),
      hertz: clamp(dullBy(air, meters, 12), 60, 2_400),
      pan: 0.7 * sideOf(ear, at),
    };
  }

  /** What somebody does at home, through the wall, through an open door, or in the same room. */
  private fromRoom(
    moment: Moment,
    { room, meters }: { room: Room; meters: number },
    decibels: number,
    hertz: number,
    highest: number,
  ): Heard {
    const { world, ear, doors } = moment;
    const pan = sideOf(ear, room);
    if (this.around.indoors)
      return {
        // There is air to breathe in every home, whatever is outside.
        decibels: decibels + INDOORS.keepsIn - 20 * Math.log10(Math.max(1, meters)),
        pan,
        hertz: 5_000,
        meters,
      };
    const open = Math.max(0, ...doors.flatMap((door) => (door.key === room.key ? door.open : [])));
    const way = this.airWay(moment, meters, hertz);
    return {
      decibels: decibels + OPEN_DOOR * open - weakerBy(world.air, 'wall') - way,
      pan,
      hertz: Math.min(lerp(highest, 4_500, open), dullBy(world.air, meters)),
      meters,
    };
  }

  /** People outside who have company, and no helmet around their heads. */
  private street(moment: Moment): Heard {
    const { world, ear, outside } = moment;
    let [power, aside, near] = [0, 0, Infinity];
    for (const one of outside) {
      const meters = Math.max(1, metersTo(ear, one));
      if (meters > 60) continue;
      const isAlone = outside.every(
        (other) => other === one || Math.hypot(other.x - one.x, other.z - one.z) > TOGETHER_METERS,
      );
      if (isAlone) continue;
      const own = 10 ** (-this.airWay(moment, meters, 500) / 10);
      power += own;
      aside += own * sideOf(ear, one);
      near = Math.min(near, meters);
    }
    if (power <= 0) return SILENT;
    return {
      decibels: STREET_LEVEL - (world.suit === 'mask' ? MASK.decibels : 0) + 10 * Math.log10(power),
      pan: aside / power,
      hertz: Math.min(world.suit === 'mask' ? MASK.hertz : 5_000, dullBy(world.air, near)),
      meters: near,
    };
  }

  /** Everything that begins within the next moment. */
  private strokes(moment: Moment, seconds: number, passed: number): Stroke[] {
    const found: Stroke[] = [];
    const add = (sound: Single, heard: Heard, inSeconds = 0, lasts?: number): void => {
      const state = this.played(heard);
      if (state.gain > 0 && sound !== 'wave' && heard.meters !== undefined)
        state.gain = this.attention.hit(sound, state, heard.meters, this.noise);
      if (state.gain > 2e-4)
        found.push({ sound, inSeconds, ...(lasts === undefined ? {} : { lasts }), ...state });
    };
    this.waves(moment, add);
    this.happenings(moment, seconds, add);
    if (moment.playing) return found;
    this.town(moment, passed, add);
    this.steps(moment, seconds, passed, add);
    this.work(moment, seconds, add);
    this.strings(moment, seconds, add);
    return found;
  }

  private waves(moment: Moment, add: Add): void {
    const { world, ear, breakers } = moment;
    for (const breaker of breakers) {
      const { x, z, wave, inSeconds, heightMeters, period } = breaker;
      const key = `${x.toFixed(0)} ${z.toFixed(0)}`;
      if (inSeconds > 0.4 || this.heardWaves.get(key) === wave) continue;
      if (this.heardWaves.size > 40) this.heardWaves.clear();
      this.heardWaves.set(key, wave);
      const meters = metersTo(ear, breaker);
      add(
        'wave',
        {
          decibels: this.surfLevel(moment, breaker),
          pan: sideOf(ear, breaker),
          hertz: Math.min(8_000, dullBy(world.air, meters)),
          rate: boomTone(heightMeters) / 260,
        },
        Math.max(0, inSeconds) + delayOf(world.air, meters),
        period,
      );
    }
  }

  private happenings(moment: Moment, seconds: number, add: Add): void {
    const { world, ear, happened, playing, bell } = moment;
    const { air } = world;
    const known = this.heardEvents;
    // Whoever goes back in time hears it again when it happens again.
    this.heardEvents = new Set(happened.map(({ id }) => id));
    // What happened before anybody listened is over.
    if (!known) return;
    for (const { id, kind, force, at } of happened) {
      if (known.has(id)) continue;
      if (playing && seconds - this.lastEvent < PLAYED_PAUSE) continue;
      const touch = this.touch(moment);
      if (kind === 'quake' && world.footing === 'ground') {
        // Shaking ground is felt in the boots, and pushes the air like a slow loudspeaker.
        const shaken = 62 + 22 * force;
        const level = together([
          shaken + 20 * Math.log10(touch + 1e-6),
          shaken - 6 - weakerBy(air, 'wall') - (air.carries > 0 ? this.above(ear) : Infinity),
        ]);
        add('quake', { decibels: level, hertz: 180, rate: lerp(1.15, 0.85, force) });
      } else if (kind === 'impact') {
        const meters = at ? Math.max(3, metersTo(ear, at)) : 200;
        const pan = at ? sideOf(ear, at) : 0;
        add('thump', { decibels: underfoot(88, meters, touch, false), hertz: 160, rate: 0.8 });
        add(
          'thump',
          {
            decibels: 104 - weakerBy(air, 'power') - this.airWay(moment, meters, 200),
            hertz: dullBy(air, meters),
            pan,
          },
          delayOf(air, meters),
        );
      } else if (kind === 'landing') {
        const { x, y, z } = ear;
        this.landing = { since: seconds, at: at ?? { x: x + 200, y, z: z + 200 } };
      } else if (kind === 'alarm' && bell) {
        const meters = metersTo(ear, bell);
        const decibels = BELL_LEVEL - weakerBy(air, 'wall') - this.airWay(moment, meters, 700);
        const strokes = playing ? 2 : BELL.strokes;
        for (let i = 0; i < strokes; i += 1)
          add(
            'bell',
            {
              decibels: decibels - this.random.between(0, 2.5),
              pan: sideOf(ear, bell),
              hertz: dullBy(air, meters),
              meters,
            },
            delayOf(air, meters) + i * BELL.seconds + this.random.between(0, 0.05),
          );
      } else continue;
      this.lastEvent = seconds;
    }
  }

  /** Water at the hull, joints, ropes, doors, and what drips from a roof after the rain. */
  private town(moment: Moment, passed: number, add: Add): void {
    const { world, ear, swell, doors, storm } = moment;
    const { air, footing } = world;
    const random = this.random;
    if (swell && footing === 'sea' && ear.height < 12) {
      const near = -this.above(ear);
      if (random.chance((passed * SLAPS) / Math.max(swell.period, 1)))
        add('slap', {
          decibels: slapLevel(air, swell.heightMeters) + near + random.between(-9, 3),
          pan: random.between(-0.8, 0.8),
          hertz: random.between(700, 2_400),
          rate: random.between(0.75, 1.25) * clamp(1.3 - 0.12 * swell.heightMeters, 0.7, 1.3),
        });
    }
    if (footing !== 'ground' && ear.height < 6) {
      const strain =
        footing === 'sea'
          ? (swell?.heightMeters ?? 0) / 3
          : windIn(world.windMetersPerSecond, storm) / HANGS_IN;
      if (random.chance(passed * creaksPerSecond(strain)))
        add('creak', {
          // The deck brings it to the feet, and the air to the ears.
          decibels: CREAK_LEVEL + 8 * Math.min(strain, 1.5) + random.between(-8, 3),
          pan: random.between(-0.6, 0.6),
          hertz: random.between(900, 2_600),
          rate: random.between(0.6, 1.25),
        });
    }
    if (footing === 'air') {
      const wind = windIn(world.windMetersPerSecond, storm) * gustAt(this.last!, 4, storm);
      if (random.chance(passed * flapsPerSecond(wind)))
        add('flap', {
          decibels:
            flapLevel(air.density * ear.airShare, wind) -
            this.airWay(moment, CLOTH_METERS, 400) +
            random.between(-6, 2),
          pan: random.between(-0.7, 0.7),
          hertz: Math.min(3_000, dullBy(air, CLOTH_METERS)),
          rate: random.between(0.8, 1.2),
        });
    }
    const seen = new Set<number>();
    for (const { key, open, ...spot } of doors) {
      seen.add(key);
      const before = this.doors.get(key) ?? 0;
      this.doors.set(key, open);
      const meters = metersTo(ear, spot);
      const isMoving = (before < 0.04 && open >= 0.04) || (before > 0.12 && open <= 0.12);
      if (!isMoving || meters > NEAR) continue;
      const opens = open > before;
      // The wind tears at a leaf that swings, and throws it into its frame.
      const wind =
        windIn(world.windMetersPerSecond, storm) * gustAt(this.last!, 1, storm, world.gusty);
      const level = DOOR_LEVEL + (opens ? 0 : slammed(air.density * ear.airShare, wind));
      add(opens ? 'door' : 'shut', this.near(moment, spot, level, 26, 500, 1));
    }
    for (const key of this.doors.keys()) if (!seen.has(key)) this.doors.delete(key);
  }

  /** Boots of those who walk nearby, each in a rhythm of their own. */
  private steps({ outside, ...moment }: Moment, seconds: number, passed: number, add: Add): void {
    const { world, ear } = moment;
    if (world.footing === 'air' || world.air.carries <= 0 || this.around.indoors) return;
    const pace = paceOf(world.gravity);
    const near = outside
      .filter(({ walks }) => walks)
      .map((one: Passer) => ({ one, meters: metersTo(ear, one) }))
      .filter(({ meters }) => meters < STEPS.meters)
      .sort((a, b) => a.meters - b.meters)
      .slice(0, STEPS.most);
    for (const { one, meters } of near) {
      const own = pace * (0.94 + 0.12 * ((one.key * 0.618) % 1));
      const at = seconds * own + ((one.key * 0.37) % 1);
      if (Math.floor(at) === Math.floor(at - passed * own)) continue;
      const heard = this.near({ ...moment, outside }, one, STEP_LEVEL, 0, 1_500, 1);
      add('step', {
        ...heard,
        decibels: heard.decibels + this.random.between(-3, 1),
        // Snow creaks higher and softer than stones.
        rate: lerp(1, 1.3, world.snow) * this.random.between(0.92, 1.08),
        hertz: Math.min(7_000, dullBy(world.air, meters)),
      });
    }
  }

  /** Something short and hard at a place, through the air and through the ground. */
  private near(
    moment: Moment,
    spot: Spot,
    decibels: number,
    ground: number,
    hertz: number,
    rate: number,
  ): Heard {
    const { world, ear } = moment;
    const meters = metersTo(ear, spot);
    const byAir = decibels - weakerBy(world.air, 'wall') - this.airWay(moment, meters, hertz);
    const byGround = underfoot(ground, meters, this.touch(moment), world.footing !== 'ground');
    return {
      decibels: together([byAir, byGround]),
      pan: sideOf(ear, spot),
      hertz: byGround > byAir ? 260 : Math.min(3_600, dullBy(world.air, meters)),
      rate,
      meters,
    };
  }

  /** By day, somebody hammers in one of the halls, stops to look, and goes on. */
  private work(moment: Moment, seconds: number, add: Add): void {
    const { atWork } = moment;
    const { random, blows } = this;
    if (!atWork || seconds < blows.at) return;
    const { hall } = this.around;
    if (!hall || hall.meters > NEAR) return;
    if (blows.left <= 0) {
      if (random.chance(0.3)) {
        add(
          'grind',
          this.near(moment, hall.machine, BLOW_LEVEL - 6, 22, 900, random.between(0.8, 1.2)),
        );
        blows.at = seconds + random.between(5, 14);
        return;
      }
      blows.left = random.integer(2, 7);
    }
    add(
      'blow',
      this.near(
        moment,
        hall.machine,
        BLOW_LEVEL + random.between(-5, 2),
        30,
        700,
        random.between(0.94, 1.06),
      ),
    );
    blows.left -= 1;
    blows.at = seconds + (blows.left > 0 ? random.between(0.42, 0.6) : random.between(4, 17));
  }

  /** In the evening, somebody practices. The same homes do it every evening. */
  private strings(moment: Moment, seconds: number, add: Add): void {
    const { ear, hour, rooms } = moment;
    // Without a day, people practice when their shift is over, a few minutes at a time.
    const isEvening = hour === null ? (seconds % 260) / 260 < 0.55 : hour > 0.76 && hour < 0.93;
    const room = isEvening
      ? nearestRoom(
          ear,
          rooms.filter(({ key }) => playsStrings(key)),
        )
      : null;
    if (!room || room.meters > 45) return this.practice.stop();
    const heard = this.fromRoom(moment, room, STRING_LEVEL, 400, 1_800);
    for (const { semitones, softer, inSeconds } of this.practice.next(seconds))
      add(
        'string',
        { ...heard, decibels: heard.decibels - softer, rate: 2 ** (semitones / 12) },
        inSeconds,
      );
  }
}

type Add = (sound: Single, heard: Heard, inSeconds?: number, lasts?: number) => void;

/** One home in three has somebody who plays (invented). */
export const playsStrings = (key: number): boolean => ((key * 2_654_435_761) >>> 0) % 3 === 0;

function nearest(
  ear: Ear,
  machines: readonly Machine[],
  wanted: (machine: Machine) => boolean,
): Nearest {
  let best: Nearest = null;
  for (const machine of machines) {
    if (!wanted(machine)) continue;
    const meters = Math.max(1, metersTo(ear, machine) - machine.radius);
    if (!best || meters < best.meters) best = { machine, meters };
  }
  return best;
}

function nearestRoom(ear: Ear, rooms: readonly Room[]): { room: Room; meters: number } | null {
  let best: { room: Room; meters: number } | null = null;
  for (const room of rooms) {
    const meters = Math.max(1, metersTo(ear, room));
    if (room.people > 0 && (!best || meters < best.meters)) best = { room, meters };
  }
  return best;
}

/** Whether the ear is in a home, and not beside or above it. */
function isIndoors(ear: Ear, machines: readonly Machine[]): boolean {
  return machines.some(
    ({ kind, x, y, z, radius }) =>
      kind === 'house' &&
      Math.hypot(ear.x - x, ear.z - z) < radius * 0.6 &&
      ear.y - y > -0.5 &&
      ear.y - y < 3,
  );
}

/** How far a building keeps the wind from the ear, from 0 to 1. */
export function shelter({ world, ear, machines }: Moment): number {
  if (ear.height > 4 || world.footing === 'air') return 0;
  const [x, z] = [Math.sin(world.wind), Math.cos(world.wind)];
  let best = 0;
  for (const machine of machines) {
    if (machine.radius < 2) continue;
    // From the ear against the wind to the building, and beside that way.
    const [dx, dz] = [ear.x - machine.x, ear.z - machine.z];
    const behind = dx * x + dz * z;
    const beside = Math.abs(dx * z - dz * x);
    if (behind < 0) continue;
    best = Math.max(
      best,
      smoothstep(machine.radius * 5, machine.radius * 1.2, behind) *
        smoothstep(machine.radius * 1.3, machine.radius * 0.6, beside),
    );
  }
  return best;
}

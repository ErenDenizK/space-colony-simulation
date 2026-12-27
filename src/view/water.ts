/** The sea under the weather of one town, as numbers that the shaders read. */

import { clamp, lerp, smoothstep } from '../core/math.ts';
import { SEA_WATER } from '../core/planet/waves.ts';
import { THIN_ICE, crackShare, workShare, type SeaIce } from './sea-ice.ts';
import {
  BEYOND_DEPTH,
  BEYOND_REACH,
  coastAt,
  freeShare,
  highestClimb,
  surfLift,
  surfOf,
  trainAt,
  type Lay,
  type Surf,
} from './shore.ts';
import {
  CHOP_LAYERS,
  FAR_LAYERS,
  SWELL_WAVES,
  chopPlaces,
  deviationOf,
  icePush,
  openDepth,
  phaseAt,
  seaScale,
  seaState,
  surfPeriod,
  swellAt,
  windIn,
  type Ride,
  type SeaCauses,
  type SeaScale,
  type SeaState,
} from './sea.ts';

/** Seconds after which torn foam has gone through all of its shapes (invented). */
const FOAM_SECONDS = 48;
/** Waves turn toward the shore from so many times the depth in which they break. See `shoreAt`. */
const SURF_BEGINS = 4.5;
/** Speed at which gusts push flakes of foam over the beach, in meters per second (invented). */
const FLAKE_SPEED = 0.8;
/**
 * The way of the flakes begins again after so many meters. The shader cuts their pattern out
 * of a block of noise that is 7, 0.8, and 0.23 m wide, and this is a whole number of times each of
 * them. See `cutAround`.
 */
export const FLAKE_WAY_METERS = 1288;

/** How far the wind has pushed the foam on the beach along x and z, in meters. */
export function foamDrift(heading: number, seconds: number): [x: number, z: number] {
  const way = FLAKE_SPEED * seconds;
  const along = (share: number): number =>
    (((way * share) % FLAKE_WAY_METERS) + FLAKE_WAY_METERS) % FLAKE_WAY_METERS;
  return [along(Math.sin(heading)), along(Math.cos(heading))];
}

/** Seconds in which the cracks of a frozen sea open and close once (invented). */
const BREATH_SECONDS = 24;

/**
 * How well a liquid foams, next to sea water. Bubbles last where the skin of the liquid is strong,
 * and that of methane is weak (the shape of the curve is invented).
 */
function foamOf({ surfaceTensionNewtonsPerMeter }: SeaCauses['liquid']): number {
  return smoothstep(0, SEA_WATER.surfaceTensionNewtonsPerMeter, surfaceTensionNewtonsPerMeter);
}

/** Depth below which no wave of any storm feels the ground, in meters. */
export function surfDepth(causes: SeaCauses, lay: Lay): number {
  const water = new Water(causes, lay, 1, 0, { ratio: 1, least: 1 });
  // A storm can grow a little stronger than the usual one. See `windIn`.
  water.setStorm(causes.stormDepth * 1.25);
  return SURF_BEGINS * water.uniforms.uTrain[3]!;
}

export class Water {
  readonly uniforms = {
    uWave: new Float32Array(SWELL_WAVES * 4),
    uSeaScale: new Float32Array(4),
    uChopPlace: new Float32Array((CHOP_LAYERS + FAR_LAYERS) * 4),
    uChopSlope: new Float32Array(CHOP_LAYERS),
    uRipple: new Float32Array(4),
    uCaps: new Float32Array(4),
    uTrain: new Float32Array(4),
    uRun: new Float32Array(4),
    uPlane: new Float32Array(4),
    uBeyond: new Float32Array(4),
    uSpray: new Float32Array(4),
    uSurfStep: new Float32Array(2),
    uIce: new Float32Array(4),
    uSheet: new Float32Array(2),
    uShell: new Float32Array(4),
    uSeaWind: new Float32Array(2),
    uFoamDrift: new Float32Array(2),
    uSwallow: new Float32Array(3),
  };
  private readonly causes: SeaCauses;
  private readonly scale: SeaScale;
  /** Share of the sea that is free of ice. */
  private open = 1;
  private lay: Lay;
  /** Distance from the planet's center to the still sea. */
  private readonly seaRadius: number;
  private readonly period: number;
  /** Height times length of the waves on a calm day. */
  private usual = 0;
  /** How high the last storm has climbed the beach, in meters. */
  private stormLine = 0;
  private state!: SeaState;
  private surf!: Surf;
  private seconds = 0;
  private storm = 0;
  /** How high the wind piles up ice at the shore, in meters, and how much of it (both invented). */
  private readonly heaps: readonly [number, number];

  /**
   * `ice` is the share of the sea at the settlement that is frozen. Ice does not heave. `sheet` says
   * what that ice is like.
   */
  constructor(
    causes: SeaCauses,
    lay: Lay,
    seaRadius: number,
    ice: number,
    meshStep: { ratio: number; least: number },
    surfStep: { ratio: number; least: number } = meshStep,
    sheet: SeaIce = THIN_ICE,
  ) {
    this.causes = causes;
    this.lay = lay;
    this.seaRadius = seaRadius;
    this.scale = seaScale(causes);
    this.period = surfPeriod(this.scale);
    this.uniforms.uSeaScale.set([1, meshStep.ratio, meshStep.least, 0]);
    this.uniforms.uSeaWind.set([Math.sin(causes.heading), Math.cos(causes.heading)]);
    this.uniforms.uSwallow.set(causes.swallow);
    this.uniforms.uSurfStep.set([surfStep.ratio, surfStep.least]);
    this.uniforms.uBeyond.set([...lay.beyond, BEYOND_DEPTH, 0]);
    // Wind piles up the ice that it pushes against the shore. Without wind, the sheet itself grows
    // and lifts its rim, most of all without air, where noon and night are far apart. Where a stone
    // weighs less, it lies higher. All of these numbers are invented.
    const { airless } = sheet;
    const push = icePush(causes);
    const heaps =
      (lerp(0.35, 0.8, airless) + 1.1 * push) * clamp(Math.sqrt(9.8 / causes.gravity), 0.7, 1.6);
    this.uniforms.uSheet.set([push, airless]);
    this.uniforms.uShell.set([crackShare(sheet), workShare(sheet), ...sheet.place]);
    this.heaps = [heaps, 0.05 + 0.3 * push];
    this.freeze(ice);
  }

  /** Sets the share of the sea in the picture that is frozen. Ice does not heave. */
  freeze(ice: number): void {
    const { uBeyond, uIce } = this.uniforms;
    this.open = 1 - ice;
    const calm = this.stateIn(0);
    this.usual = calm.heightMeters * calm.lengthMeters;
    this.stormLine = highestClimb(this.surfIn(this.stateIn(this.causes.stormDepth)));
    uBeyond[3] = BEYOND_REACH * this.open;
    uIce.set([smoothstep(0.75, 0.95, ice), ...this.heaps]);
    this.setStorm(this.storm);
  }

  private stateIn(storm: number): SeaState {
    const state = seaState(this.causes, this.scale, storm);
    const swell = state.swell.map((wave) => ({ ...wave, amplitude: wave.amplitude * this.open }));
    return { ...state, swell, heightMeters: state.heightMeters * this.open };
  }

  private surfIn({ heightMeters, lengthMeters }: SeaState): Surf {
    const waves = { gravity: this.causes.gravity, period: this.period };
    return surfOf(waves, heightMeters, lengthMeters, this.usual, this.lay);
  }

  /** Lets the wind of a storm raise the sea. Lengths of waves stay, so nothing jumps. */
  setStorm(depth: number): void {
    this.storm = depth;
    this.state = this.stateIn(depth);
    this.surf = this.surfIn(this.state);
    const { heightMeters, chop, ripples, whitecaps, streaks } = this.state;
    const { uSeaScale, uChopSlope, uRipple, uCaps, uRun, uPlane, uSpray } = this.uniforms;
    uSeaScale[0] = openDepth(heightMeters);
    uSeaScale[3] = this.state.swell.reduce(
      (sum, { x, z, amplitude }) => sum + (amplitude * amplitude * (x * x + z * z)) / 2,
      0,
    );
    uChopSlope.set(chop);
    uRipple.set([ripples, this.causes.mirror, streaks * whitecaps * 4, this.stormLine]);
    uCaps[0] = deviationOf(whitecaps);
    uCaps[1] = whitecaps;
    uCaps[2] = foamOf(this.causes.liquid);
    uRun.set(this.surf.run);
    uPlane.set(this.surf.plane);
    // Drops leave the crests where the wind is strong enough to tear foam from them.
    const { gravity } = this.causes;
    const thrown = 0.12 + 1.1 * smoothstep(0.004, 0.04, whitecaps);
    uSpray.set([thrown, windIn(this.causes, depth), gravity, this.seaRadius]);
    this.setTime(this.seconds);
  }

  /** The waves of the moment, for whatever rides on them. */
  get moment(): { state: SeaState; seconds: number } {
    return { state: this.state, seconds: this.seconds };
  }

  /** Lets a town at sea say what it holds back. */
  shelteredBy(lay: Lay): void {
    this.lay = lay;
  }

  setTime(seconds: number): void {
    this.seconds = seconds;
    const { uWave, uChopPlace, uCaps, uTrain, uFoamDrift } = this.uniforms;
    this.state.swell.forEach((wave, i) =>
      uWave.set([wave.x, wave.z, wave.amplitude, phaseAt(wave, seconds)], i * 4),
    );
    uChopPlace.set(chopPlaces(this.causes, this.scale, seconds));
    uCaps[3] = (seconds / FOAM_SECONDS) % 1;
    uFoamDrift.set(foamDrift(this.causes.heading, seconds));
    this.uniforms.uIce[3] = (seconds / BREATH_SECONDS) % 1;
    this.surf.train[0] = trainAt(this.period, seconds);
    uTrain.set(this.surf.train);
  }

  /**
   * Height and slope of the water at a place, at the moment that is shown: the waves of the open
   * sea, and near the shore those that arrive.
   */
  ride(x: number, z: number): Ride {
    const coast = coastAt(this.lay, x, z);
    const depth = coast ? Math.max(-coast.sea, 0) : Infinity;
    const free = freeShare(this.surf, openDepth(this.state.heightMeters), depth, coast);
    const ride = swellAt(this.state, x, z, this.seconds, free);
    if (!coast) return ride;
    const lift = (dx: number, dz: number): number => {
      const there = coastAt(this.lay, x + dx, z + dz) ?? coast;
      return surfLift(this.surf, there, x + dx, z + dz);
    };
    const step = 0.5;
    ride.height += lift(0, 0);
    ride.slopeX += (lift(step, 0) - lift(-step, 0)) / (2 * step);
    ride.slopeZ += (lift(0, step) - lift(0, -step)) / (2 * step);
    return ride;
  }
}

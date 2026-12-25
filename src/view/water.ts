/** The sea under the weather of one town, as numbers that the shaders read. */

import { coastAt, freeShare, surfLift, surfOf, trainAt, type Lay, type Surf } from './shore.ts';
import {
  CHOP_LAYERS,
  FAR_LAYERS,
  SWELL_WAVES,
  chopPlaces,
  deviationOf,
  openDepth,
  phaseAt,
  seaScale,
  seaState,
  surfPeriod,
  swellAt,
  type Ride,
  type SeaCauses,
  type SeaScale,
  type SeaState,
} from './sea.ts';

/** Seconds after which torn foam has gone through all of its shapes (invented). */
const FOAM_SECONDS = 48;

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
    uSeaWind: new Float32Array(2),
    uSwallow: new Float32Array(3),
  };
  private readonly causes: SeaCauses;
  private readonly scale: SeaScale;
  private readonly open: number;
  private readonly lay: Lay;
  private readonly period: number;
  /** Height times length of the waves on a calm day. */
  private readonly usual: number;
  private state: SeaState;
  private surf: Surf;
  private seconds = 0;

  /** `ice` is the share of the sea at the settlement that is frozen. Ice does not heave. */
  constructor(
    causes: SeaCauses,
    lay: Lay,
    ice: number,
    meshStep: { ratio: number; least: number },
  ) {
    this.causes = causes;
    this.lay = lay;
    this.scale = seaScale(causes);
    this.open = 1 - ice;
    this.period = surfPeriod(this.scale);
    this.state = this.stateIn(0);
    this.usual = this.state.heightMeters * this.state.lengthMeters;
    this.surf = this.surfNow();
    this.uniforms.uSeaScale.set([1, meshStep.ratio, meshStep.least, 0]);
    this.uniforms.uSeaWind.set([Math.sin(causes.heading), Math.cos(causes.heading)]);
    this.uniforms.uSwallow.set(causes.swallow);
    this.setStorm(0);
  }

  private stateIn(storm: number): SeaState {
    const state = seaState(this.causes, this.scale, storm);
    const swell = state.swell.map((wave) => ({ ...wave, amplitude: wave.amplitude * this.open }));
    return { ...state, swell, heightMeters: state.heightMeters * this.open };
  }

  private surfNow(): Surf {
    const { gravity } = this.causes;
    const { heightMeters, lengthMeters } = this.state;
    const waves = { gravity, period: this.period };
    return surfOf(waves, heightMeters, lengthMeters, this.usual, this.lay);
  }

  /** Lets the wind of a storm raise the sea. Lengths of waves stay, so nothing jumps. */
  setStorm(depth: number): void {
    this.state = this.stateIn(depth);
    this.surf = this.surfNow();
    const { heightMeters, chop, ripples, whitecaps, streaks } = this.state;
    const { uSeaScale, uChopSlope, uRipple, uCaps, uRun, uPlane } = this.uniforms;
    uSeaScale[0] = openDepth(heightMeters);
    uSeaScale[3] = this.state.swell.reduce(
      (sum, { x, z, amplitude }) => sum + (amplitude * amplitude * (x * x + z * z)) / 2,
      0,
    );
    uChopSlope.set(chop);
    uRipple.set([ripples, this.causes.mirror, streaks * whitecaps * 4, 0]);
    uCaps[0] = deviationOf(whitecaps);
    uCaps[1] = whitecaps;
    uRun.set(this.surf.run);
    uPlane.set(this.surf.plane);
    this.setTime(this.seconds);
  }

  setTime(seconds: number): void {
    this.seconds = seconds;
    const { uWave, uChopPlace, uCaps, uTrain } = this.uniforms;
    this.state.swell.forEach((wave, i) =>
      uWave.set([wave.x, wave.z, wave.amplitude, phaseAt(wave, seconds)], i * 4),
    );
    uChopPlace.set(chopPlaces(this.causes, this.scale, seconds));
    uCaps[3] = (seconds / FOAM_SECONDS) % 1;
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

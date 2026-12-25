/** The sea under the weather of one town, as numbers that the shaders read. */

import { TAU, clamp } from '../core/math.ts';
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

/** How steeply the ground rises where waves break, for the distance between their lines (invented). */
const SHELF_SLOPE = 0.06;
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
    uSurf: new Float32Array(4),
    uSeaWind: new Float32Array(2),
    uSwallow: new Float32Array(3),
  };
  private readonly causes: SeaCauses;
  private readonly scale: SeaScale;
  private readonly open: number;
  private state: SeaState;
  private seconds = 0;

  /** `ice` is the share of the sea at the settlement that is frozen. Ice does not heave. */
  constructor(causes: SeaCauses, ice: number, meshStep: { ratio: number; least: number }) {
    this.causes = causes;
    this.scale = seaScale(causes);
    this.open = 1 - ice;
    this.state = this.stateIn(0);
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

  /** Lets the wind of a storm raise the sea. Lengths of waves stay, so nothing jumps. */
  setStorm(depth: number): void {
    this.state = this.stateIn(depth);
    const { heightMeters, chop, ripples, whitecaps, streaks } = this.state;
    const { uSeaScale, uChopSlope, uRipple, uCaps, uSurf } = this.uniforms;
    uSeaScale[0] = openDepth(heightMeters);
    uSeaScale[3] = this.state.swell.reduce(
      (sum, { x, z, amplitude }) => sum + (amplitude * amplitude * (x * x + z * z)) / 2,
      0,
    );
    uChopSlope.set(chop);
    uRipple.set([ripples, this.causes.mirror, streaks * whitecaps * 4, 0]);
    uCaps[0] = deviationOf(whitecaps);
    uCaps[1] = whitecaps;
    const turn = TAU / surfPeriod(this.scale);
    uSurf[1] = clamp(0.03 + 0.14 * heightMeters, 0.03, 0.42);
    uSurf[2] = (2 * turn) / (SHELF_SLOPE * Math.sqrt(this.causes.gravity));
    uSurf[3] = clamp(1.1 * heightMeters, 0.2, 2.4);
    this.setTime(this.seconds);
  }

  setTime(seconds: number): void {
    this.seconds = seconds;
    const { uWave, uChopPlace, uCaps, uSurf } = this.uniforms;
    this.state.swell.forEach((wave, i) =>
      uWave.set([wave.x, wave.z, wave.amplitude, phaseAt(wave, seconds)], i * 4),
    );
    uChopPlace.set(chopPlaces(this.causes, this.scale, seconds));
    uCaps[3] = (seconds / FOAM_SECONDS) % 1;
    uSurf[0] = ((seconds / surfPeriod(this.scale)) % 1) * TAU;
  }

  /** Height and slope of the water at a place, at the moment that is shown. */
  ride(x: number, z: number, depthMeters?: number): Ride {
    return swellAt(this.state, x, z, this.seconds, depthMeters);
  }
}

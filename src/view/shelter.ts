/** What the rafts of a town leave of the waves around it. */

import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three';
import type { RaftLife } from './afloat.ts';
import { rowsBefore, through } from './riding.ts';
import type { SeaState } from './sea.ts';
import type { Lay } from './shore.ts';

/** The share of the long waves of a sea that comes through one row of rafts, all of them together. */
export function letThrough({ swell }: Pick<SeaState, 'swell'>): number {
  let [all, left] = [0, 0];
  for (const { x, z, amplitude } of swell) {
    const energy = amplitude * amplitude;
    all += energy;
    left += energy * through(Math.hypot(x, z)) ** 2;
  }
  return all > 0 ? Math.sqrt(left / all) : 1;
}

/**
 * The map of the water around a town at sea. It is the same map in which other worlds keep how
 * much of the waves a coast lets through, so the water needs to know nothing about rafts.
 */
export class Shelter {
  readonly lay: Lay;
  readonly texture: DataTexture;
  /** Rows of rafts that broke the waves before each place. */
  private readonly rows: Float32Array;
  private share = -1;

  constructor(open: Lay) {
    this.lay = { ...open, values: open.values.slice() };
    this.rows = new Float32Array(open.size * open.size);
    const data = Uint16Array.from(open.values, (value) => DataUtils.toHalfFloat(value));
    this.texture = new DataTexture(data, open.size, open.size, RGBAFormat, HalfFloatType);
    this.texture.minFilter = LinearFilter;
    this.texture.magFilter = LinearFilter;
    this.texture.unpackAlignment = 1;
    this.texture.needsUpdate = true;
  }

  /** `wind` is the direction toward which the wind blows. */
  setRafts(rafts: readonly RaftLife[], wind: number): void {
    const { size, half } = this.lay;
    const place = (i: number): number => ((i + 0.5) / size - 0.5) * 2 * half;
    for (let at = 0; at < this.rows.length; at += 1)
      this.rows[at] = rowsBefore(rafts, place(at % size), place(Math.floor(at / size)), wind);
    this.share = -1;
  }

  /** Fits the map to the waves of the moment. Short ones stay out, and long ones come in. */
  setSea(state: Pick<SeaState, 'swell'>): void {
    const share = letThrough(state);
    if (Math.abs(share - this.share) < 0.004) return;
    this.share = share;
    const data = this.texture.image.data as Uint16Array;
    for (let at = 0; at < this.rows.length; at += 1) {
      const left = share ** this.rows[at]!;
      this.lay.values[at * 4 + 3] = left;
      data[at * 4 + 3] = DataUtils.toHalfFloat(left);
    }
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}

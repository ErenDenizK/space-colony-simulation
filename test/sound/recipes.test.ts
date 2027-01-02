import { describe, expect, it } from 'vitest';
import { BANDS, COLORS } from '../../src/sound/recipes.ts';
import { USUAL, VERSIONS, hitOf, loopOf, type HitName } from '../../src/sound/samples.ts';

/** Places of a third of an octave at which the power of noise is looked up. Tones need all. */
const PLACES = 7;
/** What is this weak in a band can hide nothing and is found by nobody. */
const LEAST = -30;

/** Power of some samples in a third of an octave, in decibels against the usual loudness. */
function thirdIn(values: Float32Array, middle: number, rate: number, places = PLACES): number {
  let sum = 0;
  for (let place = 0; place < places; place += 1) {
    const turn = (2 * Math.PI * middle * 2 ** ((place / (places - 1) - 0.5) / 3)) / rate;
    let [cos, sin] = [0, 0];
    values.forEach((value, i) => {
      const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / values.length);
      cos += value * window * Math.cos(turn * i);
      sin += value * window * Math.sin(turn * i);
    });
    sum += (2 * (cos * cos + sin * sin)) / values.length ** 2 / 0.375;
  }
  const lines = (middle * 0.2316 * values.length) / rate;
  return 10 * Math.log10(((sum / places) * lines) / USUAL ** 2 + 1e-9);
}

describe('the colors that the ear compares', () => {
  it('are those of the noises that hide the most', () => {
    for (const name of ['wind', 'pink'] as const) {
      const { rate, channels } = loopOf(name);
      const pieces = Array.from({ length: 24 }, (_, k) =>
        channels[0]!.subarray(k * 16_384, (k + 1) * 16_384),
      );
      BANDS.forEach((band, i) => {
        const powers = pieces.map((piece) => 10 ** (thirdIn(piece, band, rate) / 10));
        const mean = 10 * Math.log10(powers.reduce((sum, one) => sum + one, 0) / powers.length);
        expect(Math.abs(mean - COLORS[name][i]!), `${name} at ${band} Hz`).toBeLessThan(3);
      });
    }
  });

  it('are those of what people do, in the bands that matter', () => {
    for (const name of ['door', 'shut', 'string', 'blow', 'bell'] satisfies HitName[]) {
      const { rate, channels } = hitOf(name, Math.min(0, VERSIONS[name]));
      const [values] = channels;
      const long = rate / 10;
      let [sum, most, end] = [0, 0, 0];
      values!.forEach((value, i) => {
        sum += value ** 2 - (i >= long ? values![i - long]! ** 2 : 0);
        if (sum > most) [most, end] = [sum, i];
      });
      const from = Math.max(0, Math.round(end - long / 2 - 4_096));
      const piece = values!.slice(from, from + 8_192);
      const best = BANDS.map((band) =>
        Math.max(
          ...[-1, 0, 1].map((step) =>
            thirdIn(piece, band * 2 ** (step / 3), rate, 7 + Math.ceil(band / 20)),
          ),
        ),
      );
      COLORS[name].forEach((color, i) => {
        if (color > LEAST && BANDS[i]! < 4_000)
          expect(Math.abs(best[i]! - color), `${name} at ${BANDS[i]} Hz`).toBeLessThan(5);
      });
    }
  });
});

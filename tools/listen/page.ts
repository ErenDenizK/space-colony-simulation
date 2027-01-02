/** Plays scores into numbers, inside of a browser but without a loudspeaker. */

import type { Score } from '../../src/sound/listening.ts';
import { make } from '../../src/sound/maker.ts';
import { Player } from '../../src/sound/player.ts';

/** Samples that a browser works out at once. Steps can only begin between two such blocks. */
const BLOCK = 128;

interface Taken {
  /** Two channels, one after the other in each frame, 16 bits each, as text. */
  data: string;
  /** Loudest value before it was cut to 16 bits. */
  peak: number;
  /** Seconds that the browser needed, without the time to make the samples. */
  took: number;
}

async function take(steps: Score[], step: number, seconds: number, rate: number): Promise<Taken> {
  const context = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
  const states = new Map<string, number>();
  const random = (what: string): number => {
    const state = ((states.get(what) ?? 7 + what.length) * 48_271) % 2_147_483_647;
    states.set(what, state);
    return state / 2_147_483_647;
  };
  let making = 0;
  const player = new Player(
    context,
    context.destination,
    (name, version) => {
      const began = performance.now();
      const made = make(name, version);
      making += performance.now() - began;
      return made;
    },
    random,
  );
  steps.forEach((score, i) => {
    const at = (Math.round((i * step * rate) / BLOCK) * BLOCK) / rate;
    if (i === 0) player.play(score);
    else if (at < seconds)
      void context.suspend(at).then(() => {
        player.play(score);
        return context.resume();
      });
  });
  const began = performance.now();
  const buffer = await context.startRendering();
  const took = (performance.now() - began - making) / 1000;
  const [left, right] = [buffer.getChannelData(0), buffer.getChannelData(1)];
  const bytes = new DataView(new ArrayBuffer(left.length * 4));
  let peak = 0;
  for (let i = 0; i < left.length; i += 1)
    [left[i]!, right[i]!].forEach((value, side) => {
      peak = Math.max(peak, Math.abs(value));
      const cut = Math.max(-1, Math.min(1, value));
      bytes.setInt16(i * 4 + side * 2, Math.round(cut * 32_767), true);
    });
  const whole = new Uint8Array(bytes.buffer);
  let text = '';
  for (let i = 0; i < whole.length; i += 32_768)
    text += String.fromCharCode(...whole.subarray(i, i + 32_768));
  return { data: btoa(text), peak, took };
}

Object.assign(globalThis, { take });

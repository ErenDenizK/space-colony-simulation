/**
 * Plays a score with Web Audio: one loop, one filter, and one place from left to right for each
 * voice that lasts, and a few short-lived parts for each single sound.
 *
 * It decides nothing. Loops are made when they are first needed, and a voice that has been silent
 * for a while is taken out, so that a quiet world costs nothing.
 */

import {
  LASTING,
  type Lasting,
  type Score,
  type Single,
  type Stroke,
  type VoiceState,
} from './listening.ts';
import { USUAL, VERSIONS, type HitName, type LoopName, type Sample } from './samples.ts';

/** Gets the numbers of a sound. They may take a while, if somebody else works them out. */
export type Maker = (name: LoopName | HitName, version: number) => Sample | Promise<Sample>;

/** Decibels that the guard adds by itself: 0.6 of what it takes from the loudest sound (Web Audio). */
const MAKES_UP = 4.9;

interface Recipe {
  loop: LoopName;
  filter: 'lowpass' | 'bandpass';
  /** How narrow the filter is. */
  q: number;
  /** Filters in a row, each like the first. */
  times: number;
  /** Makes up for what a narrow filter takes from noise. */
  lift: number;
  /** Seconds in which it follows a change. */
  follows: number;
}

const lasting = (
  loop: LoopName,
  filter: Recipe['filter'],
  { q = 0.5, times = 1, lift = 1, follows = 0.15 } = {},
): Recipe => ({ loop, filter, q, times, lift, follows });

const RECIPES: Record<Lasting, Recipe> = {
  rush: lasting('wind', 'lowpass', { times: 2, follows: 0.25 }),
  left: lasting('pink', 'bandpass', { q: 0.75, lift: 1.8, follows: 0.25 }),
  right: lasting('pink', 'bandpass', { q: 0.75, lift: 1.8, follows: 0.25 }),
  rope: lasting('pink', 'bandpass', { q: 14, times: 2, lift: 10, follows: 0.3 }),
  kite: lasting('pink', 'bandpass', { q: 26, times: 2, lift: 14, follows: 0.5 }),
  grains: lasting('grains', 'lowpass', { follows: 0.12 }),
  rain: lasting('rain', 'lowpass', { follows: 0.6 }),
  surf: lasting('pink', 'lowpass', { q: 0.4, follows: 0.6 }),
  fans: lasting('fans', 'lowpass', { follows: 0.12 }),
  pumps: lasting('pumps', 'lowpass', { follows: 0.12 }),
  works: lasting('works', 'lowpass', { follows: 0.12 }),
  rotor: lasting('pink', 'bandpass', { q: 0.9, lift: 1.9, follows: 0.07 }),
  talk: lasting('talk', 'lowpass', { times: 2, follows: 0.4 }),
  ship: lasting('ship', 'lowpass', { follows: 0.4 }),
  suit: lasting('suit', 'lowpass', { follows: 0.8 }),
};

/** Change of a filter or a pitch that is worth telling the browser, as a share. */
const WORTH = 0.01;
/** Seconds of silence after which a voice is taken out. */
const IDLE_SECONDS = 4;
/** Single sounds that may ring at once. A wave counts as one. */
const MOST_STROKES = 24;

/** Makes up for the tones that each part of a wave leaves out. */
const WAVE_LIFT = 2;

interface Playing {
  source: AudioBufferSourceNode;
  filters: BiquadFilterNode[];
  gain: GainNode;
  pan: StereoPannerNode;
  told: VoiceState;
  silentSince: number | null;
}

export class Player {
  /** Everything runs into this node. */
  readonly out: GainNode;
  private readonly context: BaseAudioContext;
  private readonly make: Maker;
  private readonly random: () => number;
  private readonly voices = new Map<Lasting, Playing>();
  private readonly buffers = new Map<string, AudioBuffer | 'coming'>();
  private readonly lastVersion = new Map<Single, number>();
  private strokes = 0;

  constructor(
    context: BaseAudioContext,
    target: AudioNode,
    make: Maker,
    random: () => number = Math.random,
  ) {
    this.context = context;
    this.make = make;
    this.random = random;
    // A guard for moments in which much comes together. Usually it does nothing.
    const guard = context.createDynamicsCompressor();
    guard.threshold.value = -9;
    guard.knee.value = 6;
    guard.ratio.value = 12;
    guard.attack.value = 0.004;
    guard.release.value = 0.25;
    // Browsers make up for what such a guard could take away. That would only make all louder.
    const back = context.createGain();
    back.gain.value = 10 ** (-MAKES_UP / 20);
    this.out = context.createGain();
    this.out.connect(guard).connect(back).connect(target);
  }

  play({ voices, strokes }: Score): void {
    for (const name of LASTING) this.set(name, voices[name]);
    for (const stroke of strokes) this.strike(stroke);
  }

  /** Voices that play just now, for tools. */
  get busy(): readonly Lasting[] {
    return [...this.voices.keys()];
  }

  /** The buffer of a sound, or null while it is being made. */
  private bufferOf(name: LoopName | HitName, version = 0): AudioBuffer | null {
    const key = `${name} ${version}`;
    const known = this.buffers.get(key);
    if (known) return known === 'coming' ? null : known;
    const keep = ({ rate, channels }: Sample): AudioBuffer => {
      const buffer = this.context.createBuffer(channels.length, channels[0]!.length, rate);
      channels.forEach((channel, i) => buffer.copyToChannel(channel, i));
      this.buffers.set(key, buffer);
      return buffer;
    };
    const made = this.make(name, version);
    if (!(made instanceof Promise)) return keep(made);
    this.buffers.set(key, 'coming');
    // Without it, the voice stays silent, and nothing else breaks.
    made.then(keep, () => undefined);
    return null;
  }

  private set(name: Lasting, state: VoiceState): void {
    const { context } = this;
    const now = context.currentTime;
    const recipe = RECIPES[name];
    let voice = this.voices.get(name);
    if (!voice) {
      if (state.gain <= 0) return;
      const buffer = this.bufferOf(recipe.loop);
      if (!buffer) return;
      voice = this.begin(recipe, buffer, state);
      this.voices.set(name, voice);
    }
    const { source, filters, gain, pan, told } = voice;
    const { follows, lift } = recipe;
    const loud = (state.gain * lift) / USUAL;
    if (Math.abs(loud - told.gain) > WORTH * Math.max(loud, told.gain)) {
      gain.gain.setTargetAtTime(loud, now, follows);
      told.gain = loud;
    }
    if (state.gain > 0) {
      if (Math.abs(state.hertz - told.hertz) > WORTH * told.hertz) {
        for (const filter of filters)
          filter.frequency.setTargetAtTime(state.hertz, now, Math.max(follows, 0.1));
        told.hertz = state.hertz;
      }
      if (Math.abs(state.rate - told.rate) > WORTH * 0.3 * told.rate) {
        source.playbackRate.setTargetAtTime(state.rate, now, 0.15);
        told.rate = state.rate;
      }
      if (Math.abs(state.pan - told.pan) > 0.02) {
        pan.pan.setTargetAtTime(state.pan, now, 0.25);
        told.pan = state.pan;
      }
      voice.silentSince = null;
      return;
    }
    voice.silentSince ??= now;
    if (now - voice.silentSince < IDLE_SECONDS + 8 * follows) return;
    source.stop();
    source.disconnect();
    pan.disconnect();
    this.voices.delete(name);
  }

  private begin(recipe: Recipe, buffer: AudioBuffer, state: VoiceState): Playing {
    const { context } = this;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = state.rate;
    const filters = Array.from({ length: recipe.times }, () => {
      const filter = context.createBiquadFilter();
      filter.type = recipe.filter;
      filter.frequency.value = state.hertz;
      filter.Q.value = recipe.filter === 'lowpass' ? 0 : recipe.q;
      return filter;
    });
    const gain = context.createGain();
    gain.gain.value = 0;
    const pan = context.createStereoPanner();
    pan.pan.value = state.pan;
    let last: AudioNode = source;
    for (const filter of filters) last = last.connect(filter);
    last.connect(gain).connect(pan).connect(this.out);
    source.start(0, this.random() * buffer.duration);
    return { source, filters, gain, pan, told: { ...state, gain: 0 }, silentSince: null };
  }

  private strike(stroke: Stroke): void {
    if (this.strokes >= MOST_STROKES) return;
    if (stroke.sound === 'wave') return this.breaks(stroke);
    const { sound, inSeconds, gain, pan, hertz, rate } = stroke;
    const versions = VERSIONS[sound];
    let version = Math.floor(this.random() * versions);
    if (versions > 1 && version === this.lastVersion.get(sound)) version = (version + 1) % versions;
    this.lastVersion.set(sound, version);
    const buffer = this.bufferOf(sound, version);
    if (!buffer) return;
    const { context } = this;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0;
    filter.frequency.value = hertz;
    const level = context.createGain();
    level.gain.value = gain / USUAL;
    const place = context.createStereoPanner();
    place.pan.value = pan;
    source.connect(filter).connect(level).connect(place).connect(this.out);
    this.count(source, place);
    source.start(context.currentTime + inSeconds);
  }

  private count(source: AudioBufferSourceNode, last: AudioNode): void {
    this.strokes += 1;
    source.onended = () => {
      this.strokes -= 1;
      last.disconnect();
    };
  }

  /** One wave: its crest falls over, water rolls up the shore, and foam fizzes until it is gone. */
  private breaks({ inSeconds, gain, pan, hertz, rate, lasts = 8 }: Stroke): void {
    const buffer = this.bufferOf('pink');
    if (!buffer) return;
    const { context, random } = this;
    const at = context.currentTime + inSeconds;
    const long = Math.min(lasts, 14);
    const place = context.createStereoPanner();
    place.pan.setValueAtTime(pan, at);
    // It does not break everywhere at once, but runs along the shore.
    place.pan.linearRampToValueAtTime(
      Math.max(-1, Math.min(1, pan + (random() - 0.5) * 0.9)),
      at + long * 0.6,
    );
    place.connect(this.out);
    const end = at + long * 1.7;
    const parts = [
      {
        type: 'lowpass',
        hertz: 260 * rate,
        q: 0,
        share: 1,
        from: 0,
        up: 0.025,
        to: 0.09,
        down: 0.06,
      },
      {
        type: 'bandpass',
        hertz: 760,
        q: 0.35,
        share: 1.1,
        from: 0,
        up: 0.035,
        to: 0.11,
        down: 0.1,
      },
      {
        type: 'highpass',
        hertz: 2_100,
        q: 0,
        share: 0.45,
        from: 0.07,
        up: 0.08,
        to: 0.27,
        down: 0.15,
      },
    ] as const;
    for (const part of parts) {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.playbackRate.value = 0.92 + 0.16 * random();
      const filter = context.createBiquadFilter();
      filter.type = part.type;
      filter.frequency.value = part.hertz;
      filter.Q.value = part.q;
      const dull = context.createBiquadFilter();
      dull.type = 'lowpass';
      dull.Q.value = 0;
      dull.frequency.value = hertz;
      const level = context.createGain();
      const start = at + part.from * long;
      level.gain.setValueAtTime(0, start);
      level.gain.setTargetAtTime((gain * part.share * WAVE_LIFT) / USUAL, start, part.up * long);
      level.gain.setTargetAtTime(0, at + part.to * long * (0.9 + 0.2 * random()), part.down * long);
      source.connect(filter).connect(dull).connect(level).connect(place);
      if (part === parts[0]) this.count(source, place);
      source.start(start, random() * buffer.duration);
      source.stop(end);
    }
  }

  /** Lets go of everything. */
  stop(): void {
    for (const { source, pan } of this.voices.values()) {
      source.stop();
      pan.disconnect();
    }
    this.voices.clear();
    this.out.disconnect();
  }
}

/**
 * Where a designed object touches the ground, and which of its walls stop the wind.
 *
 * `tools/objects/` measures both from the finished meshes, with the code in `contact.ts` and
 * `foot.ts` that the page uses for whatever it builds itself. So the ground around a thing takes its
 * shape once. Measured from whichever mesh happened to be there, a wall moved by up to some meters
 * when a finer one arrived.
 */

import { DataUtils } from 'three';
import type { ObjectModel } from './model.ts';

/** Texels along each side of an image. */
export const CONTACT_SIZE = 128;
const AREA = CONTACT_SIZE * CONTACT_SIZE;
/** Distances and widths that an image holds for each texel. See `Outline`. */
const CHANNELS = 5;
/** Channels of one layer on the graphics card. The last of the five begins a second one. */
const IN_LAYER = 4;
export const CONTACT_LAYERS = 2;
/** What is farther away than this makes no difference, in meters. */
export const CONTACT_FAR = 9;
/** Steps in one meter of a file. A texel is at least 25 times as wide as one of them. */
const STEPS = 256;

/** A box around the walls of a thing, in its own space, in meters. */
export interface Foot {
  /** From its left to its right end, and from its back to its front. */
  across: readonly [number, number];
  along: readonly [number, number];
  /** Radius of its corners, as a share of half its shorter side: 0 is a box, and 1 a round tower. */
  round: number;
  /** How high it holds against the wind. Less than it stands, where wind passes through or below. */
  height: number;
}

/** Place of a point to the right of a thing and ahead of it, in its own space, in meters. */
export type Place = readonly [right: number, ahead: number];

/** What touches the ground below one model, in its own space, as the graphics card reads it. */
export interface Contact {
  /** Middle of the image, and half its width and depth, in meters. */
  middle: Place;
  half: Place;
  /** Two layers of half floats with the five channels of `Outline`, in meters. */
  image: Uint16Array;
}

/** What the page knows about an object before it asks for anything. */
export interface OutlineEntry {
  foot: Foot | null;
  /** Where walls of earth run out. See `wallEndsOf`. */
  ends: readonly Place[];
  /** The image of what touches the ground, or null for what does not. */
  contact: (Pick<Contact, 'middle' | 'half'> & { file: string }) | null;
}

/** An outline that was measured ahead. */
export interface KnownOutline extends Omit<OutlineEntry, 'contact'> {
  /** Undefined as long as its file has not arrived. */
  contact: Contact | null | undefined;
  /** Asks for the file. Does nothing if it is there or on its way. */
  request: () => void;
}

/** By the levels of a model. People and cabins are copies of a model that share them. */
const known = new WeakMap<ObjectModel['levels'], KnownOutline>();

export function setOutline({ levels }: ObjectModel, outline: KnownOutline): void {
  known.set(levels, outline);
}

/** What was measured ahead for a model, or undefined for one that the page builds itself. */
export const outlineOf = ({ levels }: Pick<ObjectModel, 'levels'>): KnownOutline | undefined =>
  known.get(levels);

/** Where the first value of a channel stands in an image. */
const startOf = (channel: number): number =>
  Math.floor(channel / IN_LAYER) * AREA * IN_LAYER + (channel % IN_LAYER);

/** Puts one image after the other, as far as each value can matter. */
export function layersOf(channels: readonly ArrayLike<number>[]): Uint16Array {
  const image = new Uint16Array(CONTACT_LAYERS * AREA * IN_LAYER);
  channels.forEach((values, channel) => {
    const start = startOf(channel);
    for (let i = 0; i < AREA; i += 1)
      image[start + i * IN_LAYER] = DataUtils.toHalfFloat(
        Math.max(-CONTACT_FAR, Math.min(CONTACT_FAR, values[i]!)),
      );
  });
  return image;
}

/** What the texels to the left and above say about the next one, if the surface goes on evenly. */
function expected(steps: Int16Array, i: number): number {
  const isFirst = i % CONTACT_SIZE === 0;
  const left = isFirst ? 0 : steps[i - 1]!;
  if (i < CONTACT_SIZE) return left;
  return left + steps[i - CONTACT_SIZE]! - (isFirst ? 0 : steps[i - CONTACT_SIZE - 1]!);
}

/**
 * Writes the channels of an outline as differences from what their neighbors let one expect. Most
 * are close to 0, so they pack well.
 */
export function encodeChannels(channels: readonly Float32Array[]): Uint8Array {
  const bytes = new Uint8Array(2 * channels.length * AREA);
  channels.forEach((values, channel) => {
    const steps = Int16Array.from(values, (value) =>
      Math.round(Math.max(-CONTACT_FAR, Math.min(CONTACT_FAR, value)) * STEPS),
    );
    for (let i = 0; i < AREA; i += 1) {
      const off = steps[i]! - expected(steps, i);
      // Small ones of either sign get small numbers. All low bytes come before all high ones.
      const written = off < 0 ? -2 * off - 1 : 2 * off;
      bytes[channel * AREA + i] = written & 255;
      bytes[(channels.length + channel) * AREA + i] = written >> 8;
    }
  });
  return bytes;
}

/** Half floats for all steps that a file can hold, from the lowest to the highest. */
let halves: Uint16Array | null = null;

function halvesOfSteps(): Uint16Array {
  const most = CONTACT_FAR * STEPS;
  halves ??= Uint16Array.from({ length: 2 * most + 1 }, (_, i) =>
    DataUtils.toHalfFloat((i - most) / STEPS),
  );
  return halves;
}

/**
 * The image that `encodeChannels` has written, ready for the graphics card. A town asks for a
 * hundred of them within a moment, so each channel is a piece of work of its own.
 */
export function* decodingLayers(bytes: Uint8Array): Generator<void, Uint16Array> {
  if (bytes.length !== 2 * CHANNELS * AREA) throw new Error('An outline has the wrong length.');
  const image = new Uint16Array(CONTACT_LAYERS * AREA * IN_LAYER);
  const table = halvesOfSteps();
  const zero = CONTACT_FAR * STEPS;
  const steps = new Int16Array(AREA);
  for (let channel = 0; channel < CHANNELS; channel += 1) {
    if (channel > 0) yield;
    const start = startOf(channel);
    const low = channel * AREA;
    const high = (CHANNELS + channel) * AREA;
    for (let i = 0; i < AREA; i += 1) {
      const written = bytes[low + i]! + 256 * bytes[high + i]!;
      const step = expected(steps, i) + (written % 2 === 1 ? -(written + 1) / 2 : written / 2);
      steps[i] = step;
      image[start + i * IN_LAYER] = table[step + zero]!;
    }
  }
  return image;
}

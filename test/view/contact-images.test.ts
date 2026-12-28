/** Images of what touches the ground, on their way to the graphics card. */

import { DataUtils, type DataArrayTexture } from 'three';
import { describe, expect, it } from 'vitest';
import { ContactImages } from '../../src/view/contact-images.ts';
import {
  CONTACT_LAYERS,
  CONTACT_SIZE,
  decodingLayers,
  encodeChannels,
  layersOf,
  type Contact,
} from '../../src/view/objects/outline.ts';
import { atOnce } from '../../src/view/work.ts';

const LENGTH = CONTACT_LAYERS * CONTACT_SIZE * CONTACT_SIZE * 4;
/** A contact whose image holds one number everywhere. */
const filled = (value: number): Contact => ({
  ...{ middle: [0, 0], half: [1, 1] },
  image: new Uint16Array(LENGTH).fill(value),
});

/** Stands in for a graphics card, and counts the layers that it gets. */
function card() {
  const sent: number[] = [];
  const initTexture = (texture: unknown): void => {
    const { layerUpdates } = texture as DataArrayTexture;
    sent.push(layerUpdates.size);
    layerUpdates.clear();
  };
  return { sent, renderer: { initTexture } };
}

describe('the images of a town', () => {
  it('are sent once, and only those that are new', () => {
    const images = new ContactImages();
    const { sent, renderer } = card();
    const [a, b, c] = [filled(1), filled(2), filled(3)];
    expect(images.numbers([a!, b!, a!], 8)).toEqual([0, 2, 0]);
    const { texture } = images;
    expect(images.send(renderer, true)).toBe(true);
    expect(images.numbers([a!, c!, b!], 8)).toEqual([0, 4, 2]);
    expect(images.send(renderer, true)).toBe(true);
    expect(images.send(renderer, true)).toBe(true);
    expect(images.texture).toBe(texture);
    expect(sent).toEqual([4, 2]);
    expect(texture.image.data![(4 * LENGTH) / CONTACT_LAYERS]).toBe(3);
  });

  it('take the place of one that nobody needs any more', () => {
    const images = new ContactImages();
    const { renderer } = card();
    const [a, b, c] = [filled(1), filled(2), filled(3)];
    images.numbers([a!, b!], 2);
    images.send(renderer, true);
    const { texture } = images;
    expect(images.numbers([b!, c!], 2)).toEqual([2, 0]);
    expect(images.texture).toBe(texture);
    // Without room, all of them move into a larger one.
    expect(new Set(images.numbers([a!, b!, c!], 2)).size).toBe(3);
    expect(images.texture).not.toBe(texture);
  });

  it('come a few at a time while pictures follow each other', () => {
    const images = new ContactImages();
    const { sent, renderer } = card();
    images.numbers(
      Array.from({ length: 20 }, (_, i) => filled(i)),
      20,
    );
    let pictures = 1;
    while (!images.send(renderer, false)) pictures += 1;
    expect(pictures).toBe(3);
    expect(sent.reduce((sum, layers) => sum + layers, 0)).toBe(40);
  });

  it('come out of a file as they went in, to a centimeter', () => {
    const area = CONTACT_SIZE * CONTACT_SIZE;
    const channels = Array.from({ length: 5 }, (_, channel) =>
      Float32Array.from({ length: area }, (__, i) => {
        const [u, v] = [i % CONTACT_SIZE, Math.floor(i / CONTACT_SIZE)];
        return Math.hypot(u - 64 - channel, v - 50) / 7 - 1;
      }),
    );
    const [before, after] = [layersOf(channels), atOnce(decodingLayers(encodeChannels(channels)))];
    // Steps of half floats are finer the smaller the number, so both are compared in meters.
    const { fromHalfFloat } = DataUtils;
    for (let i = 0; i < before.length; i += 97)
      expect(Math.abs(fromHalfFloat(before[i]!) - fromHalfFloat(after[i]!))).toBeLessThan(0.01);
  });
});

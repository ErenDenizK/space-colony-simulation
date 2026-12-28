/** Reads what touches the ground from the image that the graphics card gets. */

import { DataUtils } from 'three';
import { CONTACT_SIZE, type Contact } from '../../src/view/objects/outline.ts';

const CHANNELS = ['away', 'wide', 'awayLow', 'wideLow', 'awayInside'] as const;

/** Meters for each texel. See `Outline` in `contact.ts`. */
export function channel({ image }: Contact, name: (typeof CHANNELS)[number]): Float32Array {
  const area = CONTACT_SIZE * CONTACT_SIZE;
  const number = CHANNELS.indexOf(name);
  const start = Math.floor(number / 4) * area * 4 + (number % 4);
  return Float32Array.from({ length: area }, (_, i) =>
    DataUtils.fromHalfFloat(image[start + i * 4]!),
  );
}

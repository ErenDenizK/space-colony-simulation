/**
 * Measures where finished objects touch the ground, and keeps that beside their meshes.
 *
 * This is a step of its own after the meshes, so a change to it makes no object anew. Its files are
 * called like those of the object, with a hash of the code that measures.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { channelsOf, levelForFeet, measureOutline } from '../../src/view/contact.ts';
import { footOf, wallEndsOf } from '../../src/view/foot.ts';
import { decodeCorners } from '../../src/view/objects/corners.ts';
import type { ObjectEntry } from '../../src/view/objects/manifest.ts';
import { meshOf, type ObjectModel } from '../../src/view/objects/model.ts';
import { encodeChannels, type OutlineEntry } from '../../src/view/objects/outline.ts';

/** The code that decides what is measured, and how it is written down. */
const MEASURING = [
  'src/view/contact.ts',
  'src/view/foot.ts',
  'src/view/objects/outline.ts',
  'tools/objects/outline.ts',
];

/** Changes with the code that measures. */
export function outlineKey(root: string): string {
  const hash = createHash('sha256');
  for (const file of MEASURING) hash.update(readFileSync(path.join(root, file)));
  return hash.digest('hex').slice(0, 8);
}

/**
 * The outline of an object whose files lie in `folder`. `name` begins the names of its files, and
 * `key` comes from `outlineKey`.
 */
export function outlineIn(
  folder: string,
  name: string,
  key: string,
  { low, high, levels, door }: ObjectEntry,
): OutlineEntry {
  const known = path.join(folder, `outline-${key}.json`);
  if (existsSync(known)) return JSON.parse(readFileSync(known, 'utf8')) as OutlineEntry;
  const { file, start, length, error } = levelForFeet(levels)!;
  const packed = readFileSync(path.join(folder, file)).subarray(start, start + length);
  const mesh = meshOf(decodeCorners(new Uint8Array(gunzipSync(packed))));
  // As much of a model as the measures ask for, in the same size as `designedModel` gives it.
  const model = {
    width: 2 * Math.max(-low[0], high[0]),
    depth: 2 * Math.max(-low[2], high[2]),
    height: high[1],
    levels: [{ error, mesh, request: () => undefined }],
  } as unknown as ObjectModel;
  const outline = measureOutline(mesh.geometry, door?.at[1]);
  const plain = levels.at(-1)!;
  const packedPlain = readFileSync(path.join(folder, plain.file)).subarray(plain.start, plain.start + plain.length);
  model.levels[0]!.mesh = meshOf(decodeCorners(new Uint8Array(gunzipSync(packedPlain))));
  const contact = outline && {
    ...{ middle: outline.middle, half: outline.half },
    file: `${name}-outline-${key}.bin`,
  };
  if (outline && contact)
    writeFileSync(
      path.join(folder, contact.file),
      gzipSync(encodeChannels(channelsOf(outline)), { level: 9 }),
    );
  const entry: OutlineEntry = { foot: footOf(model) ?? null, ends: wallEndsOf(model), contact };
  // Last of all, so that whoever finds it finds the image as well.
  writeFileSync(known, JSON.stringify(entry));
  return entry;
}

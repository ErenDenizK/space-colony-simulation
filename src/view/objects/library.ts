/** The designed objects: their sizes at once, and their meshes when somebody needs them. */

import manifest from 'virtual:objects';
import { decodeCorners } from './corners.ts';
import type { LevelEntry, ObjectEntry } from './manifest.ts';
import { meshOf, type Level, type ObjectModel } from './model.ts';
import { removeStains } from './stains.ts';

/** Reads a file of meshes. Tests read from the disk instead. */
export type Reader = (file: string) => Promise<ArrayBuffer>;

let read: Reader = async (file) => {
  const response = await fetch(new URL(`models/${file}`, document.baseURI));
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  return response.arrayBuffer();
};

export function setReader(reader: Reader): void {
  read = reader;
}

const files = new Map<string, Promise<ArrayBuffer>>();
const listeners = new Set<() => void>();
let waiting = 0;

/** Calls back whenever a mesh has arrived. */
export function onArrival(listener: () => void): void {
  listeners.add(listener);
}

/** Meshes that were asked for and are not there yet. */
export function meshesOnTheWay(): number {
  return waiting;
}

/** Resolves once no mesh is on its way. */
export async function allArrived(): Promise<void> {
  while (waiting > 0) await new Promise((resolve) => setTimeout(resolve, 15));
}

async function unpacked(bytes: ArrayBuffer): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function fetchMesh({ file, start, length }: LevelEntry): Promise<Level['mesh']> {
  let bytes = files.get(file);
  if (!bytes) {
    bytes = read(file);
    files.set(file, bytes);
    // Nothing is lost for good when the network fails for a moment.
    bytes.catch(() => files.delete(file));
  }
  const corners = decodeCorners(await unpacked((await bytes).slice(start, start + length)));
  removeStains(corners);
  return meshOf(corners);
}

function levelOf(entry: LevelEntry): Level {
  let asked = false;
  const level: Level = {
    error: entry.error,
    mesh: null,
    request: () => {
      if (asked) return;
      asked = true;
      waiting += 1;
      fetchMesh(entry)
        .then(
          (mesh) => {
            level.mesh = mesh;
          },
          (reason: unknown) => {
            console.warn('An object did not load.', reason);
            // Another try later. Until then, a coarser mesh stands in.
            setTimeout(() => (asked = false), 4000);
          },
        )
        .finally(() => {
          waiting -= 1;
          for (const listener of listeners) listener();
        });
    },
  };
  return level;
}

export function designedModel(id: string): ObjectModel {
  const entry: ObjectEntry | undefined = manifest[id];
  if (!entry) throw new Error(`No object is called "${id}".`);
  const { low, high, lamps, windows, stands, outside, levels } = entry;
  return {
    // The origin is where a thing stands, so its space reaches equally far to both sides.
    width: 2 * Math.max(-low[0], high[0]),
    depth: 2 * Math.max(-low[2], high[2]),
    height: high[1],
    levels: levels.map(levelOf),
    lamps,
    windows,
    stands,
    outside,
    hosted: false,
  };
}

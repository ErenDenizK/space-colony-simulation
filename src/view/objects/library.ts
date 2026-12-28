/** The designed objects: their sizes at once, and their meshes when somebody needs them. */

import manifest from 'virtual:objects';
import { setBulk } from './bulk.ts';
import { decodeCorners } from './corners.ts';
import type { JointsEntry, LevelEntry } from './manifest.ts';
import { meshOf, type Level, type ModelJoints, type ObjectModel } from './model.ts';
import { MOTIONS } from './motions.ts';
import { decodeTracks } from './tracks.ts';

/** Reads a file of meshes. Tests read from the disk instead. */
export type Reader = (file: string) => Promise<ArrayBuffer>;

let read: Reader = async (file) => {
  // Builds that lie side by side share one folder of meshes. See `tools/publish.ts`.
  const folder = (import.meta.env['VITE_MODELS'] as string | undefined) ?? 'models/';
  const response = await fetch(new URL(`${folder}${file}`, document.baseURI));
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  return response.arrayBuffer();
};

export function setReader(reader: Reader): void {
  read = reader;
}

const files = new Map<string, Promise<ArrayBuffer>>();
const listeners = new Set<() => void>();
let waiting = 0;
let answered = 0;

/** Calls back whenever a mesh has arrived. */
export function onArrival(listener: () => void): void {
  listeners.add(listener);
}

/** Meshes that were asked for and are not there yet. */
export function meshesOnTheWay(): number {
  return waiting;
}

/** How often a mesh has arrived so far. */
export function meshesArrived(): number {
  return answered;
}

/** Resolves once no mesh is on its way. */
export async function allArrived(): Promise<void> {
  while (waiting > 0) await new Promise((resolve) => setTimeout(resolve, 15));
}

async function unpacked(bytes: ArrayBuffer): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Reads one part of a file. */
async function fetchPart({
  file,
  start,
  length,
}: Pick<LevelEntry, 'file' | 'start' | 'length'>): Promise<Uint8Array> {
  let bytes = files.get(file);
  if (!bytes) {
    bytes = read(file);
    files.set(file, bytes);
    // Nothing is lost for good when the network fails for a moment.
    bytes.catch(() => files.delete(file));
  }
  return unpacked((await bytes).slice(start, start + length));
}

/** Returns a function that asks for something once, and again later if that fails. */
function asking<T>(load: () => Promise<T>, take: (found: T) => void): () => void {
  let asked = false;
  return () => {
    if (asked) return;
    asked = true;
    waiting += 1;
    load()
      .then(take, (reason: unknown) => {
        console.warn('An object did not load.', reason);
        // Another try later. Until then, a coarser mesh stands in.
        setTimeout(() => (asked = false), 4000);
      })
      .finally(() => {
        waiting -= 1;
        answered += 1;
        for (const listener of listeners) listener();
      });
  };
}

function levelOf(entry: LevelEntry): Level {
  const level: Level = {
    error: entry.error,
    mesh: null,
    request: asking(
      async () => meshOf(decodeCorners(await fetchPart(entry))),
      (mesh) => {
        level.mesh = mesh;
      },
    ),
  };
  return level;
}

function jointsOf(entry: JointsEntry): ModelJoints {
  const joints: ModelJoints = {
    count: entry.count,
    strays: entry.strays,
    motions: entry.motions,
    bones: entry.bones ?? null,
    binds: entry.binds ?? null,
    address: null,
    request: asking(
      async () => decodeTracks(await fetchPart(entry)),
      (tracks) => {
        joints.address = MOTIONS.add(tracks);
      },
    ),
  };
  return joints;
}

/**
 * Walls of hulls are made of thin rows. In this mesh there are gaps between the rows, and up to 15
 * times as much of the lit rooms shows from behind as in the finest one. A finer one stands in for it.
 */
const TORN = { homes: /^home-hull-/, errorMeters: 0.5 };

export const isTorn = (id: string, { error }: LevelEntry): boolean =>
  error === TORN.errorMeters && TORN.homes.test(id);

/**
 * The versions of a design that are made, called by its name and a number from 0. There are none
 * as long as nobody has written its recipe.
 */
export function versionsOf(name: string): string[] {
  const ids = Object.keys(manifest).filter((id) => id.replace(/-\d+$/, '') === name);
  return ids.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

export function designedModel(id: string): ObjectModel {
  const entry = manifest[id];
  if (!entry) throw new Error(`No object is called "${id}".`);
  const { low, high, lamps, windows, stands, outside, levels, joints, door, bulk } = entry;
  const model: ObjectModel = {
    // The origin is where a thing stands, so its space reaches equally far to both sides.
    width: 2 * Math.max(-low[0], high[0]),
    depth: 2 * Math.max(-low[2], high[2]),
    height: high[1],
    levels: levels.filter((level) => !isTorn(id, level)).map(levelOf),
    lamps,
    windows,
    stands,
    outside,
    hosted: false,
    joints: joints ? jointsOf(joints) : null,
    door: door ?? null,
  };
  if (bulk !== undefined) setBulk(model, bulk);
  return model;
}

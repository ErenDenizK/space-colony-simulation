/** The designed objects: their sizes at once, and their meshes when somebody needs them. */

import manifest from 'virtual:objects';
import { atOnce, inOnePiece, type Work } from '../work.ts';
import { setBulk } from './bulk.ts';
import { decodeCorners } from './corners.ts';
import type { JointsEntry, LevelEntry } from './manifest.ts';
import { meshOf, type Level, type ModelJoints, type ObjectModel } from './model.ts';
import { MOTIONS } from './motions.ts';
import { decodingLayers, setOutline, type KnownOutline, type OutlineEntry } from './outline.ts';
import { isTorn } from './torn.ts';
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

let work: Work | null = null;

/** Lets whatever arrives from now on be decoded between pictures. Without it, that is done at once. */
export function decodeWith(own: Work | null): void {
  work = own;
}

/** A hundred files come within a moment when a town is laid out, and somebody waits for each. */
async function decoded<T>(name: string, does: Generator<void, T>): Promise<T> {
  if (!work) return atOnce(does);
  // Nobody calls this work off.
  return (await work.add({ name, rank: 'now', does }).done)!;
}

const files = new Map<string, Promise<ArrayBuffer>>();
/** What has arrived: a mesh, how a model moves, or null for something that no picture draws. */
export type Arrival = Level | ModelJoints | null;
const listeners = new Set<(what: Arrival) => void>();
let waiting = 0;
let answered = 0;

/** Calls back whenever something has arrived. */
export function onArrival(listener: (what: Arrival) => void): void {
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

/** Reads a file once, for everybody who needs a part of it. */
function fetchFile(file: string): Promise<ArrayBuffer> {
  const known = files.get(file);
  if (known) return known;
  const bytes = read(file);
  files.set(file, bytes);
  // Nothing is lost for good when the network fails for a moment.
  bytes.catch(() => files.delete(file));
  return bytes;
}

/** Reads one part of a file, or all of it without a length. */
async function fetchPart({
  file,
  start = 0,
  length = Infinity,
}: Pick<LevelEntry, 'file'> & Partial<LevelEntry>): Promise<Uint8Array> {
  return unpacked((await fetchFile(file)).slice(start, start + length));
}

/** Milliseconds after which something that did not load may be asked for again. */
const ASKS_AGAIN_MS = 4000;

/**
 * Returns a function that asks for something once, and again later if that fails. `take` keeps what
 * was found, and returns it as others know it.
 */
function asking<T>(load: () => Promise<T>, take: (found: T) => Arrival): () => void {
  let asked = false;
  return () => {
    if (asked) return;
    asked = true;
    waiting += 1;
    load()
      .finally(() => {
        waiting -= 1;
        answered += 1;
      })
      .then(
        (found) => {
          const what = take(found);
          for (const listener of listeners) listener(what);
        },
        (reason: unknown) => {
          console.warn('An object did not load.', reason);
          // Another try later. Until then, a coarser mesh stands in.
          setTimeout(() => {
            asked = false;
            // A page at rest draws nothing, and then nobody would ask again.
            for (const listener of listeners) listener(null);
          }, ASKS_AGAIN_MS);
        },
      );
  };
}

function levelOf(entry: LevelEntry): Level {
  const level: Level = {
    error: entry.error,
    mesh: null,
    request: asking(
      async () => {
        const bytes = await fetchPart(entry);
        return decoded(
          'mesh',
          inOnePiece(() => meshOf(decodeCorners(bytes))),
        );
      },
      (mesh) => {
        level.mesh = mesh;
        return level;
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
      async () => {
        const bytes = await fetchPart(entry);
        return decoded(
          'motions',
          inOnePiece(() => decodeTracks(bytes)),
        );
      },
      (tracks) => {
        joints.address = MOTIONS.add(tracks);
        return joints;
      },
    ),
  };
  return joints;
}

function knownOutline({ foot, ends, contact }: OutlineEntry): KnownOutline {
  const outline: KnownOutline = {
    ...{ foot, ends, contact: contact ? undefined : null },
    request: asking(
      async () => decoded('outline', decodingLayers(await fetchPart({ file: contact!.file }))),
      (image) => {
        outline.contact = { middle: contact!.middle, half: contact!.half, image };
        // Nobody asks for the file again.
        files.delete(contact!.file);
        return null;
      },
    ),
  };
  return outline;
}

/**
 * The versions of a design that are made, called by its name and a number from 0. There are none
 * as long as nobody has written its recipe.
 */
export function versionsOf(name: string): string[] {
  const ids = Object.keys(manifest).filter((id) => id.replace(/-\d+$/, '') === name);
  return ids.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

/** Loads the plainest mesh of every object, which lie in one small file. */
export function askForPlainest(): void {
  const [first] = Object.values(manifest);
  if (first) void fetchFile(first.levels.at(-1)!.file).catch(() => undefined);
}

export function designedModel(id: string): ObjectModel {
  const entry = manifest[id];
  if (!entry) throw new Error(`No object is called "${id}".`);
  const { low, high, lamps, windows, stands, outside, levels, joints, door, bulk, outline } = entry;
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
  setOutline(model, knownOutline(outline));
  return model;
}

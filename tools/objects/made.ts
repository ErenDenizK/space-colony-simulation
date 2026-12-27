import type { ObjectEntry } from '../../src/view/objects/manifest.ts';

/** An object to make, and the start of the names of its files. */
export interface Order {
  id: string;
  name: string;
}

/** One finished object: what is known about it, and the files with its meshes. */
export interface Made {
  entry: ObjectEntry;
  files: { name: string; bytes: Uint8Array }[];
  /** What whoever makes objects should know about this one. */
  notes?: string[];
}

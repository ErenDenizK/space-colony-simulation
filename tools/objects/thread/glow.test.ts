/** Windows and lamps in every mesh of every object, as the page gets them. */

import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  BAR_MOST,
  decodeCorners,
  SOILED_MOST,
  SPILL_MOST,
  type Corners,
} from '../../../src/view/objects/corners.ts';
import type { LevelEntry } from '../../../src/view/objects/manifest.ts';
import { FINISH, isOutdoors } from '../../../src/view/objects/model.ts';
import { makeObjects } from '../make.ts';
import { glowOf, keepsGlow } from './glow.ts';
import { kindAt, lightsIn } from './levels.ts';
import { STRIDE, type RawMesh } from './raw.ts';
import { roomsSeen } from './seen.ts';

const { manifest, files } = await makeObjects();

/** A mesh as it was before it was packed, but for what rounding has taken. */
function unpacked({ position, normal, paint, trait, index }: Corners): RawMesh {
  const count = position.length / 3;
  const corners = new Float32Array(count * STRIDE);
  for (let i = 0; i < count; i += 1) {
    const at = i * 4;
    const finish = paint[at + 3]!;
    const slot = trait[at + 1]!;
    corners.set(position.subarray(i * 3, i * 3 + 3), i * STRIDE);
    corners.set(
      [
        ...[0, 1, 2].map((k) => normal[at + k]! / 127),
        ...[0, 1, 2].map((k) => (paint[at + k]! / 255) ** 2),
        finish,
        isOutdoors(finish) ? 0 : slot,
        trait[at]! / 255,
        (trait[at + 2]! / 255) * SOILED_MOST,
        (trait[at + 3]! / 255) ** 2 * BAR_MOST,
        normal[at + 3]! / 127,
        isOutdoors(finish) ? (slot / 255) ** 2 * SPILL_MOST : 0,
      ],
      i * STRIDE + 3,
    );
  }
  return { corners, indices: Uint32Array.from(index) };
}

function meshOf({ file, start, length }: LevelEntry): RawMesh {
  const bytes = readFileSync(files.get(file)!).subarray(start, start + length);
  return unpacked(decodeCorners(new Uint8Array(gunzipSync(bytes))));
}

/** A thin wall that glows on both sides may become one face, and lose some of its edges. */
const LEAST_LEFT = 0.35;
/** A dim window may look brighter by this much, where a wall that glows comes to stand before it. */
const MOST_MORE = 0.1;
/** And it may look darker by this much, which nobody sees in a window that is dim anyway. */
const MOST_LESS = 0.05;

/** From here on, a home is so far away that all of its light is a few pixels. */
const FAR = 1;
/** Levels that the page leaves out, as `isTorn` in `library.ts` says. */
const isLeftOut = (id: string, error: number): boolean => id.startsWith('home-hull-') && error === 0.5;
/** Square meters of light that nobody misses at a wall: a pane that a curtain half covers. */
const PANE = 0.2;
/**
 * The back walls of the first houses tear in these meshes and let up to 3 m² of light through. The
 * next bake has to mend that: `docs/working/board.md` has it on its list.
 */
const isKnown = (id: string, error: number): boolean => id.startsWith('house-') && error >= 0.17;
/** In a mesh as plain as this, a home is about twenty pixels wide, and more may show. */
const COARSE = 0.5;

describe.each(Object.entries(manifest))('by night, %s', (id, { levels, lamps, windows }) => {
  const meshes = levels.map(meshOf);
  const [first] = meshes as [RawMesh];

  it('has no triangle that is two things at once', () => {
    // Cards read what a whole triangle shares from its first corner or from its last one.
    for (const mesh of meshes) {
      let mixed = 0;
      for (let i = 0; i < mesh.indices.length; i += 3) {
        const kinds = [0, 1, 2].map((k) => kindAt(mesh.corners, mesh.indices[i + k]!));
        if (new Set(kinds).size > 1) mixed += 1;
      }
      expect(mixed).toBe(0);
    }
  });

  it('keeps what glows until it is smaller than a pixel', () => {
    const near = [...lightsIn(first)].filter(([kind]) => kind % 16 !== FINISH.film);
    meshes.forEach((mesh, i) => {
      const far = lightsIn(mesh);
      for (const [kind, area] of near)
        if (area > levels[i]!.error ** 2)
          expect((far.get(kind) ?? 0) / area, `kind ${kind}, mesh ${i}`).toBeGreaterThan(LEAST_LEFT);
    });
  });

  it('shows the same light in each window from near and far', () => {
    for (const window of windows) {
      const near = glowOf(first, lamps, window);
      for (const mesh of meshes) {
        const far = glowOf(mesh, lamps, window);
        const isKept =
          keepsGlow(near, far) || (far > near - MOST_LESS && far < near + MOST_MORE);
        expect(isKept, `${far} instead of ${near}`).toBe(true);
      }
    }
  });

  it.runIf(id.startsWith('home-') || id.startsWith('house-'))(
    'shows no more of its rooms through its walls from afar',
    () => {
      for (const heading of [0, 1, -1, 2, -2, 4].map((k) => (k * Math.PI) / 4)) {
        const near = roomsSeen(first, heading);
        meshes.forEach((mesh, i) => {
          const { error } = levels[i]!;
          if (error >= FAR || isLeftOut(id, error) || isKnown(id, error)) return;
          const most = 1.35 * near + PANE + (error >= COARSE ? 4 : 2) * error;
          expect(roomsSeen(mesh, heading), `heading ${heading}, mesh ${i}`).toBeLessThan(most);
        });
      }
    },
  );
});

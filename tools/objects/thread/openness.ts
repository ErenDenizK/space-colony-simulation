/**
 * Keeps plainer meshes as bright by day as the first one.
 *
 * Each corner knows how much of the light around arrives there. In a fold or below a roof that is
 * little. A plain mesh has few corners, and one dark one shades a whole wall. So a town would grow
 * darker the farther one goes away from it.
 */

import { Vector3 } from 'three';
import { FINISH } from '../../../src/view/objects/model.ts';
import { areaOf, sizeOf } from './levels.ts';
import { AT, STRIDE, type RawMesh } from './raw.ts';

/** Where to look from: degrees around, and degrees above the horizon. */
const VIEWS = [0, 90, 180, 270].flatMap((around) => [
  [around + 20, 12],
  [around + 65, 40],
]) as [number, number][];
/** Pixels along each side of such a look. */
const PIXELS = 160;
/** A corner cannot get more light than there is, so one step does not always reach the goal. */
const ROUNDS = 4;
/** Closer than this, nobody can tell. */
const CLOSE = 0.01;
/** With fewer pixels than this, as of a room behind a small window, chance would decide. */
const LEAST_PIXELS = 400;
/**
 * Share of clear film in the area of a mesh from which on it is a greenhouse. By day, the ribs before
 * its dark beds are what shines. Many are thinner than the error of a plain mesh and go away, so those
 * that are left have to shine for all of them. Walls never do that. They only keep their own light.
 */
const FILMED = 0.1;

/** Rooms get their light through a window, and everything else from the sky. */
type Place = 'room' | 'outside';

function placeOf(finish: number): Place | null {
  if (finish === FINISH.film || finish === FINISH.soil) return null;
  return finish === FINISH.room ? 'room' : 'outside';
}

/**
 * Light that all sides of a mesh send back under an even sky, or 0 for what hardly shows. 1 is a white
 * roof in the open. It is the mean of each place where it shows, or, for `asWhole`, of the whole view.
 */
export function brightnessOf(
  { corners, indices }: RawMesh,
  asWhole = false,
  size = sizeOf({ corners, indices }),
): Record<Place, number> {
  const count = corners.length / STRIDE;
  const light = new Float64Array(count);
  let middle = new Vector3();
  for (let i = 0; i < count; i += 1) {
    const at = i * STRIDE;
    middle.add(new Vector3(corners[at]!, corners[at + 1]!, corners[at + 2]!));
    const [red, green, blue] = [0, 1, 2].map((k) => corners[at + AT.color + k]!) as [
      number,
      number,
      number,
    ];
    light[i] =
      (0.3 * red + 0.55 * green + 0.15 * blue) *
      corners[at + AT.open]! *
      (0.5 + 0.5 * corners[at + AT.facing + 1]!);
  }
  middle = middle.divideScalar(Math.max(1, count));
  const pixel = (size * 2) / PIXELS;
  const sums = { room: 0, outside: 0 };
  const seen = { room: 0, outside: 0 };
  const flat = new Float64Array(count * 3);
  for (const [around, above] of VIEWS) {
    const [heading, high] = [(around * Math.PI) / 180, (above * Math.PI) / 180];
    const ray = new Vector3(
      -Math.sin(heading) * Math.cos(high),
      -Math.sin(high),
      -Math.cos(heading) * Math.cos(high),
    );
    const u = new Vector3().crossVectors(ray, new Vector3(0, 1, 0)).normalize();
    const v = new Vector3().crossVectors(u, ray);
    for (let i = 0; i < count; i += 1) {
      const from = new Vector3().fromArray(corners, i * STRIDE).sub(middle);
      flat[i * 3] = from.dot(u) / pixel + PIXELS / 2;
      flat[i * 3 + 1] = from.dot(v) / pixel + PIXELS / 2;
      flat[i * 3 + 2] = from.dot(ray);
    }
    const nearest = new Float64Array(PIXELS ** 2).fill(Infinity);
    const found = new Float64Array(PIXELS ** 2);
    const places: (Place | null)[] = new Array<Place | null>(PIXELS ** 2).fill(null);
    for (let i = 0; i < indices.length; i += 3) {
      const own = [indices[i]!, indices[i + 1]!, indices[i + 2]!] as const;
      const finish = corners[own[0] * STRIDE + AT.finish]!;
      if (finish === FINISH.film) continue;
      const [a, b, c] = own.map((corner) => corner * 3) as [number, number, number];
      const [ax, bx, cx] = [flat[a]!, flat[b]!, flat[c]!];
      const [ay, by, cy] = [flat[a + 1]!, flat[b + 1]!, flat[c + 1]!];
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < 1e-9) continue;
      const [left, right] = [Math.min(ax, bx, cx), Math.max(ax, bx, cx)];
      const [low, top] = [Math.min(ay, by, cy), Math.max(ay, by, cy)];
      for (let y = Math.max(0, Math.ceil(low - 0.5)); y + 0.5 <= top && y < PIXELS; y += 1)
        for (let x = Math.max(0, Math.ceil(left - 0.5)); x + 0.5 <= right && x < PIXELS; x += 1) {
          const toB = ((x + 0.5 - ax) * (cy - ay) - (cx - ax) * (y + 0.5 - ay)) / area;
          const toC = ((bx - ax) * (y + 0.5 - ay) - (x + 0.5 - ax) * (by - ay)) / area;
          if (toB < 0 || toC < 0 || toB + toC > 1) continue;
          const toA = 1 - toB - toC;
          const deep = toA * flat[a + 2]! + toB * flat[b + 2]! + toC * flat[c + 2]!;
          const at = y * PIXELS + x;
          if (deep >= nearest[at]!) continue;
          nearest[at] = deep;
          found[at] = toA * light[own[0]]! + toB * light[own[1]]! + toC * light[own[2]]!;
          places[at] = placeOf(finish);
        }
    }
    places.forEach((place, at) => {
      if (!place) return;
      sums[place] += found[at]!;
      seen[place] += 1;
    });
  }
  const mean = (place: Place): number =>
    seen[place] < LEAST_PIXELS ? 0 : sums[place] / (asWhole ? PIXELS ** 2 : seen[place]);
  return { room: mean('room'), outside: mean('outside') };
}

function filmIn({ corners, indices }: RawMesh): number {
  const film = indices.filter(
    (_, i) => corners[indices[i - (i % 3)]! * STRIDE + AT.finish] === FINISH.film,
  );
  return areaOf({ corners, indices: film });
}

/** Returns what gives a plainer mesh the same mean light as the first one has. */
export function opener(first: RawMesh): (mesh: RawMesh) => RawMesh {
  const asWhole = filmIn(first) > FILMED * areaOf(first);
  const size = sizeOf(first);
  const wanted = brightnessOf(first, asWhole, size);
  return (mesh) => {
    const corners = Float32Array.from(mesh.corners);
    for (let round = 0; round < ROUNDS; round += 1) {
      const now = brightnessOf({ corners, indices: mesh.indices }, asWhole, size);
      const factor = (place: Place): number =>
        wanted[place] > 0 && now[place] > 0 ? wanted[place] / now[place] : 1;
      const [room, outside] = [factor('room'), factor('outside')];
      if (Math.max(Math.abs(room - 1), Math.abs(outside - 1)) < CLOSE) break;
      for (let at = 0; at < corners.length; at += STRIDE) {
        const place = placeOf(corners[at + AT.finish]!);
        if (place === null) continue;
        const open = corners[at + AT.open]! * (place === 'room' ? room : outside);
        corners[at + AT.open] = Math.min(1, open);
      }
    }
    return { corners, indices: mesh.indices };
  };
}

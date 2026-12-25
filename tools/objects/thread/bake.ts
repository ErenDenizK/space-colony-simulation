/** Makes one object ready for the picture. Runs inside a bundle, because `objects/` needs one. */

import { Color, MeshStandardMaterial, Vector3, type Object3D } from 'three';
import type { Lamp } from '../../../objects/src/contract';
import { createRandom } from '../../../objects/src/kit/random';
import { SurfaceKit } from '../../../objects/src/kit/surfaces';
import type { Point } from '../../../src/view/objects/manifest.ts';
import { drawBars, takeBars } from './bars.ts';
import { compacted, joined, ready, simplified, survivors, welded } from './levels.ts';
import { readObject, STRIDE, type RawMesh } from './raw.ts';
import { pointOf, type Description, type Recipe } from './recipe.ts';
import { shade, soften, spill, treeOf } from './shade.ts';

/** Greatest distance from the designed surface at each level, in meters. */
const LEVEL_ERRORS = [0.004, 0.014, 0.05, 0.17, 0.5, 1.5];
const FINE_ERROR = 0.0012;
const BAR_SIDES = [8, 6, 4, 3, 3, 3];

/** Smaller things than this get their shade worked out more finely. */
const ROOM_METERS = 6;

const UP = new Vector3(0, 1, 0);

function turnedLamp(lamp: Lamp, turns: number): Lamp {
  const turn = (v: Vector3): Vector3 => v.clone().applyAxisAngle(UP, (turns * Math.PI) / 2);
  return { ...lamp, position: turn(lamp.position), target: turn(lamp.target) };
}

/** The same description for an object that has been turned to the left by quarter turns. */
function turned(about: Description, turns: number): Description {
  if (turns === 0) return about;
  const angle = (turns * Math.PI) / 2;
  const turn = ([x, y, z]: Point): Point => pointOf(new Vector3(x, y, z).applyAxisAngle(UP, angle));
  return {
    ...about,
    lamps: about.lamps.map((lamp) => ({ ...lamp, at: turn(lamp.at) })),
    windows: about.windows?.map((window) => ({
      ...window,
      center: turn(window.center),
      heading: window.heading + angle,
    })),
    stands: about.stands?.map((stand) => ({
      ...stand,
      at: turn(stand.at),
      heading: stand.heading + angle,
    })),
  };
}

/** Longest side of the box around a mesh, in meters. */
function sizeOf({ corners }: RawMesh): number {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < corners.length; i += STRIDE)
    for (let k = 0; k < 3; k += 1) {
      low[k] = Math.min(low[k]!, corners[i + k]!);
      high[k] = Math.max(high[k]!, corners[i + k]!);
    }
  return Math.max(...low.map((value, k) => high[k]! - value));
}

export async function bake(recipe: Recipe, log = (text: string): void => void text) {
  await ready;
  const { definition, seed, footing, fine = false } = recipe;
  const errors = LEVEL_ERRORS.map((error, i) => (fine && i === 0 ? FINE_ERROR : error));
  const ground = new MeshStandardMaterial();
  const kit = new SurfaceKit({ worldDust: { value: new Color() }, worldDustiness: { value: 1 } }, ground);
  const values = Object.fromEntries(
    Object.entries(definition.parameters ?? {}).map(([name, { initial }]) => [name, recipe.values[name] ?? initial]),
  );
  const mark = (name: string): void => {
    log(`${name} ${Math.round(performance.now() - from)} ms`);
    from = performance.now();
  };
  let from = performance.now();
  const built = await definition.build({ surfaces: kit, random: createRandom(seed), nightness: 1, footing }, values);
  mark('build');
  if (recipe.moment !== undefined) built.update?.(recipe.moment);
  const about = turned(recipe.describe(built, recipe), recipe.turns ?? 0);
  built.root.rotation.y += ((recipe.turns ?? 0) * Math.PI) / 2;
  const raw = readObject(built.root as Object3D, {
    ground,
    rooms: about.rooms ?? {},
    dyed: about.dyed,
    lamps: about.shining ?? {},
    skip: about.skip,
  });
  mark(`read ${raw.indices.length / 3}`);
  const { rest, bars } = takeBars(raw);
  mark(`bars ${bars.length}, rest ${rest.indices.length / 3}`);
  const whole = welded(rest);
  mark(`weld ${whole.corners.length / STRIDE} corners, ${whole.indices.length / 3}`);
  // What hides the light may be plain. The rays then have to start clear of the difference.
  const rough = fine ? 0.002 : Math.min(0.02, Math.max(0.005, sizeOf(whole) * 0.0012));
  const hiding = simplified(whole, rough);
  // Seen from close by, soft shade on a plain face needs corners too, so it is worked out first.
  const finest = fine ? whole : simplified(whole, errors[0]!);
  mark(`simplify ${finest.corners.length / STRIDE} corners, ${finest.indices.length / 3}; hiding ${hiding.indices.length / 3}`);
  const tree = treeOf(hiding);
  const asked = shade(finest, tree, survivors(finest, simplified(finest, 0.012)), {
    grounded: footing !== 'deck',
    clear: rough * 1.8 + 0.004,
    share: fine ? 0 : Math.min(1, sizeOf(whole) / ROOM_METERS),
  });
  if (fine) soften(finest, 4);
  const { lamps = [] } = about.outside ?? {};
  spill(
    finest,
    tree,
    lamps.map((i) => turnedLamp(built.lamps![i]!, recipe.turns ?? 0)),
  );
  mark(`shade ${asked}`);
  const levels: RawMesh[] = errors.map((error, i) => {
    const mesh = i === 0 && !fine ? finest : simplified(finest, error);
    const shown = bars.filter(({ radius }) => radius > error / 20);
    const level = compacted(joined([mesh, drawBars(shown, BAR_SIDES[i]!, error * 0.5)]));
    mark(`level ${error}: ${level.corners.length / STRIDE} corners, ${level.indices.length / 3} triangles, ${shown.length} bars`);
    return level;
  });
  return { levels, errors, about, bars };
}

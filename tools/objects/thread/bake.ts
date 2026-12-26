/** Makes one object ready for the picture. Runs inside a bundle, because `objects/` needs one. */

import { Color, Matrix4, MeshStandardMaterial, Vector3, type Object3D } from 'three';
import type { MovingObject } from '../../../buildings/motion';
import type { Lamp } from '../../../objects/src/contract';
import { createRandom } from '../../../objects/src/kit/random';
import { SurfaceKit } from '../../../objects/src/kit/surfaces';
import type { Point } from '../../../src/view/objects/manifest.ts';
import { drawBars, takeBars } from './bars.ts';
import { bodiesOf, brightened, isSkin } from './bodies.ts';
import { findJoints, type Recorded } from './joints.ts';
import { compacted, joined, ready, simplified, sizeOf, survivors, welded } from './levels.ts';
import { readObject, STRIDE, type RawMesh } from './raw.ts';
import { pointOf, type Description, type Recipe } from './recipe.ts';
import { shade, soften, spill, treeOf } from './shade.ts';

/** Greatest distance from the designed surface at each level, in meters. */
const LEVEL_ERRORS = [0.004, 0.014, 0.05, 0.17, 0.5, 1.5];
const FINE_ERROR = 0.0012;
/** How far a joint may be from where the design moves it, in meters. */
const TRACK_ERROR = 0.004;
const FINE_TRACK_ERROR = 0.002;
const BAR_SIDES = [8, 6, 4, 3, 3, 3];

/** Smaller things than this get their shade worked out more finely. */
const ROOM_METERS = 6;

const UP = new Vector3(0, 1, 0);

const without = (names: readonly string[] = [], others: readonly string[]): string[] =>
  names.filter((name) => !others.includes(name));

interface Baked {
  levels: RawMesh[];
  errors: number[];
  about: Description;
  bars: ReturnType<typeof takeBars>['bars'];
  moving: Recorded | null;
}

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
    door: about.door && {
      ...about.door,
      at: turn(about.door.at),
      heading: about.door.heading + angle,
    },
  };
}

/** One mesh out of several. A single one stays what it is. */
const together = (meshes: readonly RawMesh[]): RawMesh =>
  meshes.length === 1 ? meshes[0]! : joined(meshes);

/** The meshes of `parts` with the corners that they have in `whole`, which was joined from them. */
function apart(whole: RawMesh, parts: readonly RawMesh[]): RawMesh[] {
  let start = 0;
  return parts.map(({ corners, indices }) => {
    start += corners.length;
    return { corners: whole.corners.subarray(start - corners.length, start), indices };
  });
}

export async function bake(
  recipe: Recipe,
  log = (text: string): void => void text,
  /** Shows what the description has for eyes far away. */
  isFar = false,
): Promise<Baked> {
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
  const motions = recipe.motions?.(built, recipe) ?? (built as Partial<MovingObject>).motions;
  const turn = new Matrix4().makeRotationY(((recipe.turns ?? 0) * Math.PI) / 2);
  const joints = motions ? findJoints(built.root as Object3D, motions, turn) : null;
  const reading = {
    ground,
    rooms: about.rooms ?? {},
    dyed: about.dyed,
    lamps: about.shining ?? {},
    skip: isFar && about.far ? [...without(about.skip, about.far.only), ...about.far.without] : about.skip,
  };
  const raw = readObject(built.root as Object3D, reading, joints);
  mark(`read ${raw.indices.length / 3}`);
  const moving = joints && { ...joints.tracksFor(raw, fine ? FINE_TRACK_ERROR : TRACK_ERROR) };
  for (const note of moving?.notes ?? []) mark(note);
  // What moves on its own is made plainer on its own, so that no triangle spans two joints.
  const bodies = moving ? bodiesOf(raw) : [raw];
  const taken = bodies.map(takeBars);
  const bars = taken.flatMap((one) => one.bars);
  const rests = taken.map(({ rest }) => rest);
  mark(`bars ${bars.length}, rest ${rests.reduce((sum, { indices }) => sum + indices.length / 3, 0)}`);
  const wholes = rests.map(welded).filter(({ indices }) => indices.length > 0 || !moving);
  const plainer = (meshes: readonly RawMesh[], error: number): RawMesh[] =>
    meshes.map((mesh) => simplified(mesh, error, isSkin(mesh) ? moving?.farthest : []));
  const whole = together(wholes);
  mark(`weld ${whole.corners.length / STRIDE} corners, ${whole.indices.length / 3}`);
  // What hides the light may be plain. The rays then have to start clear of the difference.
  const rough = fine ? 0.002 : Math.min(0.02, Math.max(0.005, sizeOf(whole) * 0.0012));
  const hiding = together(plainer(wholes, rough));
  // Seen from close by, soft shade on a plain face needs corners too, so it is worked out first.
  const fines = fine ? wholes : plainer(wholes, errors[0]!);
  const finest = together(fines);
  mark(`simplify ${finest.corners.length / STRIDE} corners, ${finest.indices.length / 3}; hiding ${hiding.indices.length / 3}`);
  const tree = treeOf(hiding);
  const around = {
    grounded: footing !== 'deck',
    clear: rough * 1.8 + 0.004,
    share: fine ? 0 : Math.min(1, sizeOf(whole) / ROOM_METERS),
  };
  const asked = shade(finest, tree, survivors(finest, together(plainer(fines, 0.012))), around);
  if (moving) brightened(finest, hiding, moving.farthest, around);
  if (fine) soften(finest, 4);
  const { lamps = [] } = about.outside ?? {};
  spill(
    finest,
    tree,
    lamps.map((i) => turnedLamp(built.lamps![i]!, recipe.turns ?? 0)),
  );
  mark(`shade ${asked}`);
  const shaded = apart(finest, fines);
  const levels: RawMesh[] = errors.map((error, i) => {
    const mesh = i === 0 && !fine ? finest : together(plainer(shaded, error));
    const shown = bars.filter(({ radius }) => radius > error / 20);
    const level = compacted(joined([mesh, drawBars(shown, BAR_SIDES[i]!, error * 0.5, moving?.farthest)]));
    mark(`level ${error}: ${level.corners.length / STRIDE} corners, ${level.indices.length / 3} triangles, ${shown.length} bars`);
    return level;
  });
  if (!about.far || isFar) return { levels, errors, about, bars, moving };
  const { from: farError } = about.far;
  const far = await bake(recipe, log, true);
  return {
    levels: levels.map((level, i) => (errors[i]! >= farError ? far.levels[i]! : level)),
    ...{ errors, about, bars, moving },
  };
}

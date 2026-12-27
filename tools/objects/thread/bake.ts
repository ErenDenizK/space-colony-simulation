/** Makes one object ready for the picture. Runs inside a bundle, because `objects/` needs one. */

import { Color, Matrix4, MeshStandardMaterial, Vector3, type Object3D } from 'three';
import type { MovingObject } from '../../../buildings/motion';
import type { Lamp } from '../../../objects/src/contract';
import { createRandom } from '../../../objects/src/kit/random';
import { SurfaceKit } from '../../../objects/src/kit/surfaces';
import type { Point } from '../../../src/view/objects/manifest.ts';
import { drawBars, takeBars } from './bars.ts';
import { bodiesOf, brightened, isSkin } from './bodies.ts';
import { relighter } from './glow.ts';
import { findJoints } from './joints.ts';
import { withBeds } from './leaves.ts';
import {
  compacted,
  joined,
  kindAt,
  lightsIn,
  ready,
  simplified,
  sizeOf,
  survivors,
  welded,
} from './levels.ts';
import { opener } from './openness.ts';
import { readObject, STRIDE, type RawMesh } from './raw.ts';
import { pointOf, type Description, type Recipe } from './recipe.ts';
import { HEADINGS, mostSeen, roomsSeen } from './seen.ts';
import { shade, soften, spill, treeOf } from './shade.ts';

/** Greatest distance from the designed surface at each level, in meters. */
const LEVEL_ERRORS = [0.004, 0.014, 0.027, 0.05, 0.09, 0.17, 0.3, 0.5, 1.5];
const FINE_ERROR = 0.0012;
/** How far a joint may be from where the design moves it, in meters. */
const TRACK_ERROR = 0.004;
const FINE_TRACK_ERROR = 0.002;
const BAR_SIDES = [8, 6, 5, 4, 3, 3, 3, 3, 3];
/** From this error on, beds of plants are surfaces, out of cells so many times as wide. */
const BEDS_FROM = 0.09;
const BED_CELL = 1.6;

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

export async function bake(recipe: Recipe, log = (text: string): void => void text) {
  await ready;
  const { definition, seed, footing, fine = false } = recipe;
  const errors = LEVEL_ERRORS.map((error, i) => (fine && i === 0 ? FINE_ERROR : error));
  const ground = new MeshStandardMaterial();
  const kit = new SurfaceKit({ worldDust: { value: recipe.soil ?? new Color() }, worldDustiness: { value: 1 } }, ground);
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
  /** All meshes with an error that is wanted, and the finest one, out of what `skip` leaves. */
  const drawnWithout = (
    skip: readonly string[] | undefined,
    isWanted: (error: number) => boolean,
  ) => {
    const reading = {
      ground,
      rooms: about.rooms ?? {},
      dyed: about.dyed,
      lamps: about.shining ?? {},
      earth: about.earth,
      skip,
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
    let lights: ReadonlyMap<number, number> | undefined;
    const plainer = (meshes: readonly RawMesh[], error: number): RawMesh[] =>
      meshes.map((mesh) => simplified(mesh, error, isSkin(mesh) ? moving?.farthest : [], lights));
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
    const levels: RawMesh[] = [];
    let seen: number[] = [];
    let relit: ReturnType<typeof relighter> = (mesh) => mesh;
    let opened: ReturnType<typeof opener> = (mesh) => mesh;
    errors.forEach((error, i) => {
      if (i > 0 && !isWanted(error)) return;
      const beds = error < BEDS_FROM ? shaded : shaded.map((one) => withBeds(one, error * BED_CELL));
      // Tubes of light stay for as long as all of them together are larger than a pixel.
      const shown = bars.filter(
        ({ radius, sample }) =>
          radius > error / 20 ||
          (lights?.get(kindAt(sample, 0)) ?? 0) > error ** 2,
      );
      const tubes = drawBars(shown, BAR_SIDES[i]!, error * 0.5, moving?.farthest);
      const madeWith = (allowed: number): RawMesh =>
        compacted(joined([i === 0 && !fine ? finest : together(plainer(beds, allowed)), tubes]));
      if (i === 0) {
        const drawn = madeWith(error);
        relit = relighter(
          drawn,
          about.lamps,
          (about.windows ?? []).filter((_, i) => !about.clear?.includes(i)),
        );
        opened = opener(drawn);
        lights = lightsIn(drawn);
        if (about.rooms) seen = HEADINGS.map((heading) => roomsSeen(drawn, heading));
        levels[i] = drawn;
        mark(`level ${error}: ${drawn.corners.length / STRIDE} corners, ${drawn.indices.length / 3} triangles, ${shown.length} bars`);
        return;
      }
      // A wall can tear when it is made plainer, and then a lit room shines through it. Whether it
      // does changes with every small thing, so a level that leaks is made again, a little finer.
      const leaks = (mesh: RawMesh): boolean =>
        seen.some((near, k) => roomsSeen(mesh, HEADINGS[k]!) > 0.93 * mostSeen(near, error));
      let allowed = error;
      let level = opened(relit(madeWith(allowed), error));
      for (let turn = 0; turn < 8 && leaks(level); turn += 1) {
        allowed *= 0.8;
        level = opened(relit(madeWith(allowed), error));
      }
      if (allowed < error) mark(`made level ${error} with ${allowed.toFixed(3)}, or its walls leak`);
      mark(`level ${error}: ${level.corners.length / STRIDE} corners, ${level.indices.length / 3} triangles, ${shown.length} bars`);
      levels[i] = level;
    });
    return { levels, bars, moving };
  };
  const { far, skip = [] } = about;
  if (!far) return { ...drawnWithout(skip, () => true), errors, about };
  // A wall of thin rows tears once each row is made plainer by itself, so another one stands in for
  // it from afar. It gets its own shade, because the rows would keep all light from it.
  const near = drawnWithout(skip, (error) => error < far.from);
  const others = [...skip.filter((name) => !far.only.includes(name)), ...far.without];
  const { levels } = drawnWithout(others, (error) => error >= far.from);
  return {
    ...near,
    levels: errors.map((error, i) => (error < far.from ? near.levels[i]! : levels[i]!)),
    errors,
    about,
  };
}

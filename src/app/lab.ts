/** A bare page for tools: it draws exactly what a script asks for, with no interface around it. */

import { runColony } from '../core/colony/engine.ts';
import { createExperiment } from '../core/experiment.ts';
import { generatePlanet } from '../core/planet/generate.ts';
import type { Planet, PlanetParameters } from '../core/planet/parameters.ts';
import { derivePlanet } from '../core/planet/physics.ts';
import { deriveUnseen } from '../core/planet/unseen.ts';
import { PRESETS } from '../core/planet/presets.ts';
import type { ObjectKind } from '../view/objects/catalog.ts';
import { allArrived, meshesOnTheWay } from '../view/objects/library.ts';
import { eveningClock, starDirection } from '../view/sky.ts';
import { QUALITIES, type EyePose, type Quality } from '../view/stage.ts';
import { ColonyView } from '../view/view.ts';
import { buildStormAir } from '../view/weather.ts';
import { buildWorld } from '../view/world.ts';
import { Vector3 } from 'three';

interface LabRequest {
  /** A preset's id, or `r` and a number for an imagined planet. */
  planet: string;
  /** A planet that is neither a preset nor drawn at random. It takes the place of `planet`. */
  custom?: Planet;
  changes?: Partial<PlanetParameters>;
  seed?: number;
  years?: number;
  crew?: number;
  quality?: Quality['name'];
  /** The moment that decides which window the pictures are about. */
  aim?: Pick<LabShot, 'year' | 'clock' | 'sine'>;
  width: number;
  height: number;
}

export interface LabShot {
  /** 0 in orbit, 1 at the window. */
  s?: number;
  /** Stands where the eye rests on its way. */
  rest?: boolean;
  year?: number;
  /** Hour as a share of the day, or the star's height as a sine in the evening. */
  clock?: number;
  sine?: number;
  /** Optical depth of a storm, whatever the weather of that day was. */
  storm?: number;
  /** A free eye: position and target in meters around the settlement. */
  eye?: {
    from: [number, number, number];
    to: [number, number, number];
    height?: number;
    fov?: number;
  };
  /** An eye close to the first thing of a kind, or to the target house, in the space of that thing. */
  near?: {
    kind?: ObjectKind;
    from: [number, number, number];
    to: [number, number, number];
    fov?: number;
    /** Moves the picture on the screen, as a share of its size. */
    shift?: [number, number];
  };
  /** Shows the field and the rays that no eye can see, in the same scene. */
  unseen?: boolean;
  /** An eye in space, placed by the star, so that every planet shows the same phase of light. */
  space?: {
    /** Distance from the settlement, in radii of the planet. */
    radii: number;
    /** Height of the eye above the settlement's horizon, in degrees. */
    height: number;
    /** Angle around the settlement between the eye and the star, in degrees. */
    fromStar: number;
    /** Where the eye looks: 0 at the settlement, 1 at the middle of the planet. */
    toMiddle: number;
    /** Turns the eye toward the side of the star, in degrees. */
    toStar?: number;
    fov: number;
    shift: [number, number];
  };
}

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
let view: ColonyView | null = null;
let planet: Planet | null = null;
let size = { width: 960, height: 600 };

export function planetByName(name: string): Planet {
  const preset = PRESETS.find((p) => p.id === name);
  return preset ?? generatePlanet(Number(name.replace(/\D/g, '')));
}

function clockOf({ clock, sine }: Pick<LabShot, 'clock' | 'sine'>, { parameters }: Planet): number {
  if (clock !== undefined) return clock;
  return sine === undefined ? 0.8 : eveningClock(parameters, derivePlanet(parameters), sine);
}

function poseInSpace(space: NonNullable<LabShot['space']>, star: Vector3): EyePose {
  const radius = view!.radius;
  const angle = Math.atan2(star.x, star.z) + (space.fromStar * Math.PI) / 180;
  const height = (space.height * Math.PI) / 180;
  const position = new Vector3(
    Math.sin(angle) * Math.cos(height),
    Math.sin(height),
    Math.cos(angle) * Math.cos(height),
  ).multiplyScalar(space.radii * radius);
  const target = new Vector3(0, -radius * space.toMiddle, 0);
  const way = target.clone().sub(position);
  const right = way.clone().cross(new Vector3(0, 1, 0));
  const side = right.dot(star) > 0 ? -1 : 1;
  way.applyAxisAngle(right.cross(way).normalize(), (side * (space.toStar ?? 0) * Math.PI) / 180);
  return {
    position,
    target: position.clone().add(way),
    up: new Vector3(0, 1, 0),
    fieldOfView: space.fov,
    shift: space.shift,
    clearance: position.length(),
    focus: position.length(),
    height: 1,
  };
}

/**
 * Textures that the hungriest drawing step reads. Real graphics cards often stop at 16, and the
 * software renderer of the tools does not.
 */
function texturesPerProgram(): number {
  const gl = view!.stage.renderer.getContext() as WebGL2RenderingContext;
  const kinds = new Set<number>([
    gl.SAMPLER_2D,
    gl.SAMPLER_3D,
    gl.SAMPLER_CUBE,
    gl.SAMPLER_2D_SHADOW,
    gl.SAMPLER_2D_ARRAY,
    gl.SAMPLER_2D_ARRAY_SHADOW,
    gl.SAMPLER_CUBE_SHADOW,
    gl.INT_SAMPLER_2D,
    gl.UNSIGNED_INT_SAMPLER_2D,
  ]);
  let most = 0;
  for (const { program } of view!.stage.renderer.info.programs ?? []) {
    const own = program as WebGLProgram;
    let count = 0;
    for (let i = 0; i < gl.getProgramParameter(own, gl.ACTIVE_UNIFORMS); i += 1) {
      const uniform = gl.getActiveUniform(own, i);
      if (uniform && kinds.has(uniform.type)) count += uniform.size;
    }
    most = Math.max(most, count);
  }
  return most;
}

const lab = {
  load(request: LabRequest): Record<string, unknown> {
    const quality = QUALITIES[request.quality ?? 'high'];
    const base = request.custom ?? planetByName(request.planet);
    planet = { ...base, parameters: { ...base.parameters, ...request.changes } };
    const t0 = performance.now();
    const world = buildWorld(planet, quality.terrainSegments);
    const t1 = performance.now();
    const changes = request.crew === undefined ? {} : { crew: request.crew };
    const context = runColony(
      createExperiment(planet, request.seed ?? 1, changes, request.years ?? 40),
    );
    const t2 = performance.now();
    view ??= new ColonyView(canvas, quality);
    size = { width: request.width, height: request.height };
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;
    view.stage.resize(size.width, size.height, window.devicePixelRatio);
    view.setWorld(planet, world);
    view.setStormAir(planet, buildStormAir(world.look));
    view.setRun(context.state);
    if (request.aim) view.setMoment((request.aim.year ?? 20) * 365, clockOf(request.aim, planet));
    return {
      name: planet.name,
      worldMs: Math.round(t1 - t0),
      runMs: Math.round(t2 - t1),
      outcome: context.state.outcome,
      structures: context.state.structures.length,
    };
  },
  /** Loads all meshes that a picture needs. Call it before `shoot`. */
  async prepare(shot: LabShot): Promise<void> {
    do {
      await allArrived();
      this.shoot(shot);
    } while (meshesOnTheWay() > 0);
  },
  shoot(shot: LabShot): Record<string, unknown> {
    if (!view || !planet) throw new Error('Load a planet first.');
    const facts = derivePlanet(planet.parameters);
    const clock = clockOf(shot, planet);
    const t0 = performance.now();
    view.setMoment((shot.year ?? 20) * 365, clock);
    view.position = shot.s ?? 0;
    if (shot.rest) view.position = view.restOn(size.width / size.height);
    view.weather(1);
    view.stage.unseen = shot.unseen ? deriveUnseen(planet.parameters, facts) : null;
    if (shot.storm !== undefined) view.stage.setStorm(view.stage.town, shot.storm);
    const aspect = size.width / size.height;
    let pose: EyePose | undefined;
    if (shot.eye) {
      const position = new Vector3(...shot.eye.from);
      pose = {
        position,
        target: new Vector3(...shot.eye.to),
        up: new Vector3(0, 1, 0),
        fieldOfView: shot.eye.fov ?? 36,
        shift: [0, 0],
        clearance: Math.max(3, position.length() * 0.2),
        focus: position.length(),
        height: shot.eye.height ?? 0,
      };
    }
    if (shot.near) {
      const place = view.placeOf(shot.near.kind);
      if (!place) throw new Error(`Nothing of the kind "${shot.near.kind}" stands here.`);
      const at = ([x, y, z]: [number, number, number]): Vector3 =>
        new Vector3(x, y, z)
          .applyAxisAngle(new Vector3(0, 1, 0), place.heading)
          .add(new Vector3(place.x, place.y, place.z));
      const position = at(shot.near.from);
      const target = at(shot.near.to);
      pose = {
        position,
        target,
        up: new Vector3(0, 1, 0),
        fieldOfView: shot.near.fov ?? 36,
        shift: shot.near.shift ?? [0, 0],
        clearance: Math.max(1, position.distanceTo(target) * 0.3),
        focus: position.distanceTo(target),
        height: 0,
      };
    }
    if (shot.space) pose = poseInSpace(shot.space, starDirection(planet.parameters, facts, clock));
    view.render(aspect, pose);
    const gl = view.stage.renderer.getContext();
    gl.finish();
    const own = view.pose(aspect);
    return {
      ms: Math.round(performance.now() - t0),
      eye: own ? own.position.toArray().map(Math.round) : null,
      error: gl.getError(),
      triangles: view.stage.renderer.info.render.triangles,
      calls: view.stage.renderer.info.render.calls,
      textures: texturesPerProgram(),
    };
  },
};

declare global {
  interface Window {
    lab: typeof lab;
  }
}
window.lab = lab;

import { BufferAttribute, type BufferGeometry, Group, Matrix4, Mesh, Vector3 } from 'three';
import type { ColonyObject } from '../contract';
import { planRest, type Settled } from './making-order';
import { type Body, bodyOf, findParts, type Part, type Pieces } from './making-parts';
import type { Field, MakingPlan, Move, Step } from './making-ways';

export type { Box, MakingPlan, Step, Triple, Where, Window } from './making-ways';
export {
  byHand,
  drawnOut,
  fits,
  grows,
  laid,
  raised,
  rises,
  setDown,
  setFront,
} from './making-ways';

/**
 * How a building comes into being, for the whole project.
 *
 * `work` runs from 0 (bare ground) to 1 (finished and in use). Each corner has two attributes:
 * `makingTime` (comes, done, goes) and `makingFrom` (its start, as an offset from its final place,
 * in the space of the object's root). Nothing else is needed to draw any state in between, and the
 * same number run backwards takes the building down.
 */
export type Three = readonly [number, number, number];

/** The third time of a corner that stays for good. */
export const STAYS = 2;

/**
 * From 0 to 1, soft at both ends and steady in between. The steady part matters: in a wall that
 * rises, all corners that still wait then travel in one flat layer, whatever way they have to go.
 */
export function makingEase(share: number): number {
  const t = Math.min(1, Math.max(0, share));
  const near = Math.min(t, 1 - t);
  const eased = near < 0.25 ? (near * near) / 0.375 : (near - 0.125) / 0.75;
  return t < 0.5 ? eased : 1 - eased;
}

/** How much of its way a corner has behind it: 0 at its start, 1 at its final place. */
export function shareAt(time: Three, work: number): number {
  const [comes, done, goes] = time;
  const length = Math.max(done - comes, 0.0001);
  return makingEase((work - comes) / length) - makingEase((work - goes) / length);
}

/** Where a corner is at `work`. `MAKING_GLSL` says the same to a vertex shader. */
export function atWork(
  position: Three,
  time: Three,
  from: Three,
  work: number,
): [number, number, number] {
  const left = 1 - shareAt(time, work);
  return [position[0] + from[0] * left, position[1] + from[1] * left, position[2] + from[2] * left];
}

/**
 * For the vertex shader: `place = atWork(place, makingTime, makingFrom, work)`, in the space of the
 * object and before joints move it. At work = 1 it returns `place` to the last bit.
 */
export const MAKING_GLSL = /* glsl */ `
float makingEase(float share) {
  float t = clamp(share, 0.0, 1.0);
  float near = min(t, 1.0 - t);
  float eased = near < 0.25 ? near * near / 0.375 : (near - 0.125) / 0.75;
  return t < 0.5 ? eased : 1.0 - eased;
}
vec3 atWork(vec3 place, vec3 time, vec3 from, float work) {
  float span = max(time.y - time.x, 0.0001);
  float share = makingEase((work - time.x) / span) - makingEase((work - time.z) / span);
  return place + from * (1.0 - share);
}
`;

/**
 * For the fragment shader, after everything that shines is added up: nobody lives in a house that
 * still hangs on a hook, so its rooms are dark until the lamps come. At work = 1 it changes nothing.
 */
export const MAKING_LIGHT_GLSL = /* glsl */ `
float makingLight(float work) { return mix(0.12, 1.0, smoothstep(0.95, 0.99, work)); }
`;

/** What `makingOf` hands back. The attributes are on the meshes themselves. */
export interface Making {
  /** Meshes that belong to the finished object. */
  meshes: Mesh[];
  /** What stands there only while people build. Its names begin with "making-". */
  temporary: Group;
  /** How many separate parts were found. */
  parts: number;
  /** What moves how and when, for a table or a search for mistakes. */
  report: PartReport[];
}

export interface PartReport {
  mesh: string;
  /** What `stage` said while it was built, or ''. */
  stage: string;
  /** The name of the way, such as `rises`, or `rides` for what moves with its neighbor. */
  way: string;
  comes: number;
  done: number;
  middle: Three;
  sizeMeters: number;
  /** Mesh and middle of what carries it, where the order was found by itself. */
  on: string;
}

/**
 * Gives a finished object its making. The design itself is not changed. `steps` say how certain
 * parts come; the first step that names a part has it. All others follow an order of their own.
 */
export function makingOf(built: ColonyObject, plan: MakingPlan = built.making ?? {}): Making {
  const { root } = built;
  const { steps = [], temporary = [], restFrom } = plan;
  root.updateWorldMatrix(true, true);
  const toObject = new Matrix4().copy(root.matrixWorld).invert();
  // The root's own place belongs to whoever puts the object somewhere.
  const meshes: Mesh[] = [];
  root.traverse((child) => {
    if (child instanceof Mesh) meshes.push(child as Mesh);
  });
  const group = new Group();
  group.name = 'making';
  for (const mesh of temporary) {
    if (!mesh.name.startsWith('making-'))
      throw new Error(`"${mesh.name}" stands only for a while, so its name begins with "making-"`);
    group.add(mesh);
  }
  group.updateWorldMatrix(false, true);
  ownGeometries([...meshes, ...temporary]);
  const finished = meshes.map((mesh) => findParts(mesh, toObject));
  const passing = temporary.map((mesh) => findParts(mesh, new Matrix4()));
  const parts = [...finished, ...passing].flatMap(({ parts: list }) => list);
  parts.forEach((part, id) => (part.id = id));

  const settled = new Map<Part, Settled>();
  for (const step of steps) applyStep(step, parts, settled);
  const lost = passing.flatMap(({ parts: list }) => list).find((part) => !settled.has(part));
  if (lost) throw new Error(`No step says how "${lost.mesh.name}" comes and goes`);
  planRest(
    finished.flatMap(({ parts: list }) => list),
    settled,
    restFrom,
  );
  for (const pieces of [...finished, ...passing]) write(pieces, settled);
  return {
    meshes,
    temporary: group,
    parts: parts.length,
    report: parts.map((part) => reportOn(part, settled.get(part)!)),
  };
}

/** Two meshes may share a shape at two places, but each place has its own start. */
function ownGeometries(meshes: readonly Mesh[]): void {
  const seen = new Set<BufferGeometry>();
  for (const mesh of meshes) {
    if (seen.has(mesh.geometry)) mesh.geometry = mesh.geometry.clone();
    seen.add(mesh.geometry);
  }
}

function applyStep(step: Step, parts: readonly Part[], settled: Map<Part, Settled>): void {
  const chosen = parts.filter((part) => !settled.has(part) && step.takes(part));
  if (chosen.length === 0 && step.mayMiss) return;
  if (chosen.length === 0) throw new Error(`A step names no part: ${step.says}`);
  const bodies: Body[] = step.apart ? chosen.map((part) => bodyOf([part])) : [bodyOf(chosen)];
  const fields = step.fields(bodies, bodyOf(parts.filter((part) => !chosen.includes(part))));
  bodies.forEach((body, i) => {
    for (const part of body.parts) settled.set(part, { way: step.way, field: fields[i]! });
  });
}

const newMove = (): Move => ({ comes: 0, done: 1, goes: STAYS, x: 0, y: 0, z: 0 });

function write({ mesh, places, partOf, parts }: Pieces, settled: Map<Part, Settled>): void {
  const count = partOf.length;
  const time = new Float32Array(count * 3);
  const from = new Float32Array(count * 3);
  const move = newMove();
  const fields: (Field | undefined)[] = parts.map((part) => settled.get(part)?.field);
  for (let i = 0; i < count; i += 1) {
    const field = fields[partOf[i]!];
    const at = i * 3;
    if (field) field(places[at]!, places[at + 1]!, places[at + 2]!, move);
    else Object.assign(move, newMove());
    time.set([move.comes, move.done, move.goes], at);
    from.set([move.x, move.y, move.z], at);
  }
  mesh.geometry.setAttribute('makingTime', new BufferAttribute(time, 3));
  mesh.geometry.setAttribute('makingFrom', new BufferAttribute(from, 3));
}

function reportOn(part: Part, { way, field, on }: Settled): PartReport {
  let [comes, done] = [1, 0];
  const move = newMove();
  const corner = new Vector3();
  for (let i = 0; i < part.corners.length; i += Math.ceil(part.corners.length / 200)) {
    part.cornerAt(i, corner);
    field(corner.x, corner.y, corner.z, move);
    comes = Math.min(comes, move.comes);
    done = Math.max(done, move.done);
  }
  return {
    mesh: part.mesh.name,
    stage: part.stage,
    way,
    comes,
    done,
    middle: part.middle.toArray(),
    sizeMeters: part.sizeMeters,
    on: on
      ? `${on.mesh.name}@${on.middle
          .toArray()
          .map((v) => v.toFixed(2))
          .join()}`
      : '',
  };
}

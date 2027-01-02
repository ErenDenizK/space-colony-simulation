/** Many copies of one object, each with a motion of its own. */

import {
  BufferAttribute,
  BufferGeometry,
  type InstancedMesh,
  Matrix4,
  PerspectiveCamera,
  RawShaderMaterial,
} from 'three';
import { describe, expect, it } from 'vitest';
import { Copies, type Casters, type Copy, type ModelMaterials } from '../../src/view/copies.ts';
import { whileWaiting } from '../../src/view/town.ts';
import { beamOf } from '../../src/view/kept-depths.ts';
import { packMarks, TONE_ROOM } from '../../src/view/marks.ts';
import { packNeglect } from '../../src/view/neglect.ts';
import type { Arrival } from '../../src/view/objects/library.ts';
import { REST } from '../../src/view/objects/manifest.ts';
import { setOutline } from '../../src/view/objects/outline.ts';
import { Work } from '../../src/view/work.ts';
import type { ModelJoints, ObjectModel } from '../../src/view/objects/model.ts';

function modelWith(joints: Partial<ModelJoints> | null): ObjectModel {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
  geometry.setIndex([0, 1, 2]);
  geometry.addGroup(0, 3, 0);
  return {
    width: 1,
    depth: 1,
    height: 2,
    levels: [{ error: 0, mesh: { geometry, bars: false, films: false }, request: () => {} }],
    lamps: [],
    windows: [],
    stands: [],
    outside: null,
    hosted: false,
    door: null,
    joints: joints && {
      count: 1,
      strays: 0,
      motions: { turn: { seconds: 1, loops: true, moments: 10, first: 0 } },
      bones: null,
      binds: null,
      address: 5000,
      request: () => {},
      ...joints,
    },
  };
}

const material = new RawShaderMaterial();
const materials: ModelMaterials = {
  solid: material,
  torn: material,
  bars: material,
  lines: material,
  films: material,
  depth: material,
  hidden: material,
};

const camera = new PerspectiveCamera(60, 1, 0.1, 1000);
camera.position.set(0, 1, 20);
camera.updateMatrixWorld();

const copyOf = (model: ObjectModel, x: number, share: number): Copy => ({
  model,
  matrix: new Matrix4().setPosition(x, 0, 0),
  state: [0, 0, 0, 0],
  scale: 1,
  motion: { name: 'turn', share },
});

const attribute = (copies: Copies, name: string): BufferAttribute =>
  (copies.solids.children[0] as InstancedMesh).geometry.getAttribute(name) as BufferAttribute;

describe('copies of a moving object', () => {
  it('each have a moment of their own, and one can change without the others', () => {
    const model = modelWith({});
    const copies = new Copies(() => materials);
    copies.set([copyOf(model, 0, 0.12), copyOf(model, 2, 0.57)]);
    copies.choose(camera, 1000);
    const pose = attribute(copies, 'pose');
    const first = 5000 + 1;
    expect([pose.getX(0), pose.getX(1)]).toEqual([first + 2 * 1, first + 2 * 5]);
    expect(pose.getZ(0)).toBeCloseTo(0.2, 4);
    expect(pose.getZ(1)).toBeCloseTo(0.7, 4);

    const places = attribute(copies, 'state').version;
    copies.move(1, { name: 'turn', share: 0.95 });
    copies.choose(camera, 1000);
    expect([pose.getX(0), pose.getX(1)]).toEqual([first + 2 * 1, first + 2 * 9]);
    // Nothing but the moments goes to the graphics card again.
    expect(attribute(copies, 'state').version).toBe(places);
  });

  it('throw the shadow of the same moment', () => {
    const model = modelWith({});
    const copies = new Copies(() => materials);
    copies.set([copyOf(model, 0, 0.3)]);
    copies.choose(camera, 1000);
    copies.move(0, { name: 'turn', share: 0.8 });
    copies.chooseCasters(beamOf(camera), 0, 0.01);
    const shadow = copies.depths.children[0] as InstancedMesh;
    expect(shadow.count).toBe(1);
    expect((shadow.geometry.getAttribute('pose') as BufferAttribute).getX(0)).toBe(5001 + 2 * 8);
  });

  it('throw no shadow where they are narrower than a point of its map', () => {
    const copies = new Copies(() => materials);
    copies.set([copyOf(modelWith({}), 0, 0.3)]);
    const castersAt = (texel: number): number => {
      copies.chooseCasters(beamOf(camera), 0, texel);
      return copies.depths.children.reduce((sum, mesh) => sum + (mesh as InstancedMesh).count, 0);
    };
    expect([castersAt(0.01), castersAt(100)]).toEqual([1, 0]);
  });

  it('count as moving from their first change until they have rested for a while', () => {
    const model = modelWith({});
    const copies = new Copies(() => materials);
    copies.set([copyOf(model, 0, 0.3), copyOf(model, 2, 0.3)]);
    const casters = (which: Casters): number => {
      copies.chooseCasters(beamOf(camera), 0, 0.01, which);
      return copies.depths.children.reduce((sum, mesh) => sum + (mesh as InstancedMesh).count, 0);
    };
    copies.sortOut(true);
    expect([casters('all'), casters('still'), casters('moving')]).toEqual([2, 2, 0]);

    // The map has to be drawn anew where the copy stood, once.
    copies.move(1, { name: 'turn', share: 0.5 });
    expect(copies.sortOut(false).left.map(({ center }) => center.x)).toEqual([2]);
    expect([casters('still'), casters('moving')]).toEqual([1, 1]);
    copies.move(1, { name: 'turn', share: 0.6 });
    expect(copies.sortOut(false)).toEqual({ left: [], hasRested: false });

    let steps = 1;
    while (!copies.sortOut(false).hasRested && steps < 50) steps += 1;
    expect(steps).toBeLessThan(50);
    expect([casters('still'), casters('moving'), casters('rested')]).toEqual([2, 0, 1]);
    // A map that waits for its turn hears of it as well, or a wall would be missing there until then.
    expect(whileWaiting({ left: [], hasRested: true }).hasRested).toBe(true);
    expect(copies.sortOut(false)).toEqual({ left: [], hasRested: false });
    expect(casters('rested')).toBe(0);
  });

  it('wait for their motions if their bones rest in no natural pose', () => {
    const rest = { seconds: 1, loops: true, moments: 1, first: 0 };
    const joints: Partial<ModelJoints> = { motions: { [REST]: rest }, address: null };
    const model = modelWith(joints);
    let asked = 0;
    model.joints!.request = () => (asked += 1);
    const copies = new Copies(() => materials);
    copies.set([copyOf(model, 0, 0)]);
    copies.choose(camera, 1000);
    expect(copies.triangles).toBe(0);
    expect(asked).toBeGreaterThan(0);
    model.joints!.address = 5000;
    copies.choose(camera, 1000);
    expect(copies.triangles).toBe(1);
  });

  it('take no memory of their own for motions if nothing moves', () => {
    const [one, other] = [0, 1].map(() => {
      const copies = new Copies(() => materials);
      copies.set([copyOf(modelWith(null), 0, 0)]);
      copies.choose(camera, 1000);
      return (copies.solids.children[0] as InstancedMesh).geometry.attributes;
    });
    const buffer = (rows: unknown): unknown => (rows as { data?: unknown }).data ?? rows;
    for (const name of ['joint', 'origin', 'pose', 'other'])
      expect(buffer(one![name]), name).toBe(buffer(other![name]));
    expect(one!.state).not.toBe(other!.state);
  });

  it('take the program with holes only where parts are gone, and thick bars only up close', () => {
    const named = (name: string): RawShaderMaterial => new RawShaderMaterial({ name });
    const [solid, torn, bars, hidden] = ['solid', 'torn', 'bars', 'hidden'].map(named);
    const model = modelWith(null);
    const { geometry } = model.levels[0]!.mesh!;
    geometry.addGroup(0, 3, 1);
    // The last value is the square root of a share of 0.25 m, so this rope is 1 cm thick.
    const trait = new Uint8Array(12).fill(Math.round(Math.sqrt(0.02) * 255));
    geometry.setAttribute('trait', new BufferAttribute(trait, 4, true));
    model.levels[0]!.mesh!.bars = true;
    const copies = new Copies(() => ({
      ...materials,
      solid: solid!,
      torn: torn!,
      bars: bars!,
      hidden: hidden!,
    }));
    const shown = (wear: number, tone: number, perRadian: number): string[] => {
      const copy: Copy = { ...copyOf(model, 0, 0), motion: undefined, state: [0, wear, 0, tone] };
      copies.set([copy]);
      copies.choose(camera, perRadian);
      const [parts, thick] = copies.solids.children as InstancedMesh[];
      const [whole] = parts!.material as unknown as RawShaderMaterial[];
      return [whole!.name, thick!.visible ? 'bars' : 'hidden'];
    };
    const wreck = packNeglect({ neglect: 0.4, wreck: 0.5 });
    const cut = packNeglect({ neglect: 0, wreck: 0 }, { straw: 0, bare: 0.4 });
    const apart = 1 + TONE_ROOM * packMarks({ takenApart: true });
    expect(shown(0, 1, 10_000)).toEqual(['solid', 'bars']);
    expect(shown(wreck, 1, 10_000)).toEqual(['solid', 'bars']);
    expect(shown(wreck, apart, 10_000)).toEqual(['torn', 'bars']);
    expect(shown(cut, 1, 10_000)).toEqual(['torn', 'bars']);
    // From 20 m, this rope is about half a pixel wide, so only the soft line of it shows.
    expect(shown(0, 1, 1000)).toEqual(['solid', 'hidden']);
  });
});

describe('copies that show meshes for near and far', () => {
  it('send only those meshes anew that a step of the eye concerns', () => {
    const { geometry } = modelWith(null).levels[0]!.mesh!;
    const levels = [0, 0.05, 1].map((error) => ({
      error,
      mesh: { geometry, bars: false, films: false },
      request: () => {},
    }));
    const model = { ...modelWith(null), levels };
    const copies = new Copies(() => materials);
    // The second one is just near enough for the finest mesh.
    copies.set(
      [0, -15, -180, -900].map((z) => ({
        ...copyOf(model, 0, 0),
        matrix: new Matrix4().setPosition(0, 0, z),
        motion: undefined,
      })),
    );
    const shown = (z: number): { count: number; sent: number }[] => {
      const eye = camera.clone();
      eye.position.set(0, 1, z);
      eye.updateMatrixWorld();
      copies.choose(eye, 1000);
      return (copies.solids.children as InstancedMesh[]).map(({ count, instanceMatrix }) => ({
        count,
        sent: instanceMatrix.version,
      }));
    };
    const before = shown(20);
    expect(before.map(({ count }) => count)).toEqual([2, 1, 1]);
    expect(shown(20)).toEqual(before);
    const after = shown(22);
    expect(after.map(({ count }) => count)).toEqual([1, 2, 1]);
    expect(after.map(({ sent }, i) => sent > before[i]!.sent)).toEqual([true, true, false]);
  });

  it('tell where one has come, gone, or changed its shape', () => {
    const copies = new Copies(() => materials);
    const model = modelWith(null);
    const places = (balls: ReturnType<Copies['set']>): number[] =>
      balls.map(({ center }) => center.x).sort((a, b) => a - b);
    const at = (...xs: number[]): Copy[] => xs.map((x) => copyOf(model, x, 0));
    expect(places(copies.set(at(1, 2, 3)))).toEqual([1, 2, 3]);
    expect(copies.set(at(1, 2, 3))).toEqual([]);
    expect(places(copies.set(at(1, 2, 4)))).toEqual([3, 4]);
    // More than there was room for.
    expect(places(copies.set(at(1, 2, 4, 5, 6, 7)))).toEqual([5, 6, 7]);
    expect(places(copies.set(at(1)))).toEqual([2, 4, 5, 6, 7]);
    const worn = at(1).map((copy): Copy => ({ ...copy, state: [0, 0.5, 0, 0] }));
    expect(places(copies.set(worn))).toEqual([1, 1]);
    expect(places(copies.set([]))).toEqual([1]);
  });

  it('change a map of shadows only with a mesh that it asks for', () => {
    const copies = new Copies(() => materials);
    const model = modelWith(null);
    copies.set([copyOf(model, 0, 0)]);
    const beam = beamOf(camera);
    const casts = (what: Arrival): boolean => copies.castsAnew(new Set([what!]), beam, 0, 0.001);
    expect(casts(model.levels[0]!)).toBe(true);
    expect(casts({ ...model.levels[0]! })).toBe(false);
    copies.set([copyOf(model, 5000, 0)]);
    expect(casts(model.levels[0]!)).toBe(false);
  });

  it('build what the page makes itself between pictures, while a plainer mesh stands in', () => {
    const made: string[] = [];
    const raised = (name: string): ObjectModel => {
      const model = modelWith(null);
      const { mesh } = model.levels[0]!;
      const fine = {
        error: 0,
        mesh: null as typeof mesh,
        request(): void {
          made.push(name);
          this.mesh = mesh;
        },
      };
      const plain = { error: 0.1, mesh, request: () => {} };
      return Object.assign(model, { levels: [fine, plain], forget: () => {} });
    };
    const [stays, goes] = [raised('stays'), raised('goes')];
    const copies = new Copies(() => materials);
    copies.work = new Work();
    const built: unknown[] = [];
    copies.onBuilt = (level) => built.push(level);
    copies.set([copyOf(stays, 0, 0), copyOf(goes, 2, 0)]);
    copies.choose(camera, 1000);
    copies.choose(camera, 1000);
    expect(made).toEqual([]);
    expect(copies.triangles).toBe(2);
    copies.set([copyOf(stays, 0, 0)]);
    copies.work.finish();
    expect(made).toEqual(['stays']);
    expect(built).toEqual([stays.levels[0]]);
    // Tools draw single pictures, and each of them has to be whole.
    copies.work = null;
    copies.set([copyOf(stays, 0, 0), copyOf(goes, 2, 0)]);
    copies.choose(camera, 1000);
    expect(made).toEqual(['stays', 'goes']);
  });

  it('ask for finer meshes only while the eye comes closer', () => {
    const asked: number[] = [];
    const levels = [0, 0.05, 0.4].map((error) => ({
      ...modelWith(null).levels[0]!,
      error,
      mesh: error === 0.4 ? modelWith(null).levels[0]!.mesh : null,
      request: () => asked.push(error),
    }));
    const copies = new Copies(() => materials);
    const model = { ...modelWith(null), levels };
    setOutline(model, { foot: null, ends: [], contact: null, request: () => {} });
    copies.set([{ ...copyOf(model, 0, 0), motion: undefined }]);
    const look = (z: number): number[] => {
      const eye = camera.clone();
      eye.position.set(0, 1, z);
      eye.updateMatrixWorld();
      asked.length = 0;
      copies.choose(eye, 1000);
      copies.askAhead();
      return [...asked];
    };
    // From here the plainest one is good enough, and it would be at half the way.
    expect(look(700)).toEqual([0.4]);
    expect(look(400)).toEqual([0.05]);
    expect(look(500)).toEqual([]);
  });
});

describe('copies that lie still, of which a few are exchanged', () => {
  const still = (model: ObjectModel, x: number): Copy => ({
    ...{ model, matrix: new Matrix4().setPosition(x, 0, 0), scale: 1 + x / 100, motion: undefined },
    state: [7, 0, x, 1],
  });
  /** What the graphics card gets: the place of every copy in sight, in no order. */
  const placesOf = (copies: Copies): number[] => {
    copies.choose(camera, 1000);
    return copies.solids.children
      .flatMap((mesh) => {
        const { count, instanceMatrix } = mesh as InstancedMesh;
        return Array.from({ length: count }, (_, i) => instanceMatrix.array[i * 16 + 12]!);
      })
      .sort((a, b) => a - b);
  };

  it('show the same as if all of them were new', () => {
    const models = [modelWith(null), modelWith(null)];
    const all = Array.from({ length: 24 }, (_, i) => still(models[i % 2]!, i / 4 - 3));
    const [kept, anew] = [new Copies(() => materials), new Copies(() => materials)];
    // One leaves, some leave, all leave, and more come than there was room for.
    for (const [from, to] of [
      [0, 5],
      [1, 6],
      [4, 9],
      [4, 23],
      [0, 0],
      [20, 24],
      [3, 12],
    ] as const) {
      const some = all.slice(from, to);
      kept.renew(some);
      anew.set(some);
      expect(placesOf(kept)).toEqual(placesOf(anew));
      expect(placesOf(kept).length).toBe(to - from);
    }
  });

  it('write only the rows of those that have come', () => {
    const model = modelWith(null);
    const all = Array.from({ length: 12 }, (_, i) => still(model, i / 4));
    const copies = new Copies(() => materials);
    copies.renew(all.slice(0, 10));
    let read = 0;
    const watched = all.map((copy, i) => {
      if (i < 10) Object.defineProperty(copy, 'matrix', { get: () => (read += 1) });
      return copy;
    });
    copies.renew(watched.slice(1, 12));
    expect(read).toBe(0);
    expect(placesOf(copies).length).toBe(11);
  });
});

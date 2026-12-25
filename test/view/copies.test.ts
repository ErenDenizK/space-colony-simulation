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
import { Copies, type Copy, type ModelMaterials } from '../../src/view/copies.ts';
import { REST } from '../../src/view/objects/manifest.ts';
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
    doorstep: null,
    joints: joints && {
      count: 1,
      strays: 0,
      motions: { turn: { seconds: 1, loops: true, moments: 10, first: 0 } },
      bones: null,
      address: 5000,
      request: () => {},
      ...joints,
    },
  };
}

const material = new RawShaderMaterial();
const materials: ModelMaterials = {
  solid: material,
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
    copies.chooseCasters(camera, 0, 0.01);
    const shadow = copies.depths.children[0] as InstancedMesh;
    expect(shadow.count).toBe(1);
    expect((shadow.geometry.getAttribute('pose') as BufferAttribute).getX(0)).toBe(5001 + 2 * 8);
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

  it('take no more memory than before if nothing moves', () => {
    const copies = new Copies(() => materials);
    copies.set([copyOf(modelWith(null), 0, 0)]);
    copies.choose(camera, 1000);
    const { attributes } = (copies.solids.children[0] as InstancedMesh).geometry;
    expect(Object.keys(attributes).sort()).toEqual(['position', 'state']);
  });
});

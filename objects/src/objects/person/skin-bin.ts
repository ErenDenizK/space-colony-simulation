import {
  Bone,
  type BufferGeometry,
  Float32BufferAttribute,
  type Material,
  Matrix4,
  Mesh,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type Paint, PartBin } from '../../kit/shapes';
import type { Fit } from './fit';
import { type BoneName, boneIndex, BONES, type Frames } from './rig';

/** The page plays people with two bones for each corner, so the figure is made for two. */
const STRONGEST = 2;

export type Weights = readonly (readonly [bone: number, share: number])[];
export type WeightsAt = (point: Vector3) => Weights;

/**
 * Collects parts by material like the kit's bin, and also remembers which bone carries each of
 * them. Every mesh of the figure then follows one skeleton with one draw call per material.
 */
export class SkinBin {
  private readonly groups = new Map<string, BufferGeometry[]>();
  readonly skeleton: Skeleton;

  constructor(
    /** The skeleton in the pose that everything is sculpted in. */
    readonly rest: Frames,
    /** 0 is new, 1 has seen years of work. */
    readonly wear = 0,
    /** Draws every part into the bones of a child. */
    private readonly fit?: Fit,
  ) {
    const own = fit?.rest ?? rest;
    const bones = BONES.map((name) => {
      const bone = new Bone();
      bone.name = name;
      bone.matrixAutoUpdate = false;
      bone.matrix.copy(own[name]);
      return bone;
    });
    this.skeleton = new Skeleton(
      bones,
      BONES.map((name) => own[name].clone().invert()),
    );
  }

  /** Adds a part whose points are in figure space, as sculpted. */
  add(group: string, geometry: BufferGeometry, paint: Paint, carried: BoneName | WeightsAt): this {
    // The kit's bin gives the part its colors; only the bones have to be added.
    const mesh = new PartBin().add('part', geometry, paint).mesh('part', NO_MATERIAL);
    const part = mesh.geometry;
    const position = part.getAttribute('position');
    const indices = new Uint16Array(position.count * 4);
    const shares = new Float32Array(position.count * 4);
    const point = new Vector3();
    const rigid = typeof carried === 'string' ? boneIndex(carried) : -1;
    for (let i = 0; i < position.count; i += 1) {
      if (typeof carried === 'string') {
        indices[i * 4] = rigid;
        shares[i * 4] = 1;
        continue;
      }
      const weights = [...carried(point.fromBufferAttribute(position, i))]
        .sort((a, b) => b[1] - a[1])
        .slice(0, STRONGEST);
      const total = weights.reduce((sum, [, share]) => sum + share, 0);
      weights.forEach(([bone, share], slot) => {
        indices[i * 4 + slot] = bone;
        shares[i * 4 + slot] = share / total;
      });
    }
    part.setAttribute('skinIndex', new Uint16BufferAttribute(indices, 4));
    part.setAttribute('skinWeight', new Float32BufferAttribute(shares, 4));
    this.fit?.apply(part);
    const list = this.groups.get(group) ?? [];
    list.push(part);
    this.groups.set(group, list);
    return this;
  }

  /** Adds a part that is described in the space of the bone that carries it. */
  addTo(bone: BoneName, group: string, geometry: BufferGeometry, paint: Paint): this {
    const frame = new Matrix4().copy(this.rest[bone]);
    if (typeof paint !== 'function')
      return this.add(group, geometry.applyMatrix4(frame), paint, bone);
    // Paint that depends on a place or a direction means the space the part was drawn in.
    const back = frame.clone().invert();
    const [p, n] = [new Vector3(), new Vector3()];
    const local: Paint = (position, normal, index) =>
      paint(p.copy(position).applyMatrix4(back), n.copy(normal).transformDirection(back), index);
    return this.add(group, geometry.applyMatrix4(frame), local, bone);
  }

  count(): Record<string, number> {
    return Object.fromEntries(
      [...this.groups].map(([group, list]) => [
        group,
        list.reduce((sum, part) => sum + part.index!.count / 3, 0),
      ]),
    );
  }

  has(group: string): boolean {
    return this.groups.has(group);
  }

  mesh(group: string, material: Material, shadows = true): SkinnedMesh {
    const parts = this.groups.get(group);
    if (!parts) throw new Error(`No parts were added to "${group}"`);
    const mesh = new SkinnedMesh(mergeGeometries(parts), material);
    mesh.name = group;
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    // The bounds of the sculpted pose are wrong as soon as the figure moves.
    mesh.frustumCulled = false;
    mesh.bind(this.skeleton, new Matrix4());
    return mesh;
  }

  /** Moves the bones. Because the list is flat, a frame is all a bone needs. */
  pose(frames: Frames): void {
    BONES.forEach((name, i) => {
      const bone = this.skeleton.bones[i]!;
      bone.matrix.copy(frames[name]);
      bone.matrixWorldNeedsUpdate = true;
    });
  }
}

const NO_MATERIAL = new Mesh().material as Material;

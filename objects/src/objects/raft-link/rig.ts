/** Keeps apart what moves in its own way: stiff parts on nodes, and ropes between two of them. */
import {
  Bone,
  Float32BufferAttribute,
  Group,
  type Mesh,
  type Object3D,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from 'three';
import type { BuildContext } from '../../contract';
import { dressSea } from '../../kit/sea';
import { PartBin } from '../../kit/shapes';

/** How much of a movement a place on a rope follows, from 0 to 1. */
type Share = (position: Vector3) => number;

export interface Stiff {
  parts: PartBin;
  node: Group;
  /** Where the node was when its parts were built, in the space of the object. */
  pivot: Vector3;
}

interface Loose {
  parts: PartBin;
  bone: Bone;
  share: Share;
}

export class Rig {
  /** What is fixed to one of the rafts. */
  readonly fixed = new PartBin();
  private readonly stiff: Stiff[] = [];
  private readonly loose: Loose[] = [];

  /** A stiff part. It turns around `pivot`. */
  part(name: string, pivot = new Vector3()): Stiff {
    const node = new Group();
    node.name = name;
    node.position.copy(pivot);
    const one = { parts: new PartBin(), node, pivot: pivot.clone() };
    this.stiff.push(one);
    return one;
  }

  /** Ropes that follow a movement by a share that depends on the place. */
  ropes(share: Share): Loose {
    const one = { parts: new PartBin(), bone: new Bone(), share };
    this.loose.push(one);
    return one;
  }

  build(context: BuildContext): Object3D {
    const root = dressSea(this.fixed, context);
    for (const { parts, node, pivot } of this.stiff) {
      const body = dressSea(parts, context);
      body.position.copy(pivot).negate();
      node.add(body);
      // Some belong to another part, as wheels do.
      if (!node.parent) root.add(node);
    }
    const bones = [new Bone(), ...this.loose.map(({ bone }) => bone)];
    if (this.loose.length > 0) root.add(...bones);
    root.updateMatrixWorld(true);
    const skeleton = new Skeleton(bones);
    this.loose.forEach(({ parts, share }, i) => {
      for (const mesh of dressSea(parts, context).children as Mesh[])
        root.add(bound(mesh, skeleton, i + 1, share));
    });
    return root;
  }
}

/** Gives every corner a share of one bone. The first bone, which never moves, holds the rest. */
function bound(mesh: Mesh, skeleton: Skeleton, bone: number, share: Share): SkinnedMesh {
  const { geometry } = mesh;
  const position = geometry.getAttribute('position');
  const weights: number[] = [];
  const joints: number[] = [];
  const at = new Vector3();
  for (let i = 0; i < position.count; i += 1) {
    const own = Math.min(1, Math.max(0, share(at.fromBufferAttribute(position, i))));
    joints.push(bone, 0, 0, 0);
    weights.push(own, 1 - own, 0, 0);
  }
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(joints, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  const skin = new SkinnedMesh(geometry, mesh.material);
  skin.name = mesh.name;
  skin.castShadow = skin.receiveShadow = true;
  // It is measured at rest, and a rope that swings may leave that sphere.
  skin.frustumCulled = false;
  skin.bind(skeleton);
  return skin;
}

import { Bone, Color, DoubleSide, Group, Matrix4, Skeleton, SkinnedMesh } from 'three';
import { BONE_NUMBERS, BONES } from '../../body/life/figure.ts';
import type { SurfaceKit } from '../../kit/surfaces';
import { sculptLiving } from './sculpt';

export interface Dyes {
  skin: number;
  hair: number;
  top: number;
  trousers: number;
}
const SAMPLE: Dyes = { skin: 0xb98362, hair: 0x35241b, top: 0x9c6b3a, trousers: 0x46535a };

/** A figure on the stage that follows the numbers of `Household.at`. */
export class LivingPerson {
  readonly root = new Group();
  private readonly bones: Bone[];

  constructor(surfaces: SurfaceKit, version: number, dyes: Partial<Dyes> = {}) {
    const colors: Record<string, number> = { ...SAMPLE, ...dyes };
    this.bones = BONES.map((name) => {
      const bone = new Bone();
      bone.name = name;
      bone.matrixAutoUpdate = false;
      return bone;
    });
    this.root.add(...this.bones);
    // The bones already hold the motion since the rest, so nothing has to be undone.
    const skeleton = new Skeleton(
      this.bones,
      BONES.map(() => new Matrix4()),
    );
    for (const [group, geometry] of sculptLiving(version)) {
      const dye = colors[group];
      const mesh = new SkinnedMesh(
        geometry,
        surfaces.createSurface({
          vertexColors: true,
          side: DoubleSide,
          roughness: group === 'skin' ? 0.62 : 0.9,
          ...(dye !== undefined && { color: new Color(dye) }),
        }),
      );
      mesh.name = group;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.bind(skeleton, new Matrix4());
      this.root.add(mesh);
    }
  }

  /** Takes three rows of four numbers for each bone. */
  follow(numbers: Float32Array, offset = 0): void {
    this.bones.forEach((bone, i) => {
      const at = offset + i * BONE_NUMBERS;
      const n = (k: number): number => numbers[at + k]!;
      bone.matrix.set(
        ...([n(0), n(1), n(2), n(3), n(4), n(5), n(6), n(7), n(8), n(9), n(10), n(11)] as const),
        ...([0, 0, 0, 1] as const),
      );
      bone.matrixWorldNeedsUpdate = true;
    });
  }
}

import {
  Bone,
  Float32BufferAttribute,
  Group,
  Mesh,
  type MeshStandardMaterial,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
} from 'three';
import type { ColonyObject, ObjectDefinition } from '../../contract';
import { dressSea } from '../../kit/sea';
import { PartBin } from '../../kit/shapes';
import { addBar, addBooms } from './bar';
import { BACK, BAR, BOOM, placeOf } from './plan';
import { addWeed } from './weed';

/**
 * Short waves run through the field from front to back. `lift` is what they lift its front by, and
 * `long` is the length of a wave of that many seconds. Little of them is left at the back.
 */
const WAVE = { seconds: 3.5, long: 19, lift: 0.1, left: 0.25 };
/** Two waves, the second a little lower. */
const LOOP = 2 * WAVE.seconds;
/** Lines across the field that rise and fall as one. The last is where the booms meet the raft. */
const LINES = [BAR.z, 4.1, 2, -0.1, -2.2, BACK, BOOM.raft] as const;

const liftAt = (z: number, seconds: number): number => {
  const share = (BAR.z - z) / (BAR.z - BACK);
  const phase = (seconds / WAVE.seconds + (z - BAR.z) / WAVE.long) * Math.PI * 2;
  return WAVE.lift * WAVE.left ** share * (Math.sin(phase) + 0.3 * Math.sin(phase / 2 + 1));
};

/** Shares of two neighbors among the lines, for a place at z. */
function between(z: number): [first: number, second: number, share: number] {
  const here = LINES.findIndex((line) => line <= z);
  const next = here < 0 ? LINES.length - 1 : Math.max(1, here);
  const [a, b] = [LINES[next - 1]!, LINES[next]!];
  return [next - 1, next, Math.min(1, Math.max(0, (a - z) / (a - b)))];
}

/** Stiff booms hang between their two ends, and everything else gives way to each wave. */
const onEnds = (z: number): [first: number, second: number, share: number] => [
  0,
  LINES.length - 1,
  Math.min(1, Math.max(0, (BAR.z - z) / (BAR.z - BOOM.raft))),
];

/** Hangs the meshes of a group on the bones. */
function hung(group: Group, skeleton: Skeleton, shares: typeof between): SkinnedMesh[] {
  return group.children
    .filter((mesh) => mesh instanceof Mesh)
    .map((mesh) => {
      const geometry = mesh.geometry;
      const { position } = geometry.attributes;
      const [bones, weights]: [number[], number[]] = [[], []];
      for (let i = 0; i < position!.count; i += 1) {
        const [a, b, share] = shares(position!.getZ(i));
        bones.push(a, b, 0, 0);
        weights.push(1 - share, share, 0, 0);
      }
      geometry.setAttribute('skinIndex', new Uint16BufferAttribute(bones, 4));
      geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
      const skin = new SkinnedMesh(geometry, mesh.material as MeshStandardMaterial);
      skin.name = mesh.name;
      skin.castShadow = skin.receiveShadow = true;
      skin.bind(skeleton);
      return skin;
    });
}

/**
 * A field of weed that also is the breakwater of the town. A bar on floats keeps its front in place, and
 * two booms hold it off the raft. It is too light to stop the long swell and lies on it like a cloth. What
 * it takes away are the short waves that would beat against ladders and boats, and their spray.
 *
 * The origin is the still water. Waves come from +z, the raft lies 7 m behind the origin, and the length
 * lies along x.
 */
export const definition: ObjectDefinition = {
  id: 'breakwater',
  title: 'Weed field that breaks the waves',
  radiusMeters: 9,
  heightMeters: 1.4,
  atSea: { origin: 'water' },
  parameters: {
    variant: { label: 'Worn', min: 0, max: 1, step: 1, initial: 0 },
    spray: { label: 'Spray', min: 0, max: 1, step: 0.05, initial: 0.9 },
  },
  shots: {
    close: { position: [9, 6, 13], target: [0.4, 0, 0.6], fovDegrees: 50 },
    bar: { position: [6.6, 1.7, 10], target: [3.6, 0.1, 5.4], fovDegrees: 46 },
    weed: { position: [-1, 2.4, -4.6], target: [0.6, 0, 0.6], fovDegrees: 56 },
    deck: { position: [2.5, 4.2, -8], target: [0.4, 0, 1], fovDegrees: 60 },
    top: { position: [0, 20, 1], target: [0, 0, 0], fovDegrees: 50 },
    forty: { position: [14, 6, 38], target: [0, 0, 0], fovDegrees: 24 },
  },
  build: (context, { variant = 0, spray = 0.9 }): ColonyObject => {
    const shape = { isWorn: Math.round(variant) === 1, place: placeOf(spray) };
    const [soft, stiff] = [new PartBin(), new PartBin()];
    addBar(soft, shape);
    addWeed(soft, shape, context.random);
    addBooms(stiff, shape);

    const root = new Group();
    const bones = LINES.map(() => new Bone());
    root.add(...bones);
    root.updateMatrixWorld(true);
    const skeleton = new Skeleton(bones);
    const field = dressSea(soft, context);
    // Weed never dries here. On anything less smooth, the page would let salt settle and turn it gray.
    for (const mesh of field.children)
      if (mesh instanceof Mesh && mesh.name === 'cloth')
        (mesh.material as MeshStandardMaterial).roughness = 0.3;
    root.add(...hung(field, skeleton, between));
    root.add(...hung(dressSea(stiff, context), skeleton, onEnds));
    return {
      root,
      motions: {
        ride: {
          seconds: LOOP,
          loops: true,
          pose: (seconds) =>
            // The end at the raft stays where it is.
            bones.slice(0, -1).forEach((bone, i) => bone.position.setY(liftAt(LINES[i]!, seconds))),
        },
      },
    };
  },
};

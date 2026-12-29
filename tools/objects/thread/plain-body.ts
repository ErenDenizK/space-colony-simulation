/**
 * The plainest body that walks: two legs, each one tube over a hip, a knee, and an ankle. Tests use
 * it, and whoever builds a body can see here what a motion has to do.
 */

import {
  Bone,
  BoxGeometry,
  Group,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Float32BufferAttribute,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { withMotions, type MovingObject } from '../../../buildings/motion';

const THIGH = 0.42;
const SHIN = 0.42;
const HIP = 0.8;
/** Height of the ankle over the sole. */
const ANKLE = 0.06;
const ASIDE = 0.12;
const STEP_SECONDS = 1.2;
const STEP_METERS = 1.1;
/** Share of a step in which a foot stands on the ground. */
const STANCE = 0.6;
const FRONT = new Vector3(0, 0, 1);

/** Where an ankle is at a share of its step: still on the ground while the body moves over it. */
function ankleAt(share: number): Vector3 {
  const s = share - Math.floor(share);
  const reach = STEP_METERS * STANCE;
  if (s < STANCE) return new Vector3(0, ANKLE, reach / 2 - s * STEP_METERS);
  const t = (s - STANCE) / (1 - STANCE);
  const ease = t * t * (3 - 2 * t);
  return new Vector3(0, ANKLE + 0.09 * Math.sin(Math.PI * t), reach * (ease - 0.5));
}

/** The place of a bone that hangs from `top` and points at `end`. */
function along(top: Vector3, end: Vector3): Matrix4 {
  const turn = new Quaternion().setFromUnitVectors(
    new Vector3(0, -1, 0),
    end.clone().sub(top).normalize(),
  );
  return new Matrix4().compose(top, turn, new Vector3(1, 1, 1));
}

/** Thigh, shin, and foot of one leg. The knee bends toward the front. */
function legFrames(side: number, ankle: Vector3): Matrix4[] {
  const hip = new Vector3(side * ASIDE, HIP, 0);
  const foot = ankle.clone().setX(side * ASIDE);
  const way = foot.clone().sub(hip);
  const length = way.length();
  const half = (THIGH * THIGH - SHIN * SHIN + length * length) / (2 * length);
  const out = FRONT.clone().addScaledVector(way, -FRONT.dot(way) / length ** 2).normalize();
  const knee = hip
    .clone()
    .addScaledVector(way, half / length)
    .addScaledVector(out, Math.sqrt(Math.max(0, THIGH * THIGH - half * half)));
  return [along(hip, knee), along(knee, foot), new Matrix4().setPosition(foot)];
}

function buildLeg(side: number, bones: number): BoxGeometry {
  const leg = new BoxGeometry(0.1, HIP - ANKLE, 0.1, 2, 24, 2);
  leg.translate(side * ASIDE, (HIP + ANKLE) / 2, 0);
  const shoe = new BoxGeometry(0.1, ANKLE, 0.26, 2, 2, 6);
  shoe.translate(side * ASIDE, ANKLE / 2, 0.06);
  const indices: number[] = [];
  const weights: number[] = [];
  const place = leg.getAttribute('position');
  for (let i = 0; i < place.count; i += 1) {
    // The cloth bends over ten centimeters around the knee.
    const share = Math.min(1, Math.max(0, (place.getY(i) - (HIP - THIGH) + 0.05) / 0.1));
    indices.push(bones, bones + 1, 0, 0);
    weights.push(share, 1 - share, 0, 0);
  }
  for (let i = 0; i < shoe.getAttribute('position').count; i += 1) {
    indices.push(bones + 2, 0, 0, 0);
    weights.push(1, 0, 0, 0);
  }
  const both = mergeGeometries([leg, shoe]) as BoxGeometry;
  both.setAttribute('skinIndex', new Uint16BufferAttribute(indices, 4));
  both.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  return both;
}

/** Builds the body. It stands with both legs straight, and can `walk` and `stand`. */
export function plainBody(): MovingObject {
  const root = new Group();
  const bones = Array.from({ length: 6 }, (_, i) => {
    const bone = new Bone();
    bone.name = `${i < 3 ? 'left' : 'right'} ${['thigh', 'shin', 'foot'][i % 3]}`;
    bone.matrixAutoUpdate = false;
    return bone;
  });
  const pose = (ankles: readonly [Vector3, Vector3]): void =>
    ankles.forEach((ankle, i) =>
      legFrames(i === 0 ? 1 : -1, ankle).forEach((frame, k) => {
        bones[i * 3 + k]!.matrix.copy(frame);
        bones[i * 3 + k]!.matrixWorldNeedsUpdate = true;
      }),
    );
  const straight = new Vector3(0, ANKLE, 0);
  pose([straight, straight]);
  root.add(...bones);
  const legs = mergeGeometries([buildLeg(1, 0), buildLeg(-1, 3)]);
  const skin = new SkinnedMesh(legs, new MeshStandardMaterial());
  skin.bind(
    new Skeleton(
      bones,
      bones.map(({ matrix }) => matrix.clone().invert()),
    ),
    new Matrix4(),
  );
  root.add(skin);
  return withMotions(
    { root },
    {
      walk: {
        seconds: STEP_SECONDS,
        loops: true,
        meters: STEP_METERS,
        pose: (seconds) =>
          pose([ankleAt(seconds / STEP_SECONDS), ankleAt(seconds / STEP_SECONDS + 0.5)]),
      },
      stand: { seconds: 1, loops: true, pose: () => pose([straight, straight]) },
    },
  );
}

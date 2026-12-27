import { Color, type Object3D, Vector3 } from 'three';
import type { Lamp } from '../../objects/src/contract';
import { hexagon, stud } from '../../objects/src/kit/hard-space';
import { PALETTE, wornEdges } from '../../objects/src/kit/palette';
import { gridSurface, PartBin, softBox } from '../../objects/src/kit/shapes';
import { finishes } from '../power-kit/materials';
import { thinTube, v } from '../power-kit/plain';
import type { SurfaceKit } from '../../objects/src/kit/surfaces';
import { addBlade, spar, STAY_AT } from './blade';

const Z = new Vector3(0, 0, 1);
/** Tip of the sprit in front of the hub, which holds the blades against the wind. */
const SPRIT = 3.1;
const WARM = new Color(1, 0.74, 0.46);

/** A ring of points around the axis of the rotor. */
const ring = (radius: number, z: number, sides: number): Vector3[] =>
  Array.from({ length: sides }, (_, i) => {
    const angle = (i / sides) * Math.PI * 2;
    return v(Math.cos(angle) * radius, Math.sin(angle) * radius, z);
  });

/**
 * The rotor with its hub at the origin. The axis is z, and the wind comes from +z. Seen from
 * there, it turns clockwise, which is a falling `rotation.z`.
 */
export function buildRotor(
  surfaces: SurfaceKit,
  options: { wear: number; lit: number; nightness: number },
): { meshes: Object3D[]; lamps: Lamp[] } {
  const parts = new PartBin();
  addHub(parts);
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2;
    addBlade(parts, (p) => p.clone().applyAxisAngle(Z, angle), i);
  }
  addStays(parts);
  const { wear, lit, nightness } = options;
  // So high above the plain, wind and rain of grit keep it cleaner than what stands below.
  const { canvas, hard, fittings } = finishes(surfaces, { wear, dust: 0 });
  canvas.roughness = 0.8;
  const lamp = v(0, 0, SPRIT + 0.1);
  return {
    meshes: [
      parts.mesh('canvas', canvas),
      parts.mesh('hard', hard),
      parts.mesh('fittings', fittings),
      parts.mesh('glow', surfaces.createGlow(WARM, (1 + nightness * 2.6) * lit), false),
    ],
    lamps: [
      {
        position: lamp,
        target: v(0, 0, 0),
        halfAngle: 1.19,
        color: WARM,
        intensity: 0.7 * lit * nightness,
        sizeMeters: 0.3,
      },
    ],
  };
}

function addHub(parts: PartBin): void {
  const sides = 36;
  const profile: [number, number][] = [
    [0.36, -0.62],
    [0.5, -0.6],
    [0.56, -0.52],
    [0.62, -0.42],
    [0.66, -0.2],
    [0.66, 0.2],
    [0.62, 0.4],
    [0.5, 0.56],
    [0.3, 0.66],
    [0.16, 0.7],
  ];
  parts.add(
    'hard',
    gridSurface(
      profile.map(([r, z]) => ring(r, z, sides)),
      { closed: true },
    ),
    PALETTE.shell,
  );
  // The clamp that holds it on the shaft.
  parts.add(
    'hard',
    gridSurface(
      [
        [0.66, -0.13],
        [0.7, -0.115],
        [0.7, 0.115],
        [0.66, 0.13],
      ].map(([r, z]) => ring(r!, z!, sides)),
      { closed: true },
    ),
    wornEdges(PALETTE.shellDark),
  );
  for (let i = 0; i < 9; i += 1) {
    const angle = (i / 9) * Math.PI * 2 + 0.35;
    const out = v(Math.cos(angle), Math.sin(angle), 0);
    if (Math.abs(((angle - Math.PI / 2 + 7) % ((Math.PI * 2) / 3)) - 0.35) < 0.1) continue;
    parts.add(
      'fittings',
      hexagon(out.clone().multiplyScalar(0.695), out, 0.035, 0.03),
      PALETTE.steel,
    );
  }
  parts.add(
    'hard',
    thinTube([v(0, 0, 0.6), v(0, 0, 1.9), v(0, 0, SPRIT)], 0.085, 14),
    PALETTE.shellDark,
  );
  parts.add('hard', thinTube([v(0, 0, 0.62), v(0, 0, 0.92)], 0.135, 16), PALETTE.fitting);
  parts.add(
    'hard',
    thinTube([v(0, 0, SPRIT - 0.34), v(0, 0, SPRIT - 0.1)], 0.13, 16),
    PALETTE.fitting,
  );
  // A lantern at the tip. The blades are its shade.
  parts.add(
    'glow',
    thinTube([v(0, 0, SPRIT - 0.1), v(0, 0, SPRIT + 0.06)], 0.095, 14),
    PALETTE.linen,
  );
  parts.add('hard', stud(v(0, 0, SPRIT + 0.055), Z, 0.13, 0.06, 18, true), PALETTE.shellDark);
}

/** From the sprit to each blade, and from blade to blade. */
function addStays(parts: PartBin): void {
  const eyes = [0, 1, 2].map((i) =>
    spar(STAY_AT)
      .add(v(0, 0, 0.13))
      .applyAxisAngle(Z, (i / 3) * Math.PI * 2),
  );
  const head = v(0, 0, SPRIT - 0.22);
  eyes.forEach((eye, i) => {
    const out = eye.clone().setZ(0).normalize();
    const lug = head.clone().addScaledVector(out, 0.15);
    parts.add('fittings', thinTube([lug, eye], 0.017, 6), PALETTE.steel);
    const pull = eye.clone().sub(lug).normalize();
    parts.add(
      'fittings',
      thinTube(
        [lug.clone().addScaledVector(pull, 0.35), lug.clone().addScaledVector(pull, 0.75)],
        0.034,
        8,
      ),
      PALETTE.fitting,
    );
    parts.add('canvas', thinTube([eye, eyes[(i + 1) % 3]!], 0.013, 5), PALETTE.webbing);
    parts.add('hard', softBox([0.07, 0.07, 0.12], eye.toArray(), 0.02), PALETTE.fitting);
  });
}

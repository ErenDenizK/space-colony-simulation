import { Path, Shape, ShapeGeometry, Vector2, Vector3 } from 'three';
import { grabRail } from '../../kit/hard-parts';
import type { Bench } from '../../kit/hard-space';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, type PartBin, roundedRectangle, smoothstep } from '../../kit/shapes';
import { DOOR } from './form';
import { type Corner, lathe, roundedOutline, screwHead } from './smith';

export const PORT_RADIUS = 0.15;
/** Outer edge of the ring around the port, and how far it stands out of the leaf's plane. */
export const PORT_RING = { outer: 0.207, front: 0.05 } as const;
const LEAF_RADIUS = 0.27;

const Z = new Vector3(0, 0, 1);

/** A profile of [inward offset, z] turned around the leaf, smooth over its rounded corners. */
function around(profile: readonly Corner[], cornerSteps = 18): ReturnType<typeof gridSurface> {
  const line = roundedOutline(profile, { steps: 2 });
  return gridSurface(
    line.map(([inset, z]) =>
      roundedRectangle(
        DOOR.width - inset * 2,
        DOOR.height - inset * 2,
        LEAF_RADIUS - inset,
        cornerSteps,
      ).map((p) => new Vector3(p.x, p.y, z)),
    ),
    { closed: true, flip: true },
  );
}

/** The round window: a turned ring that is bolted on, a dark seal, thick glass, and its reveal. */
export function addPort(leaf: Bench, y: number, isOpen: boolean): void {
  const at = new Vector3(0, y, 0);
  const { outer, front } = PORT_RING;
  leaf.add(
    'hard',
    lathe(
      [
        [outer, -0.02],
        [outer, front - 0.018, 0.004],
        [outer - 0.006, front - 0.01, 0.004],
        [0.176, front - 0.008, 0.004],
        [0.17, front, 0.004],
        [0.15, front, 0.009],
        [0.141, front - 0.018, 0.004],
        [0.141, -0.02],
      ],
      at,
      Z,
      68,
      2,
    ),
    (_position, normal) => {
      const edge = Math.min(Math.abs(normal.z), Math.hypot(normal.x, normal.y));
      return shade(PALETTE.fitting, edge > 0.35 ? 1.7 : 1.15);
    },
  );
  // Clamped between two rubber beads, the pane can be changed from outside.
  leaf.add(
    'hard',
    lathe(
      [
        [0.143, 0.004],
        [0.143, 0.018, 0.004],
        [0.133, 0.018, 0.005],
        [0.13, 0.006],
      ],
      at,
      Z,
      48,
      1,
    ),
    PALETTE.rubber,
  );
  const bolts = 12;
  for (let i = 0; i < bolts; i += 1) {
    const angle = ((i + 0.5) / bolts) * Math.PI * 2;
    const spot = new Vector3(
      Math.cos(angle) * 0.1885,
      y + Math.sin(angle) * 0.1885,
      front - 0.0095,
    );
    const { cap, hole } = screwHead(spot, Z, 0.0068, 0.0058);
    leaf.add('fittings', cap, PALETTE.steel);
    leaf.add('hard', hole, PALETTE.rubber);
  }
  leaf.add(
    'glass',
    new ShapeGeometry(new Shape(roundedRectangle(0.284, 0.284, 0.142, 24))).translate(0, y, 0.012),
    PALETTE.linen,
  );
  // Through the thickness of the leaf it gets wider, so that one sees more of the chamber.
  leaf.add(
    'lining',
    lathe(
      [
        [0.141, 0.004],
        [0.172, -0.122, 0.006],
      ],
      at,
      Z,
      56,
    ),
    (position) =>
      blend(shade(PALETTE.shellInside, 0.5), PALETTE.shellInside, smoothstep(0, -0.12, position.z)),
  );
  if (!isOpen) return;
  leaf.add(
    'hard',
    lathe(
      [
        [0.172, -0.122],
        [0.174, -0.132, 0.004],
        [0.206, -0.132, 0.006],
        [0.21, -0.075],
      ],
      at,
      Z,
      56,
    ),
    shade(PALETTE.fitting, 1.3),
  );
}

/**
 * What one sees of the open leaf: a pressed field like the one outside, the thick rubber bead that
 * the pressure of the chamber pushes on its seat, and an upright handle to pull it shut.
 */
export function addInnerFace(parts: PartBin, leaf: Bench, portAt: number): void {
  const ochre = shade(PALETTE.accent, 0.96);
  leaf.add(
    'hard',
    around([
      [0.012, -0.098],
      [0.012, -0.112, 0.007],
      [0.03, -0.112],
      [0.032, -0.106],
    ]),
    ochre,
  );
  leaf.add(
    'hard',
    around([
      [0.028, -0.104],
      [0.028, -0.128, 0.008],
      [0.045, -0.136, 0.01],
      [0.062, -0.128, 0.008],
      [0.062, -0.104],
    ]),
    shade(PALETTE.rubber, 1.15),
  );
  leaf.add(
    'hard',
    around([
      [0.058, -0.106],
      [0.06, -0.112, 0.002],
      [0.148, -0.112, 0.012],
      [0.19, -0.076, 0.014],
      [0.21, -0.076],
    ]),
    ochre,
  );
  const field = new Shape(
    roundedRectangle(DOOR.width - 0.4, DOOR.height - 0.4, LEAF_RADIUS - 0.2, 14),
  );
  field.holes.push(
    new Path(
      roundedRectangle(0.4, 0.4, 0.2, 16)
        .map((p) => p.add(new Vector2(0, portAt)))
        .reverse(),
    ),
  );
  const plate = new ShapeGeometry(field).translate(0, 0, -0.0765);
  const normals = plate.getAttribute('normal');
  for (let i = 0; i < normals.count; i += 1) normals.setXYZ(i, 0, 0, -1);
  leaf.add('hard', plate, ochre);
  grabRail(parts, {
    ...leaf.inside({ position: [0.02, -0.33, -0.0765], facing: [0, 0, -1] }),
    length: 0.52,
    detail: 1.5,
  });
}

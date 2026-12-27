import { type BufferGeometry, ExtrudeGeometry, Shape, Vector2, Vector3 } from 'three';
import {
  crateShell,
  doorHole,
  gasStrut,
  jackFoot,
  lampStrip,
  slattedDeck,
  steps,
} from '../../kit/hard-parts';
import { blend, PALETTE } from '../../kit/palette';
import { gridSurface, lerp, place, rod, softBox } from '../../kit/shapes';
import { type AirlockForm, CRATE, DOOR, FLAP_LENGTH, HOOPS, LID_TILT, WALL } from './form';
import type { Bar } from './recess-light';
import { film } from './shade';
import type { Airlock } from './traits';

/** The crate, open at the front like a trunk, with the pressure wall deep inside it. */
export function addShell({ parts, form, traits }: Airlock): void {
  crateShell(parts, {
    at: { position: [0, form.middle, 0] },
    groups: { lining: 'porch' },
    width: CRATE.width,
    height: CRATE.height,
    depth: CRATE.front - CRATE.back,
    radius: CRATE.radius,
    wall: WALL,
    // The way goes on: through the second port one looks into the throat.
    back: 'open',
    recess: CRATE.front - DOOR.z + 0.1,
    bulkhead: {
      at: CRATE.front - DOOR.z,
      hole: doorHole(DOOR.width, DOOR.height).map((p) =>
        p.add(new Vector2(DOOR.x, form.doorMiddle - form.middle)),
      ),
    },
    hoops: HOOPS,
    rimPaint: (_position, normal) =>
      Math.min(Math.abs(normal.z), Math.hypot(normal.x, normal.y)) > 0.3
        ? blend(PALETTE.shellDark, PALETTE.steel, lerp(0.12, 0.62, traits.wear))
        : PALETTE.shellDark,
  });
  const depth = CRATE.front - DOOR.z;
  parts.add(
    'door',
    softBox(
      [CRATE.width - WALL * 2 - 0.08, 0.05, depth - 0.01],
      [0, form.floor - 0.025, DOOR.z + depth / 2],
      0.01,
    ),
    PALETTE.fitting,
  );
}

/** One half of the front. It keeps the round corners of the opening it closed. */
function flap(length: number, thickness: number, inset: number): BufferGeometry {
  const half = CRATE.width / 2 - 0.04 - inset;
  const r = CRATE.radius - inset;
  const shape = new Shape();
  shape.moveTo(-half, length - inset);
  shape.lineTo(half, length - inset);
  shape.lineTo(half, r + inset);
  shape.absarc(half - r, r + inset, r, 0, -Math.PI / 2, true);
  shape.lineTo(-half + r, inset);
  shape.absarc(-half + r, r + inset, r, -Math.PI / 2, -Math.PI, true);
  shape.closePath();
  return new ExtrudeGeometry(shape, {
    depth: thickness - 0.03,
    bevelSize: 0.015,
    bevelThickness: 0.015,
    bevelSegments: 2,
    curveSegments: 16,
  });
}

export interface Lid {
  edge: Vector3;
  along: Vector3;
  below: Vector3;
}

export const lidOf = (top: number): Lid => ({
  edge: new Vector3(0, top - 0.015, CRATE.front + 0.045),
  along: new Vector3(0, Math.sin(LID_TILT), Math.cos(LID_TILT)),
  below: new Vector3(0, -Math.cos(LID_TILT), Math.sin(LID_TILT)),
});

export const DOOR_LAMP_ALONG = 0.52;

/** Where the struts of the canopy stand: brackets on the rim of the crate and under the lid. */
function strutEnds(top: number, side: number): { from: Vector3; to: Vector3 } {
  const { edge, along, below } = lidOf(top);
  const x = side * (CRATE.width / 2 - 0.065);
  return {
    from: new Vector3(x, top - 0.72, CRATE.front),
    to: edge.addScaledVector(along, 0.86).addScaledVector(below, 0.075).setX(x),
  };
}

/** The struts as simple bars, for the shadows they throw on the door. */
export const strutBars = (form: AirlockForm): Bar[] =>
  [-1, 1].flatMap((side) => {
    const { from, to } = strutEnds(form.top, side);
    from.z += 0.042;
    to.addScaledVector(lidOf(form.top).below, 0.042);
    const joint = from.clone().lerp(to, 0.52);
    return [
      { from, to: joint, radius: 0.024 },
      { from: joint, to, radius: 0.011 },
    ];
  });

/** The upper half of the front is the canopy, the lower half is the deck before the door. */
export function addFlaps({ parts, form, traits }: Airlock): void {
  const { edge, along, below } = lidOf(form.top);
  const turn: [number, number, number] = [Math.PI / 2 - LID_TILT, 0, 0];
  parts.add('hard', place(flap(FLAP_LENGTH, 0.09, 0), edge.clone(), turn), PALETTE.shell);
  parts.add(
    'porch',
    place(flap(FLAP_LENGTH, 0.045, 0.09), edge.clone().addScaledVector(below, 0.055), turn),
    PALETTE.shellInside,
  );
  for (const side of [-1, 1]) {
    gasStrut(parts, {
      ...strutEnds(form.top, side),
      fromFacing: [0, 0, 1],
      toFacing: below,
    });
    // Three knuckles on one pin let each half of the front swing.
    for (const y of [form.top - 0.02, form.deck - 0.05])
      for (const [from, to] of [
        [-0.16, -0.075],
        [-0.069, 0.069],
        [0.075, 0.16],
      ] as const)
        parts.add(
          'fittings',
          rod(
            new Vector3(side * 0.62 + from, y, CRATE.front + 0.022),
            new Vector3(side * 0.62 + to, y, CRATE.front + 0.022),
            0.022,
            14,
          ),
          PALETTE.steel,
        );
  }
  lampStrip(parts, {
    at: {
      position: edge
        .clone()
        .addScaledVector(along, DOOR_LAMP_ALONG)
        .addScaledVector(below, 0.085)
        .setX(DOOR.x),
      facing: below,
      up: along,
    },
    length: DOOR.width,
    width: 0.1,
  });
  const z0 = CRATE.front + 0.045;
  slattedDeck(parts, {
    at: { position: [0, form.deck, z0] },
    width: CRATE.width - 0.08,
    depth: FLAP_LENGTH,
    innerRadius: CRATE.radius,
    sideRim: 0.13,
    ...(traits.wear > 0.2 && { wornAt: DOOR.x }),
  });
  // Little light gets between the boards: films right below their edges make the gaps dark lines.
  // They follow the pitch of the deck in the kit.
  const [half, first, boards] = [CRATE.width / 2 - 0.17, z0 + 0.1, 6];
  const pitch = (FLAP_LENGTH - 0.2 - 0.016) / boards;
  const dark = (x0: number, x1: number, near: number, far: number): void => {
    const row = (z: number): Vector3[] => [x0, x1].map((x) => new Vector3(x, form.deck - 0.007, z));
    parts.add('contact', gridSurface([row(near), row(far)], { flip: true }), film(0.92));
  };
  for (let i = 0; i <= boards; i += 1)
    dark(-half, half, first + i * pitch - 0.003, first + i * pitch + 0.019);
  for (const side of [-1, 1])
    dark(side * half - 0.004, side * half + 0.004, first, first + FLAP_LENGTH - 0.2);
  if (form.isBuried) return;
  // The crate is the heavy part, so it stands on feet of its own, right under its front frame.
  for (const side of [-1, 1])
    jackFoot(parts, {
      at: { position: [side * (CRATE.width / 2 - 0.42), 0, CRATE.front - 0.1] },
      height: form.base,
      plate: 0.28,
      stemRadius: 0.034,
      head: 'plate',
      footing: form.footing,
    });
  for (const side of [-1, 1])
    jackFoot(parts, {
      at: { position: [side * (CRATE.width / 2 - 0.2), 0, z0 + FLAP_LENGTH - 0.12] },
      height: form.deck - 0.07,
      plate: 0.24,
      head: 'plate',
      footing: form.footing,
    });
  steps(parts, {
    at: { position: [DOOR.x, 0, z0 + FLAP_LENGTH] },
    height: form.deck,
    width: 1.25,
    count: 1,
  });
}

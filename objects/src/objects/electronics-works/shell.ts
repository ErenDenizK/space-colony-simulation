import { type Color, ExtrudeGeometry, Shape, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { blend, PALETTE, shade } from '../../kit/palette';
import { type PartBin, place, roundedRectangle, smoothstep, softBox } from '../../kit/shapes';
import { boxLoop, contactShade, type Spot } from '../../kit/soft-parts';
import { windowBay } from '../../kit/hall/bay';
import { Nook } from '../../kit/hall/nook';
import { plainFoot } from '../../kit/hall/plain';
import { seat } from '../../kit/hall/seat';
import { Skin, tape } from '../../kit/hall/skin';
import { TrimmingBin } from '../../kit/hall/trim';
import { BODY, DECK, DOOR, EAVE, frontAt, rightAt, SLIT, SOLIDS, taut } from './form';

/** One strap for each meter, so that the skin is as even as a drum. */
const STRAPS = 34;
/** Behind they stand close where the body bends, and two or three meters apart between. */
const REAR_STRAPS = [17, 18.6, 20, 21.6, 24, 26.4, 28, 30.6, 32.2, 34] as const;
/** The lowest band is a second cloth that takes the grit which the wind drives below the body. */
const SKIRT = 0.17;

/** Grit colors the skirt, and one length of the wall is newer than the rest. */
function rearCloth(t: number, s: number): Color {
  if (s <= SKIRT) return blend(PALETTE.ballast, PALETTE.shell, 0.3);
  const isNew = t * STRAPS > 21.6 && t * STRAPS < 24;
  const dust = smoothstep(EAVE, 1, s) * 0.3;
  return blend(isNew ? PALETTE.linen : PALETTE.canvas, PALETTE.canvasSoil, dust);
}

/** A plate with round corners that lies flat. */
function plate(
  halfWidth: number,
  halfDepth: number,
  radius: number,
  thick: number,
): ExtrudeGeometry {
  return new ExtrudeGeometry(new Shape(roundedRectangle(halfWidth * 2, halfDepth * 2, radius, 6)), {
    depth: thick - 0.03,
    bevelSize: 0.015,
    bevelThickness: 0.015,
    bevelSegments: 1,
  });
}

/** A taut skin between two hard decks, on feet. */
export function addShell(parts: PartBin, footing: Footing): void {
  const straps = Array.from({ length: STRAPS + 1 }, (_, i) => i / STRAPS);
  const outside = new TrimmingBin(parts, SOLIDS);
  const options = { taut, seams: [0, 0.2, 0.4, EAVE, 0.82, 1], swellMeters: 0.1, against: SOLIDS };
  const half = STRAPS / 2;
  const front = new Skin({ ...options, straps: straps.slice(0, half + 1), detail: 0.75 });
  front.addTo(outside);
  // Behind there is no window to hold, so the cloth is one height and lies between fewer straps.
  const rear = new Skin({
    ...options,
    straps: REAR_STRAPS.map((i) => i / STRAPS),
    seams: [0, SKIRT, EAVE, 1],
    swellMeters: 0.15,
    detail: 0.8,
    dyed: rearCloth,
  });
  rear.addTo(outside);
  const skin = new Skin({ ...options, straps });
  for (const t of [...straps.slice(0, half), ...rear.options.straps.slice(0, -1)]) {
    tape(outside, skin.strapPath(t, 0, 1, 18), { width: t < 0.5 ? 0.06 : 0.09 });
    // Each strap ends in a clasp at the lower deck.
    const { point, normal } = taut(t, 0.035);
    const turn = Math.atan2(normal.x, normal.z);
    const at = point.addScaledVector(normal, 0.028).toArray();
    outside.add('fittings', softBox([0.1, 0.15, 0.035], at, 0.004, [0, turn, 0]), PALETTE.steel);
  }
  const lines: [Skin, number, number, number][] = [
    [front, 0, 0.2, 0.035],
    [front, 0, 0.4, 0.035],
    [front, 0, EAVE, 0.07],
    [front, 0, 0.82, 0.035],
    [rear, 0.5, SKIRT, 0.07],
    [rear, 0.5, EAVE, 0.09],
  ];
  for (const [cloth, from, s, width] of lines) {
    const around = Array.from({ length: half * 6 + 1 }, (_, i): Spot =>
      cloth.at(from + i / (STRAPS * 6), s, 0.004),
    );
    tape(outside, around, { width, color: shade(PALETTE.webbing, 0.95) });
  }

  windowBay(parts, {
    center: [SLIT.x, SLIT.y],
    size: [SLIT.width, SLIT.height],
    front: SLIT.front,
    back: SLIT.back,
    radius: SLIT.radius,
    bars: [-0.3, -0.1, 0.1, 0.3].map((share) => share * SLIT.width),
    room: 'room',
  });
  seat(parts, {
    center: [SLIT.x, SLIT.y],
    size: [SLIT.width, SLIT.height],
    radius: SLIT.radius,
    spotAt: frontAt,
    inside: new Vector3(SLIT.x, SLIT.y, 0),
  });
  seat(parts, {
    center: [DOOR.front - DOOR.depth / 2, (DOOR.bottom + DOOR.top) / 2],
    size: [DOOR.depth, DOOR.top - DOOR.bottom],
    radius: 0.34,
    toGround: true,
    footMeters: BODY.bottom + 0.08,
    spotAt: rightAt,
    turn: ({ x, y }) => new Vector3(0, y, x),
    inside: new Vector3(3, 2, DOOR.front - DOOR.depth / 2),
  });

  const flat: [number, number, number] = [Math.PI / 2, 0, 0];
  parts.add(
    'hard',
    place(
      plate(BODY.halfWidth + 0.05, BODY.halfDepth + 0.05, BODY.radius, 0.17),
      [BODY.x, BODY.bottom + 0.02, BODY.z],
      flat,
    ),
    PALETTE.shellDark,
  );
  parts.add(
    'hard',
    place(
      plate(BODY.halfWidth - 0.35, BODY.halfDepth - 0.35, BODY.radius - 0.35, 0.14),
      [BODY.x, BODY.bottom - 0.13, BODY.z],
      flat,
    ),
    PALETTE.fitting,
  );
  parts.add(
    'hard',
    place(
      plate(DECK.halfWidth + 0.06, DECK.halfDepth + 0.06, DECK.radius + 0.06, 0.16),
      [BODY.x, DECK.top, BODY.z],
      flat,
    ),
    PALETTE.shell,
  );
  for (const x of [-4.5, -1.5, 1.5, 4.5])
    for (const z of [-2.55, 2.75])
      addDamper(parts, footing, new Vector3(BODY.x + x, 0, BODY.z + z));
  contactShade(
    parts,
    boxLoop(
      new Vector3(BODY.x, 0, BODY.z),
      BODY.halfWidth * 2 - 1.2,
      BODY.halfDepth * 2 - 1.2,
      1.2,
    ),
    {
      reachMeters: 1.0,
      strength: 0.62,
      detail: 0.5,
      steps: 4,
    },
  );
}

/** A foot with a bellows of rubber that takes up every tremor. */
function addDamper(parts: PartBin, footing: Footing, at: Vector3): void {
  plainFoot(parts, footing, at, BODY.bottom - 0.2, 0.5);
  const bellows = new Nook(parts, 'hard', at.toArray());
  const outline: [number, number][] = Array.from({ length: 9 }, (_, i) => [
    i % 2 ? 0.17 : 0.135,
    0.16 + i * 0.032,
  ]);
  bellows.lathe(outline, [0, 0, 0], PALETTE.rubber, 16);
  bellows.box([0.44, 0.07, 0.44], [0, BODY.bottom - 0.19, 0], PALETTE.shellDark, 0.012);
}

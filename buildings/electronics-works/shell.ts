import { ExtrudeGeometry, Shape, Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { PALETTE, shade } from '../../objects/src/kit/palette';
import { lerp, type PartBin, place, roundedRectangle, softBox } from '../../objects/src/kit/shapes';
import { boxLoop, contactShade, type Spot } from '../../objects/src/kit/soft-parts';
import { windowBay } from '../hall-parts/bay';
import { Nook } from '../hall-parts/nook';
import { plainFoot } from '../hall-parts/plain';
import { seat } from '../hall-parts/seat';
import { Skin, tape } from '../hall-parts/skin';
import { TrimmingBin } from '../hall-parts/trim';
import { BODY, DECK, DOOR, EAVE, frontAt, rightAt, SLIT, SOLIDS, taut } from './form';

/** One strap for each meter, so that the skin is as even as a drum. */
const STRAPS = 34;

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
  new Skin({ ...options, straps: straps.slice(0, half + 1), detail: 0.75 }).addTo(outside);
  new Skin({ ...options, straps: straps.slice(half), detail: 0.6 }).addTo(outside);
  const skin = new Skin({ ...options, straps });
  for (const t of straps.slice(0, -1)) {
    tape(outside, skin.strapPath(t, 0, 1, 18), { width: 0.06 });
    // Each strap ends in a clasp at the lower deck.
    const { point, normal } = taut(t, 0.035);
    const turn = Math.atan2(normal.x, normal.z);
    const at = point.addScaledVector(normal, 0.028).toArray();
    outside.add('fittings', softBox([0.1, 0.15, 0.035], at, 0.004, [0, turn, 0]), PALETTE.steel);
  }
  for (const s of [0.2, 0.4, EAVE, 0.82]) {
    const around = Array.from({ length: STRAPS * 6 + 1 }, (_, i): Spot =>
      skin.at(i / (STRAPS * 6), s, 0.004),
    );
    tape(outside, around, {
      width: s === EAVE ? 0.07 : 0.035,
      color: shade(PALETTE.webbing, 0.95),
    });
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
  // A low rail around the roof deck, for whoever changes the filters.
  const rail = new Nook(parts, 'hard', [BODY.x, DECK.top, BODY.z]);
  const [w, d] = [DECK.halfWidth - 0.12, DECK.halfDepth - 0.12];
  for (const z of [-d]) {
    rail.bar([-w, 0.62, z], [w, 0.62, z], 0.022, PALETTE.steel, 7);
    rail.bar([-w, 0.34, z], [w, 0.34, z], 0.014, PALETTE.steel, 6);
    for (let i = 0; i <= 6; i += 1)
      rail.bar([lerp(-w, w, i / 6), 0, z], [lerp(-w, w, i / 6), 0.62, z], 0.02, PALETTE.steel, 6);
  }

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

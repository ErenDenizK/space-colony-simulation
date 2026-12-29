import { type BufferGeometry, Color, ExtrudeGeometry, Shape, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { crateShell } from '../../kit/hard-parts';
import { evenlyAround } from '../../kit/hard-space';
import { blend, PALETTE, shade, wornEdges } from '../../kit/palette';
import {
  type PartBin,
  place,
  profileRing,
  rod,
  roundedRectangle,
  smoothstep,
  softBox,
} from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import { alongLine } from '../../kit/hall/outline';
import { pressedField } from '../../kit/hall/lock';
import { Nook } from '../../kit/hall/nook';
import { plainStrut } from '../../kit/hall/plain';
import { Skin, tape, type Taut } from '../../kit/hall/skin';
import { plainLip, v } from '../../../../buildings/power-kit/plain';
import { TAP } from './back';
import { FRONT, MOUTH, TOWER } from './form';

/** The crate stands on its end, so its own y runs against x. */
const BACKWARD = 1;
const MIDDLE = (TOWER.top + TOWER.bottom) / 2;
const SOOT = new Color(0x3a2f28);
const BRICK = new Color(0x94694c);

/** Cloth packed around the upper half keeps the heat in. */
const COAT = { from: 4.62, to: 7.3 } as const;

const onMouth = (x: number, y: number, z: number): Vector3 =>
  v(MOUTH.x + x, MOUTH.y + y, FRONT + z);

export function addTower(parts: PartBin, footing: Footing): void {
  crateShell(parts, {
    // It stands on its end: its depth is the height, and its left side looks to the front.
    at: { position: [TOWER.x, MIDDLE, TOWER.z], facing: [0, 1, 0], turn: Math.PI / 2 },
    width: TOWER.depth,
    height: TOWER.width,
    depth: TOWER.top - TOWER.bottom,
    radius: TOWER.radius,
    front: 'closed',
    back: 'closed',
    left: [
      {
        z: MOUTH.y - MIDDLE,
        y: TOWER.x - MOUTH.x,
        width: MOUTH.height + 0.3,
        height: MOUTH.width + 0.3,
        radius: MOUTH.radius + 0.1,
      },
    ],
    // The back is braced like the lid of a pot: one wide field, and a low one beside the tap.
    right: [
      { z: 3.12 - MIDDLE, y: 0, width: 1.7, height: 4.1, radius: 0.3, isField: true },
      { z: 1.3 - MIDDLE, y: -0.75, width: 1.3, height: 2.6, radius: 0.26, isField: true },
    ],
    hoops: [TOWER.bottom + 0.16, 4.36, 7.5].map((y) => y - MIDDLE),
    hoopHalfWidth: 0.11,
    paint: (position) => {
      // Paint darkens over the mouth, where the heat comes out.
      const up = position.z + MIDDLE;
      const near = Math.exp(-(((position.y - TOWER.x + MOUTH.x) / 1.6) ** 2));
      const front = 0.25 * near * smoothstep(3.2, 3.8, up);
      if (position.x < 0) return blend(PALETTE.shell, SOOT, front);
      // Behind, smoke from the tap has drawn a tongue up the wall.
      const beside = (TOWER.x - position.y * BACKWARD - TAP.x) / 0.95;
      const smoke = Math.exp(-(beside ** 2)) * smoothstep(4.4, 1.6, up);
      return blend(PALETTE.shell, SOOT, 0.5 * smoke);
    },
  });
  // On the roof the ore dust of years lies in a field of its own.
  pressedField(
    new Nook(parts, 'hard', [TOWER.x, TOWER.top, TOWER.z], [-Math.PI / 2, 0, 0]),
    [2.5, 3.9],
    [1.1, 0, -0.03],
    blend(PALETTE.shell, PALETTE.clay, 0.28),
    0.3,
  );
  addCoat(parts);
  addMouth(parts);
  // It stands on beams, because it weighs more than all the rest.
  for (const dx of [-2.2, -0.75, 0.75, 2.2])
    parts.add(
      'hard',
      softBox([0.42, 0.34, TOWER.depth + 0.5], [TOWER.x + dx, 0.12, TOWER.z], 0.02),
      PALETTE.fitting,
    );
  const loop = boxLoop(v(TOWER.x, 0, TOWER.z), TOWER.width - 0.2, TOWER.depth + 0.3, 0.3);
  contactShade(parts, loop, { reachMeters: 0.7, strength: 0.8, detail: 0.4, steps: 3 });
  plainLip(parts, footing, loop, { height: 0.12, reach: 0.7, seed: 3 });
}

function addCoat(parts: PartBin): void {
  const outline = roundedRectangle(TOWER.width + 0.1, TOWER.depth + 0.1, TOWER.radius + 0.05, 8);
  outline.push(outline[0]!.clone());
  const around = alongLine(outline);
  const taut: Taut = (t, s) => {
    const share = ((t % 1) + 1) % 1;
    const p = around(share);
    const ahead = around((share + 0.002) % 1).sub(around((share + 0.998) % 1));
    // Drawn in a little at its upper hem.
    const y = COAT.from + s * (COAT.to - COAT.from);
    const normal = v(ahead.y, 0, -ahead.x).normalize();
    if (normal.x * p.x + normal.z * p.y < 0) normal.negate();
    return { point: v(TOWER.x + p.x, y, TOWER.z + p.y), normal };
  };
  const count = 14;
  const straps = Array.from({ length: count + 1 }, (_, i) => i / count);
  const skin = new Skin({
    taut,
    straps,
    seams: [0, 0.5, 1],
    swellMeters: 0.21,
    detail: 0.8,
    tone: (p) => {
      const near = Math.exp(-(((p.x - MOUTH.x) / 1.7) ** 2)) * smoothstep(1.5, 2.4, p.z);
      return 1 - 0.3 * near * smoothstep(6.2, 4.7, p.y);
    },
  });
  skin.addTo(parts);
  for (const [i, t] of straps.slice(0, -1).entries()) {
    tape(parts, skin.strapPath(t, 0, 1, 12), { width: 0.09 });
    const { point, normal } = taut(t, 0.09);
    const turn = Math.atan2(normal.x, normal.z);
    const at = point.addScaledVector(normal, 0.03 + 0.004 * Math.sin(i * 2));
    parts.add(
      'fittings',
      softBox([0.13, 0.13, 0.03], at.toArray(), 0.004, [0, turn, 0]),
      PALETTE.steel,
    );
  }
  for (const s of [0.012, 0.5, 0.988])
    tape(
      parts,
      Array.from({ length: count * 6 + 1 }, (_, i) => skin.at(i / (count * 6), s, 0.008)),
      { width: s < 0.1 || s > 0.9 ? 0.1 : 0.06, color: shade(PALETTE.webbing, 0.92) },
    );
}

/** Half of the plate that closed the mouth on the way here. It is a shield above it now. */
function shield(width: number, length: number, thick: number, inset: number): BufferGeometry {
  const half = width / 2 - inset;
  const r = MOUTH.radius - inset;
  const shape = new Shape();
  shape.moveTo(-half, inset);
  shape.lineTo(half, inset);
  shape.lineTo(half, length - inset - r);
  shape.quadraticCurveTo(half, length - inset, half - r, length - inset);
  shape.lineTo(-half + r, length - inset);
  shape.quadraticCurveTo(-half, length - inset, -half, length - inset - r);
  shape.closePath();
  return new ExtrudeGeometry(shape, {
    depth: thick - 0.04,
    bevelSize: 0.02,
    bevelThickness: 0.02,
    bevelSegments: 1,
    curveSegments: 8,
  });
}

function addMouth(parts: PartBin): void {
  const shape = { width: MOUTH.width, height: MOUTH.height, radius: MOUTH.radius, cornerSteps: 9 };
  parts.add(
    'hard',
    profileRing(
      shape,
      [
        [0.36, -0.03],
        [0.36, 0.2],
        [0.3, 0.27],
        [0.06, 0.27],
        [0, 0.21],
        [0, -0.04],
      ],
      onMouth,
      { closeProfile: true },
    ),
    wornEdges(PALETTE.shellDark),
  );
  // Blocks of brick line the way in, like the arch of a kiln.
  const reveal = evenlyAround(MOUTH.width - 0.02, MOUTH.height - 0.02, MOUTH.radius, 0.56);
  for (const [i, p] of reveal.entries()) {
    const inner = {
      x: Math.min(MOUTH.width / 2 - MOUTH.radius, Math.max(-MOUTH.width / 2 + MOUTH.radius, p.x)),
      y: Math.min(MOUTH.height / 2 - MOUTH.radius, Math.max(-MOUTH.height / 2 + MOUTH.radius, p.y)),
    };
    const turn = Math.atan2(p.y - inner.y, p.x - inner.x);
    for (const row of [0, 1])
      parts.add(
        'room',
        softBox([0.2, 0.53, 0.4], onMouth(p.x, p.y, -0.18 - row * 0.42).toArray(), 0.03, [
          0,
          0,
          turn,
        ]),
        shade(BRICK, 0.86 + 0.24 * ((i * 0.618 + row * 0.41) % 1)),
      );
  }
  addSpares(parts);
  // The shield over the mouth.
  const tilt = 0.2;
  const reach = 1.5;
  const lay = (geometry: BufferGeometry, drop: number): BufferGeometry =>
    place(
      geometry,
      onMouth(0, MOUTH.height / 2 + 0.36 - drop * Math.cos(tilt), 0.12 - drop * Math.sin(tilt)),
      [Math.PI / 2 + tilt, 0, 0],
    );
  const wide = MOUTH.width + 0.5;
  parts.add('hard', lay(shield(wide, reach, 0.12, 0), 0), PALETTE.shell);
  parts.add('hard', lay(shield(wide, reach, 0.06, 0.12), 0.07), BRICK);
  for (const side of [-1, 1]) {
    const x = side * (wide / 2 - 0.16);
    plainStrut(
      parts,
      onMouth(x, MOUTH.height / 2 - 0.62, 0.25),
      onMouth(x, MOUTH.height / 2 + 0.26 - reach * 0.72 * Math.sin(tilt), 0.12 + reach * 0.72),
      0.032,
    );
  }
}

/** The left wall is the largest plain one, so whatever has to stay dry hangs there. */
function addSpares(parts: PartBin): void {
  const wall = TOWER.x - TOWER.width / 2;
  for (const y of [0.62, 3.4])
    parts.add(
      'hard',
      softBox([0.09, 0.16, TOWER.depth - 1.5], [wall - 0.03, y, TOWER.z], 0.02),
      PALETTE.shellDark,
    );
  // Cloth for the next coat, rolled as it came from the ship.
  const [from, to] = [TOWER.z - 1.85, TOWER.z + 1.75];
  const at = v(wall - 0.36, 1.5, 0);
  parts.add('canvas', rod(at.clone().setZ(from), at.clone().setZ(to), 0.29, 18), PALETTE.ballast);
  for (const z of [from, to])
    for (const r of [0.2, 0.1])
      parts.add(
        'canvas',
        rod(at.clone().setZ(z - 0.012), at.clone().setZ(z + 0.012), r, 14),
        shade(PALETTE.ballast, r > 0.15 ? 0.7 : 1.05),
      );
  for (const z of [from + 0.55, (from + to) / 2, to - 0.55]) {
    parts.add(
      'canvas',
      rod(at.clone().setZ(z - 0.05), at.clone().setZ(z + 0.05), 0.302, 18),
      PALETTE.webbing,
    );
    parts.add('hard', softBox([0.42, 0.07, 0.16], [wall - 0.2, 1.17, z], 0.01), PALETTE.fitting);
    parts.add('hard', softBox([0.08, 0.34, 0.16], [wall - 0.03, 1.32, z], 0.01), PALETTE.fitting);
    parts.add('hard', softBox([0.06, 0.1, 0.12], [at.x - 0.3, 1.55, z], 0.01), PALETTE.accent);
  }
}

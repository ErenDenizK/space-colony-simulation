import { Path, Shape, ShapeGeometry, type Vector3 } from 'three';
import { PALETTE, shade } from '../../objects/src/kit/palette';
import {
  button,
  chamferedOutline,
  loftLoops,
  type PartBin,
  profileRing,
  rod,
  softBox,
} from '../../objects/src/kit/shapes';
import { ratchet, ribbon } from '../../objects/src/kit/soft-strap';
import { v } from '../power-kit/plain';
import { aroundSpar, bottomAt, MEND, SPAR } from './form';

const PAINT = shade(PALETTE.shell, 0.92);

/** The saw ran a little askew. */
const cutAt = (z: number): number => SPAR.right + 0.12 * z;

/** Holes that save weight, each as large as the web allows. */
const HOLES = [-0.98, -0.72, -0.46, -0.2, 0.06, 0.72, 0.93].map((x) => ({
  x,
  y: (SPAR.top + bottomAt(x)) / 2,
  radius: (SPAR.top - bottomAt(x)) * 0.29,
}));

/** A flange: a flat bar along the spar whose height may change on the way. */
function addFlange(parts: PartBin, topAt: (x: number) => number): void {
  const outline = chamferedOutline(SPAR.half * 2, SPAR.sheet, 0.004);
  const loops = [SPAR.left, -0.4, 0.4, SPAR.right].map((x, i) =>
    outline.map(([z, y]) => v(i === 3 ? cutAt(z) : x, topAt(x) - SPAR.sheet / 2 + y, z)),
  );
  const flange = loftLoops(
    outline.map((_, k) => loops.map((loop) => loop[k]!)).concat([loops.map((loop) => loop[0]!)]),
    { closed: false },
  );
  parts.add('hard', flange, (_p, n) =>
    shade(PAINT, Math.abs(n.y) < 0.95 && Math.abs(n.y) > 0.3 ? 1.6 : 1),
  );
  // Bare metal shows where the saw went through.
  const end = loops[3]!;
  parts.add(
    'hard',
    loftLoops([end, end.map((p) => p.clone().setX(p.x + 0.0008))], { capEnd: true, orient: false }),
    PALETTE.steel,
  );
}

/** A web with round holes. Light from the town finds its way through them. */
function addWeb(parts: PartBin, side: 1 | -1): void {
  const z = side * (SPAR.half - 0.024);
  const inset = SPAR.sheet - 0.002;
  const plate = new Shape();
  plate.moveTo(SPAR.left, bottomAt(SPAR.left) + inset);
  plate.lineTo(cutAt(z), bottomAt(SPAR.right) + inset);
  plate.lineTo(cutAt(z), SPAR.top - inset);
  plate.lineTo(SPAR.left, SPAR.top - inset);
  for (const { x, y, radius } of HOLES)
    plate.holes.push(new Path().absarc(x, y, radius, 0, Math.PI * 2, true));
  const web = new ShapeGeometry(plate, 9);
  if (side < 0) {
    const index = Array.from(web.index!.array);
    for (let i = 0; i < index.length; i += 3)
      [index[i + 1], index[i + 2]] = [index[i + 2]!, index[i + 1]!];
    web.setIndex(index);
    web.computeVertexNormals();
  }
  parts.add('hard', web.translate(0, 0, z), shade(PAINT, 0.9));
  for (const { x, y, radius } of HOLES)
    parts.add(
      'hard',
      profileRing(
        { width: radius * 2, height: radius * 2, radius, cornerSteps: 5 },
        [
          [0.011, 0],
          [0.004, 0.006],
          [-0.002, 0.006],
          [-0.004, -0.012],
        ],
        (a, b, c) => v(x + a, y + b, z + c * side),
        { orient: false },
      ),
      (_p, n) => shade(PAINT, n.z * side > 0.5 && n.z * side < 0.95 ? 1.5 : 1),
    );
}

/** The spar: two flanges, two webs, a fork at one end, and a cut at the other. */
export function addSpar(parts: PartBin): void {
  addFlange(parts, () => SPAR.top);
  addFlange(parts, (x) => bottomAt(x) + SPAR.sheet);
  addWeb(parts, 1);
  addWeb(parts, -1);
  // A wall inside, so that nobody looks through the whole length from its end.
  parts.add(
    'hard',
    softBox([0.01, 0.08, SPAR.half * 1.8], [SPAR.right - 0.1, SPAR.top - 0.05, 0], 0),
    PALETTE.rubber,
  );
  // Rivets hold the webs to the flanges. Only the ones behind and in front are ever seen.
  for (let x = SPAR.left + 0.06; x < SPAR.right - 0.05; x += 0.074)
    for (const side of [-1, 1])
      for (const y of [SPAR.top - 0.021, bottomAt(x) + 0.021])
        parts.add(
          'fittings',
          button(v(x, y, side * (SPAR.half - 0.024)), v(0, 0, side), 0.0048, 0.003, 5),
          shade(PALETTE.shell, 1.25),
        );
  addFork(parts);
}

/** The fork by which the spar was pinned to the ship. The pin now carries the lantern. */
export const PIN = v(SPAR.left - 0.052, SPAR.top - 0.085, 0);

function addFork(parts: PartBin): void {
  parts.add(
    'hard',
    softBox([0.02, 0.16, 0.3], [SPAR.left - 0.006, SPAR.top - 0.092, 0], 0.009),
    PALETTE.fitting,
  );
  for (const z of [-0.055, 0.055]) {
    const ear = Array.from({ length: 13 }, (_, i) => {
      const angle = Math.PI / 2 + (i / 12) * Math.PI;
      return v(PIN.x + Math.cos(angle) * 0.044, PIN.y + Math.sin(angle) * 0.044, 0);
    });
    const loop = [v(SPAR.left, PIN.y + 0.06, 0), ...ear, v(SPAR.left, PIN.y - 0.06, 0)];
    const at = (dz: number, shrink = 1): Vector3[] =>
      loop.map((p) =>
        p
          .clone()
          .sub(PIN)
          .multiplyScalar(shrink)
          .add(PIN)
          .setZ(z + dz),
      );
    parts.add(
      'hard',
      loftLoops([at(-0.013, 0.95), at(-0.01), at(0.01), at(0.013, 0.95)], {
        capStart: true,
        capEnd: true,
      }),
      PALETTE.fitting,
    );
  }
  parts.add('fittings', rod(v(PIN.x, PIN.y, -0.1), v(PIN.x, PIN.y, 0.1), 0.013, 10), PALETTE.steel);
}

/** Two splints and five turns of webbing: the spar once broke, and it holds. */
export function addMend(parts: PartBin): void {
  const middle = (SPAR.top + bottomAt(MEND)) / 2;
  for (const side of [-1, 1]) {
    const z = side * (SPAR.half - 0.016);
    parts.add(
      'fittings',
      softBox([0.62, 0.044, 0.016], [MEND, middle, z], 0.009, [0, 0, 0.03 * side]),
      PALETTE.steel,
    );
    for (const dx of [-0.275, -0.225, 0.225, 0.275])
      parts.add(
        'fittings',
        button(v(MEND + dx, middle, z + side * 0.008), v(0, 0, side), 0.011, 0.009, 6),
        PALETTE.fitting,
      );
  }
  for (let i = 0; i < 5; i += 1) {
    const x = MEND + (i - 2) * 0.05 + 0.006 * Math.sin(i * 2.7);
    const path = aroundSpar(x, 0.0015 + (i % 2) * 0.0035, 0.03 + 0.012 * Math.sin(i * 1.9));
    parts.add(
      'canvas',
      ribbon(path, 0.052, 0.006),
      shade(PALETTE.webbing, 1.12 + 0.1 * Math.sin(i * 2.1)),
    );
  }
  const turn = aroundSpar(MEND, 0.011);
  const behind = turn.reduce((best, spot) => (spot.normal.z < best.normal.z ? spot : best));
  ratchet(
    parts,
    { point: v(MEND + 0.012, middle + 0.004, behind.point.z), normal: v(0, 0, -1) },
    v(0, 1, 0),
    {
      width: 0.05,
    },
  );
}

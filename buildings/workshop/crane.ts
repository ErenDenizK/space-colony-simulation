import { CylinderGeometry, Vector3 } from 'three';
import { PALETTE, shade } from '../../objects/src/kit/palette';
import { lerp, type PartBin, place } from '../../objects/src/kit/shapes';
import { Nook } from '../hall-parts/nook';
import { LINTEL, MOUTH, outlineAt, outwardAt, RAIL, taut, placeOf } from './form';
import { addWheel } from './wheel';

const TROLLEY_Z = 5.75;
/** The load has swung so that its face looks out of the gate. */
const LOAD_TURN = -0.95;

/** The rail runs out of the hall as far as a rover is long, and carries what is too heavy for hands. */
export function addCrane(parts: PartBin): void {
  const { x, y, from, to } = RAIL;
  const crane = new Nook(parts, 'hard', [x, 0, 0]);
  const middle = (from + to) / 2;
  const long = to - from;
  // A beam of three plates, dark, with a bright track where the trolley runs.
  crane.box([0.26, 0.045, long], [0, y + 0.17, middle], PALETTE.fitting, 0.008);
  crane.box([0.26, 0.045, long], [0, y - 0.17, middle], PALETTE.fitting, 0.008);
  crane.box([0.045, 0.32, long], [0, y, middle], shade(PALETTE.fitting, 0.86), 0.008);
  crane.box([0.2, 0.012, long - 0.2], [0, y - 0.196, middle], PALETTE.steel);
  for (let i = 0; i < 8; i += 1)
    crane.box(
      [0.22, 0.3, 0.02],
      [0, y, lerp(from + 0.4, to - 0.5, i / 7)],
      shade(PALETTE.fitting, 1.1),
    );
  // The end stop is ochre, because heads and helmets come near it.
  crane.box([0.34, 0.46, 0.12], [0, y, to + 0.05], PALETTE.accent, 0.03);
  crane.box([0.18, 0.14, 0.1], [0, y - 0.1, to - 0.08], PALETTE.rubber, 0.03);
  // It hangs from the lintel and from the hoops behind.
  crane.box(
    [0.5, 0.1, 0.36],
    [0, LINTEL.y - LINTEL.height / 2 - 0.02, MOUTH.z - 0.06],
    PALETTE.shellDark,
    0.012,
  );
  const hoop = taut(placeOf(0.5), 0.45).point;
  crane.bar([0, y + 0.18, 0.5], [0, hoop.y - 0.4, 0.5], 0.035, PALETTE.steel, 7);

  // Two rods from the shoulders of the frame hold its far end.
  const tip = new Vector3(0, y + 0.2, to - 0.35);
  for (const s of [0.385, 0.56]) {
    const { x: ox, y: oy } = outlineAt(s);
    const out = outwardAt(s);
    const top = new Vector3(MOUTH.x + ox + out.x * 0.1 - x, oy + out.y * 0.1, MOUTH.z + 0.24);
    crane.bar(top.toArray(), tip.toArray(), 0.03, PALETTE.fitting, 8);
    const at = (u: number): Vector3 => top.clone().lerp(tip, u);
    crane.bar(at(0.42).toArray(), at(0.53).toArray(), 0.05, PALETTE.steel, 8);
    crane.box([0.24, 0.2, 0.12], top.toArray(), PALETTE.shellDark, 0.012);
  }
  crane.box([0.2, 0.14, 0.3], [0, y + 0.23, to - 0.35], PALETTE.shellDark, 0.012);

  addHoist(crane, y);
}

function addHoist(crane: Nook, railY: number): void {
  const trolley = crane.nook([0, railY - 0.17, TROLLEY_Z]);
  for (const side of [-1, 1]) {
    trolley.box([0.03, 0.36, 0.5], [side * 0.17, -0.06, 0], PALETTE.shell, 0.012);
    for (const z of [-0.16, 0.16])
      trolley.add(
        place(
          new CylinderGeometry(0.075, 0.075, 0.06, 14),
          [side * 0.13, 0.07, z],
          [0, 0, Math.PI / 2],
        ),
        PALETTE.steel,
      );
  }
  trolley.box([0.42, 0.3, 0.56], [0, -0.36, 0], PALETTE.shell, 0.05);
  trolley.add(
    place(new CylinderGeometry(0.17, 0.17, 0.36, 18), [0.3, -0.38, 0], [0, 0, Math.PI / 2]),
    PALETTE.shellDark,
  );
  trolley.box([0.43, 0.09, 0.4], [0, -0.38, 0], PALETTE.accent, 0.012);
  // Two falls of chain, a hook, and slings around a wheel on its way to a rover.
  const drop = -1.62;
  for (const x of [-0.05, 0.05])
    trolley.bar([x, -0.5, 0], [x * 0.7, drop, 0], 0.014, PALETTE.steel, 6);
  trolley.box([0.15, 0.24, 0.12], [0, drop - 0.06, 0], PALETTE.accent, 0.03);
  trolley.cord(
    [
      [0, drop - 0.17, 0],
      [0, drop - 0.28, 0],
      [0.06, drop - 0.36, 0],
      [0.02, drop - 0.43, 0],
      [-0.05, drop - 0.38, 0],
    ],
    0.022,
    PALETTE.steel,
    7,
  );
  // The handset hangs where a hand finds it.
  trolley.cord(
    [
      [0.22, -0.42, 0.18],
      [0.55, -0.9, 0.3],
      [0.62, -1.9, 0.32],
      [0.6, -2.65, 0.32],
    ],
    0.012,
    PALETTE.rubber,
    5,
  );
  trolley.box([0.08, 0.24, 0.07], [0.6, -2.76, 0.32], PALETTE.accent, 0.02);
  const load = trolley.nook([0, drop - 1.42, 0], LOAD_TURN);
  addWheel(load);
  for (const x of [-0.2, 0.2])
    trolley.nook([0, 0, 0], LOAD_TURN, 'canvas').cord(
      [
        [0, drop - 0.4, 0],
        [x, drop - 0.86, 0],
        [x * 1.15, drop - 1.42, 0.6],
        [x, drop - 2.0, 0],
        [x * 1.15, drop - 1.42, -0.6],
        [x, drop - 0.86, 0],
      ],
      0.018,
      PALETTE.webbing,
      5,
    );
}

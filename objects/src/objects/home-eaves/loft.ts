import { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  chamferedOutline,
  lerp,
  place,
  rod,
  rope,
  softBox,
  sweepInPlane,
  turned,
} from '../../kit/shapes';
import { liddedCrate, slabs } from '../../kit/worn';
import { dune, pressed, sheet } from '../../kit/yard';
import { byWeight, type House } from './form';
import { cane, ticks } from './shapes';
import { at } from './things';
import { BEAM, BIRCH, ICE, SAGE } from './tints';

/**
 * What the roof is good for, seen from its ends and from behind. The settlers built it as they
 * remembered roofs, and then found that the space under it was the best store they had. So a beam
 * of a hoist looks out of the high gable, and stores lie on the lids of the cabins.
 */
export function addLoft(house: House, top: number): void {
  const y = top + (house.form.wishes.isFrigid ? 0.23 : 0.13);
  addBulkhead(house, y);
  addBoards(house, y);
  addStores(house, y);
  addHoist(house);
  addLockSides(house);
  addVent(house, y);
  addMendedField(house);
  if (house.form.wishes.isFrigid) addSnowGuard(house);
  else addCistern(house);
}

const UP = at(0, 1, 0);
/** The coat of the cabin in deep cold. */
export const QUILT = blend(PALETTE.canvas, PALETTE.canvasSoil, 0.25);
/** The ridge runs here, and so does everything that hangs from it. */
const RIDGE_Z = -0.35;
/** People climb beside the load and not under it. */
const LADDER_Z = 1.25;

const lay = ({ parts, form }: House, places: readonly (readonly [number, number])[]): void =>
  slabs(parts, places, { color: form.wishes.isIce ? ICE : PALETTE.shellInside });

const endOf = ({ form }: House): number => form.second?.to ?? form.right;
/** How far a wall of ice before the end keeps everything away from it. */
const awayOf = ({ form }: House): number => (form.coat ? form.coat + 0.24 : 0.2);

/** The end of the cabin that the wind comes to: fields pressed into it, and a ladder to the loft. */
function addBulkhead(house: House, loftY: number): void {
  const { parts, form } = house;
  const { floor } = form;
  const x = endOf(house) + 0.05;
  const right = at(0, 0, -1);
  const color = shade(form.wishes.isFrigid ? QUILT : SAGE, 0.9);
  const fields = [
    [-1.32, 0.86, 0.5, 2.3],
    [0.62, 1.02, 1.55, 2.3],
    [0.62, 1.02, 0.5, 1.35],
  ] as const;
  for (const [z, wide, low, high] of form.coat ? [] : fields)
    parts.add(
      'hard',
      pressed(at(x, floor + (low + high) / 2, z), right, UP, [wide, high - low], 0.035),
      color,
    );
  const out = endOf(house) + awayOf(house);
  for (const side of [-1, 1])
    parts.add(
      'hard',
      rod(
        at(out, 0.02, LADDER_Z + side * 0.21),
        at(out, loftY + 0.75, LADDER_Z + side * 0.21),
        0.024,
        6,
      ),
      PALETTE.shellDark,
    );
  for (const y of ticks(0.3, loftY + 0.02, 0.3))
    parts.add(
      'hard',
      rod(at(out, y, LADDER_Z - 0.21), at(out, y, LADDER_Z + 0.21), 0.016, 5),
      PALETTE.steel,
    );
}

/** Boards over the pads, so that nothing presses on them. */
function addBoards({ parts, form }: House, y: number): void {
  const { left, right, second } = form;
  const spans = [{ from: left + 0.15, to: right - 0.1 }, ...(second ? [second] : [])];
  for (const { from, to } of spans) {
    for (const [i, z] of [-1.15, -0.72, -0.29, 0.14, 0.57].entries())
      parts.add(
        'hard',
        softBox([to - from + 0.12 * Math.sin(i * 2.6), 0.035, 0.4], [(from + to) / 2, y, z], 0),
        shade(BIRCH, 0.86 + 0.05 * Math.sin(i * 1.9)),
      );
    for (const x of [from + 0.35, to - 0.35])
      parts.add('hard', softBox([0.12, 0.09, 2.2], [x, y - 0.06, -0.29], 0), PALETTE.shellDark);
  }
}

/** Matting of the voyage, rolled up: one sees the turns at its end. */
function roll({ parts }: House, middle: Vector3, radius: number, long: number, tone: number): void {
  const color = shade(blend(PALETTE.canvas, PALETTE.canvasSoil, tone), 0.98);
  const shape: [number, number][] = [
    [radius * 0.3, -long / 2 + 0.05],
    [radius * 0.34, -long / 2 + 0.005],
    [radius * 0.62, -long / 2 + 0.035],
    [radius * 0.68, -long / 2],
    [radius * 0.94, -long / 2 + 0.02],
    [radius, -long / 2 + 0.06],
    [radius, long / 2 - 0.06],
    [radius * 0.94, long / 2 - 0.02],
    [radius * 0.68, long / 2],
    [radius * 0.62, long / 2 - 0.035],
    [radius * 0.34, long / 2 - 0.005],
    [radius * 0.3, long / 2 - 0.05],
  ];
  parts.add('hard', place(turned(shape, [0, 0, 0], 14), middle, [0, 0, Math.PI / 2]), color);
  for (const dx of [-long * 0.27, long * 0.27])
    parts.add(
      'hard',
      place(
        turned(
          [
            [radius + 0.01, -0.03],
            [radius + 0.01, 0.03],
          ],
          [0, 0, 0],
          14,
        ),
        middle.clone().add(at(dx, 0, 0)),
        [0, 0, Math.PI / 2],
      ),
      PALETTE.webbing,
    );
}

/** Crates toward the hoist, rolls toward the lock. In deep cold there is more to roll out. */
function addStores(house: House, y: number): void {
  const { parts, form } = house;
  const end = endOf(house);
  const crate = (
    x: number,
    up: number,
    z: number,
    size: readonly [number, number, number],
    turn: number,
    color = PALETTE.shell,
  ) => liddedCrate(parts, { foot: at(x, y + 0.02 + up, z), size, turnRadians: turn, color });
  crate(end - 0.6, 0, -0.72, [0.98, 0.56, 0.72], 0.05, blend(PALETTE.shell, SAGE, 0.4));
  crate(
    end - 0.68,
    0.59,
    -0.66,
    [0.72, 0.36, 0.55],
    -0.12,
    blend(PALETTE.canvas, PALETTE.ballast, 0.6),
  );
  roll(house, at(end - 0.75, y + 0.27, 0.2), 0.25, 1.3, 0.35);
  if (form.wishes.isFrigid) roll(house, at(end - 0.7, y + 0.27, 0.72), 0.25, 1.4, 0.1);
  const { left } = form;
  roll(house, at(left + 0.85, y + 0.24, -0.5), 0.22, 1.5, 0.15);
  roll(house, at(left + 0.95, y + 0.24, -0.04), 0.22, 1.45, 0.5);
  if (form.wishes.isFrigid) roll(house, at(left + 0.9, y + 0.62, -0.28), 0.22, 1.4, 0.75);
  else
    crate(
      left + 0.85,
      0,
      0.55,
      [1.1, 0.34, 0.5],
      0,
      blend(PALETTE.shell, PALETTE.shellInside, 0.35),
    );
}

/**
 * The beam that looks out of the gable. What one pair of hands lifts with the same block is large
 * on a light world and small on a heavy one.
 */
function addHoist(house: House): void {
  const { parts, form } = house;
  const { roof, frame, wishes } = form;
  const end = endOf(house);
  const under = (x: number): number =>
    roof.heightAt(Math.min(x, roof.reach - 0.05), RIDGE_Z, -0.05 - frame) - 0.13;
  const tip = Math.min(roof.reach + 0.38, 7.08);
  const inner = end - 1.1;
  const slope = (under(roof.reach) - under(inner)) / (roof.reach - inner);
  const beamY = (x: number): number => under(inner) - 0.02 + slope * (x - inner);
  const thick = byWeight(wishes, 0.13, 0.17, 0.26);
  parts.add(
    'hard',
    sweepInPlane(
      [at(inner, beamY(inner), RIDGE_Z), at(tip, beamY(tip), RIDGE_Z)],
      at(0, 0, 1),
      chamferedOutline(thick, thick * 1.35, 0.016),
    ),
    shade(BEAM, 1.1),
  );
  parts.add(
    'hard',
    softBox([0.05, thick * 1.7, thick * 1.35], [tip, beamY(tip), RIDGE_Z], 0.012),
    PALETTE.shellDark,
  );

  const [wide, high, deep] = byWeight<[number, number, number]>(
    wishes,
    [0.98, 0.66, 0.56],
    [0.72, 0.48, 0.48],
    [0.44, 0.3, 0.36],
  );
  const x = tip - 0.26;
  const hook = byWeight(wishes, 2.75, 2.3, 1.75) + form.floor - 0.58;
  const block = at(x, beamY(x) - thick * 0.7 - 0.14, RIDGE_Z);
  for (const y of [block.y, hook + 0.12])
    parts.add(
      'hard',
      place(
        turned(
          [
            [0.09, -0.05],
            [0.12, -0.035],
            [0.12, 0.035],
            [0.09, 0.05],
          ],
          [0, 0, 0],
          12,
        ),
        at(x, y, RIDGE_Z),
        [Math.PI / 2, 0, 0],
      ),
      PALETTE.shellDark,
    );
  // The heavier the world, the more falls of rope share the load.
  const falls = byWeight(wishes, 1, 2, 4);
  for (let i = 0; i < falls; i += 1) {
    const z = RIDGE_Z + (falls > 1 ? lerp(-0.1, 0.1, i / (falls - 1)) : 0);
    parts.add('hard', rod(at(x, block.y, z), at(x, hook + 0.12, z), 0.014, 5), PALETTE.rope);
  }
  const foot = at(x, hook - 0.42 - high, RIDGE_Z);
  liddedCrate(parts, {
    foot,
    size: [wide, high, deep],
    turnRadians: Math.PI / 2 + 0.16,
    color: blend(PALETTE.shell, SAGE, 0.35),
    lid: PALETTE.shellInside,
  });
  for (const side of [-1, 1])
    parts.add(
      'hard',
      cane(
        [
          at(x, hook, RIDGE_Z),
          foot.clone().add(at(side * 0.03, high + 0.04, side * wide * 0.42)),
          foot.clone().add(at(side * 0.05, 0.02, side * (wide / 2 + 0.03))),
        ],
        0.013,
        5,
        2,
      ),
      PALETTE.webbing,
    );

  const away = awayOf(house);
  // The free end runs over a second wheel to a drum on the wall, where a hand turns it.
  const drum = at(end + away + 0.04, form.floor + 0.72, -1.05);
  const wheel = at(end + away + 0.04, beamY(end + away + 0.04) - thick * 0.8, RIDGE_Z - 0.03);
  parts.add('hard', rope([block, wheel, drum.clone().add(at(0, 0.1, 0))], 0.013, 5), PALETTE.rope);
  parts.add(
    'hard',
    place(
      turned(
        [
          [0.17, -0.17],
          [0.17, -0.13],
          [0.09, -0.12],
          [0.09, 0.12],
          [0.17, 0.13],
          [0.17, 0.17],
        ],
        [0, 0, 0],
        14,
      ),
      drum,
      [Math.PI / 2, 0, 0],
    ),
    PALETTE.shellDark,
  );
  const crank = drum.clone().add(at(0, 0, -0.23));
  parts.add('hard', rod(drum, crank, 0.022, 6), PALETTE.steel);
  parts.add('hard', rod(crank, crank.clone().add(at(0.06, 0.24, 0)), 0.018, 6), PALETTE.steel);
  parts.add(
    'hard',
    rod(crank.clone().add(at(0.06, 0.24, 0)), crank.clone().add(at(0.06, 0.24, -0.15)), 0.026, 7),
    PALETTE.accent,
  );
  if (house.footing === 'deck') return;
  lay(house, [
    [x - 0.05, RIDGE_Z + 0.05],
    [x - 0.2, RIDGE_Z + 0.75],
  ]);
}

/** The lock is a crate, and shows how it was pressed. Its pump breathes through a grille behind. */
function addLockSides({ parts, form }: House): void {
  const { door, floor } = form;
  const color = blend(PALETTE.canvas, PALETTE.shell, 0.3);
  const side = door.x - 0.86;
  for (const [z, y, wide, high] of [
    [door.z - 1.95, 1.08, 0.78, 1.72],
    [door.z - 0.83, 0.52, 1.1, 0.6],
    [door.z - 0.83, 1.86, 1.1, 0.24],
  ] as const)
    parts.add(
      'hard',
      pressed(at(side + 0.004, floor + y, z), at(0, 0, 1), UP, [wide, high], 0.03),
      color,
    );
  const back = door.z - 2.6;
  const grille = at(door.x - 0.12, floor + 1.32, back);
  const face = (shape: [number, number][], sides: number, paint = PALETTE.shellDark): void => {
    parts.add('hard', place(turned(shape, [0, 0, 0], sides), grille, [-Math.PI / 2, 0, 0]), paint);
  };
  face(
    [
      [0.44, -0.02],
      [0.44, 0.1],
      [0.38, 0.13],
      [0.35, 0.1],
      [0.34, 0.02],
    ],
    24,
  );
  face(
    [
      [0.12, 0.03],
      [0.12, 0.1],
      [0.08, 0.12],
    ],
    12,
    PALETTE.shell,
  );
  for (let i = 0; i < 7; i += 1) {
    const angle = (i / 7) * Math.PI * 2;
    parts.add(
      'hard',
      softBox([0.25, 0.14, 0.012], [0, 0, 0], 0, [0.75, 0, 0])
        .translate(0.23, 0, 0)
        .rotateZ(angle)
        .translate(grille.x, grille.y, back - 0.05),
      PALETTE.shell,
    );
  }
  parts.add(
    'hard',
    pressed(at(door.x, floor + 0.42, back + 0.004), at(-1, 0, 0), UP, [1.3, 0.5], 0.03),
    color,
  );
}

/** Rings of a hose that can be bent, from the air unit on the lid of the cabin to the pipe. */
function addHose({ parts }: House, from: Vector3, to: Vector3, radius: number): void {
  const bow = from
    .clone()
    .lerp(to, 0.5)
    .add(at(0.16, 0, 0.12));
  const path = [
    from,
    from
      .clone()
      .lerp(bow, 0.5)
      .add(at(0.05, 0.03, 0.03)),
    bow,
    to,
  ];
  parts.add('hard', cane(path, radius, 10, 4), PALETTE.webbing);
  for (let i = 1; i < 6; i += 1) {
    const [a, b] = [path[Math.floor(i / 2)]!, path[Math.floor(i / 2) + 1]!];
    const p = a.clone().lerp(b, (i % 2) * 0.5 + 0.12);
    const along = b.clone().sub(a).setLength(0.02);
    parts.add(
      'hard',
      rod(p.clone().sub(along), p.add(along), radius + 0.016, 10),
      PALETTE.shellDark,
    );
  }
}

/**
 * Air that was breathed leaves through the roof, above the ridge, where the wind takes it. The unit
 * that cleans the air stands on the lid of the cabin, and its hose shows below the roof.
 */
function addVent(house: House, loftY: number): void {
  const { parts, form } = house;
  const { roof, wishes, second } = form;
  const x = second ? -2.15 : -2.2;
  const z = -1.3;
  const radius = wishes.isFrigid ? 0.2 : 0.145;
  const collar = roof.heightAt(x, z, 0.05);
  const top = roof.at(x, roof.crest).y + byWeight(wishes, 0.95, 0.7, 0.45);
  const pipe = top - collar + 0.55;
  parts.add(
    'hard',
    turned(
      [
        [radius + 0.02, 0],
        [radius + 0.02, 0.3],
        [radius + 0.13, 0.32],
        [radius + 0.1, 0.56],
        [radius + 0.02, 0.62],
        [radius, 0.62],
        [radius, pipe * 0.62],
        [radius + 0.025, pipe * 0.62 + 0.01],
        [radius + 0.025, pipe * 0.62 + 0.07],
        [radius, pipe * 0.62 + 0.08],
        [radius, pipe],
      ],
      [x, collar - 0.55, z],
      18,
    ),
    blend(PALETTE.steel, PALETTE.shellDark, 0.35),
  );
  parts.add(
    'hard',
    turned(
      [
        [radius * 0.8, 0],
        [radius * 0.8, 0.12],
        [radius * 2, 0.1],
        [radius * 2.05, 0.13],
        [radius * 1.1, 0.25],
        [0.03, 0.29],
      ],
      [x, top, z],
      18,
    ),
    PALETTE.shellDark,
  );
  const unit = at(x + 0.05, loftY, -1.05);
  const high = Math.min(0.4, (collar - 0.55 - loftY) * 0.6);
  if (high > 0.12) {
    parts.add(
      'hard',
      softBox([0.7, high, 0.6], [unit.x, loftY + high / 2, unit.z], 0.04),
      PALETTE.shellInside,
    );
    addHose(house, unit.setY(loftY + high - 0.02), at(x, collar - 0.52, z), radius * 0.92);
  }
  addRoofLadder(house, x - 0.62);
  // A board across the slope, to stand on while one works at the cap.
  const s = roof.shareAtZ(x, z - 0.32);
  parts.add('hard', softBox([1.25, 0.05, 0.3], roof.at(x - 0.3, s, 0.2).toArray(), 0.012), BIRCH);
}

/**
 * A storm took the shingles here, and birch does not grow outside. So four sheets of the ship lie
 * on this part of the slope, no two of one width, each lapping over the one below it.
 */
function addMendedField({ parts, form }: House): void {
  const { roof, second, wishes } = form;
  const from = second ? second.from + 0.2 : 2.9;
  const rows = [
    { low: 0.9, high: 0.53, widths: [1.45, 0.95], start: 0.25 },
    { low: 0.56, high: 0.2, widths: [0.8, 1.7], start: 0 },
  ];
  const paints = [
    blend(SAGE, PALETTE.canvas, 0.25),
    blend(PALETTE.canvas, PALETTE.shellInside, 0.5),
    PALETTE.shellInside,
    shade(SAGE, 0.94),
  ];
  const share = (v: number): number => lerp(roof.crest, 1, v);
  const lift = wishes.isFrigid ? 0.13 : 0.1;
  let index = 0;
  rows.forEach(({ low, high, widths, start }, r) => {
    let x = from + start;
    for (const wide of widths) {
      const paint = paints[index]!;
      const [x0, x1] = [x + 0.012, x + wide - 0.012];
      const columns = [0, 0, 0.5, 1, 1];
      const lines = [-0.02, 0, 0.25, 0.5, 0.75, 1];
      const field = lines.map((t, i) =>
        columns.map((u, c) => {
          const isEdge = i === 0 || c === 0 || c === columns.length - 1;
          const v = lerp(low, high, Math.max(0, t));
          return roof.at(lerp(x0, x1, u), share(v), isEdge ? 0.01 : lift + 0.03 * r);
        }),
      );
      parts.add('hard', sheet(field, at(0, 1, -0.6)), paint);
      // Standing seams, where two strips were folded over each other. They run down with the rain.
      const seams = wide > 1.2 ? [0.02, 0.36, 0.98] : [0.02, 0.98];
      for (const u of seams)
        parts.add(
          'hard',
          rope(
            lines
              .slice(1)
              .map((t) =>
                roof.at(lerp(x0, x1, u), share(lerp(low, high, t)), lift + 0.03 * r + 0.012),
              ),
            0.024,
            5,
          ),
          shade(paint, 0.88),
        );
      x += wide;
      index += 1;
    }
  });
}

/** It hangs on two hooks over the ridge and ends above the gutter, so that it never wears on it. */
function addRoofLadder(house: House, x: number): void {
  const { parts, form } = house;
  const { roof, wishes } = form;
  const path = Array.from({ length: 10 }, (_, i) =>
    roof.at(x, lerp(roof.crest + 0.015, 0.955, i / 9), 0.13).setX(x),
  );
  const over = [-0.05, -0.02, 0].map((ds) => roof.at(x, roof.crest + ds, 0.2).setX(x));
  const half = byWeight(wishes, 0.2, 0.22, 0.26);
  const thick = byWeight(wishes, 0.024, 0.028, 0.04);
  for (const side of [-1, 1])
    parts.add(
      'hard',
      rope(
        path.map((p) => p.clone().setX(x + side * half)),
        thick,
        6,
      ),
      PALETTE.shellInside,
    );
  for (const side of [-1, 1])
    parts.add(
      'hard',
      rope(
        [...over, path[0]!].map((p) => p.clone().setX(x + side * half)),
        thick,
        6,
      ),
      PALETTE.steel,
    );
  let toGo = 0.2;
  for (let i = 0; i + 1 < path.length; i += 1) {
    const [a, b] = [path[i]!, path[i + 1]!];
    const long = a.distanceTo(b);
    for (; toGo < long; toGo += 0.31) {
      const p = a.clone().lerp(b, toGo / long);
      parts.add(
        'hard',
        rod(p.clone().setX(x - half), p.clone().setX(x + half), thick * 0.8, 5),
        PALETTE.shellInside,
      );
    }
    toGo -= long;
  }
}

/** Rain from the back slope is the sweetest water they have. It runs to a tank end in the ground. */
function addCistern(house: House): void {
  const { parts, form } = house;
  const { roof } = form;
  const x = 4.2;
  const reach = roof.reach - 0.03;
  const line = ticks(-reach, reach, 0.9).map((px) => roof.at(px, 1, 0.02).add(at(0, -0.03, -0.05)));
  parts.add('hard', rope(line, 0.06, 7), PALETTE.steel);
  const eave = roof.at(x, 1, 0.02);
  const z = eave.z + 0.1;
  const high = Math.min(0.95, eave.y - 0.3);
  const tone = blend(PALETTE.shell, SAGE, 0.5);
  parts.add(
    'hard',
    turned(
      [
        [0.6, -0.5],
        [0.6, high * 0.3],
        [0.635, high * 0.32],
        [0.635, high * 0.4],
        [0.6, high * 0.42],
        [0.6, high * 0.84],
        [0.65, high * 0.86],
        [0.65, high],
        [0.57, high],
        [0.56, high - 0.08],
        [0.02, high - 0.08],
      ],
      [x, 0, z],
      26,
    ),
    tone,
  );
  // Two halves of a lid. One was laid on the other, because it rains.
  for (const [dx, y, turn] of [
    [0.28, 0.01, 0],
    [0.33, 0.065, 0.16],
  ] as const)
    parts.add(
      'hard',
      softBox([0.54, 0.05, 1.02], [x + dx, high + y, z], 0.02, [0, turn, 0]),
      shade(BIRCH, 1 - turn * 0.5),
    );
  parts.add(
    'hard',
    rod(at(x - 0.3, eave.y - 0.04, eave.z - 0.05), at(x - 0.3, high + 0.06, z), 0.045, 7),
    PALETTE.steel,
  );
  if (house.footing === 'deck') return;
  lay(house, [
    [x - 0.98, z - 0.08],
    [x - 1.75, z - 0.02],
  ]);
}

/** Snow must stay on the roof, where it keeps the warmth in, and not come down on whoever sweeps. */
function addSnowGuard(house: House): void {
  const { parts, form, footing } = house;
  const { roof } = form;
  const { crest } = roof;
  const reach = roof.reach - 0.5;
  for (const share of [0.62, 0.9]) {
    const s = lerp(crest, 1, share);
    const line = ticks(-reach, reach, 1.1).map((x) => roof.at(x, s, 0.24));
    parts.add('hard', rope(line, 0.026, 6), PALETTE.steel);
    for (const x of ticks(-reach + 0.3, reach - 0.3, 1.7))
      parts.add(
        'hard',
        rod(roof.at(x, s - 0.03, 0.03), roof.at(x, s, 0.27), 0.018, 5),
        PALETTE.steel,
      );
  }
  // What slid off is shoveled to a heap, and the shovel stands in it.
  const [x, z] = [3.9, roof.at(3.9, 1).z - 0.15];
  dune(parts, footing, { at: at(x, 0, z), reach: [1.5, 1.1, 0.75], height: 0.62, seed: 3 });
  if (footing === 'deck') return;
  const [low, high] = [at(x + 0.5, 0.35, z - 0.1), at(x + 0.72, 1.55, z + 0.12)];
  parts.add('hard', rod(low, high, 0.017, 6), PALETTE.wood);
  parts.add(
    'hard',
    rod(high.clone().add(at(-0.09, 0, 0)), high.clone().add(at(0.09, 0, 0)), 0.022, 6),
    PALETTE.accent,
  );
  parts.add(
    'hard',
    softBox([0.3, 0.36, 0.03], low.toArray(), 0.012, [0.18, 0, -0.18]),
    PALETTE.shell,
  );
}

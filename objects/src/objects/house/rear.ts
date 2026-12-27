import { type BufferGeometry, type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { clamp01, gridSurface, lerp, rod, rope, softBox, turned } from '../../kit/shapes';
import { HALF_WIDTH_METERS } from './form';
import type { RearUse } from './household';
import { beam, slab, openTurned } from './plain';
import { eavePoint } from './roof';
import type { House } from './traits';

/**
 * The back of a house is where its people keep what they need and nobody has to see: under the
 * eaves, out of the wind, one thing to a bay. What it is tells who lives here.
 */

interface Bay {
  /** Places of the two straps. */
  from: number;
  to: number;
  /** Where the middle of the bay lies on the ground. */
  x: number;
}

/** Middle of what stands on the ground: behind the wall, and inside the straps. */
const LINE = -(HALF_WIDTH_METERS + 0.5);
const at3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/**
 * Two bearers under what stands outside. They are cut to the slope and sunk into the sand, so that
 * nothing hovers. Returns the height of what they carry.
 */
function addBearers({ parts, ground }: House, x: number, span: number, depth: number): number {
  const legs = [-1, 1].map((side) => {
    const at = x + side * (span / 2 - 0.12);
    const levels = [-1, 0, 1].map((k) => ground.heightAt(at, LINE + (k * depth) / 2));
    return { at, low: Math.min(...levels), high: Math.max(...levels) };
  });
  const top = Math.max(...legs.map(({ high }) => high)) + 0.09;
  for (const { at, low } of legs)
    parts.add(
      'hard',
      slab([0.13, top - low + 0.06, depth - 0.03], [at, (top + low - 0.06) / 2, LINE], {
        hidden: ['bottom', 'top', 'front'],
      }),
      shade(PALETTE.woodDark, 0.72),
    );
  return top;
}

const ASH = blend(PALETTE.wood, PALETTE.linen, 0.42);

/** Water for those who live here, in two drums that the town fills, and a pail under the tap. */
function addTanks(house: House, { x }: Bay): void {
  const { parts, traits, ground } = house;
  const deck = addBearers(house, x, 1.26, 0.56) + 0.05;
  parts.add(
    'hard',
    slab([1.26, 0.06, 0.58], [x, deck - 0.03, LINE], { hidden: ['front', 'bottom'] }),
    PALETTE.woodDark,
  );
  const drums: [number, number, Color][] = [
    [-0.3, 1.34, blend(traits.crate, PALETTE.canvas, 0.1)],
    [0.3, 1.16, PALETTE.shellInside],
  ];
  for (const [dx, height, paint] of drums) {
    parts.add(
      'hard',
      turned(
        [
          [0.26, 0],
          [0.28, 0.03],
          [0.28, height - 0.16],
          [0.25, height - 0.07],
          [0.1, height],
          [0.001, height],
        ],
        [x + dx, deck, LINE],
        12,
      ),
      paint,
    );
    // Rolled hoops keep it round when it is moved by rolling.
    for (const y of [0.3, 0.8])
      parts.add(
        'hard',
        openTurned(
          [
            [0.279, -0.035],
            [0.294, 0],
            [0.279, 0.035],
          ],
          at3(x + dx, deck + y, LINE),
          12,
        ),
        shade(paint, 0.78),
      );
  }
  const top = deck + 1.34;
  parts.add(
    'hard',
    rope(
      [
        at3(x + 0.3, deck + 1.13, LINE),
        at3(x + 0.27, top + 0.1, LINE),
        at3(x - 0.25, top + 0.13, LINE),
        at3(x - 0.3, top + 0.1, LINE + 0.12),
        at3(x - 0.31, top + 0.04, LINE + 0.5),
      ],
      0.026,
      5,
    ),
    PALETTE.fitting,
  );
  const tap = at3(x + 0.3, deck + 0.17, LINE - 0.27);
  parts.add('fittings', rod(tap, tap.clone().add(at3(0, 0, -0.1)), 0.022, 6), PALETTE.steel);
  parts.add('hard', slab([0.03, 0.09, 0.03], tap.clone().add(at3(0, 0.05, -0.07))), PALETTE.accent);
  const pail = at3(x + 0.33, 0, LINE - 0.5);
  pail.y = ground.heightAt(pail.x, pail.z) - 0.02;
  addPail(house, pail);
}

/** One looks into it, down on what is in there. */
function addPail({ parts }: House, at: Vector3): void {
  const outline = (list: [number, number][]): BufferGeometry => openTurned(list, at, 11);
  const paint = blend(PALETTE.accent, PALETTE.webbing, 0.3);
  parts.add(
    'hard',
    outline([
      [0.12, 0],
      [0.158, 0.29],
      [0.165, 0.3],
      [0.15, 0.3],
    ]),
    paint,
  );
  parts.add(
    'hard',
    outline([
      [0.15, 0.3],
      [0.125, 0.05],
      [0.001, 0.03],
    ]),
    PALETTE.rubber,
  );
  const handle = Array.from({ length: 7 }, (_, i) => {
    const angle = (i / 6) * Math.PI;
    return at
      .clone()
      .add(at3(Math.cos(angle) * 0.16, 0.29 - Math.sin(angle) * 0.05, -Math.sin(angle) * 0.15));
  });
  parts.add('fittings', rope(handle, 0.007, 4), PALETTE.steel);
}

/** Whatever has no place in a room of forty square meters, lashed to a pallet. */
function addStores(house: House, { x }: Bay): void {
  const { parts, traits } = house;
  const deck = addBearers(house, x, 1.18, 0.52) + 0.05;
  parts.add(
    'hard',
    slab([1.18, 0.06, 0.54], [x, deck - 0.03, LINE], { hidden: ['front', 'bottom'] }),
    PALETTE.woodDark,
  );
  const turn = 0.06 * Math.sin(traits.seed);
  const boxes: [[number, number, number], [number, number, number], Color][] = [
    [[0.62, 0.46, 0.42], [-0.23, 0.23, 0], blend(traits.crate, PALETTE.canvas, 0.12)],
    [[0.42, 0.34, 0.4], [0.33, 0.17, 0.02], PALETTE.shellInside],
    [[0.46, 0.28, 0.36], [-0.27, 0.6, 0.01], blend(PALETTE.accent, PALETTE.webbing, 0.4)],
  ];
  for (const [size, [dx, dy, dz], paint] of boxes) {
    parts.add('hard', softBox(size, [x + dx, deck + dy, LINE + dz], 0.035, [0, turn, 0]), paint);
    parts.add(
      'hard',
      slab([0.05, size[1] + 0.02, size[2] + 0.02], [x + dx - 0.08, deck + dy, LINE + dz], {
        rotation: [0, turn, 0],
        hidden: ['bottom', 'front'],
      }),
      shade(PALETTE.webbing, 0.7),
    );
  }
  // A spare length of cloth, rolled up.
  parts.add(
    'canvas',
    rod(at3(x + 0.02, deck + 0.44, LINE - 0.02), at3(x + 0.6, deck + 0.44, LINE + 0.01), 0.1, 10),
    traits.awning,
  );
}

/** How wide the curtain still is at each height: it is gathered by a cord and falls open below it. */
const [TIED_AT, TIED_WIDTH] = [0.56, 0.3];

/**
 * A second cloth against the wind hangs from the eave, on four hooks. On a calm day it is drawn to one
 * side and tied to the strap there, so that the house keeps its wall and somebody can walk through.
 */
function addCurtain(house: House, { from, to }: Bay): void {
  const { parts, form, ground, traits } = house;
  const [columns, folds] = [30, 5];
  const pointAt = (u: number, v: number): Vector3 => {
    const t = lerp(from, to, lerp(0.06, 0.94, u));
    const top = eavePoint(house, t, -1).add(at3(0, -0.02, 0.03));
    const [near, far] = [0.06, 0.94].map((b) => form.shiftAlong(lerp(from, to, b), 0));
    const hung = Math.abs(Math.sin(u * Math.PI * 3)) ** 0.7;
    const z = -(HALF_WIDTH_METERS + 0.6);
    const low = ground.heightAt(far!, z) + 0.03;
    // The free edge swings in to the cord in one long curve, and a little out again below it.
    const drawn =
      v < TIED_AT
        ? lerp(1, TIED_WIDTH, 0.5 - 0.5 * Math.cos((v / TIED_AT) ** 1.15 * Math.PI))
        : lerp(TIED_WIDTH, 0.42, Math.sin((((v - TIED_AT) / (1 - TIED_AT)) * Math.PI) / 2));
    const x = lerp(far!, near!, (1 - u) * drawn);
    const y = lerp(top.y - 0.05 * hung * (1 - v), low, v);
    // What is drawn together stands in deeper folds, and the cord presses them flat again.
    const cord = Math.exp(-(((v - TIED_AT) / 0.07) ** 2));
    const deep = lerp(0.03, 0.07, Math.min(1, v * 2.2)) * (1 - 0.55 * cord);
    const wave = Math.sin(u * Math.PI * 2 * folds + 0.5 * Math.sin(u * 9));
    return at3(
      lerp(top.x, x, Math.min(1, v * 6)),
      y,
      lerp(top.z, z, v ** 0.8) + deep * wave * Math.min(1, v * 9 + 0.15),
    );
  };
  const levels = [0, 0.05, 0.14, 0.28, 0.42, 0.52, 0.56, 0.6, 0.7, 0.84, 1];
  const cloth = traits.awning;
  parts.add(
    'canvas',
    gridSurface(
      levels.map((v) => Array.from({ length: columns + 1 }, (_, c) => pointAt(c / columns, v))),
      { flip: true },
    ),
    (_position, _normal, index) =>
      blend(cloth, PALETTE.canvasSoil, levels[Math.floor(index / (columns + 1))]! > 0.9 ? 0.35 : 0),
  );
  const [left, right] = [pointAt(0, TIED_AT), pointAt(1, TIED_AT)];
  const middle = left.clone().lerp(right, 0.5);
  parts.add(
    'canvas',
    rope(
      Array.from({ length: 12 }, (_, i) => {
        const angle = (i / 12) * Math.PI * 2;
        return middle
          .clone()
          .add(
            at3(
              Math.cos(angle) * (Math.abs(right.x - left.x) / 2 + 0.03),
              0.03 * Math.cos(angle),
              Math.sin(angle) * 0.07,
            ),
          );
      }),
      0.022,
      5,
      true,
    ),
    PALETTE.rope,
  );
}

/** A place to sit in the lee: a plank on two stores boxes, and a cushion that stays out there. */
function addSeat(house: House, { x }: Bay): void {
  const { parts, traits, ground } = house;
  const floor = Math.max(ground.heightAt(x - 0.5, LINE), ground.heightAt(x + 0.5, LINE));
  const top = floor + 0.44;
  for (const side of [-1, 1])
    parts.add(
      'hard',
      softBox([0.34, 0.5, 0.36], [x + side * 0.43, top - 0.27, LINE], 0.03),
      side < 0 ? PALETTE.shellInside : blend(traits.crate, PALETTE.canvas, 0.12),
    );
  parts.add('hard', slab([1.34, 0.05, 0.4], [x, top, LINE]), ASH);
  parts.add(
    'canvas',
    softBox([0.5, 0.1, 0.36], [x - 0.3, top + 0.07, LINE], 0.045),
    traits.blanket,
  );
}

/** Where pumps come to be repaired: a bench on two trestles, a vise, and the wheel of a pump. */
function addBench(house: House, { x }: Bay): void {
  const { parts, traits, ground } = house;
  const z = LINE - 0.18;
  const top = Math.max(ground.heightAt(x - 0.6, z), ground.heightAt(x + 0.6, z)) + 0.9;
  parts.add('hard', slab([1.5, 0.07, 0.6], [x, top - 0.035, z]), ASH);
  for (const side of [-1, 1])
    for (const out of [-1, 1]) {
      const foot = at3(x + side * 0.62, 0, z + out * 0.3);
      foot.y = ground.heightAt(foot.x, foot.z) - 0.05;
      parts.add(
        'hard',
        beam(foot, at3(x + side * 0.55, top - 0.07, z + out * 0.12), [0.07, 0.05]),
        PALETTE.woodDark,
      );
    }
  // A shelf below keeps the trestles apart and the housings off the ground.
  parts.add('hard', slab([1.24, 0.04, 0.34], [x, top - 0.6, z]), PALETTE.woodDark);
  parts.add(
    'hard',
    softBox([0.44, 0.3, 0.3], [x - 0.28, top - 0.43, z], 0.04),
    blend(traits.crate, PALETTE.canvas, 0.12),
  );
  parts.add(
    'hard',
    rod(at3(x + 0.14, top - 0.44, z), at3(x + 0.5, top - 0.44, z), 0.13, 10),
    PALETTE.shellInside,
  );
  const wheel = at3(x + 0.34, top + 0.2, z - 0.05);
  const disc = (radius: number, half: number, paint: Color): unknown =>
    parts.add(
      'hard',
      rod(
        wheel.clone().add(at3(-0.2 * half, 0, -half)),
        wheel.clone().add(at3(0.2 * half, 0, half)),
        radius,
        12,
      ),
      paint,
    );
  disc(0.2, 0.035, PALETTE.steel);
  disc(0.15, 0.045, PALETTE.fitting);
  disc(0.05, 0.075, PALETTE.accent);
  parts.add(
    'hard',
    softBox([0.16, 0.18, 0.22], [x - 0.42, top + 0.09, z - 0.12], 0.02),
    PALETTE.shellDark,
  );
  parts.add(
    'fittings',
    rod(at3(x - 0.42, top + 0.1, z - 0.22), at3(x - 0.42, top + 0.1, z - 0.38), 0.022, 6),
    PALETTE.steel,
  );
}

/** Bedding airs in the light of a star that nothing filters: it kills what grows in there. */
function addLine(house: House, { from, to }: Bay): void {
  const { parts, form, traits } = house;
  const lineAt = (u: number): Vector3 => {
    const t = lerp(from, to, u);
    const y = 2.32 - 0.07 * 4 * u * (1 - u);
    return at3(form.shiftAlong(t, y), y, -(HALF_WIDTH_METERS + 0.56));
  };
  parts.add('canvas', rope([0, 0.25, 0.5, 0.75, 1].map(lineAt), 0.011, 4), PALETTE.rope);
  const pieces: [number, number, number, Color][] = [
    [0.09, 0.5, 1.12, blend(traits.awning, PALETTE.webbing, 0.3)],
    [0.55, 0.76, 0.86, PALETTE.linen],
    [0.8, 0.93, 0.62, blend(PALETTE.accent, PALETTE.linen, 0.4)],
  ];
  for (const [a, b, drop, color] of pieces) {
    const columns = 9;
    // It hangs over the line, the longer part to the outside.
    const path = [
      [-1, drop],
      [-1, drop * 0.4],
      [-0.7, 0.03],
      [0, -0.016],
      [0.7, 0.03],
      [1, drop * 0.45],
    ] as const;
    parts.add(
      'canvas',
      gridSurface(
        path.map(([out, down]) =>
          Array.from({ length: columns + 1 }, (_, c) => {
            const u = c / columns;
            const point = lineAt(lerp(a, b, u));
            const loose = Math.max(0, down) / drop;
            const fold = 0.04 * loose * Math.sin(u * 13 + a * 9);
            return point.add(
              at3(0.03 * loose * (u - 0.5), -down, out * (0.018 + 0.035 * loose) + fold),
            );
          }),
        ),
      ),
      color,
    );
  }
}

/** Behind this wall stands the lower berth. A mat of cells filled with water hangs before it. */
function addMat({ parts, form }: House, { from, to }: Bay): void {
  const cells = 4;
  const perCell = 3;
  const columns = cells * perCell;
  const levels = [0, 0.03, 0.14, 0.86, 0.97, 1];
  const [low, high] = [1.02, 2.5];
  const pointAt = (u: number, v: number, lift = 0): Vector3 => {
    const t = lerp(from, to, lerp(0.09, 0.91, u));
    const s = form.shareAt(t, lerp(high, low, v));
    const inCell = (u * cells) % 1;
    const swell = Math.sqrt(clamp01(4 * inCell * (1 - inCell)));
    const rim = Math.min(1, Math.min(v, 1 - v) / 0.12) ** 0.5;
    return form
      .skinPoint(t, s, -1, false)
      .addScaledVector(form.baseNormal(t, s, -1), 0.035 + 0.06 * rim + 0.09 * swell * rim + lift);
  };
  const cloth = blend(PALETTE.ballast, PALETTE.shell, 0.25);
  parts.add(
    'canvas',
    gridSurface(
      levels.map((v) => Array.from({ length: columns + 1 }, (_, c) => pointAt(c / columns, v))),
      { flip: true },
    ),
    (_position, _normal, index) => shade(cloth, (index % (columns + 1)) % perCell === 0 ? 0.62 : 1),
  );
  for (const u of [0.03, 0.97])
    parts.add(
      'hard',
      rod(pointAt(u, 0, 0.02).setY(high - 0.02), pointAt(u, 0, 0.02).setY(high + 0.17), 0.016, 5),
      PALETTE.fitting,
    );
}

/** Tools for the ground, in pockets at the height of the hands. */
function addPockets({ parts, form, traits }: House, { from, to }: Bay): void {
  const wallAt = (u: number, y: number, lift: number): Vector3 => {
    const t = lerp(from, to, lerp(0.12, 0.88, u));
    const s = form.shareAt(t, y);
    return form.skinPoint(t, s, -1, false).addScaledVector(form.baseNormal(t, s, -1), lift);
  };
  const cloth = traits.apron;
  const line = Array.from({ length: 7 }, (_, i) => i / 6);
  parts.add(
    'canvas',
    gridSurface(
      [1.98, 1.5, 1.2].map((y) => line.map((u) => wallAt(u, y, 0.025))),
      { flip: true },
    ),
    cloth,
  );
  // Three pockets in one strip of cloth, each held open by what is in it.
  const mouth = 1.62;
  const strip = [0, 0.03, 0.17, 0.3, 0.33, 0.36, 0.5, 0.63, 0.66, 0.69, 0.83, 0.97, 1];
  const isSeam = (u: number): boolean => [0, 0.33, 0.66, 1].includes(u);
  parts.add(
    'canvas',
    gridSurface(
      [
        [mouth, 0.13],
        [1.4, 0.15],
        [1.18, 0.06],
      ].map(([y, out]) => strip.map((u) => wallAt(u, y!, isSeam(u) ? 0.03 : out!))),
      { flip: true },
    ),
    (_position, _normal, index) => shade(cloth, isSeam(strip[index % strip.length]!) ? 1.05 : 1.55),
  );
  const [ash, steel] = [ASH, PALETTE.steel];
  for (const [u, top, paint] of [
    [0.17, 2.32, ash],
    [0.5, 2.44, ash],
    [0.83, 2.2, steel],
  ] as const) {
    const foot = wallAt(u, 1.3, 0.09);
    parts.add('hard', rod(foot, foot.clone().add(at3(0.03, top - 1.3, 0.02)), 0.02, 5), paint);
  }
}

/** Dust has to be swept off the ridge every few days, or the rooms go dark. */
function addLadder({ parts, ground }: House, { x }: Bay): void {
  const foot = at3(x, 0, -(HALF_WIDTH_METERS + 0.86));
  foot.y = ground.heightAt(foot.x, foot.z) - 0.05;
  const head = at3(x, 3.02, -(HALF_WIDTH_METERS + 0.36));
  const ash = ASH;
  for (const side of [-0.2, 0.2])
    parts.add('hard', rod(foot.clone().setX(x + side), head.clone().setX(x + side), 0.026, 6), ash);
  for (let i = 1; i < 9; i += 1)
    parts.add(
      'hard',
      slab([0.4, 0.035, 0.05], foot.clone().lerp(head, i / 9), { hidden: ['left', 'right'] }),
      shade(ash, 0.85),
    );
}

const BUILDERS: Record<RearUse, ((house: House, bay: Bay) => void) | null> = {
  tanks: addTanks,
  stores: addStores,
  curtain: addCurtain,
  mat: addMat,
  pockets: addPockets,
  ladder: addLadder,
  bench: addBench,
  seat: addSeat,
  line: addLine,
  none: null,
};

/** Before the round light hangs a flap against storms, rolled up as long as the air is clear. */
function addShutter({ parts, form, traits }: House): void {
  const { center, height } = form.porthole;
  const y = center.y + height / 2 + 0.29;
  const z = center.z - 0.03;
  parts.add(
    'canvas',
    rod(at3(center.x - 0.46, y, z), at3(center.x + 0.46, y, z), 0.062, 8),
    traits.awning,
  );
  for (const dx of [-0.3, 0.3])
    parts.add(
      'canvas',
      rod(at3(center.x + dx - 0.02, y, z), at3(center.x + dx + 0.02, y, z), 0.069, 8),
      shade(PALETTE.webbing, 0.7),
    );
}

export function addRear(house: House): void {
  addShutter(house);
  const { form, traits } = house;
  traits.rear.forEach((use, i) => {
    const [from, to] = [form.straps[i]!, form.straps[i + 1]!];
    BUILDERS[use]?.(house, { from, to, x: form.shiftAlong((from + to) / 2, 0.6) });
  });
}

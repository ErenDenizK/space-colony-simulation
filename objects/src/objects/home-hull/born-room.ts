import { Color, type Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  loftLoops,
  type PartBin,
  rod,
  rope,
  smoothstep,
  softBox,
  stage,
  turned,
} from '../../kit/shapes';
import type { BornForm } from './born-form';
import { REED } from './born-outside';
import {
  BAMBOO,
  BAMBOO_OLD,
  basket,
  bowl,
  CORD,
  Corner,
  culm,
  cushion,
  drape,
  lashing,
  mug,
  plant,
  slab,
  stool,
  straight,
  tableTop,
  trailing,
  v3,
} from './furnish';
import { addLoomRoom } from './born-loom';
import { type Husk, type Opening, wrapAngle } from './husk';
import { flipped } from './lit-skin';

const UP = v3(0, 1, 0);
export const FILM = blend(PALETTE.lining, PALETTE.linen, 0.45);
/** Cast from the ash of the beds: bluish, and never quite even. */
const CAST = blend(PALETTE.ink, PALETTE.linen, 0.62);
const INDIGO = PALETTE.ink;
const MADDER = PALETTE.wool;

/** Where a thing stands in the round room: heading from the middle, and distance from it. */
export const inRoom = (form: BornForm, turn: number, away: number, y = 0): Vector3 =>
  v3(Math.sin(turn) * away, form.floor + y, Math.cos(turn) * away * 0.93);

/** Radius that is free of the wall at a height above the floor. */
export const freeRadius = (form: BornForm, y: number): number =>
  form.main.radiusAt(form.main.shareAt(form.floor + y)) - form.lining - 0.06;

/** Seats at the table: the first one is best seen from the window. */
export const stoolsAt = ({ isTwin }: BornForm): readonly (readonly [number, number])[] =>
  isTwin
    ? [
        [0, 0.42],
        [0.92, -0.5],
      ]
    : [
        [-0.78, 0.12],
        [0.88, -0.36],
      ];

export const tableAt = (form: BornForm): Vector3 =>
  form.isTwin ? v3(0.72, 0, 0.2) : v3(0.12, 0, -0.05);
export const lampOverTable = (form: BornForm): Vector3 =>
  tableAt(form).setY(form.floor + (form.weight === 2 ? 1.96 : 1.98));

/**
 * From here up, daylight comes in through clear film: in every second field of the large husk, above
 * its gutter, and all around the garden, above the shoulders of whoever works there.
 */
export const clearFrom = (form: BornForm, husk: Husk): number =>
  form.floor + (husk === form.main ? form.build.gutter + 0.06 : form.weight === 2 ? 0.7 : 0.95);

/** The inner skin with the ribs in front of it, as one sees them from the table. */
function addLining(parts: PartBin, husk: Husk, form: BornForm, group: string): void {
  const room = new Corner(parts, group);
  const from = husk.shareAt(form.floor - 0.3);
  const isMain = husk === form.main;
  // Around the window the inner skin comes forward to the pane, and ribs and reed run into its rim.
  const behind = (by: number) => (turn: number, y: number) =>
    (isMain ? form.inner(turn, y) : -form.lining) - by;
  const isClear = !isMain && form.isTwin;
  const lit = isMain || isClear ? husk.shareAt(clearFrom(form, husk)) : 0.96;
  const sheet = {
    out: behind(0),
    puff: 0.05,
    columns: isMain ? 4 : 3,
    rowMeters: isMain ? 0.2 : 0.4,
  };
  // Where the outer skin is clear, no second one hangs behind it.
  const upper = isClear ? [] : husk.skin(lit, 0.96, sheet).filter((_, i) => i % 2 === 0);
  for (const { geometry, places } of [...husk.skin(from, lit, sheet), ...upper])
    room.add(flipped(geometry), (_p, _n, index) => {
      const [, y] = places[index]!;
      return shade(FILM, 1 - 0.05 * Math.max(0, y - form.floor - 2));
    });
  for (let i = 0; i < husk.form.ribs; i += 1) {
    const isNear = isMain && Math.abs(wrapAngle((i + 0.5) * husk.pitch)) < 0.85;
    room.add(
      culm(
        husk.rib(i, from, 0.95, isNear ? 30 : isMain ? 17 : 11, behind(0.015)),
        form.build.ribRadius * 0.62,
        { every: isNear ? 7 : 5, phase: i * 2, sides: 5 },
      ),
      shade(BAMBOO, 0.9 + 0.12 * ((i * 0.37) % 1)),
    );
  }
  // A thick withe hides the joint where the floor meets the wall.
  for (const run of husk.hoop(form.floor + 0.02, 0.05, behind(0.03), 0, { perGore: 2 }))
    room.add(run, BAMBOO_OLD);
  // Broad bands of split reed are woven between the ribs as high as children reach, each a little
  // closer to the color of the film, so that the wall fades instead of ending.
  const rows = isMain ? (form.isTwin ? 9 - form.weight : 6) : 5;
  const reed = form.isTwin ? blend(REED, PALETTE.shell, 0.45) : REED;
  for (let i = 0; i < rows; i += 1)
    for (const run of husk.hoop(form.floor + 0.13 + i * 0.15, 0.062, behind(-0.012), 0.026, {
      phase: i % 2,
      sides: 5,
      perGore: 2,
    }))
      room.add(run, blend(reed, FILM, 0.24 + (0.6 / rows) * i));
  for (const y of form.build.hoops.filter((h) => h > 0.5))
    for (const run of husk.hoop(
      form.floor + y * (husk === form.main ? 1 : 0.7),
      0.02,
      behind(0.03),
      0.02,
    ))
      room.add(run, BAMBOO_OLD);
}

/** Split culms side by side, cut to the round of the room. */
function addFloor(parts: PartBin, husk: Husk, form: BornForm, group: string): void {
  const room = new Corner(parts, group);
  const { center, stretch } = husk.form;
  const radius = husk.radiusAt(husk.shareAt(form.floor)) - 0.04;
  const count = Math.round((radius * 2) / 0.15);
  for (let i = 0; i < count; i += 1) {
    const u = ((i + 0.5) / count) * 2 - 1;
    const half = radius * Math.sqrt(1 - u * u) * stretch[0];
    room.add(
      softBox(
        [half * 2, 0.04, ((radius * 2) / count) * stretch[1] - 0.008],
        [center.x, form.floor - 0.02, center.z + u * radius * stretch[1]],
        0.009,
      ),
      shade(BAMBOO, 0.7 + 0.09 * Math.sin(i * 2.7)),
    );
  }
}

/** The window: a pane, the withes that carry it, and a sill as deep as the wall. */
function addPanes(parts: PartBin, form: BornForm): void {
  const { main, nest, lining } = form;
  for (const [husk, opening, group] of [
    [main, form.window, 'room'],
    ...form.smalls.map((small) => [main, small, 'room'] as const),
    [nest, form.look, 'nest'],
  ] as const) {
    parts.add('glass', husk.pane(opening, 0.012).geometry, PALETTE.linen);
    parts.add('cane', rope(husk.edge(opening, 88, 0.012), 0.017, 6, true), PALETTE.rubber);
    if (opening === form.window) {
      const lip = -form.inner(opening.turn, opening.y);
      parts.add(
        group,
        husk.reveal(opening, [
          [0, 0],
          [-lip - 0.01, 0.012],
        ]),
        shade(BAMBOO, 1.06),
      );
      parts.add(
        group,
        rope(husk.edge(opening, 88, -lip - 0.012, 0.03), 0.032, 8, true),
        shade(BAMBOO, 1.02),
      );
      continue;
    }
    parts.add(
      group,
      husk.reveal(opening, [
        [0, 0],
        [-0.09, -0.004],
        [-lining - 0.03, -0.012],
        [-lining - 0.055, 0.006],
        [-lining - 0.055, 0.07],
        [-lining + 0.02, 0.09],
      ]),
      shade(BAMBOO, 1.06),
    );
  }
  for (const [husk, opening, group] of [
    [main, main.openings[1]!, 'room'],
    [main, main.openings[2]!, 'room'],
  ] as const)
    for (const grow of [0.02, 0.1])
      parts.add(
        group,
        rope(husk.edge(opening, 64, -lining - 0.03, grow), 0.04, 8, true),
        shade(BAMBOO, grow > 0.05 ? 0.85 : 1),
      );
}

/** The table in the middle. One foot of three crossed culms, as a bundle of reed stands. */
function addTable(parts: PartBin, form: BornForm): void {
  const room = new Corner(parts, 'room');
  const { floor } = form;
  const at = tableAt(form).setY(floor);
  const top = 0.74;
  tableTop(room, at.clone().setY(floor + top), 1.24, 0.94, 0.44, (p) =>
    shade(BAMBOO, 1.02 + 0.06 * Math.sin(Math.floor((p.z + 9) / 0.09) * 2.3)),
  );
  room.add(
    rope(
      Array.from({ length: 48 }, (_, i) => {
        const angle = (i / 48) * Math.PI * 2;
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        const r = (Math.abs(c / 0.6) ** 3 + Math.abs(s / 0.45) ** 3) ** (-1 / 3);
        return at.clone().add(v3(c * r, top - 0.05, s * r));
      }),
      0.022,
      7,
      true,
    ),
    BAMBOO_OLD,
  );
  for (let k = 0; k < 3; k += 1) {
    const angle = 0.5 + (k * Math.PI * 2) / 3;
    const out = v3(Math.cos(angle), 0, Math.sin(angle) * 0.8);
    room.add(
      culm(
        straight(
          at.clone().addScaledVector(out, 0.36),
          at
            .clone()
            .addScaledVector(out, -0.4)
            .add(v3(0, top - 0.05, 0)),
          8,
        ),
        0.027,
        { phase: k },
      ),
      BAMBOO,
    );
  }
  room.add(lashing(at.clone().add(v3(0, 0.35, 0)), UP, 0.062, 0.12, 14), CORD);
  // A mat, plaited in a spiral from the middle, as every child here learns to do.
  const bands = [INDIGO, REED, PALETTE.linen, REED, MADDER, REED, INDIGO];
  bands.forEach((color, i) => {
    const [near, far] = [0.24 + i * 0.13, 0.24 + (i + 1) * 0.13];
    const ring = (r: number, y: number): Vector3[] =>
      Array.from({ length: 40 }, (_, k) => {
        const angle = (k / 40) * Math.PI * 2;
        return at.clone().add(v3(Math.cos(angle) * r * 1.15, y, Math.sin(angle) * r * 0.9 + 0.1));
      });
    room.add(
      gridSurface([ring(near, 0.012), ring((near + far) / 2, 0.022), ring(far, 0.012)], {
        closed: true,
        flip: true,
      }),
      blend(color, PALETTE.linen, 0.18),
    );
  });
  // Gourds grow in every size, so they are cups and bottles here.
  const on = (x: number, z: number): Vector3 => at.clone().add(v3(x, top, z));
  addUnfinished(room, on(0.13, 0.02), form.weight);
  mug(room, on(-0.4, 0.2), CAST);
  // Seats of plaited reed, one pulled back for whoever comes next.
  for (const [x, z] of stoolsAt(form)) stool(room, v3(x, floor, z), REED, BAMBOO_OLD, x);
}

/**
 * What the evening is for: everything here is plaited, the house first of all. A basket is half
 * done, its stakes still open like the rays of a flower. The lighter the reed, the taller they work.
 */
function addUnfinished(room: Corner, at: Vector3, weight: BornForm['weight']): void {
  const [low, tall, wide] = (
    [
      [0.25, 0.6, 0.17],
      [0.17, 0.42, 0.2],
      [0.1, 0.24, 0.26],
    ] as const
  )[weight];
  const outline = (u: number): number => wide * (0.72 + 0.34 * Math.sin(u * 1.9));
  basket(room, at, outline, low, { color: blend(REED, PALETTE.accent, 0.3), sides: 22 });
  const stakes = 11;
  for (let i = 0; i < stakes; i += 1) {
    const a = (i / stakes) * Math.PI * 2 + 0.2;
    const out = v3(Math.cos(a), 0, Math.sin(a));
    const high = tall * (0.86 + 0.2 * ((i * 0.618) % 1));
    room.add(
      rope(
        [0, 0.35, 0.7, 1].map((u) =>
          at
            .clone()
            .addScaledVector(out, outline(1) - 0.012 + 0.15 * u * u)
            .add(v3(0, lerp(low * 0.7, high, u), 0)),
        ),
        (u) => 0.007 - 0.003 * u,
        5,
      ),
      i % 4 ? shade(REED, 1.12) : MADDER,
    );
  }
  // The strand that is on its way, and the bundle from which it comes.
  room.add(
    rope(
      Array.from({ length: 26 }, (_, i) => {
        const u = i / 25;
        const a = 2.6 + u * 1.5;
        const r = outline(1) + 0.03 + 0.34 * u * u;
        return at
          .clone()
          .add(v3(Math.cos(a) * r, lerp(low, 0.012, Math.min(1, u * 1.6) ** 0.7), Math.sin(a) * r));
      }),
      0.0075,
      5,
    ),
    MADDER,
  );
  for (let i = 0; i < 6; i += 1) {
    const from = at.clone().add(v3(-0.5, 0.012 + 0.008 * (i % 2), -0.13 - 0.016 * i));
    room.add(
      rod(from, from.clone().add(v3(0.34, 0.004, 0.05 + 0.012 * (i % 3))), 0.007, 5),
      i % 3 ? REED : INDIGO,
    );
  }
}

/** A long seat that follows the wall, with room below it for baskets. */
function addBench(parts: PartBin, form: BornForm, from: number, to: number): void {
  const room = new Corner(parts, 'room');
  const outer = freeRadius(form, 0.45) - 0.02;
  const inner = outer - 0.5;
  const steps = Math.round(Math.abs(to - from) / 0.1);
  const arc = (r: number, y: number): Vector3[] =>
    Array.from({ length: steps + 1 }, (_, i) => inRoom(form, lerp(from, to, i / steps), r, y));
  for (let i = 0; i < 6; i += 1)
    room.add(
      rope(arc(lerp(inner + 0.04, outer - 0.03, i / 5), 0.36), 0.044, 8),
      shade(BAMBOO, 0.95 + 0.07 * ((i * 0.43) % 1)),
    );
  for (let i = 0; i <= steps; i += 3) {
    const turn = lerp(from, to, i / steps);
    room.add(
      rod(inRoom(form, turn, inner + 0.06, 0), inRoom(form, turn, inner + 0.06, 0.34), 0.032, 8),
      BAMBOO_OLD,
    );
  }
  // One pad, sewn in three.
  const pads = 3;
  for (let k = 0; k < pads; k += 1) {
    const turn = lerp(from, to, (k + 0.5) / pads);
    const long = (Math.abs(to - from) / pads) * (inner + 0.28);
    cushion(
      room,
      [long - 0.02, 0.1, 0.46],
      inRoom(form, turn, inner + 0.26, 0.45).toArray(),
      k === 1 ? blend(INDIGO, PALETTE.linen, 0.12) : INDIGO,
      [0, turn, 0],
    );
  }
  for (const [share, color, lean] of [
    // They lie between the places of two sitters and at the end, never behind a back.
    [0.02, PALETTE.linen, 0.2],
    [0.5, MADDER, 0],
  ] as const) {
    const turn = lerp(from, to, share);
    cushion(room, [0.3, 0.12, 0.34], inRoom(form, turn, outer - 0.09, 0.66).toArray(), color, [
      -1.25,
      turn + Math.PI + lean,
      0,
    ]);
  }
  for (const [share, size] of [
    [0.25, 0.17],
    [0.7, 0.15],
  ] as const)
    basket(room, inRoom(form, lerp(from, to, share), inner + 0.24, 0), () => size, 0.24, {
      color: REED,
    });
}

/** Where one cooks: a worktop along the wall, and shelves that hang from the ribs. */
function addKitchen(parts: PartBin, form: BornForm, from: number, to: number): void {
  const room = new Corner(parts, 'room');
  const top = form.weight === 2 ? 0.82 : 0.9;
  const outer = freeRadius(form, top) - 0.02;
  const steps = Math.round(Math.abs(to - from) / 0.09);
  const arc = (r: number, y: number): Vector3[] =>
    Array.from({ length: steps + 1 }, (_, i) => inRoom(form, lerp(from, to, i / steps), r, y));
  const depth = 0.46;
  const counter = [
    arc(outer, top),
    arc(outer - depth + 0.015, top),
    arc(outer - depth, top - 0.012),
    arc(outer - depth, top - 0.045),
    arc(outer - depth + 0.03, top - 0.05),
  ];
  room.add(gridSurface(counter, { flip: to > from }), shade(BAMBOO, 1.1));
  const ends = [from, to].map((turn) =>
    gridSurface([
      [inRoom(form, turn, outer - depth, top), inRoom(form, turn, outer, top)],
      [inRoom(form, turn, outer - depth, top - 0.05), inRoom(form, turn, outer, top - 0.05)],
    ]),
  );
  for (const end of ends) room.add(end, BAMBOO);
  // Below, baskets slide in and out between the legs instead of drawers.
  for (let i = 0; i <= steps; i += 5) {
    const turn = lerp(from, to, i / steps);
    room.add(
      rod(
        inRoom(form, turn, outer - depth + 0.05),
        inRoom(form, turn, outer - depth + 0.05, top - 0.04),
        0.026,
        8,
      ),
      BAMBOO_OLD,
    );
  }
  room.add(rope(arc(outer - depth + 0.05, 0.42), 0.02, 6), BAMBOO_OLD);
  const bays = Math.floor(steps / 5);
  for (let k = 0; k < bays; k += 1) {
    const turn = lerp(from, to, ((k + 0.5) * 5) / steps);
    for (const y of [0.02, 0.45])
      basket(
        room,
        inRoom(form, turn, outer - depth + 0.21, y),
        (u) => 0.15 + 0.02 * u,
        y > 0.1 ? 0.24 : 0.3,
        { color: shade(REED, 0.86 + 0.14 * ((k * 0.6 + y) % 1)), sides: 16 },
      );
  }
  const on = (share: number, away: number, y = top): Vector3 =>
    inRoom(form, lerp(from, to, share), outer - away, y);
  // A pan over an induction plate is the one machine in this corner.
  room.add(
    turned(
      [
        [0.15, 0],
        [0.15, 0.018],
        [0.14, 0.022],
      ],
      on(0.3, 0.24).toArray(),
      24,
    ),
    PALETTE.fitting,
  );
  bowl(room, on(0.3, 0.24, top + 0.02), 0.14, shade(PALETTE.steel, 0.75));
  // Cloud water, let through sand and coal, stands in cast glass for whoever comes in.
  basin(room, on(0.6, 0.22), 0.15);
  // The shelf hangs in cords, for a home that sways.
  const high = form.weight === 2 ? 1.3 : 1.42;
  const shelfOut = freeRadius(form, high) - 0.02;
  const shelf = (r: number, y: number): Vector3[] =>
    Array.from({ length: steps + 1 }, (_, i) => inRoom(form, lerp(from, to, i / steps), r, y));
  room.add(
    gridSurface(
      [
        shelf(shelfOut, high),
        shelf(shelfOut - 0.23, high),
        shelf(shelfOut - 0.24, high - 0.015),
        shelf(shelfOut - 0.23, high - 0.03),
        shelf(shelfOut, high - 0.03),
      ],
      { flip: to > from },
    ),
    BAMBOO,
  );
  // A lath along its edge keeps things from sliding when the wind tilts the deck.
  room.add(rope(shelf(shelfOut - 0.225, high + 0.05), 0.008, 5), BAMBOO_OLD);
  for (const share of [0.06, 0.5, 0.94])
    room.add(
      rod(
        inRoom(form, lerp(from, to, share), shelfOut - 0.225, high - 0.03),
        inRoom(
          form,
          lerp(from, to, share),
          shelfOut - 0.32,
          high + (form.weight === 2 ? 0.5 : 0.75),
        ),
        0.007,
        5,
      ),
      CORD,
    );
  // Gourds hang from it by their necks. What weighs much stands on it instead.
  const skins = [
    blend(PALETTE.accent, PALETTE.woodDark, 0.25),
    blend(PALETTE.accent, PALETTE.lining, 0.35),
    blend(PALETTE.clay, PALETTE.accent, 0.4),
  ];
  const count = form.weight === 2 ? 5 : 8;
  for (let k = 0; k < count; k += 1) {
    const share = 0.1 + (k + 0.1 * Math.sin(k * 2.1)) * (0.84 / count);
    const at = inRoom(form, lerp(from, to, share), shelfOut - 0.13, high);
    const size = 0.055 + 0.03 * ((k * 0.618) % 1);
    if (form.weight === 2) gourd(room, at, size * 1.15, skins[k % 3]!, false);
    else {
      const drop = 0.1 + 0.16 * ((k * 0.37) % 1) * (form.weight === 0 ? 1.6 : 1);
      const foot = at.clone().add(v3(0, -drop - size * 4.1, 0));
      room.add(rod(foot.clone().add(v3(0, size * 3.8, 0)), at, 0.004, 4), CORD);
      gourd(room, foot, size, skins[k % 3]!, true);
    }
  }
  if (form.weight < 2)
    for (const k of [0.2, 0.62])
      basket(room, inRoom(form, lerp(from, to, k), shelfOut - 0.12, high), () => 0.095, 0.13, {
        color: REED,
        sides: 14,
        hasLid: true,
      });
}

/** A bottle that grew: a belly, a waist, a neck, and a stopper of cord. */
export function gourd(room: Corner, at: Vector3, r: number, color: Color, isHung: boolean): void {
  const outline = (
    [
      [0.3, 0],
      [0.86, 0.35],
      [1, 0.95],
      [0.8, 1.6],
      [0.46, 2.05],
      [0.5, 2.5],
      [0.44, 2.9],
      [0.2, 3.3],
      [0.17, 3.8],
    ] as const
  ).map(([x, y]) =>
    Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2;
      return at.clone().add(v3(Math.cos(a) * x * r, y * r, Math.sin(a) * x * r));
    }),
  );
  room.add(gridSurface(outline, { closed: true, flip: true }), color);
  if (isHung) room.add(lashing(at.clone().add(v3(0, r * 2.1, 0)), UP, r * 0.5, 0.032, 8), CORD);
}

/** A round vessel of cast glass with water in it. */
export function basin(room: Corner, at: Vector3, r: number): void {
  room.add(
    turned(
      [
        [r * 0.45, 0],
        [r * 0.9, r * 0.35],
        [r, r * 0.85],
        [r * 0.88, r * 1.4],
        [r * 0.92, r * 1.5],
        [r * 0.8, r * 1.5],
        [r * 0.78, r * 1.36],
      ],
      at.toArray(),
      24,
    ),
    CAST,
  );
  room.add(
    turned(
      [
        [r * 0.8, r * 1.34],
        [r * 0.8, r * 1.35],
      ],
      at.toArray(),
      20,
    ),
    shade(blend(PALETTE.ink, PALETTE.linen, 0.3), 1),
  );
}

/** Beds under the roof, behind a rail. With much weight nobody sleeps where one can fall. */
function addBeds(parts: PartBin, form: BornForm): void {
  const room = new Corner(parts, 'room');
  const { loft } = form.build;
  if (loft === 0) {
    // An alcove at the level of the bench, with a curtain.
    const turn = -2.62;
    const at = inRoom(form, turn, freeRadius(form, 0.4) - 0.48, 0);
    room.add(
      softBox([1.9, 0.34, 0.92], [at.x, form.floor + 0.17, at.z], 0.03, [0, turn, 0], 2),
      shade(BAMBOO, 0.95),
    );
    slab(room, [1.84, 0.15, 0.88], [at.x, form.floor + 0.41, at.z], PALETTE.linen, turn);
    slab(room, [1.2, 0.1, 0.94], [at.x + 0.2, form.floor + 0.47, at.z - 0.05], MADDER, turn);
    return;
  }
  const y = form.floor + loft;
  const r = freeRadius(form, loft);
  const front = -0.62;
  const across = Math.sqrt(Math.max(0.2, r * r - (front / 0.93) ** 2));
  const count = Math.round((r + front) / 0.17);
  for (let i = 0; i < count; i += 1) {
    const z = lerp(front - 0.08, -r * 0.93 + 0.12, i / Math.max(1, count - 1));
    const half = Math.sqrt(Math.max(0.02, r * r - (z / 0.93) ** 2));
    room.add(
      softBox([half * 2, 0.045, 0.16], [0, y, z], 0.012),
      shade(BAMBOO, 0.86 + 0.08 * Math.sin(i * 2.1)),
    );
  }
  room.add(
    culm(straight(v3(-across, y - 0.05, front), v3(across, y - 0.05, front), 26), 0.055),
    BAMBOO,
  );
  // A net instead of boards: whoever rolls over is caught, and whoever wakes can see the table.
  room.add(
    culm(straight(v3(-across, y + 0.46, front), v3(across, y + 0.46, front), 26), 0.024),
    BAMBOO_OLD,
  );
  const mesh = Math.round((across * 2) / 0.16);
  for (let i = 0; i < mesh; i += 1) {
    const x = lerp(-across, across, i / mesh);
    const step = (across * 2) / mesh;
    room.add(rod(v3(x, y, front), v3(x + step, y + 0.46, front), 0.005, 4), CORD);
    room.add(rod(v3(x + step, y, front), v3(x, y + 0.46, front), 0.005, 4), CORD);
  }
  for (const x of [-0.75, 0.75]) {
    slab(room, [1.15, 0.16, 1.2], [x, y + 0.1, front - 0.68], PALETTE.linen);
    slab(room, [1.18, 0.1, 0.8], [x, y + 0.17, front - 0.55], x < 0 ? INDIGO : MADDER);
  }
  // The way up. One jumps with little weight, so two pegs are enough there.
  const foot = v3(1.3, form.floor, front + 0.42);
  const head = v3(1.24, y + 0.5, front - 0.02);
  const rungs = form.weight === 0 ? 4 : 7;
  for (const dx of [-0.17, 0.17])
    room.add(
      culm(
        straight(foot.clone().add(v3(dx, 0, 0)), head.clone().add(v3(dx * 0.8, 0, 0)), 20),
        0.024,
      ),
      BAMBOO,
    );
  for (let i = 1; i <= rungs; i += 1) {
    const p = foot.clone().lerp(head, (i / (rungs + 1)) * 0.95);
    room.add(
      rod(p.clone().add(v3(-0.2, 0, 0)), p.clone().add(v3(0.2, 0, 0)), 0.018, 7),
      BAMBOO_OLD,
    );
  }
}

/** The place in the light: a deep sill, plants, and a low cushion for whoever is small. */
function addWindowPlace(parts: PartBin, form: BornForm): void {
  const room = new Corner(parts, 'room');
  const { window, main, floor, lining } = form;
  // The ring of withes rises toward its ends, and what stands on the sill has to show above it.
  const bottom = window.y - window.halfHeight + 0.03;
  const z = main.beside(window, 0, -window.halfHeight, -lining).z;
  const wide = window.halfWidth;
  // Culms side by side, worn smooth: the best seat of the house is half garden, half child.
  const sill = bottom + 0.05;
  const lie = 0.044;
  for (let i = 0; i < 5; i += 1) {
    const back = z + 0.07 - i * 0.09;
    const half = wide * (0.74 + 0.045 * Math.min(i, 3));
    room.add(
      culm(straight(v3(-half, sill - lie, back), v3(half, sill - lie, back), 14), lie, {
        phase: i * 2,
        every: 6,
        sides: 9,
      }),
      shade(BAMBOO, 1.02 + 0.05 * Math.sin(i * 2.3)),
    );
  }
  for (const x of [-wide * 0.62, wide * 0.62]) {
    const head = v3(x, sill - lie * 2, z - 0.2);
    room.add(rod(head, v3(x, floor, z - 0.28), 0.03, 8), BAMBOO_OLD);
    room.add(lashing(v3(x, sill - lie, z - 0.29), v3(1, 0, 0), 0.05, 0.05, 10), CORD);
  }
  // Next year's rafters: seedlings of reed in a split culm.
  const [t0, t1, tz] = [-wide * 0.72, -wide * 0.02, z - 0.02];
  const trough = [
    [0.075, 0.09],
    [0.062, 0.02],
    [0.03, 0],
    [-0.03, 0],
    [-0.062, 0.02],
    [-0.075, 0.09],
    [-0.06, 0.09],
    [-0.05, 0.07],
    [0.05, 0.07],
    [0.06, 0.09],
    [0.075, 0.09],
  ] as const;
  room.add(
    loftLoops(
      [t0, t1].map((x) => trough.map(([dz, y]) => v3(x, sill + y, tz + dz))),
      { capStart: true, capEnd: true },
    ),
    BAMBOO_OLD,
  );
  room.add(
    softBox([t1 - t0 - 0.02, 0.02, 0.1], [(t0 + t1) / 2, sill + 0.068, tz], 0.005),
    shade(PALETTE.woodDark, 0.55),
  );
  const clumps = 7;
  for (let i = 0; i < clumps; i += 1) {
    const u = (i + 0.5) / clumps;
    // They grow where the lamp and the window both reach, and shorter to the side.
    plant(room, v3(lerp(t0, t1, u), sill + 0.07, tz), {
      leaves: 6,
      height: lerp(0.5, 0.2, u) * (0.85 + 0.3 * ((i * 0.618) % 1)),
      reach: 0.13,
      width: 0.016,
      droop: 0.04,
      seed: i * 1.9,
    });
  }
  cushion(
    room,
    [wide * 0.6, 0.09, 0.36],
    [wide * 0.42, sill + 0.035, z - 0.13],
    INDIGO,
    [0, 0, 0],
    true,
  );
  // A bird of folded reed: the only animal that anybody here has ever drawn from memory of a tale.
  const bird = v3(wide * 0.66, sill + 0.13, z - 0.02);
  room.add(
    gridSurface([
      [
        bird.clone().add(v3(-0.1, 0.075, -0.01)),
        bird.clone(),
        bird.clone().add(v3(-0.02, 0.08, 0.07)),
      ],
      [
        bird.clone().add(v3(-0.03, 0.02, -0.02)),
        bird.clone().add(v3(0.03, -0.03, 0)),
        bird.clone().add(v3(0.0, 0.02, 0.03)),
      ],
      [
        bird.clone().add(v3(0.09, 0.045, -0.01)),
        bird.clone().add(v3(0.1, 0.05, 0)),
        bird.clone().add(v3(0.09, 0.045, 0.01)),
      ],
    ]),
    PALETTE.linen,
  );
  // The low place.
  const low = childAt(form);
  cushion(
    room,
    [0.74, 0.16, 0.6],
    [low.x + 0.02, floor + 0.08, low.z - 0.06],
    PALETTE.accent,
    [0, 0.25, 0],
    true,
  );
  // A basket of moss and trailing green hangs where the light is best.
  const hang = v3(-wide * 0.98, floor + form.build.window.y + 0.28, z - 0.62);
  basket(room, hang.clone().add(v3(0, -0.13, 0)), (u) => 0.08 + 0.07 * Math.sin(u * 1.6), 0.14, {
    color: REED,
    sides: 16,
  });
  trailing(room, hang, 11, 0.5, 0.7);
  const hook = v3(hang.x * 0.96, floor + form.build.window.y + 1.05, hang.z * 0.96);
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2;
    room.add(
      rod(hang.clone().add(v3(Math.cos(angle) * 0.14, 0, Math.sin(angle) * 0.14)), hook, 0.004, 4),
      CORD,
    );
  }
}

/** Where a child kneels, on the cushion and below the eyes of the others. */
export const childAt = (form: BornForm): Vector3 =>
  v3(
    form.isTwin ? -0.5 : 0.32,
    form.floor + 0.145,
    form.main.at(0, form.main.shareAt(form.floor + 0.3)).z - 0.92,
  );

/** A lamp of thin reed paper on hoops. The shade is drawn apart, because it shines. */
export function lampOutline(form: BornForm): { rows: Vector3[][]; at: Vector3 } {
  const at = lampOverTable(form);
  if (form.isTwin) {
    // A spindle that lies in the air: the shape of the shuttle in the loom behind it.
    const [long, thick] = form.weight === 2 ? [0.42, 0.13] : [0.5, 0.15];
    const rows = Array.from({ length: 15 }, (_, i) => {
      const u = i / 14;
      const r = thick * Math.sin(Math.PI * lerp(0.07, 0.93, u)) ** 0.75 + (i % 2 ? 0.006 : 0);
      return Array.from({ length: 25 }, (__, c) => {
        const angle = (c / 24) * Math.PI * 2;
        const along = lerp(-long, long, u);
        return at
          .clone()
          .add(v3(along * 0.94, Math.cos(angle) * r, along * -0.34 + Math.sin(angle) * r));
      });
    });
    return { rows, at };
  }
  const [height, wide] =
    form.weight === 0 ? [0.62, 0.17] : form.weight === 1 ? [0.42, 0.2] : [0.2, 0.25];
  const folds = form.weight === 2 ? 5 : 9;
  const rows = Array.from({ length: folds * 2 + 1 }, (_, i) => {
    const u = i / (folds * 2);
    // The shape of the home itself, once more.
    const r =
      wide * (0.42 + 0.62 * Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.86)) ** 0.8) +
      (i % 2 ? 0.01 : 0);
    return Array.from({ length: 25 }, (__, c) => {
      const angle = (c / 24) * Math.PI * 2;
      return at.clone().add(v3(Math.cos(angle) * r, height * (u - 0.45), Math.sin(angle) * r));
    });
  });
  return { rows, at };
}

function addLampCord(parts: PartBin, form: BornForm): void {
  const at = lampOverTable(form);
  const room = new Corner(parts, 'room');
  const top = form.build.loft > 0 ? form.main.heightAt(0.95) : form.main.heightAt(0.93);
  room.add(rod(at.clone().add(v3(0, 0.2, 0)), v3(at.x * 0.3, top, at.z * 0.3), 0.007, 5), CORD);
  // Light, folded things turn over the table with every breath of air.
  if (form.weight === 2) return;
  for (let i = 0; i < 5; i += 1) {
    const angle = 1.9 + i * 0.62;
    const p = at
      .clone()
      .add(v3(Math.cos(angle) * 0.75, 0.42 + 0.1 * (i % 2), Math.sin(angle) * 0.35 + 0.2));
    room.add(rod(p, p.clone().setY(at.y + 1.0), 0.0025, 4), CORD);
    room.add(
      gridSurface([
        [p.clone().add(v3(-0.07, 0.02, 0)), p.clone(), p.clone().add(v3(0.07, 0.02, 0))],
        [
          p.clone().add(v3(-0.045, -0.03, 0.05)),
          p.clone().add(v3(0, -0.07, 0.02)),
          p.clone().add(v3(0.045, -0.03, 0.05)),
        ],
      ]),
      [MADDER, PALETTE.linen, INDIGO, PALETTE.accent, PALETTE.linen][i]!,
    );
  }
}

/** The husk of the children. Its floor is a net, and below the net there is only air. */
function addNest(parts: PartBin, form: BornForm): void {
  const { nest, floor } = form;
  const corner = new Corner(parts, 'nest');
  const { center } = nest.form;
  const radius = nest.radiusAt(nest.shareAt(floor)) - 0.02;
  const y = floor - 0.02;
  corner.add(
    rope(
      Array.from({ length: 40 }, (_, i) => {
        const angle = (i / 40) * Math.PI * 2;
        return v3(center.x + Math.cos(angle) * radius, y, center.z + Math.sin(angle) * radius);
      }),
      0.04,
      8,
      true,
    ),
    BAMBOO,
  );
  const cells = 12;
  const sag = (x: number, z: number): number =>
    y - 0.12 * Math.max(0, 1 - (x * x + z * z) / (radius * radius));
  for (let i = 1; i < cells; i += 1)
    for (const isAcross of [true, false]) {
      const u = (i / cells) * 2 - 1;
      const half = Math.sqrt(1 - u * u) * radius;
      const path = Array.from({ length: 9 }, (_, k) => {
        const [a, b] = [(k / 4 - 1) * half, u * radius];
        const [x, z] = isAcross ? [a, b] : [b, a];
        return v3(center.x + x, sag(x, z), center.z + z);
      });
      corner.add(rope(path, 0.011, 5), PALETTE.rope);
    }
  // What makes a net a bed: a pad, blankets, and a doll that is older than its owner.
  const [px, pz] = [center.x - radius * 0.3, center.z - radius * 0.25];
  cushion(corner, [radius * 1.05, 0.13, radius * 0.85], [px, y + 0.0, pz], INDIGO, [0, 0.5, 0]);
  cushion(corner, [0.42, 0.14, 0.32], [px - 0.2, y + 0.14, pz - 0.2], PALETTE.linen, [0, 0.9, 0]);
  cushion(
    corner,
    [0.36, 0.13, 0.3],
    [center.x + 0.35, y - 0.02, center.z + 0.45],
    MADDER,
    [0, 0.2, 0],
  );
}

export const nestLamp = (form: BornForm): Vector3 =>
  v3(form.nest.form.center.x, form.floor + 1.5, form.nest.form.center.z);

/** A curtain in the doorway to the lock, and the hooks beside it. */
function addDoorway(parts: PartBin, form: BornForm): void {
  const room = new Corner(parts, 'room');
  const { main, lining } = form;
  const way = main.openings[2]!;
  const from = main.beside(way, -way.halfWidth * 0.95, way.halfHeight * 0.86, -lining - 0.1);
  const to = main.beside(way, way.halfWidth * 0.95, way.halfHeight * 0.86, -lining - 0.1);
  const out = main.normal(way.turn, main.shareAt(way.y)).setY(0).normalize();
  room.add(
    drape(from, to, out, way.halfHeight * 1.78, 7, 0.035),
    blend(INDIGO, PALETTE.linen, 0.35),
  );
  room.add(rod(from.clone(), to.clone(), 0.018, 8), BAMBOO_OLD);
}

/** A cloth of many years between two ribs: each winter of storms added one band. */
function addHanging(parts: PartBin, form: BornForm): void {
  const room = new Corner(parts, 'room');
  const turn = -2.56;
  const high = form.weight === 2 ? 1.62 : 1.86;
  const low = form.weight === 2 ? 0.86 : 0.92;
  const wide = 0.24;
  const bands = [
    INDIGO,
    PALETTE.linen,
    MADDER,
    INDIGO,
    PALETTE.accent,
    PALETTE.linen,
    INDIGO,
    MADDER,
  ];
  const point = (across: number, y: number): Vector3 =>
    inRoom(form, turn + across * wide, freeRadius(form, y) - 0.03, y);
  bands.forEach((color, i) => {
    // Every winter ends in a wave: that year's highest wind, from one side of the door to the other.
    const edge = (row: number, k: number): number =>
      lerp(high, low, row / bands.length) +
      (row === 0 || row === bands.length ? 0 : 0.045 * Math.sin(k * 0.8 + row * 1.9));
    room.add(
      gridSurface(
        [i, i + 1].map((row) =>
          Array.from({ length: 13 }, (_, k) => point(k / 6 - 1, edge(row, k))),
        ),
        { flip: true },
      ),
      shade(color, 0.98),
    );
  });
  room.add(
    rope(
      Array.from({ length: 7 }, (_, k) => point((k / 3 - 1) * 1.12, high + 0.012)),
      0.016,
      7,
    ),
    BAMBOO_OLD,
  );
  // Herbs dry where the warm air gathers.
  if (form.build.loft === 0) return;
  for (let i = 0; i < 4; i += 1) {
    const at = v3(0.95 - i * 0.2, form.floor + form.build.loft - 0.12, -0.62);
    for (let k = 0; k < 5; k += 1) {
      const lean = (k - 2) * 0.035;
      room.add(
        rope(
          [
            at,
            at.clone().add(v3(lean * 0.5, -0.12, 0.01 * k)),
            at.clone().add(v3(lean, -0.26 - 0.02 * (k % 2), 0.02 * (k % 3))),
          ],
          (u) => 0.006 + 0.014 * u,
          5,
        ),
        i % 2 ? PALETTE.leafDark : blend(PALETTE.leaf, REED, 0.5),
      );
    }
    room.add(lashing(at.clone().add(v3(0, -0.02, 0)), UP, 0.016, 0.05, 8), CORD);
  }
}

export function addBornRoom(parts: PartBin, form: BornForm): void {
  stage('linings', () => addLining(parts, form.main, form, 'room'));
  stage('floors', () => addFloor(parts, form.main, form, 'room'));
  stage('linings', () => addLining(parts, form.nest, form, 'nest'));
  addPanes(parts, form);
  addDoorway(parts, form);
  addLock(parts, form);
  for (const small of form.smalls)
    addBesideWindow(new Corner(parts, 'room'), form, form.main, small);
  if (form.isTwin) {
    stage('floors', () => addFloor(parts, form.nest, form, 'nest'));
    addKitchen(parts, form, -2.72, -1.92);
    addLoomRoom(parts, form);
    return;
  }
  addTable(parts, form);
  const isLow = form.weight === 2;
  addKitchen(parts, form, 3.25, 2.12);
  if (isLow) addBench(parts, form, 1.95, 0.72);
  else addBench(parts, form, -2.95, -2.18);
  if (!isLow) addBench(parts, form, 1.02, 0.5);
  addBeds(parts, form);
  addHanging(parts, form);
  addWindowPlace(parts, form);
  addLampCord(parts, form);
  addNest(parts, form);
  addBesideWindow(new Corner(parts, 'nest'), form, form.nest, form.look);
}

/** Behind the door: hooks, clogs, and a lamp. Nobody stays here. */
function addLock(parts: PartBin, form: BornForm): void {
  const { lock, floor } = form;
  stage('floors', () => addFloor(parts, lock, form, 'lock'));
  for (const { geometry } of lock.skin(lock.shareAt(floor - 0.05), 0.96, {
    out: -0.12,
    puff: 0,
    columns: 2,
    rowMeters: 0.35,
  }))
    parts.add('lock', flipped(geometry), FILM);
  const corner = new Corner(parts, 'lock');
  for (let i = 0; i < lock.form.ribs; i += 1)
    corner.add(rope(lock.rib(i, lock.shareAt(floor), 0.95, 12, -0.14), 0.026, 6), BAMBOO);
  // What one takes off here: two capes of oiled cloth on pegs, and clogs for the wet deck.
  const back = form.door.turn + Math.PI;
  const wall = (turn: number, y: number, away: number): Vector3 =>
    lock.at(turn, lock.shareAt(floor + y), -0.17 - away);
  for (const [dt, color, long] of [
    [-0.5, PALETTE.accent, 0.95],
    [0.12, INDIGO, 0.7],
  ] as const) {
    const turn = back + dt;
    const peg = wall(turn, 1.42, 0.08);
    corner.add(rod(wall(turn, 1.42, 0), peg, 0.014, 6), BAMBOO_OLD);
    const side = v3(Math.cos(turn), 0, -Math.sin(turn));
    const out = v3(-Math.sin(turn), 0, -Math.cos(turn));
    const rows = [0, 0.12, 0.4, 0.75, 1].map((u) =>
      Array.from({ length: 13 }, (_, k) => {
        const s = k / 6 - 1;
        return peg
          .clone()
          .addScaledVector(side, s * (0.05 + 0.2 * u ** 0.6))
          .addScaledVector(out, 0.03 + 0.05 * u * Math.cos(k * 1.9) + 0.05 * u * (1 - s * s))
          .add(v3(0, -long * u, 0));
      }),
    );
    corner.add(gridSurface(rows), color);
  }
  for (const [dt, r] of [
    [-0.72, 0.5],
    [-0.45, 0.52],
    [0.2, 0.54],
  ] as const) {
    const turn = back + dt;
    const p = v3(
      lock.form.center.x + Math.sin(turn) * r,
      floor + 0.05,
      lock.form.center.z + Math.cos(turn) * r,
    );
    corner.add(softBox([0.1, 0.09, 0.24], p.toArray(), 0.04, [0, turn, 0], 2), BAMBOO_OLD);
  }
}

/** Every small window holds one thing that was put there to be seen from the deck. */
function addBesideWindow(corner: Corner, form: BornForm, husk: Husk, opening: Opening): void {
  const { halfWidth: a, halfHeight: b } = opening;
  const at = (across: number, up: number, deep = 0.12): Vector3 =>
    husk.beside(opening, across, up, -form.lining - deep);
  const board = [at(-a * 1.1, -b * 0.82), at(a * 1.1, -b * 0.82)];
  corner.add(rope(board, 0.05, 8), shade(BAMBOO, 1.05));
  corner.add(rope([at(-a * 1.1, -b * 0.82, 0.03), at(a * 1.1, -b * 0.82, 0.03)], 0.045, 8), BAMBOO);
  const top = -b * 0.82 + 0.05;
  gourd(corner, at(-a * 0.42, top, 0.09), 0.062, blend(PALETTE.accent, PALETTE.linen, 0.25), false);
  const pot = at(a * 0.42, top, 0.09);
  bowl(corner, pot, 0.075, blend(MADDER, PALETTE.linen, 0.15));
  plant(corner, pot.clone().add(v3(0, 0.05, 0)), {
    leaves: 7,
    height: b * 0.95,
    reach: 0.15,
    width: 0.034,
    droop: 0.05,
    seed: opening.turn * 3,
  });
}

export const lockLamp = (form: BornForm): Vector3 =>
  v3(form.lock.form.center.x, form.floor + 1.75, form.lock.form.center.z);

/** Milky film: cream, with a warmer gore here and there where a sheet was replaced. */
export function skinPaint(
  floor: number,
  seed: number,
): (patch: number, across: number, y: number) => Color {
  const old = blend(PALETTE.linen, PALETTE.canvas, 0.5);
  return (patch, across, y) => {
    const gore = (patch * 0.618 + seed * 0.37) % 1;
    const tone = gore > 0.86 ? blend(old, PALETTE.accent, 0.16) : shade(old, 0.96 + 0.06 * gore);
    // Rain dries last along the ribs and leaves a faint line there.
    const edge = Math.abs(across * 2 - 1) ** 6;
    // The reed behind it shows as a warmer band, and the belly stays in its own shade.
    const reed = 0.2 * (1 - smoothstep(floor - 0.5, floor + 1.9, y));
    return blend(blend(tone, REED, reed), PALETTE.canvasSoil, 0.22 * edge);
  };
}

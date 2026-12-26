import { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  chamferedOutline,
  gridSurface,
  lerp,
  profileRing,
  rod,
  softBox,
  sweepInPlane,
  turned,
} from '../../kit/shapes';
import { byWeight, DEEP, type Form, type House } from './form';
import type { LitParts } from './lit';

import { cane, lashing, ticks } from './shapes';
import { at } from './things';
import { basket, stone } from './things-outside';
import {
  BEAM,
  BIRCH,
  CANE,
  CORD,
  EARTH,
  FIRED,
  PLASTER,
  REED,
  REED_NEW,
  SAGE,
  vary,
} from './tints';

/**
 * What one sees of a house before its front: from the hill, and from the lane behind it. Each roof
 * has one place where light goes in by day and comes out by night, and each back a trace of people.
 */

/** Where a roof of tiles is glass instead, as shares of each slope from the eave to the ridge. */
export interface Glazed {
  from: number;
  to: number;
  low: number;
  high: number;
}

/** Over the passage between two cabins, so that it is not a tunnel. */
export const glazedIn = ({ right, second }: Form): Glazed | null =>
  second ? { from: right + 0.12, to: second.from - 0.12, low: 0.3, high: 0.86 } : null;

/** Panes of the ship in a wooden frame, on both slopes over the passage. */
export function addSkylight({ parts, form }: House): void {
  const { roof } = form;
  const band = glazedIn(form);
  if (!band) return;
  const crest = roof.crest;
  const { from, to, low, high } = band;
  for (const [start, end] of [
    [0, crest],
    [1, crest],
  ] as const) {
    // A little longer than the hole, because tiles end where they end.
    const share = (t: number): number => lerp(start, end, lerp(low - 0.05, high + 0.05, t));
    const lay = (x: number, t: number, up: number): Vector3 => roof.at(x, share(t), up);
    const xs = [from, (from + to) / 2, to];
    const rows = ticks(0, 1, 0.2);
    parts.add(
      'glass',
      gridSurface(
        rows.map((t) => xs.map((x) => lay(x, t, 0.05))),
        { flip: start > 0 },
      ),
      PALETTE.linen,
    );
    for (const x of xs)
      parts.add(
        'hard',
        sweepInPlane(
          ticks(-0.02, 1.02, 0.1).map((t) => lay(x, t, 0.055).setX(x)),
          at(1, 0, 0),
          chamferedOutline(0.09, x === xs[1] ? 0.045 : 0.09, 0.01),
        ),
        BIRCH,
      );
    for (const t of [0, 0.5, 1])
      parts.add('hard', rod(lay(from, t, 0.06), lay(to, t, 0.06), 0.034, 8), BIRCH);
  }
}

/** A blind with a lamp behind it, so that a house seen from behind is not asleep. */
function addBlind(
  blinds: LitParts,
  center: Vector3,
  width: number,
  height: number,
  color = PALETTE.linen,
): void {
  const { x, y, z } = center;
  const rows = ticks(-0.5, 0.5, 0.17).map((v) =>
    ticks(-0.5, 0.5, 0.17).map((u) => at(x + u * width, y + v * height, z)),
  );
  blinds.add(
    gridSurface(rows, { flip: true }),
    color,
    (p) => 0.92 * Math.exp(-(((p.x - x) / width) ** 2 + ((p.y - y) / height) ** 2) * 1.6),
  );
}

/** A frame of the ship that looks along -z, around a blind. */
function addPortFrame({ parts }: House, center: Vector3, width: number, radius: number): void {
  parts.add(
    'hard',
    profileRing(
      { width, height: width, radius, cornerSteps: 7 },
      [
        [0.09, -0.1],
        [0.09, 0.05],
        [0.075, 0.065],
        [0.012, 0.065],
        [0, 0.05],
        [0, -0.05],
      ],
      (px, py, pz) => at(center.x - px, center.y + py, center.z - pz),
      { orient: false },
    ),
    PALETTE.shellDark,
  );
}

/** A port in the back of a cabin. */
export function addBackPort(house: House, blinds: LitParts, center: Vector3): void {
  const out = center.clone().add(at(0, 0, house.form.wishes.isFrigid ? -0.12 : -0.05));
  addPortFrame(house, out, 0.5, 0.25);
  addBlind(blinds, out, 0.5, 0.5);
}

/**
 * A room under the roof as at home, though nothing asked for a roof so high. Its walls are the lid
 * and the sides of an empty crate.
 */
export function addDormer(house: House, blinds: LitParts): void {
  const { parts, form } = house;
  const { roof } = form;
  const x = 0.95;
  const [wide, high] = [1.55, 0.86];
  const front = -2.75;
  const low = roof.heightAt(x, front, 0.05);
  // Where the lid of the dormer meets the slope again.
  const s = roof.shareAtZ(x, front);
  let meet = s;
  while (roof.on(x, meet).y < low + high && meet > 0.45) meet -= 0.005;
  const end = roof.on(x, meet).z + 0.12;
  const deep = end - front;
  // Its sides are cut along the slope, so that nothing of it hangs down inside.
  const top = low + high;
  const sides = ticks(front, end, 0.12);
  for (const side of [-1, 1])
    parts.add(
      'hard',
      gridSurface(
        [0, 1].map((v) =>
          sides.map((z) => {
            const px = x + (side * wide) / 2;
            return at(px, lerp(Math.min(top, roof.heightAt(px, z, 0.01)), top, v), z);
          }),
        ),
        { flip: side < 0 },
      ),
      SAGE,
    );
  const across = ticks(x - wide / 2, x + wide / 2, 0.2);
  parts.add(
    'hard',
    gridSurface(
      [0, 1].map((v) =>
        across.map((px) => at(px, lerp(roof.heightAt(px, front, 0.01), top, v), front)),
      ),
      { flip: true },
    ),
    SAGE,
  );
  for (const side of [-1, 1])
    parts.add(
      'hard',
      softBox(
        [0.07, high + 0.12, 0.09],
        [x + side * (wide / 2 - 0.02), low + high / 2, front],
        0.02,
      ),
      PALETTE.shellDark,
    );
  // Its lid throws the rain to the back.
  parts.add(
    'hard',
    softBox(
      [wide + 0.34, 0.07, deep + 0.38],
      [x, low + high + 0.05, front + deep / 2 - 0.14],
      0.03,
      [-0.07, 0, 0],
      2,
    ),
    shade(BEAM, 1.15),
  );
  parts.add(
    'hard',
    softBox([wide + 0.36, 0.1, 0.05], [x, low + high - 0.01, front - 0.33], 0.015),
    BIRCH,
  );
  const middle = at(x, low + high * 0.52, front - 0.03);
  addPortFrame(house, middle, 0.58, 0.16);
  addBlind(blinds, middle, 0.58, 0.58, blend(PALETTE.linen, PALETTE.accent, 0.22));
  // Beside it the warm air of the house goes out.
  const [vx, vz] = [x + 1.6, -1.7];
  const foot = roof.heightAt(vx, vz) - 0.2;
  parts.add(
    'hard',
    turned(
      [
        [0.13, 0],
        [0.13, 0.95],
        [0.1, 0.95],
        [0.1, 1.02],
        [0.24, 1.0],
        [0.2, 1.08],
        [0.05, 1.17],
        [0.01, 1.18],
      ],
      [vx, foot, vz],
      16,
    ),
    PALETTE.steel,
  );
}

/** The wash of a week. It dries outside, because the air here is as thick as at home. */
export function addWash({ parts, form, random }: House): void {
  const { posts, roof, wishes } = form;
  const [a, b] = [posts[1]! + 0.1, posts[2]! - 0.1];
  const z = roof.at(a, 0.9, 0).z + 0.12;
  const high = Math.min(1.55, roof.heightAt(a, z) - 0.32);
  const sag = 0.12;
  const line = (u: number): Vector3 => at(lerp(a, b, u), high - sag * (1 - (2 * u - 1) ** 2), z);
  parts.add('hard', cane([0, 0.25, 0.5, 0.75, 1].map(line), 0.008, 5, 3), PALETTE.rope);
  const items = [
    [0.12, 0.34, 0.5, PALETTE.linen],
    [0.24, 0.3, 0.44, PALETTE.wool],
    [0.37, 0.6, 0.74, PALETTE.canvas],
    [0.53, 0.32, 0.5, PALETTE.ink],
    [0.64, 0.17, 0.3, PALETTE.accent],
    [0.71, 0.17, 0.3, PALETTE.accent],
    [0.84, 0.62, 0.8, PALETTE.linen],
  ] as const;
  for (const [u, wide, long, color] of items) {
    const du = wide / (b - a) / 2;
    const drop = Math.min(long, high - 0.3);
    const phase = random() * 6;
    // Cloth hangs still where it weighs much and swings where it weighs little.
    const swing = byWeight(wishes, 0.24, 0.1, 0.03);
    const rows = [0, 0.4, 0.75, 1].map((v) =>
      [-1, -0.6, -0.2, 0.2, 0.6, 1].map((k) =>
        line(u + du * k).add(
          at(
            0,
            -drop * v * (1 - swing * 0.3),
            -swing * v * v + 0.025 * v * Math.sin(k * 4 + phase),
          ),
        ),
      ),
    );
    parts.add('hard', gridSurface(rows), vary(color, 0.05, random));
  }
}

/** An eyelid in the reed: the roof lifts its edge, and a row of panes looks out below it. */
export function addEyelid(house: House, lit: LitParts, x: number, wide: number): void {
  const { parts, form } = house;
  const { roof, wishes } = form;
  const isHeavy = wishes.weight === 2;
  const crest = roof.crest;
  const face = crest + (1 - crest) * 0.4;
  const top = crest + (1 - crest) * 0.03;
  const high = byWeight(wishes, 0.98, 0.82, 0.56);
  // Three columns to a bundle, as in the roof around it.
  const bundles = Math.round(wide / (isHeavy ? 0.46 : 0.27));
  const us = Array.from({ length: bundles * 3 + 1 }, (_, i) => (2 * i) / (bundles * 3) - 1);
  const rise = (u: number): number => high * Math.cos((u * Math.PI) / 2) ** 1.5;
  const px = (u: number): number => x + (u * wide) / 2;
  const cover = isHeavy ? 0.1 : 0.06;
  const tone = isHeavy ? shade(FIRED, 0.92) : blend(REED, REED_NEW, 0.45);
  const lid = (u: number, v: number, up: number): Vector3 =>
    roof.at(px(u), lerp(face + 0.035, top, v), cover + (rise(u) + 0.02) * (1 - v) ** 1.25 + up);
  const thick = isHeavy ? 0.09 : 0.17;
  const courses = isHeavy ? 2 : 4;
  // Like the roof around it, the lid lies in courses, each with its cut edge.
  for (let c = 0; c < courses; c += 1) {
    const [a, b] = [c / courses, Math.min(1, (c + 1.2) / courses)];
    const step = c ? (isHeavy ? 0.08 : 0.1) : thick;
    const isLast = c === courses - 1;
    const sewn = isHeavy ? 0.045 : 0.026;
    const row = (v: number, up: number, deep: number): Vector3[] =>
      us.map((u, k) => {
        const own = ((Math.floor(k / 3) * 0.618 + c * 0.37) % 1) - 0.5;
        const isSeam = k % 3 === 0;
        return lid(u, v + (isSeam ? 0.012 : own * 0.02) * deep, up - (isSeam ? sewn * deep : 0));
      });
    parts.add(
      'hard',
      gridSurface(
        [
          row(a + 0.004, 0, 1),
          row(a, step * 0.8, 1),
          row(a + 0.03, step, 1),
          row(lerp(a, b, 0.5), step * 0.8, 0.8),
          row(b, isLast ? 0.02 : 0.05, isLast ? 0 : 0.5),
        ],
        { flip: true },
      ),
      (_p, _n, index) => {
        const line = Math.floor(index / us.length);
        const k = index % us.length;
        const own = 0.92 + 0.15 * ((Math.floor(k / 3) * 0.618 + c * 0.37) % 1);
        return shade(tone, (line < 2 ? 0.66 : line === 2 ? 1.12 : 1) * own - (k % 3 ? 0 : 0.07));
      },
    );
  }
  // Below it, back to the panes.
  parts.add(
    'hard',
    gridSurface([
      us.map((u) => lid(u, 0.004, 0)),
      us.map((u) => roof.at(px(u), face - 0.03, cover + rise(u))),
    ]),
    shade(tone, 0.7),
  );
  const pane = (u: number, v: number): Vector3 =>
    roof.at(px(u), face, lerp(-0.02, cover + rise(u) - 0.01, v));
  lit.add(
    gridSurface(
      [0, 0.35, 0.7, 1].map((v) => us.map((u) => pane(u, v))),
      { flip: true },
    ),
    PALETTE.linen,
    (p) => 0.95 - 0.35 * Math.abs((p.x - x) / wide),
  );
  for (const u of [-0.62, -0.31, 0, 0.31, 0.62])
    parts.add(
      'hard',
      rod(pane(u, 0), pane(u, 1), isHeavy ? 0.034 : 0.022, 7),
      isHeavy ? FIRED : CANE,
    );
  parts.add(
    'hard',
    cane(
      us.filter((_, i) => i % 3 === 0).map((u) => pane(u, 0.12)),
      0.03,
      7,
      2,
    ),
    isHeavy ? shade(FIRED, 1.1) : shade(CANE, 0.9),
  );
}

/** Warm air rises to the crest and leaves below a small roof of its own, over the stove. */
export function addHood(house: House, lit: LitParts, x: number): void {
  const { parts, form, random } = house;
  const { roof, wishes } = form;
  const crest = roof.crest;
  const foot = roof.at(x, crest, 0);
  const high = byWeight(wishes, 0.95, 0.72, 0.42);
  const wide = byWeight(wishes, 0.34, 0.42, 0.55);
  const clay = shade(FIRED, 1.02);
  parts.add(
    'hard',
    turned(
      [
        [wide * 1.35, -0.25],
        [wide * 1.3, 0.12],
        [wide * 1.12, 0.2],
        [wide * 1.0, 0.24],
      ],
      foot.toArray(),
      24,
    ),
    clay,
  );
  const [y0, y1] = [foot.y + 0.22, foot.y + 0.2 + high * 0.62];
  const ring = (y: number, r: number): Vector3[] =>
    Array.from({ length: 25 }, (_, i) => {
      const angle = (i / 24) * Math.PI * 2;
      return at(foot.x + Math.cos(angle) * r, y, foot.z + Math.sin(angle) * r);
    });
  lit.add(
    gridSurface([0, 0.5, 1].map((v) => ring(lerp(y0, y1, v), wide * 0.78)).reverse()),
    PALETTE.linen,
    (p) => 0.95 - (0.4 * (p.y - y0)) / (y1 - y0),
  );
  for (let i = 0; i < 6; i += 1) {
    const angle = (i / 6) * Math.PI * 2 + 0.3;
    const [c, s] = [Math.cos(angle) * wide * 0.95, Math.sin(angle) * wide * 0.95];
    parts.add(
      'hard',
      rod(at(foot.x + c, y0 - 0.05, foot.z + s), at(foot.x + c, y1 + 0.03, foot.z + s), 0.03, 7),
      wishes.weight === 2 ? clay : CANE,
    );
  }
  const cap = wishes.weight === 2 ? shade(FIRED, 0.86) : blend(REED, REED_NEW, 0.3);
  for (let i = 0; i < 3; i += 1) {
    const r = wide * (1.75 - i * 0.5);
    const y = y1 + i * 0.13 * (0.6 + high * 0.6);
    parts.add(
      'hard',
      turned(
        [
          [r * 0.9, y - 0.02],
          [r, y],
          [r, y + 0.07],
          [r * 0.93, y + 0.1],
          [r * 0.35, y + 0.26 * (0.6 + high * 0.6)],
        ],
        [foot.x, 0, foot.z],
        22,
      ),
      vary(shade(cap, 1 + 0.06 * i), 0.04, random),
    );
  }
}

/** The way out behind the house, below the raised edge: a cane door, a lamp, and things for the beds. */
export function addBackDoor(house: House, lit: LitParts): void {
  const { parts, form, random } = house;
  const { gate, roof, floor, wishes, thick } = form;
  if (!gate) return;
  const { x, half } = gate;
  const z = -3.3;
  const wide = half * 0.98;
  const under = (px: number): number => roof.heightAt(px, z, -thick - 0.02) + 0.06;
  const wall = wishes.isIce
    ? shade(PLASTER, 0.86)
    : wishes.isFrigid
      ? blend(REED, REED_NEW, 0.4)
      : EARTH[1];
  const xs = ticks(x - wide - 0.4, x + wide + 0.4, 0.2);
  parts.add(
    'hard',
    gridSurface(
      [0, 0.33, 0.66, 1].map((v) => xs.map((px) => at(px, lerp(DEEP, under(px), v), z))),
      { flip: true },
    ),
    wall,
  );
  const width = byWeight(wishes, 0.84, 0.92, 1.1);
  const height = byWeight(wishes, 2.05, 1.8, 1.58);
  const dx = x - byWeight(wishes, 0.24, 0.22, 0.05);
  const lay = (px: number, py: number, pz: number): Vector3 =>
    at(dx - px, floor + 0.04 + height / 2 + py, z - pz);
  const wood = blend(PALETTE.ink, PALETTE.leafDark, 0.35);
  parts.add(
    'hard',
    profileRing(
      { width, height, radius: 0.12, cornerSteps: 5 },
      [
        [0.12, -0.02],
        [0.12, 0.07],
        [0.02, 0.07],
        [0, 0.05],
        [0, 0],
      ],
      lay,
      { orient: false },
    ),
    shade(CANE, 0.7),
  );
  for (let i = 0; i < 4; i += 1) {
    const w = width / 4;
    const p = lay(-width / 2 + w * (i + 0.5), 0, 0.02);
    parts.add(
      'hard',
      softBox([w - 0.01, height - 0.02, 0.04], [p.x, p.y, p.z], 0.012),
      vary(wood, 0.07, random),
    );
  }
  const pane = lay(0, height * 0.2, 0.055);
  addBlind(lit, pane, 0.34, 0.4, blend(PALETTE.linen, PALETTE.accent, 0.12));
  addPortFrameOf(house, pane, 0.34, 0.4);
  // The lamp for whoever comes home from the beds after dark.
  const lx = x + half * 0.42;
  parts.add(
    'glow',
    turned(
      [
        [0.02, -0.07],
        [0.06, -0.03],
        [0.065, 0.03],
        [0.03, 0.06],
      ],
      [lx, floor + height * 0.92, z - 0.13],
      14,
    ),
    PALETTE.linen,
  );
  parts.add(
    'hard',
    rod(
      at(lx, floor + height * 0.92 + 0.07, z),
      at(lx, floor + height * 0.92 + 0.07, z - 0.16),
      0.014,
      7,
    ),
    CORD,
  );
  // A landing, and steps down to the ground.
  const tone = wishes.isIce ? shade(PLASTER, 0.9) : wishes.isFrigid ? shade(CANE, 0.8) : EARTH[0];
  const run = 0.3;
  const count = Math.max(1, Math.ceil(floor / byWeight(wishes, 0.4, 0.24, 0.19)));
  const landing = Math.max(0.5, 1.95 - count * run);
  for (let i = 0; i < count; i += 1) {
    const top = floor * (1 - i / count);
    const [z0, z1] = [i ? z - landing - (i - 1) * run : z, z - landing - i * run];
    parts.add(
      'hard',
      softBox(
        [wide * 1.36, top - DEEP, z0 - z1 + 0.02],
        [x, (top + DEEP) / 2, (z0 + z1) / 2],
        0.03,
      ),
      vary(tone, 0.05, random),
    );
  }
  if (landing > 0.7) {
    basket(house, at(x + wide * 0.42, floor, z - 0.35), 0.21, 0.3);
    parts.add(
      'hard',
      rod(
        at(x + wide * 0.62, floor, z - 0.3),
        at(x + wide * 0.58, floor + 1.35, z - 0.04),
        0.014,
        6,
      ),
      CANE,
    );
    parts.add(
      'hard',
      softBox([0.2, 0.05, 0.03], [x + wide * 0.62, floor + 0.04, z - 0.32], 0.01),
      PALETTE.steel,
    );
  }
}

function addPortFrameOf({ parts }: House, center: Vector3, width: number, height: number): void {
  parts.add(
    'hard',
    profileRing(
      { width, height, radius: 0.14, cornerSteps: 5 },
      [
        [0.05, -0.03],
        [0.05, 0.02],
        [0, 0.02],
        [0, -0.01],
      ],
      (px, py, pz) => at(center.x - px, center.y + py, center.z - pz),
      { orient: false },
    ),
    shade(CANE, 0.62),
  );
}

/** Behind the open hall one goes straight on: a rack with mats that dry in the wind, and a stone. */
export function addRack(house: House): void {
  const { parts, form, random } = house;
  const { wishes } = form;
  const z = -5.05;
  const [a, b] = [-3.1, 0.7];
  const high = byWeight(wishes, 1.75, 1.45, 1.1);
  const posts = byWeight(wishes, 2, 3, 4);
  const radius = byWeight(wishes, 0.03, 0.04, 0.07);
  for (let i = 0; i < posts; i += 1) {
    const x = lerp(a, b, i / (posts - 1));
    parts.add('hard', rod(at(x, DEEP, z), at(x, high + 0.12, z), radius, 9), shade(CANE, 0.85));
    lashing(parts, 'hard', at(x, high, z), at(0, 1, 0), radius, CORD, 4);
  }
  for (const y of [high, high * 0.45])
    parts.add('hard', rod(at(a - 0.2, y, z), at(b + 0.2, y, z), radius * 0.7, 8), CANE);
  const cloths = [PALETTE.wool, REED_NEW, PALETTE.linen, PALETTE.accent, REED_NEW];
  for (const [i, color] of cloths.entries()) {
    const u = (i + 0.5) / cloths.length;
    const x = lerp(a, b, u);
    const w = (b - a) / cloths.length - 0.16;
    const long = high * (0.52 + 0.2 * ((i * 0.618) % 1));
    const cloth = [
      [-0.045, long * 0.7],
      [-0.03, 0.02],
      [0, -radius * 0.9],
      [0.03, 0.02],
      [0.05, long],
    ].map(([dz, down]) => [-0.5, 0, 0.5].map((k) => at(x + k * w, high - down!, z - dz!)));
    parts.add('hard', gridSurface(cloth), vary(color, 0.06, random));
  }
  stone(house, at(b + 0.75, 0.02, z + 0.1), 0.2);
}

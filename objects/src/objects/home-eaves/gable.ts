import { type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  chamferedOutline,
  gridSurface,
  lerp,
  rod,
  rope,
  softBox,
  sweepInPlane,
} from '../../kit/shapes';
import { ballastCrate, tightLine } from './things-outside';
import { addRime } from './coat';
import { addDormer, addSkylight, type Glazed, glazedIn } from './back';
import { byWeight, DEEP, type Form, type House } from './form';
import type { LitParts } from './lit';
import { facets, ticks } from './shapes';
import { at } from './things';
import { BEAM, BIRCH, SAGE, TILE, vary } from './tints';

/**
 * The roof as they had it at home: tiles on battens, battens on rafters, a beam on posts, and a
 * brace at each head. They did not work out whether the place asks for it.
 */
export function addGable(house: House, blinds: LitParts): void {
  const { form } = house;
  addTiles(house);
  addUnderside(house);
  addVerges(house);
  for (const x of form.bays) addRafter(house, x);
  for (const x of form.posts) addPost(house, x);
  addFrontBeam(house);
  if (form.wishes.weight === 0) addTies(house);
  if (form.sag) {
    addProps(house, form.sag);
    addPatch(house, form.sag);
  }
  if (form.second) addSkylight(house);
  else addDormer(house, blinds);
  if (form.wishes.isFrigid) addRime(house);
}

type Quad = [Vector3, Vector3, Vector3, Vector3];

const TILE_THICK = 0.045;

/** One tile: a slab whose nose lies on the next one below, with a worn bevel along the nose. */
function addTile(
  { parts, form }: House,
  x0: number,
  x1: number,
  nose: number,
  tail: number,
  color: Color,
): void {
  const { roof } = form;
  const bevel = 0.018;
  const length = roof.lengthAt(0);
  const s = (t: number): number => lerp(nose, tail, t);
  const soft = bevel / (Math.abs(tail - nose) * length);
  const liftAt = (t: number): number => lerp(TILE_THICK * 1.1, 0.004, t);
  const p = (x: number, t: number, up: number): Vector3 => roof.at(x, s(t), liftAt(t) + up);
  const [a, b] = [x0 + bevel, x1 - bevel];
  const up = TILE_THICK;
  const low = up - bevel * 0.8;
  const front = tail > nose;
  const quads = [
    [p(a, soft, up), p(b, soft, up), p(b, 1, up), p(a, 1, up)],
    [p(a, 0, low), p(b, 0, low), p(b, soft, up), p(a, soft, up)],
    [p(a, 0, 0), p(b, 0, 0), p(b, 0, low), p(a, 0, low)],
    [p(x0, soft, low), p(a, soft, up), p(a, 1, up), p(x0, 1, low)],
    [p(b, soft, up), p(x1, soft, low), p(x1, 1, low), p(b, 1, up)],
    [p(x0, soft, 0), p(x0, soft, low), p(x0, 1, low), p(x0, 1, 0)],
    [p(x1, soft, low), p(x1, soft, 0), p(x1, 1, 0), p(x1, 1, low)],
    [p(x0, soft, low), p(a, 0, low), p(a, soft, up), p(a, soft, up)],
    [p(b, 0, low), p(x1, soft, low), p(b, soft, up), p(b, soft, up)],
  ] as Quad[];
  const turned = front ? quads : quads.map(([q, r, t, u]): Quad => [r, q, u, t]);
  const [worn, side] = [shade(color, 1.4), shade(color, 0.8)];
  parts.add('hard', facets(turned), (_position, _normal, index) => {
    const quad = Math.floor(index / 4);
    return quad === 0 ? color : quad === 1 || quad > 6 ? worn : side;
  });
}

function addTiles(house: House): void {
  const { form, random, parts } = house;
  const { roof, wishes } = form;
  const length = roof.lengthAt(0);
  const crest = roof.crest;
  const wide = byWeight(wishes, 0.74, 0.62, 0.52);
  const course = byWeight(wishes, 0.52, 0.45, 0.38);
  const reach = roof.reach - 0.1;
  const glazed = glazedIn(form);
  for (const [from, to] of [
    [0, crest],
    [1, crest],
  ] as const) {
    const rows = Math.round((Math.abs(to - from) * length) / course);
    for (let row = 0; row < rows; row += 1) {
      const nose = lerp(from, to, row / rows);
      const tail = lerp(from, to, Math.min(1, (row + 1.16) / rows));
      const count = Math.round((2 * reach) / wide);
      const shift = row % 2 ? 0.5 : 0;
      const tone = vary(TILE, 0.07, random);
      for (let i = -1; i < count; i += 1) {
        const x0 = Math.max(-reach, lerp(-reach, reach, (i + shift) / count) + 0.004);
        const x1 = Math.min(reach, lerp(-reach, reach, (i + 1 + shift) / count) - 0.004);
        // A few were pressed again in later years, from the soil of another pit.
        const isNew = random() > 0.975;
        const color = vary(isNew ? blend(TILE, PALETTE.clay, 0.45) : tone, 0.09, random);
        const middle = (row + 0.5) / rows;
        if (from === 0 && isPatched(form, (x0 + x1) / 2, middle)) continue;
        const open = glazed && middle > glazed.low && middle < glazed.high ? glazed : null;
        const pieces = open
          ? [
              [x0, Math.min(x1, open.from)],
              [Math.max(x0, open.to), x1],
            ]
          : [[x0, x1]];
        for (const [a, b] of pieces) if (b! - a! >= 0.12) addTile(house, a!, b!, nose, tail, color);
      }
    }
  }
  // Half-round saddles along the ridge.
  const saddles = Math.round((2 * reach) / 0.78);
  for (let i = 0; i < saddles; i += 1) {
    const [x0, x1] = [0, 1].map((k) => lerp(-reach - 0.05, reach + 0.05, (i + k) / saddles));
    const path = [x0! + 0.004, (x0! + x1!) / 2, x1! + 0.03].map((x) =>
      roof.at(x, roof.crest, 0.055),
    );
    parts.add(
      'hard',
      rope(path, (t) => 0.115 + 0.012 * (1 - t), 7),
      vary(shade(TILE, 1.12), 0.08, random),
    );
    parts.add(
      'hard',
      rope([path[0]!, path[0]!.clone().add(at(0.05, 0, 0))], 0.14, 7),
      shade(TILE, 1.35),
    );
  }
}

/** Boards and battens, seen from the veranda. */
function addUnderside({ parts, form, random }: House): void {
  const { roof } = form;
  const reach = roof.reach - 0.12;
  const glazed = glazedIn(form);
  const crest = roof.crest;
  const xs = ticks(-reach, reach, 0.9, glazed ? [glazed.from, glazed.to] : []);
  const isOpen = (x: number, s: number, { from, to, low, high }: Glazed): boolean => {
    const t = s < crest ? s / crest : (1 - s) / (1 - crest);
    return x > from && x < to && t > low && t < high;
  };
  const tone = shade(BEAM, 0.95);
  const rows = 13;
  for (let r = 0; r < rows; r += 1) {
    const [a, b] = [0.004 + (0.985 * r) / rows, 0.004 + (0.985 * (r + 1)) / rows - 0.0015];
    const color = vary(tone, 0.1, random);
    parts.add(
      'hard',
      facets(
        xs
          .slice(1)
          .flatMap((x, i): Quad[] =>
            glazed && isOpen((x + xs[i]!) / 2, (a + b) / 2, glazed)
              ? []
              : [
                  [
                    roof.at(xs[i]!, b, -0.02),
                    roof.at(x, b, -0.02),
                    roof.at(x, a, -0.02),
                    roof.at(xs[i]!, a, -0.02),
                  ],
                ],
          ),
      ),
      color,
    );
  }
  // The board that closes the front, and the gutter line below the first tiles.
  const eave = ticks(-reach - 0.02, reach + 0.02, 0.45).map((x) => roof.at(x, 0.002, -0.02));
  parts.add(
    'hard',
    sweepInPlane(eave, at(0, 0, 1), chamferedOutline(0.15, 0.045, 0.008)),
    shade(BEAM, 1.15),
  );
}

/** Boards along both ends, as a gable has them. */
function addVerges({ parts, form }: House): void {
  const { roof } = form;
  for (const side of [-1, 1]) {
    const x = side * (roof.reach - 0.08);
    const path = Array.from({ length: 31 }, (_, i) => roof.at(x, lerp(-0.004, 1, i / 30), 0.03));
    for (const p of path) p.x = x;
    parts.add(
      'hard',
      sweepInPlane(path, at(1, 0, 0), chamferedOutline(0.23, 0.055, 0.012)),
      shade(BEAM, 1.2),
    );
  }
}

/** A curved rafter from the front beam over the ridge, and a leg behind the house. */
function addRafter(house: House, x: number): void {
  const { parts, form } = house;
  const { roof, frame, wishes, posts } = form;
  const lift = -0.03 - frame / 2;
  const path = Array.from({ length: 25 }, (_, i) =>
    roof.at(x, lerp(0.02, 0.975, i / 24), lift).setX(x),
  );
  parts.add(
    'hard',
    sweepInPlane(path, at(1, 0, 0), chamferedOutline(frame, frame * 0.62, 0.014)),
    BEAM,
  );
  // Behind the house a leg of the same steel goes to the ground.
  if (!posts.includes(x)) return;
  const radius = postRadius(form);
  const back = roof.at(x, 0.9, lift);
  const z = back.z + 0.1;
  parts.add('hard', rod(at(x, DEEP, z), back, radius * 1.05, 12), PALETTE.shellDark);
  footBlock(house, x, z, byWeight(wishes, 0.36, 0.46, 0.62), 0.1);
}

const postRadius = ({ wishes }: Form): number => byWeight(wishes, 0.045, 0.066, 0.13);

/** A block cast in a pit of the ground. Only its top shows, or more of it where the ground falls. */
function footBlock({ parts }: House, x: number, z: number, wide: number, top: number): void {
  parts.add(
    'hard',
    softBox([wide, top - DEEP, wide], [x, (top + DEEP) / 2, z], 0.035, [0, 0.06, 0], 2),
    PALETTE.shellInside,
  );
}

/** A steel post of the ship, with a shoe below and a brace to both sides. */
function addPost(house: House, x: number): void {
  const { parts, form } = house;
  const { roof, frame, wishes, postsZ, floor, right, second, posts, bays } = form;
  const lift = -0.03 - frame / 2;
  const radius = postRadius(form);
  const head = roof.heightAt(x, postsZ, lift) - frame / 2;
  // The roof is longer than the deck, so the last post goes past it to the ground.
  const isBeside = x + radius * 2 > (second?.to ?? right) + 0.35;
  parts.add(
    'hard',
    rod(at(x, isBeside ? DEEP : floor - 0.1, postsZ), at(x, head, postsZ), radius, 14),
    PALETTE.shellDark,
  );
  const shoe = isBeside ? 0.115 : floor;
  parts.add(
    'hard',
    softBox([radius * 4, 0.03, radius * 4], [x, shoe + 0.014, postsZ], 0.01),
    PALETTE.shellDark,
  );
  if (isBeside) footBlock(house, x, postsZ, byWeight(wishes, 0.4, 0.5, 0.66), 0.115);
  // Where the roof flies on past the last post, one long arm reaches after it.
  const isLast = x === posts.at(-1) && bays.length > posts.length;
  for (const dx of [-1, 1]) {
    const long =
      isLast && dx > 0 ? Math.min(2.6, bays.at(-1)! - x) : wishes.weight === 2 ? 0.5 : 0.75;
    if (Math.abs(x + dx * long) > roof.reach - 0.2) continue;
    const top = roof.heightAt(x + dx * long, postsZ, lift) - frame * 0.4;
    parts.add(
      'hard',
      rod(
        at(x, head - (long > 1 ? 1.35 : long * 0.95 + 0.05), postsZ),
        at(x + dx * long, top, postsZ),
        radius * (long > 1 ? 0.8 : 0.62),
        10,
      ),
      PALETTE.shellDark,
    );
  }
}

/** The beam on the heads of the front posts. */
function addFrontBeam({ parts, form }: House): void {
  const { roof, posts, postsZ, frame } = form;
  const reach = roof.reach - 0.25;
  const path = ticks(-reach, reach, 0.5, posts).map((x) =>
    at(x, roof.heightAt(x, postsZ, -0.03 - frame) - 0.05, postsZ),
  );
  parts.add(
    'hard',
    sweepInPlane(path, at(0, 0, 1), chamferedOutline(frame * 0.9, frame * 0.7, 0.012)),
    shade(BEAM, 0.9),
  );
}

/**
 * On a light world a roof from Earth weighs a third of what its tiles promised, and the first storm
 * lifted it. Since then straps of the ship run over it. At both ends they pull on crates of stones in
 * the ground, and between door and windows on the beam of the veranda.
 */
function addTies(house: House): void {
  const { parts, form } = house;
  const { roof, second, floor, hallZ } = form;
  const ties = second ? [-6.05, -3.35, 1.1, 6.05] : [-6.25, -2.35, 1.62, 6.25];
  // None hangs in front of a window or in the way out of the door, and none lies on glass.
  for (const [i, x] of ties.entries()) {
    const over = Array.from({ length: 23 }, (_, i) => roof.at(x, i / 22, 0.105));
    const eave = roof.at(x, -0.006, 0.02);
    const path = [at(x, eave.y - 0.1, eave.z + 0.03), ...over, at(x, 0.05, over.at(-1)!.z - 0.35)];
    const normals = path.map((_, i) =>
      i < 1 ? at(0, 0, 1) : roof.normal(x, Math.min(1, (i - 1) / 22)),
    );
    parts.add('hard', strap(path, normals, 0.075), PALETTE.webbing);
    const hook = at(x, eave.y - 0.02, eave.z + 0.02);
    if (i % 3 === 0) ballastCrate(house, hook, eave.z - 0.4, i ? -0.14 : 0.1);
    else {
      const eye = at(x, floor - 0.1, hallZ + 0.02);
      tightLine(house, hook, eye);
      parts.add(
        'hard',
        softBox([0.1, 0.14, 0.05], [x, eye.y, hallZ + 0.005], 0.012),
        PALETTE.shellDark,
      );
    }
    // Behind the house a stake goes deep, and the strap runs through its eye.
    const { z } = path.at(-1)!;
    parts.add('hard', rod(at(x, DEEP, z + 0.1), at(x, 0.16, z - 0.04), 0.05, 9), PALETTE.steel);
  }
}

function strap(path: Vector3[], normals: Vector3[], width: number) {
  const quads = path.slice(1).map((next, i) => {
    const point = path[i]!;
    const lay = (p: Vector3, dx: number, up: number, n: Vector3): Vector3 =>
      p
        .clone()
        .addScaledVector(n, up)
        .add(at(dx, 0, 0));
    const [n, m] = [normals[i]!, normals[i + 1]!];
    const half = width / 2;
    return [
      [
        lay(point, -half, 0.012, n),
        lay(point, half, 0.012, n),
        lay(next, half, 0.012, m),
        lay(next, -half, 0.012, m),
      ],
      [
        lay(point, -half, -0.004, n),
        lay(point, -half, 0.012, n),
        lay(next, -half, 0.012, m),
        lay(next, -half, -0.004, m),
      ],
      [
        lay(point, half, 0.012, n),
        lay(point, half, -0.004, n),
        lay(next, half, -0.004, m),
        lay(next, half, 0.012, m),
      ],
    ] as Quad[];
  });
  return facets(quads.flat());
}

/** Where the tiles were taken off again, as shares of the front slope and places along it. */
const PATCH = { low: 0.1, high: 0.88 };
const isPatched = ({ sag }: Form, x: number, share: number): boolean =>
  !!sag && x > sag.from && x < sag.to && share > PATCH.low && share < PATCH.high;

/** The beam gave way in the second year. A jack of the ship went below it, and by the door a pile. */
function addProps(house: House, sag: NonNullable<Form['sag']>): void {
  const { parts, form, random } = house;
  const { roof, postsZ, frame, floor } = form;
  const under = (x: number): number =>
    roof.heightAt(x, postsZ, -0.03 - frame) - 0.05 - frame * 0.45;
  const x = (sag.from + sag.to) / 2;
  const top = under(x);
  const z = postsZ + 0.02;
  parts.add(
    'hard',
    rod(at(x + 0.1, floor + 0.05, z), at(x, top - 0.08, z), 0.06, 14),
    PALETTE.steel,
  );
  parts.add(
    'hard',
    rod(at(x + 0.1, floor + 0.05, z), at(x + 0.05, floor + 1.15, z), 0.088, 14),
    PALETTE.accent,
  );
  parts.add(
    'hard',
    rod(at(x - 0.13, floor + 1.17, z), at(x + 0.23, floor + 1.17, z), 0.02, 8),
    PALETTE.fitting,
  );
  for (const [px, y] of [
    [x + 0.1, floor + 0.03],
    [x, top - 0.05],
  ] as const)
    parts.add('hard', softBox([0.44, 0.08, 0.3], [px, y, z], 0.014), BIRCH);
  // Full crates carry as well as any pillar, as long as nobody needs what is in them.
  const { pile } = sag;
  const high = under(pile) - 0.1;
  const count = 5;
  const step = (high - floor) / count;
  for (let i = 0; i < count; i += 1) {
    const wide = 0.62 - i * 0.03;
    const turn = [0.05, -0.08, 0.03, 0.12, -0.04][i]!;
    const center: [number, number, number] = [
      pile + 0.05 * Math.sin(i * 2.4),
      floor + step * (i + 0.5),
      postsZ - 0.03,
    ];
    const color = [PALETTE.shell, PALETTE.canvasSoil, PALETTE.canvas, PALETTE.shell, SAGE][i]!;
    parts.add(
      'hard',
      softBox([wide, step - 0.012, 0.46], center, 0.05, [0, turn, 0], 2),
      vary(color, 0.05, random),
    );
    parts.add(
      'hard',
      softBox([wide + 0.014, 0.05, 0.474], [center[0], center[1] + step * 0.3, center[2]], 0.012, [
        0,
        turn,
        0,
      ]),
      shade(color, 0.72),
    );
  }
  for (const [i, dx] of [-0.13, 0.13].entries())
    parts.add(
      'hard',
      softBox([0.3, 0.1, 0.34], [pile + dx, high + 0.05, postsZ], 0.012, [0, 0, i ? -0.16 : 0.16]),
      BIRCH,
    );
}

/** Above the sag the tiles came down again, and a sail of the ship went up under battens. */
function addPatch({ parts, form, random }: House, { from, to }: NonNullable<Form['sag']>): void {
  const { roof } = form;
  const crest = roof.crest;
  const { low, high } = PATCH;
  const xs = ticks(from - 0.12, to + 0.12, 0.16);
  const ss = ticks(low - 0.03, high + 0.03, 0.05);
  const battens = [0.24, 0.5, 0.76].map((t) => lerp(low, high, t));
  parts.add(
    'hard',
    gridSurface(
      ss.map((t) =>
        xs.map((x) => {
          const held = Math.min(...battens.map((b) => Math.abs(b - t))) / 0.13;
          const swell = 0.035 * Math.min(1, held) * (0.7 + 0.3 * Math.sin(x * 5));
          return roof.at(x, t * crest, 0.062 + swell);
        }),
      ),
    ),
    blend(PALETTE.canvas, PALETTE.canvasSoil, 0.18),
  );
  for (const t of battens)
    parts.add(
      'hard',
      sweepInPlane(
        ticks(from - 0.2, to + 0.2, 0.3).map((x) => roof.at(x, t * crest, 0.075)),
        at(0, 0, 1),
        chamferedOutline(0.035, 0.08, 0.008),
      ),
      BIRCH,
    );
  // The tiles wait in piles beside the house, for a beam that can bear them.
  // Where ice is sawn, that corner is taken.
  const back = form.wishes.isIce ? -2.1 : 0;
  const beside = (form.second?.to ?? form.right) + 0.95;
  parts.add(
    'hard',
    softBox([1.0, 0.02 - DEEP, 1.55], [beside, (DEEP + 0.02) / 2, 1.4 + back], 0.03),
    PALETTE.shellInside,
  );
  for (const [i, [x, z, count]] of (
    [
      [beside, 1.75, 9],
      [beside + 0.05, 1.12, 6],
    ] as const
  ).entries())
    for (let k = 0; k < count; k += 1)
      parts.add(
        'hard',
        softBox(
          [0.5, 0.045, 0.42],
          [x + 0.02 * Math.sin(k * 3 + i), 0.02 + k * 0.05, z + back + 0.015 * Math.cos(k * 5)],
          0.01,
          [0, 0.1 * Math.sin(k * 2.1 + i), 0],
        ),
        vary(shade(TILE, 1.1), 0.14, random),
      );
}

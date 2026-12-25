import { type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { chamferedOutline, lerp, rod, rope, softBox, sweepInPlane } from '../../kit/shapes';
import { crateWeight } from './things-outside';
import { byWeight, type House } from './form';
import { facets, ticks } from './shapes';
import { at } from './things';
import { BEAM, TILE, vary } from './tints';

/**
 * The roof as they had it at home: tiles on battens, battens on rafters, a beam on posts, and a
 * brace at each head. They did not work out whether the place asks for it.
 */
export function addGable(house: House): void {
  const { form } = house;
  addTiles(house);
  addUnderside(house);
  addVerges(house);
  for (const x of form.bays) addRafter(house, x);
  addFrontBeam(house);
  if (form.wishes.weight === 0) addTies(house);
  if (form.wishes.weight === 2) addProps(house);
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
  const crest = roof.crestAt(0);
  const wide = byWeight(wishes, 0.74, 0.62, 0.52);
  const course = byWeight(wishes, 0.52, 0.45, 0.38);
  const reach = roof.reach - 0.1;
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
        if (x1 - x0 < 0.12) continue;
        // A few were pressed again in later years, from the soil of another pit.
        const isNew = random() > 0.975;
        addTile(
          house,
          x0,
          x1,
          nose,
          tail,
          vary(isNew ? blend(TILE, PALETTE.clay, 0.45) : tone, 0.09, random),
        );
      }
    }
  }
  // Half-round saddles along the ridge.
  const saddles = Math.round((2 * reach) / 0.62);
  for (let i = 0; i < saddles; i += 1) {
    const [x0, x1] = [0, 1].map((k) => lerp(-reach - 0.05, reach + 0.05, (i + k) / saddles));
    const path = [x0! + 0.004, (x0! + x1!) / 2, x1! + 0.03].map((x) =>
      roof.at(x, roof.crestAt(0), 0.055),
    );
    parts.add(
      'hard',
      rope(path, (t) => 0.115 + 0.012 * (1 - t), 10),
      vary(shade(TILE, 1.12), 0.08, random),
    );
    parts.add(
      'hard',
      rope([path[0]!, path[0]!.clone().add(at(0.05, 0, 0))], 0.14, 10),
      shade(TILE, 1.35),
    );
  }
}

/** Boards and battens, seen from the veranda. */
function addUnderside({ parts, form, random }: House): void {
  const { roof } = form;
  const reach = roof.reach - 0.12;
  const xs = ticks(-reach, reach, 0.9);
  const tone = shade(BEAM, 0.95);
  const rows = 15;
  for (let r = 0; r < rows; r += 1) {
    const [a, b] = [0.004 + (0.985 * r) / rows, 0.004 + (0.985 * (r + 1)) / rows - 0.0015];
    const color = vary(tone, 0.1, random);
    parts.add(
      'hard',
      facets(
        xs
          .slice(1)
          .map((x, i) => [
            roof.at(xs[i]!, b, -0.02),
            roof.at(x, b, -0.02),
            roof.at(x, a, -0.02),
            roof.at(xs[i]!, a, -0.02),
          ]),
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

/** A curved rafter from the front beam over the ridge to a short post behind the house. */
function addRafter(house: House, x: number): void {
  const { parts, form } = house;
  const { roof, frame, wishes, postsZ, floor } = form;
  const lift = -0.03 - frame / 2;
  const path = Array.from({ length: 25 }, (_, i) => roof.at(x, lerp(0.02, 0.975, i / 24), lift));
  for (const p of path) p.x = x;
  parts.add(
    'hard',
    sweepInPlane(path, at(1, 0, 0), chamferedOutline(frame, frame * 0.62, 0.014)),
    BEAM,
  );
  const radius = byWeight(wishes, 0.05, 0.066, 0.105);
  const head = roof.heightAt(x, postsZ, lift) - frame / 2;
  // Steel posts of the ship, with a shoe on the deck and a brace to both sides.
  parts.add(
    'hard',
    rod(at(x, floor - 0.1, postsZ), at(x, head, postsZ), radius, 14),
    PALETTE.shellDark,
  );
  parts.add(
    'hard',
    softBox([radius * 4, 0.03, radius * 4], [x, floor + 0.016, postsZ], 0.01),
    PALETTE.shellDark,
  );
  for (const [dx, dy] of [
    [-1, 0.05],
    [1, 0.05],
  ] as const) {
    const reach = Math.min(0.75, wishes.weight === 2 ? 0.5 : 0.75);
    if (Math.abs(x + dx * reach) > roof.reach - 0.2) continue;
    const top = roof.heightAt(x + dx * reach, postsZ, lift) - frame * 0.4;
    parts.add(
      'hard',
      rod(
        at(x, head - reach * 0.95 - dy, postsZ),
        at(x + dx * reach, top, postsZ),
        radius * 0.62,
        10,
      ),
      PALETTE.shellDark,
    );
  }
  // Behind the house a leg of the same wood goes to the ground.
  const back = roof.at(x, 0.9, lift);
  parts.add('hard', rod(at(x, -0.1, back.z + 0.1), back, radius * 1.05, 12), PALETTE.shellDark);
  parts.add(
    'hard',
    softBox([0.42, 0.14, 0.42], [x, 0.03, back.z + 0.1], 0.03),
    PALETTE.shellInside,
  );
}

/** The beam on the heads of the front posts. */
function addFrontBeam({ parts, form }: House): void {
  const { roof, bays, postsZ, frame } = form;
  const reach = roof.reach - 0.25;
  const path = ticks(-reach, reach, 0.5, bays).map((x) =>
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
 * lifted it. Since then straps of the ship and full crates hold it down.
 */
function addTies(house: House): void {
  const { parts, form } = house;
  const { roof, bays } = form;
  for (const x0 of [bays[0]! + 0.55, bays[1]! + 0.12, bays[2]! + 1.5, bays[3]! + 0.35]) {
    const x = Math.min(x0, roof.reach - 0.45);
    const over = Array.from({ length: 34 }, (_, i) => roof.at(x, i / 33, 0.105));
    const eave = roof.at(x, -0.006, 0.02);
    const low = eave.y - 0.75;
    const path = [
      at(x, low, eave.z + 0.01),
      at(x, eave.y - 0.1, eave.z + 0.03),
      ...over,
      at(x, 0.05, over.at(-1)!.z - 0.35),
    ];
    const normals = path.map((_, i) =>
      i < 2 ? at(0, 0, 1) : roof.normal(x, Math.min(1, (i - 2) / 33)),
    );
    parts.add('hard', strap(path, normals, 0.075), PALETTE.webbing);
    crateWeight(house, at(x, low, eave.z + 0.01));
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

/** On a heavy world the front beam sagged in the second year. Whatever was at hand went below it. */
function addProps({ parts, form }: House): void {
  const { roof, bays, postsZ, frame, floor } = form;
  for (const [i, x] of [
    (bays[0]! + bays[1]!) / 2 + 0.75,
    (bays[3]! + bays[4]!) / 2,
    (bays[4]! + bays[5]!) / 2 + 0.1,
  ].entries()) {
    const top = roof.heightAt(x, postsZ, -0.03 - frame) - 0.05 - frame * 0.45;
    parts.add(
      'hard',
      rod(at(x, floor, postsZ + 0.02), at(x, top - 0.1, postsZ + 0.02), 0.075, 12),
      i === 1 ? PALETTE.accent : PALETTE.steel,
    );
    parts.add(
      'hard',
      rod(at(x, floor + 0.7, postsZ + 0.02), at(x, floor + 1.1, postsZ + 0.02), 0.095, 12),
      PALETTE.steel,
    );
    for (const y of [floor + 0.03, top - 0.05])
      parts.add('hard', softBox([0.34, 0.07, 0.26], [x, y, postsZ + 0.02], 0.012), BEAM);
  }
}

import type { BufferGeometry, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  chamferedOutline,
  gridSurface,
  lerp,
  orientOutward,
  rod,
  roundedRectangle,
  softBox,
  sweepInPlane,
  turned,
} from '../../kit/shapes';
import { addBackDoor, addEyelid, addHood, addRack } from './back';
import { byWeight, DEEP, type Form, gateSpan, type House } from './form';
import type { LitParts } from './lit';
import { STOVE } from './room-plan';
import { cane, lashing, ticks } from './shapes';
import { at } from './things';
import { slungStone, stone, waterJar } from './things-outside';
import { BLOCK, CANE, CORD, EARTH, FIRED, REED, REED_NEW, STONE, vary } from './tints';

/**
 * The roof that became the house. Reed and cane grow in the beds, so the roof is thick, soft, and
 * light, and storms are answered with weight on ropes. Where everything weighs double, cane would
 * creep, so there the roof is a shell of fired scales on short clay arches and needs no ropes.
 */
export function addSweep(house: House, lit: LitParts): void {
  const { form } = house;
  const isHeavy = form.wishes.weight === 2;
  if (isHeavy) addScales(house);
  else addReed(house);
  addInnerSkin(house);
  addRim(house, isHeavy);
  for (const x of form.bays) addArch(house, x);
  addPurlins(house);
  addTrench(house);
  if (isHeavy) addArcade(house);
  else {
    for (const x of form.posts) addPost(house, x);
    addRopes(house);
  }
  if (form.hall) {
    // The stove stands behind the window, and its warm air goes straight up.
    addHood(house, lit, STOVE + form.window.x);
    addRack(house);
    addBackPosts(house);
  } else {
    addEyelid(house, lit, -2.6, byWeight(form.wishes, 2.7, 2.5, 2.3));
    addBackDoor(house, lit);
  }
}

/** Reed comes in bundles as wide as two hands, and no two of them are alike. */
const BUNDLE = 0.29;

/** Courses of bundles: each lies on the one below, is sewn down, and ends in a thick cut edge. */
function addReed({ parts, form, random }: House): void {
  const { roof, wishes } = form;
  const { crest } = roof;
  const step = wishes.isFrigid ? 0.13 : 0.095;
  const [front, back] = wishes.isFrigid ? [5, 8] : [5, 9];
  const courses: [nose: number, tail: number][] = [];
  for (let i = 0; i < front; i += 1)
    courses.push([(crest * i) / front, (crest * (i + 1.12)) / front]);
  for (let i = 0; i < back; i += 1)
    courses.push([1 - ((1 - crest) * i) / back, 1 - ((1 - crest) * (i + 1.12)) / back]);
  const count = Math.round((2 * roof.reach) / BUNDLE);
  // Four columns to a bundle: its two sides, and its back between them.
  const columns = Array.from({ length: count * 3 + 1 }, (_, i) => ({
    x: lerp(-roof.reach, roof.reach, i / (count * 3)),
    bundle: Math.min(count - 1, Math.floor(i / 3)),
    isSeam: i % 3 === 0,
  }));
  for (const [i, [nose, tail]] of courses.entries()) {
    // One course is patched each year, so the roof shows bands of different age.
    const tone = blend(
      REED,
      REED_NEW,
      [0.15, 0.75, 0.3, 0.05, 0.5, 0.2, 0.6, 0.1, 0.35, 0.8, 0.2, 0.4, 0.1][i % 13]!,
    );
    const own = Array.from({ length: count }, () => [random() - 0.5, random()] as const);
    const isLast = i === front - 1 || i === courses.length - 1;
    const long = Math.abs(tail - nose);
    const rows = (
      [
        [0.0, -0.02],
        [-0.004, step * 0.45],
        [0.012, step * 0.86],
        [0.05, step],
        [0.3, step * 0.8],
        [0.65, step * 0.42],
        [1, isLast ? 0.03 : -0.01],
      ] as const
    ).map(([t, up], row) =>
      columns.map(({ x, bundle, isSeam }) => {
        // Cut by hand: bundle for bundle a little longer or shorter, and drawn in where it is sewn.
        const cut = row < 4 ? (own[bundle]![0] * 0.05 + (isSeam ? 0.02 : 0)) * (0.11 / long) : 0;
        const drawn = isSeam && row > 0 ? step * 0.24 * (1 - t) : 0;
        return roof.at(x, lerp(nose, tail, t + cut), up - drawn);
      }),
    );
    const wide = columns.length;
    parts.add('hard', gridSurface(rows, { flip: nose > tail }), (_p, _n, index) => {
      const row = Math.floor(index / wide);
      const { bundle, isSeam } = columns[index % wide]!;
      const color = shade(tone, 0.93 + 0.13 * own[bundle]![1] - (isSeam ? 0.07 : 0));
      return row < 2 ? shade(color, 0.6) : row === 2 ? shade(color, 1.12) : color;
    });
  }
  // A saddle of bundles over the crest, sewn with cord.
  const xs = ticks(-roof.reach, roof.reach, 0.2);
  const saddle = xs.map((x) => roof.at(x, crest, step * 0.6));
  parts.add('hard', cane(saddle, 0.14, 10, 1), shade(blend(REED, REED_NEW, 0.5), 0.94));
  for (let i = 1; i < xs.length - 1; i += 4)
    lashing(parts, 'hard', saddle[i]!, saddle[i + 1]!.clone().sub(saddle[i - 1]!), 0.14, CORD, 2);
}

/** A place on the edge of the roof: a point on its surface, which way is out, and which is up. */
interface EdgePlace {
  on: Vector3;
  out: Vector3;
  up: Vector3;
}

/** The edge of the roof from the ground behind, around the front, to the ground on the other side. */
function outline(roof: Form['roof'], step: number): EdgePlace[] {
  const place = (x: number, s: number, out: Vector3): EdgePlace => ({
    on: roof.at(x, s, 0),
    out,
    up: roof.normal(x, s),
  });
  const ahead = (x: number): Vector3 => roof.on(x, 0).sub(roof.on(x, 0.02)).normalize();
  const side = (sign: -1 | 1): EdgePlace[] =>
    ticks(0.012, 0.99, step / roof.lengthAt(sign * roof.reach))
      .reverse()
      .map((s) => place(sign * roof.reach, s, at(sign, 0, 0)));
  const corner = (sign: -1 | 1): EdgePlace[] =>
    [0.25, 0.5, 0.75].map((t) => {
      const angle = (t * Math.PI) / 2;
      const x = sign * roof.reach;
      const out = at(sign * Math.cos(angle), 0, 0).addScaledVector(ahead(x), Math.sin(angle));
      return place(x, 0.006, out.normalize());
    });
  const front = ticks(-roof.reach, roof.reach, step).map((x) => place(x, 0, ahead(x)));
  return [...side(-1), ...corner(-1), ...front, ...corner(1).reverse(), ...side(1).reverse()];
}

/** The lower edge behind the house, where it is raised over a way in. */
function gateEdge(form: Form, step: number): EdgePlace[] {
  const { roof } = form;
  const { from, to } = gateSpan(form);
  return ticks(from, to, step).map((x) => ({
    on: roof.at(x, 1, 0),
    out: roof.on(x, 1).sub(roof.on(x, 0.98)).normalize(),
    up: roof.normal(x, 1),
  }));
}

/**
 * Where the reed was cut one sees how the roof is made: layer on layer, each cut a hand's breadth
 * shorter than the one above, so that rain drips clear of the walls.
 */
function addCutEdge({ parts, form, random }: House, edge: readonly EdgePlace[]): void {
  if (edge.length < 2) return;
  const { thick, wishes } = form;
  const top = wishes.isFrigid ? 0.1 : 0.07;
  const layers = Math.max(3, Math.round((thick + top) / 0.085));
  const high = (thick + top + 0.03) / layers;
  for (let i = 0; i < layers; i += 1) {
    const upper = top - i * high;
    const reach = 0.085 - 0.042 * i;
    const tone = blend(REED, REED_NEW, [0.7, 0.15, 0.55, 0.05, 0.4, 0.2][i % 6]!);
    const own = edge.map(() => random());
    // A knife leaves corners, so the three faces do not share theirs.
    for (const [face, light] of [
      [
        [
          [-0.2, 0.004],
          [0, 0],
        ],
        1.08,
      ],
      [
        [
          [0, 0],
          [-0.016, -high * 0.9],
        ],
        0.96,
      ],
      [
        [
          [-0.016, -high * 0.9],
          [-0.2, -high],
        ],
        0.5,
      ],
    ] as const) {
      const rows = face.map(([away, down]) =>
        edge.map(({ on, out, up }, k) => {
          const cut = away > -0.1 ? 0.06 * (own[k]! - 0.5) : 0;
          return on
            .clone()
            .addScaledVector(out, reach + away + cut)
            .addScaledVector(up, upper + down);
        }),
      );
      parts.add('hard', gridSurface(rows), (_p, _n, index) =>
        shade(tone, light * (0.87 + 0.24 * own[index % edge.length]!)),
      );
    }
  }
}

/** Fired scales as wide as an arm is long. The round nose sheds rain from two sides at once. */
function addScales({ parts, form, random }: House): void {
  const { roof } = form;
  const length = roof.lengthAt(-roof.reach / 2);
  const { crest } = roof;
  const [course, wide] = [0.56, 0.74];
  const reach = roof.reach - 0.02;
  for (const [from, to] of [
    [0, crest],
    [1, crest],
  ] as const) {
    const rows = Math.round((Math.abs(to - from) * length) / course);
    for (let row = 0; row < rows; row += 1) {
      const nose = lerp(from, to, row / rows);
      const deep = lerp(from, to, (row + 1.45) / rows) - nose;
      const count = Math.round((2 * reach) / wide);
      const tone = vary(shade(FIRED, 0.8), 0.08, random);
      for (let i = -1; i < count; i += 1) {
        const x0 = lerp(-reach, reach, (i + (row % 2) / 2) / count);
        const x1 = lerp(-reach, reach, (i + 1 + (row % 2) / 2) / count);
        if (x0 < -reach - wide * 0.6 || x1 > reach + wide * 0.6) continue;
        const color = vary(tone, 0.13, random);
        const columns = [-1, -0.8, -0.45, 0, 0.45, 0.8, 1];
        const lay = (u: number, t: number, up: number): Vector3 => {
          const x = Math.min(reach, Math.max(-reach, lerp(x0, x1, (u + 1) / 2)));
          const round = 0.3 * Math.abs(u) ** 2.6;
          const crown = 0.05 * (1 - u * u);
          const share = Math.min(1, t + round * (1 - t));
          return roof.at(x, nose + deep * share, lerp(0.1, 0.0, share) + crown + up);
        };
        const rowsOf = [
          columns.map((u) => lay(u * 0.985, 0, -0.03)),
          columns.map((u) => lay(u * 0.985, 0, 0.03)),
          columns.map((u) => lay(u * 0.96, 0.035, 0.05)),
          columns.map((u) => lay(u * 0.96, 0.4, 0.05)),
          columns.map((u) => lay(u * 0.96, 1, 0.045)),
        ];
        parts.add('hard', gridSurface(rowsOf, { flip: from > to }), (_p, _n, index) =>
          shade(color, index < 7 ? 0.62 : index < 21 ? 1.22 : 1),
        );
      }
    }
  }
  const ridge = ticks(-reach, reach, 0.72);
  for (let i = 1; i < ridge.length; i += 1)
    parts.add(
      'hard',
      cane(
        [ridge[i - 1]! + 0.01, (ridge[i - 1]! + ridge[i]!) / 2, ridge[i]! - 0.01].map((x) =>
          roof.at(x, crest, 0.09),
        ),
        0.17,
        12,
        2,
      ),
      vary(shade(FIRED, 0.95), 0.1, random),
    );
}

/** The side that people see from below: a mat of split cane, or plastered clay. */
function addInnerSkin({ parts, form }: House): void {
  const { roof, thick, wishes } = form;
  const xs = ticks(-roof.reach, roof.reach, 0.45);
  const rows = Array.from({ length: 31 }, (_, i) => xs.map((x) => roof.at(x, i / 30, -thick)));
  const mat = wishes.weight === 2 ? shade(FIRED, 1.1) : blend(CANE, PALETTE.linen, 0.2);
  parts.add('hard', gridSurface(rows, { flip: true }), mat);
}

/** The edge all around: reed shows its layers, clay ends in a rounded lip. */
function addRim(house: House, isHeavy: boolean): void {
  const { parts, form } = house;
  const { roof, thick } = form;
  if (!isHeavy) {
    addCutEdge(house, outline(roof, 0.085));
    addCutEdge(house, gateEdge(form, 0.085));
    return;
  }
  const middle = -thick / 2 + 0.02;
  const radius = thick / 2 + 0.05;
  const lip = shade(FIRED, 1.05);
  const front = ticks(-roof.reach, roof.reach, 0.4).map((x) => roof.at(x, 0.004, middle));
  const sides = [-1, 1].map((side) =>
    Array.from({ length: 26 }, (_, i) =>
      roof.at(side * roof.reach, 0.99 - (0.986 * i) / 25, middle),
    ),
  );
  const path = [...sides[0]!, ...front.slice(1, -1), ...sides[1]!.reverse()];
  // Corners turn in an arc.
  const soft = path.map((p, i) => {
    const [a, b] = [path[Math.max(0, i - 1)]!, path[Math.min(path.length - 1, i + 1)]!];
    return p.clone().multiplyScalar(2).add(a).add(b).multiplyScalar(0.25);
  });
  parts.add('hard', cane(soft, radius, 12, 2), lip);
  const { from, to } = gateSpan(form);
  parts.add(
    'hard',
    cane(
      ticks(from, to, 0.2).map((x) => roof.at(x, 0.995, middle)),
      radius,
      12,
      2,
    ),
    lip,
  );
}

/** Bundles of cane, bent while green, or a rib of clay that was fired in pieces. */
function addArch(house: House, x: number): void {
  const { parts, form, random } = house;
  const { roof, thick, frame, wishes } = form;
  const [first, last] = [0.03, 0.955];
  if (wishes.weight === 2) {
    addRib(house, x);
    return;
  }
  const r = frame * 0.27;
  const lines = [
    [-r, 0.0],
    [r, 0.0],
    [0, -r * 1.75],
  ] as const;
  const steps = 22;
  for (const [i, [dx, dy]] of lines.entries()) {
    const path = Array.from({ length: steps + 1 }, (_, k) => {
      const p = roof.at(x, lerp(first, last, k / steps), -thick - r + dy);
      p.x = x + dx;
      return p;
    });
    parts.add(
      'hard',
      cane(path, r * 0.98, 9, 1),
      vary(shade(CANE, [0.92, 1.04, 0.98][i]!), 0.06, random),
    );
  }
  for (let k = 1; k < 11; k += 1) {
    const s = lerp(first, last, k / 11);
    const p = roof.at(x, s, -thick - r * 1.6);
    p.x = x;
    const q = roof.at(x, s + 0.02, -thick - r * 1.6);
    q.x = x;
    lashing(parts, 'hard', p, q.sub(p), r * 2.05, CORD, 4);
  }
}

/** Rammed and burned on the spot, so a leg is paler than what came out of the kiln. */
const LEG = blend(FIRED, EARTH[1], 0.55);

/** What stands under the front of a heavy roof: where, how high its feet and its cap are. */
interface Pier {
  x: number;
  z: number;
  foot: number;
  /** Where the arches begin, and the underside of the rib above. */
  spring: number;
  head: number;
}

function pierAt({ roof, thick, frame, postsZ, floor, left, right, hall }: Form, x: number): Pier {
  const z = Math.min(postsZ, roof.on(x, 0).z - 0.42);
  const isOutside = x < left - 0.3 || x > (hall?.to ?? right) + 0.45;
  const head = roof.heightAt(x, z, -thick - frame * 0.9);
  return { x, z, head, foot: isOutside ? 0.02 : floor, spring: Math.min(floor + 1.5, head - 0.4) };
}

/** A solid with round corners through sections of [height, half width, half depth]. */
function battered(
  x: number,
  z: number,
  levels: readonly (readonly [y: number, halfX: number, halfZ: number])[],
): BufferGeometry {
  const rows = levels.map(([y, hx, hz]) =>
    roundedRectangle(hx * 2, hz * 2, Math.min(hx, hz) * 0.34, 3).map((p) =>
      at(x + p.x, y, z + p.y),
    ),
  );
  return orientOutward(gridSurface(rows, { closed: true }));
}

/** A rib of fired clay, laid in pieces of four steps each, with a fine joint between them. */
function addRib({ parts, form, random }: House, x: number): void {
  const { roof, thick, frame } = form;
  const { z } = pierAt(form, x);
  const start = roof.shareAtZ(x, z + 0.2);
  const line = Array.from({ length: 33 }, (_, i) =>
    roof.at(x, lerp(start, 0.955, i / 32), -thick - frame / 2).setX(x),
  );
  for (let i = 0; i + 4 < line.length; i += 4)
    parts.add(
      'hard',
      sweepInPlane(line.slice(i, i + 5), at(1, 0, 0), chamferedOutline(frame, 0.32, 0.055)),
      vary(shade(FIRED, 0.96), 0.05, random),
    );
}

/**
 * Where everything weighs so much, only weight that goes straight down is safe. So the front is an
 * arcade: piers that widen toward the foot, broad caps, and a true arch from each to the next.
 */
function addArcade(house: House): void {
  const { parts, form, random } = house;
  const { roof, thick } = form;
  const piers = form.posts.map((x) => pierAt(form, x));
  for (const { x, z, foot, spring, head } of piers) {
    const tone = vary(LEG, 0.05, random);
    parts.add(
      'hard',
      battered(x, z, [
        [DEEP, 0.44, 0.41],
        [foot - 0.06, 0.39, 0.36],
        [foot + 0.1, 0.39, 0.36],
        [foot + 0.14, 0.36, 0.33],
      ]),
      shade(tone, 0.86),
    );
    parts.add(
      'hard',
      battered(x, z, [
        [foot + 0.1, 0.33, 0.3],
        [lerp(foot, spring, 0.3), 0.275, 0.26],
        [lerp(foot, spring, 0.65), 0.235, 0.235],
        [spring - 0.17, 0.215, 0.22],
      ]),
      tone,
    );
    parts.add(
      'hard',
      battered(x, z, [
        [spring - 0.2, 0.215, 0.22],
        [spring - 0.09, 0.31, 0.27],
        [spring - 0.075, 0.335, 0.295],
        [spring - 0.005, 0.335, 0.295],
        [spring + 0.01, 0.31, 0.27],
        [spring + 0.01, 0.1, 0.1],
      ]),
      shade(FIRED, 1.08),
    );
    parts.add(
      'hard',
      battered(x, z, [
        [spring, 0.22, 0.16],
        [head + 0.12, 0.22, 0.16],
      ]),
      shade(LEG, 0.94),
    );
  }
  for (let i = 1; i < piers.length; i += 1) {
    const [a, b] = [piers[i - 1]!, piers[i]!];
    const count = 34;
    const base = Array.from({ length: count + 1 }, (_, k) => {
      const u = k / count;
      // Points gather where the curve is steep.
      const t = lerp(0.12 / (b.x - a.x), 1 - 0.12 / (b.x - a.x), (1 - Math.cos(u * Math.PI)) / 2);
      return { t, x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), y: lerp(a.spring, b.spring, t) };
    });
    const ceiling = (x: number, z: number): number => roof.heightAt(x, z, -thick) - 0.13;
    const room = Math.min(...base.slice(9, -9).map(({ x, y, z }) => ceiling(x, z) - y));
    const rise = Math.min(room, (b.x - a.x) * 0.36);
    const arch = base.map(({ x, y, z }, k) => {
      const c = Math.cos((k / count) * Math.PI);
      return at(x, y + 0.02 + rise * (1 - Math.abs(c) ** 2.3) ** (1 / 2.3), z);
    });
    const out = at(a.z - b.z, 0, b.x - a.x).normalize();
    const tone = vary(shade(FIRED, 1.04), 0.04, random);
    parts.add('hard', sweepInPlane(arch, out, chamferedOutline(0.2, 0.38, 0.045)), tone);
    for (const side of [-1, 1])
      parts.add(
        'hard',
        gridSurface(
          [0, 1].map((v) =>
            arch.map((p) =>
              at(p.x, lerp(p.y, ceiling(p.x, p.z) + 0.2, v), p.z).addScaledVector(out, side * 0.13),
            ),
          ),
          { flip: side < 0 },
        ),
        shade(LEG, 0.98),
      );
  }
}

/** Canes along the house, on which the reed is sewn. */
function addPurlins({ parts, form }: House): void {
  const { roof, thick, wishes, postsZ } = form;
  if (wishes.weight === 2) return;
  // One pole on the heads of the posts carries the arches between them.
  const along = ticks(-roof.reach + 0.12, roof.reach - 0.12, 0.6);
  parts.add(
    'hard',
    cane(
      along.map((x) => {
        const z = Math.min(postsZ, roof.on(x, 0).z - 0.45);
        return at(x, roof.heightAt(x, z, -thick - 0.07), z);
      }),
      byWeight(wishes, 0.06, 0.075, 0),
      9,
      2,
    ),
    shade(CANE, 0.9),
  );
  const xs = ticks(-roof.reach + 0.05, roof.reach - 0.05, 0.7);
  for (let i = 0; i < 9; i += 1) {
    const s = 0.05 + i * 0.056;
    parts.add(
      'hard',
      cane(
        xs.map((x) => roof.at(x, s, -thick - 0.012)),
        0.024,
        6,
        1,
      ),
      shade(CANE, i % 2 ? 0.85 : 0.95),
    );
  }
}

/** What stands under an arch at the front: a slender fork, a bundle with a fork, or a clay stump. */
function addPost(house: House, x: number): void {
  const { parts, form, random } = house;
  const { roof, thick, frame, wishes, postsZ, floor, hallZ } = form;
  const under = (px: number, z: number): number => roof.heightAt(px, z, -thick - frame * 0.8);
  // Outside the hall the posts stand on the ground.
  const isOutside = x < form.left - 0.3 || x > (form.hall?.to ?? form.right) + 0.5;
  const z = Math.min(postsZ, roof.on(x, 0).z - 0.45);
  const foot = isOutside ? 0.06 : floor;
  const top = under(x, z);
  const radius = byWeight(wishes, 0.045, 0.062, 0.1);
  const fork = lerp(foot, top, wishes.weight === 0 ? 0.5 : 0.52);
  const color = shade(CANE, 0.9);
  // Several canes leave the foot together and part where the load comes in.
  const spread = wishes.weight === 0 ? 1.05 : 0.72;
  const heads: [number, number][] = [
    [0, 0],
    [-spread, -0.1],
    [spread, -0.1],
    [0, -0.85],
  ];
  for (const [i, [dx, dz]] of heads.entries()) {
    const angle = (i / heads.length) * Math.PI * 2 + 0.4;
    const [ox, oz] = [Math.cos(angle) * radius * 0.85, Math.sin(angle) * radius * 0.85];
    const [hx, far] = [Math.max(-roof.reach + 0.2, Math.min(roof.reach - 0.2, x + dx)), z + dz];
    // Toward the ends the eave steps back, and a branch must not reach past it.
    const hz = Math.min(far, roof.on(hx, 0).z - 0.2);
    const y = roof.heightAt(hx, hz, -thick - (dx === 0 ? frame * 0.75 : 0.03));
    parts.add(
      'hard',
      cane(
        [
          at(x + ox, foot - 0.06, z + oz),
          at(x + ox * 0.8, lerp(foot, fork, 0.6), z + oz * 0.8),
          at(x + ox * 0.9 + dx * 0.05, fork, z + oz * 0.9 + dz * 0.05),
          at(lerp(x, hx, 0.42), lerp(fork, y, 0.55), lerp(z, hz, 0.42)),
          at(hx, y, hz),
        ],
        radius,
        9,
        5,
      ),
      vary(color, 0.09, random),
    );
  }
  for (const y of [lerp(foot, fork, 0.18), lerp(foot, fork, 0.6), fork])
    lashing(parts, 'hard', at(x, y, z), at(0, 1, 0), radius * 1.9, CORD, 5);
  // Wet feet rot, so every post stands on a stone, and the stone on a pier in the ground.
  if (isOutside || hallZ < z) {
    const wide = radius * 3.4 + 0.1;
    stone(house, at(x, 0.04, z), wide);
    parts.add('hard', rod(at(x, DEEP, z), at(x, 0.02, z), wide * 0.86, 12), STONE);
  } else
    parts.add(
      'hard',
      softBox([radius * 5.5, 0.06, radius * 5.5], [x, floor + 0.02, z], 0.025),
      FIRED,
    );
}

/** Under the raised edge behind the hall. */
function addBackPosts({ parts, form }: House): void {
  const { roof, thick, frame, wishes, hall } = form;
  const radius = byWeight(wishes, 0.075, 0.1, 0.19);
  const color = wishes.weight === 2 ? blend(FIRED, PALETTE.linen, 0.3) : shade(CANE, 0.9);
  for (const x of [hall!.from + 1.25, hall!.to - 0.1]) {
    const z = -3.75;
    const top = roof.heightAt(x, z, -thick - frame * 0.4);
    parts.add(
      'hard',
      turned(
        [
          [radius * 2.1, DEEP],
          [radius * 2.1, 0.05],
          [radius * 1.7, 0.12],
        ],
        [x, 0, z],
        16,
      ),
      STONE,
    );
    parts.add(
      'hard',
      turned(
        [
          [radius * 1.15, 0.08],
          [radius, 0.4],
          [radius, top - 0.4],
          [radius * 1.5, top - 0.02],
        ],
        [x, 0, z],
        14,
      ),
      color,
    );
  }
  // The beam on them.
  const xs = ticks(hall!.from + 0.75, roof.reach - 0.25, 0.4);
  parts.add(
    'hard',
    cane(
      xs.map((x) => at(x, roof.heightAt(x, -3.75, -thick - frame * 0.35), -3.75)),
      radius * 0.85,
      9,
      2,
    ),
    color,
  );
}

/**
 * What comes down to the ground stands in a trench there, on a wall as broad as the reed is thick:
 * no wind gets below, and no water stands in the ends.
 */
function addTrench({ parts, form }: House): void {
  const { roof, thick, wishes } = form;
  const { from, to } = gateSpan(form);
  const tone = wishes.isIce ? shade(BLOCK, 0.9) : shade(EARTH[2], 0.85);
  for (const [a, b] of [
    [-roof.reach, from + 0.25],
    [to - 0.25, roof.reach],
  ] as const) {
    if (b - a < 0.6) continue;
    const xs = ticks(a + 0.02, b - 0.02, 0.3);
    const wall = (x: number, lift: number, y: number): Vector3 => {
      const p = roof.at(x, 0.985, lift);
      return at(x, Math.min(y, p.y + 0.12), p.z);
    };
    const [outer, inner] = [0.24, -thick - 0.12];
    parts.add(
      'hard',
      gridSurface(
        [
          xs.map((x) => wall(x, outer, DEEP)),
          xs.map((x) => wall(x, outer, -0.03)),
          xs.map((x) => wall(x, inner, -0.03)),
          xs.map((x) => wall(x, inner, DEEP)),
        ],
        { flip: true },
      ),
      tone,
    );
    for (const x of [xs[0]!, xs.at(-1)!])
      parts.add(
        'hard',
        gridSurface([
          [wall(x, outer, DEEP), wall(x, inner, DEEP)],
          [wall(x, outer, -0.03), wall(x, inner, -0.03)],
        ]),
        tone,
      );
  }
}

/** Ropes over the roof with a weight at each end. The less a thing weighs here, the more hangs there. */
function addRopes(house: House): void {
  const { parts, form, random } = house;
  const { roof, wishes, window } = form;
  const gate = gateSpan(form);
  const spots = ticks(-roof.reach + 0.65, roof.reach - 0.5, byWeight(wishes, 1.62, 1.9, 9)).filter(
    // No weight hangs in front of the large window, and no rope closes the way behind.
    (x) =>
      Math.abs(x - window.x) > window.width / 2 + 0.05 &&
      (x < gate.from || x > gate.to) &&
      Math.abs(x + 2.6) > (form.hall ? 0 : 1.2),
  );
  const isLight = wishes.weight === 0;
  for (const [i, x] of spots.entries()) {
    const lift = (wishes.isFrigid ? 0.1 : 0.07) + 0.012;
    // It leaves the roof above the bank and runs straight to its stone.
    const last = roof.shareAtZ(x, roof.depthAt(x, 0.55));
    const over = Array.from({ length: 30 }, (_, k) => roof.at(x, lerp(0.022, last, k / 29), lift));
    // Around the rim, and from its front straight down.
    const rim = roof.at(x, 0.004, 0.02 - form.thick / 2);
    const around = form.thick / 2 + 0.1;
    const eave = rim.clone().add(at(0, -around * 0.3, around * 0.97));
    const brow = rim.clone().add(at(0, around * 0.72, around * 0.72));
    const back = over.at(-1)!;
    const end = at(x, 0.12, Math.max(-5.1, back.z - 0.62));
    parts.add('hard', cane([eave, brow, ...over, end], 0.017, 6, 1), CORD);
    const drop = (isLight ? 0.55 : 0.42) + (i % 2) * 0.16;
    if (isLight && i % 2 === 0) hungJar(house, eave, drop);
    else slungStone(house, eave, drop, isLight ? 0.17 : 0.13 + random() * 0.03);
    stone(house, end, 0.24 + random() * 0.04, STONE, 0.9);
    // It lies on others like it that went into the ground.
    parts.add('hard', rod(at(x, DEEP, end.z), at(x, 0.05, end.z), 0.17, 10), shade(STONE, 0.9));
  }
  for (const s of [0.09, 0.22, 0.52, 0.7, 0.86])
    parts.add(
      'hard',
      cane(
        ticks(-roof.reach + 0.05, roof.reach - 0.05, 0.22).map((x) =>
          roof.at(x, s, (wishes.isFrigid ? 0.1 : 0.07) + 0.03),
        ),
        0.015,
        5,
        1,
      ),
      CORD,
    );
}

/** Water is the one heavy thing a house has to keep anyway. */
function hungJar(house: House, hook: Vector3, drop: number): void {
  const height = 0.4;
  const foot = hook.clone().add(at(0, -drop - height * 0.55, 0));
  waterJar(house, foot, height, PALETTE.canvasSoil);
  for (const side of [-1, 1])
    house.parts.add(
      'hard',
      cane([hook, at(foot.x + side * 0.09, foot.y + height * 0.88, foot.z)], 0.01, 5, 1),
      CORD,
    );
}

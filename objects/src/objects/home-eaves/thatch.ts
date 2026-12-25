import type { BufferGeometry, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  chamferedOutline,
  gridSurface,
  lerp,
  orientOutward,
  roundedRectangle,
  softBox,
  sweepInPlane,
} from '../../kit/shapes';
import { byWeight, type Form, type House } from './form';
import { cane, lashing, ticks } from './shapes';
import { at } from './things';
import { slungStone, stone, waterJar } from './things-outside';
import { CANE, CORD, EARTH, FIRED, REED, REED_NEW, vary } from './tints';

/**
 * The roof that became the house. Reed and cane grow in the beds, so the roof is thick, soft, and
 * light, and storms are answered with weight on ropes. Where everything weighs double, cane would
 * creep, so there the roof is a shell of fired scales on short clay arches and needs no ropes.
 */
export function addSweep(house: House): void {
  const { form } = house;
  const isHeavy = form.wishes.weight === 2;
  if (isHeavy) addScales(house);
  else addReed(house);
  addInnerSkin(house);
  addRim(house, isHeavy);
  for (const x of form.bays) {
    addArch(house, x);
    if (!isHeavy) addPost(house, x);
  }
  addPurlins(house);
  if (isHeavy) addArcade(house);
  else addRopes(house);
}

/** Courses of reed: each lies on the one below and ends in a thick cut edge. */
function addReed({ parts, form, random }: House): void {
  const { roof, wishes } = form;
  const crest = 0.36;
  const xs = ticks(-roof.reach, roof.reach, 0.2);
  const step = wishes.isFrigid ? 0.1 : 0.07;
  const [front, back] = wishes.isFrigid ? [5, 8] : [4, 6];
  const courses: [nose: number, tail: number][] = [];
  for (let i = 0; i < front; i += 1)
    courses.push([(crest * i) / front, (crest * (i + 1.12)) / front]);
  for (let i = 0; i < back; i += 1)
    courses.push([1 - ((1 - crest) * i) / back, 1 - ((1 - crest) * (i + 1.12)) / back]);
  for (const [i, [nose, tail]] of courses.entries()) {
    // One course is patched each year, so the roof shows bands of different age.
    const tone = blend(
      REED,
      REED_NEW,
      [0.15, 0.75, 0.3, 0.05, 0.5, 0.2, 0.6, 0.1, 0.35, 0.8, 0.2, 0.4, 0.1][i % 13]!,
    );
    const color = vary(tone, 0.05, random);
    const phase = random() * 9;
    const isLast = i === front - 1 || i === courses.length - 1;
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
    ).map(([t, up]) =>
      xs.map((x) => {
        // Cut by hand along a cord: almost straight.
        const wave = 0.004 * Math.sin(x * 1.9 + phase) + 0.0016 * Math.sin(x * 4.7 + phase * 2);
        return roof.at(x, lerp(nose, tail, t) + wave * (t < 0.3 ? 1 : 0), up);
      }),
    );
    parts.add('hard', gridSurface(rows, { flip: nose > tail }), (_p, _n, index) => {
      const row = Math.floor(index / xs.length);
      return row < 2 ? shade(color, 0.72) : row === 2 ? shade(color, 1.1) : color;
    });
  }
  // A saddle of bundles over the crest, sewn with cord.
  const saddle = xs.map((x) => roof.at(x, crest, step * 0.6));
  parts.add('hard', cane(saddle, 0.14, 10, 1), shade(blend(REED, REED_NEW, 0.5), 0.94));
  for (let i = 1; i < xs.length - 1; i += 4)
    lashing(parts, 'hard', saddle[i]!, saddle[i + 1]!.clone().sub(saddle[i - 1]!), 0.14, CORD, 2);
}

/** Fired scales as wide as an arm is long. The round nose sheds rain from two sides at once. */
function addScales({ parts, form, random }: House): void {
  const { roof } = form;
  const length = roof.lengthAt(1);
  const crest = 0.4;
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

/** One rounded edge runs all around: a bound bundle of reed, or a lip of clay. */
function addRim({ parts, form, random }: House, isHeavy: boolean): void {
  const { roof, thick } = form;
  const middle = -thick / 2 + 0.02;
  const radius = thick / 2 + 0.05;
  const front = ticks(-roof.reach, roof.reach, 0.4).map((x) => roof.at(x, 0.004, middle));
  const sides = [-1, 1].map((side) =>
    Array.from({ length: 26 }, (_, i) =>
      roof.at(side * roof.reach, 0.97 - (0.966 * i) / 25, middle),
    ),
  );
  const path = [...sides[0]!, ...front.slice(1, -1), ...sides[1]!.reverse()];
  const color = isHeavy ? shade(FIRED, 1.05) : blend(REED, REED_NEW, 0.55);
  // Corners turn in an arc, as a bundle does.
  const soft = path.map((p, i) => {
    const [a, b] = [path[Math.max(0, i - 1)]!, path[Math.min(path.length - 1, i + 1)]!];
    return p.clone().multiplyScalar(2).add(a).add(b).multiplyScalar(0.25);
  });
  parts.add('hard', cane(soft, radius, 12, 2), color);
  if (isHeavy) return;
  for (let i = 2; i < soft.length - 1; i += 4)
    lashing(
      parts,
      'hard',
      soft[i]!,
      soft[i + 1]!.clone().sub(soft[i - 1]!),
      radius,
      vary(CORD, 0.1, random),
      3,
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

function pierAt({ roof, thick, frame, postsZ, floor, left, right }: Form, x: number): Pier {
  const z = Math.min(postsZ, roof.on(x, 0).z - 0.42);
  const isOutside = x < left - 0.3 || x > right + 0.55;
  const head = roof.heightAt(x, z, -thick - frame * 0.9);
  return { x, z, head, foot: isOutside ? -0.08 : floor, spring: Math.min(floor + 1.5, head - 0.4) };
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
  const piers = form.bays.map((x) => pierAt(form, x));
  for (const { x, z, foot, spring, head } of piers) {
    const tone = vary(LEG, 0.05, random);
    parts.add(
      'hard',
      battered(x, z, [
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
  const { roof, thick, wishes } = form;
  if (wishes.weight === 2) return;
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
  const isOutside = Math.abs(x) > 5.4 || x < form.left - 0.3 || x > form.right + 0.75;
  const z = Math.min(postsZ, roof.on(x, 0).z - 0.45);
  const foot = isOutside ? 0 : floor;
  const top = under(x, z);
  const radius = byWeight(wishes, 0.042, 0.062, 0.1);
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
  // Wet feet rot, so every post stands on a stone.
  if (isOutside || hallZ < z) stone(house, at(x, 0.04, z), radius * 3.4 + 0.12);
  else
    parts.add(
      'hard',
      softBox([radius * 5.5, 0.06, radius * 5.5], [x, floor + 0.02, z], 0.025),
      FIRED,
    );
}

/** Ropes over the roof with a weight at each end. The less a thing weighs here, the more hangs there. */
function addRopes(house: House): void {
  const { parts, form, random } = house;
  const { roof, wishes, window } = form;
  const spots = ticks(-roof.reach + 0.65, roof.reach - 0.5, byWeight(wishes, 1.62, 1.9, 9)).filter(
    // No weight hangs in front of the large window.
    (x) => Math.abs(x - window.x - 0.6) > 0.25,
  );
  const isLight = wishes.weight === 0;
  for (const [i, x] of spots.entries()) {
    const lift = (wishes.isFrigid ? 0.1 : 0.07) + 0.012;
    // It leaves the roof above the bank and runs straight to its stone.
    const last = roof.shareAtZ(x, roof.depthAt(x, 0.55));
    const over = Array.from({ length: 30 }, (_, k) => roof.at(x, lerp(0.022, last, k / 29), lift));
    // Around the rim, and from its front straight down.
    const rim = roof.at(x, 0.004, 0.02 - form.thick / 2);
    const around = form.thick / 2 + 0.066;
    const eave = rim.clone().add(at(0, -around * 0.3, around * 0.97));
    const brow = rim.clone().add(at(0, around * 0.72, around * 0.72));
    const back = over.at(-1)!;
    const end = at(x, 0.12, Math.max(-5.08, back.z - 0.62));
    parts.add('hard', cane([eave, brow, ...over, end], 0.017, 6, 1), CORD);
    const nearWindow = Math.abs(x - window.x) < 1.9;
    const drop = (isLight ? 0.55 : 0.42) + (i % 2) * 0.16 - (nearWindow ? 0.1 : 0);
    if (isLight && i % 2 === 0) hungJar(house, eave, drop);
    else slungStone(house, eave, drop, isLight ? 0.17 : 0.13 + random() * 0.03);
    stone(house, end, 0.22 + random() * 0.05);
  }
  for (const s of [0.09, 0.22, 0.52, 0.7, 0.86])
    parts.add(
      'hard',
      cane(
        ticks(-roof.reach + 0.05, roof.reach - 0.05, 0.5).map((x) =>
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

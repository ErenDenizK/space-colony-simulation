import type { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { clamp01, gridSurface, lerp, rod, rope, smoothstep, softBox } from '../../kit/shapes';
import {
  bamboo,
  cord,
  crateBox,
  jar,
  lash,
  post,
  stone,
  SUNK_METERS,
  facing,
  TINT,
  toward,
  uneven,
  UP,
  v3,
  vary,
  woven,
} from './make';
import { buildFly, frontPosts, standing } from './fly';
import { addPatches } from './mending';
import { range } from './mound';
import { RAISED, RIGHT, type Site, spineTop } from './site';
import { bench } from './walls';

/**
 * Worlds with air as thick as on Earth, or thicker. Nothing falls from this sky but rain, but the
 * wind works on the cloth day and night, and wet cloth rots. So the house gets a second roof, first
 * in a hurry, as in `fly.ts`, and then for good, and people begin to live under its edge.
 */

interface RoofPlan {
  left: number;
  right: number;
  /** Where the eave at the back steps up, so that the radiator beside it can stay open. */
  step: number;
  /** The eaves: how far out they lie, and how high. */
  front: (x: number) => Edge;
  back: Edge;
}
interface Edge {
  z: number;
  y: number;
}
type RoofAt = (x: number, share: number, side: 1 | -1) => Vector3;

const edgeOf = (plan: RoofPlan, x: number, side: number): Edge =>
  side === 1 ? plan.front(x) : plan.back;
/** The share of the slope that is covered at a place. */
const coveredAt = (plan: RoofPlan, x: number, side: number): number =>
  side === -1 && x > plan.step ? 2 / 3 : 1;

function roofSurface({ form, endX }: Site, plan: RoofPlan): RoofAt {
  const high = Math.max(5.95, spineTop(form, endX - 0.95) + 0.36);
  return (x, share, side) => {
    const edge = edgeOf(plan, x, side);
    const along = clamp01((x - plan.left) / (plan.right - plan.left));
    // A straight ridge would lie on the spine in the middle, so this one follows it with a sag.
    const ridge = lerp(high, 4.42, along) - 0.16 * Math.sin(Math.PI * along);
    const lift = 0.05 * Math.sin(Math.PI * share);
    return v3(x, lerp(ridge, edge.y, share) - lift, edge.z * share);
  };
}

/** Clay from here, fired in the ovens of the glass works, and laid from the eave upward. */
function addTiles(site: Site, plan: RoofPlan, at: RoofAt): void {
  const { parts, random, between } = site;
  const courses = 12;
  const pitch = 0.262;
  const columns = Math.round((plan.right - plan.left) / pitch);
  const wide = (plan.right - plan.left) / columns;
  const across = [
    [0, 0.008],
    [0.28, 0.05],
    [0.66, -0.008],
    [1.1, 0.022],
  ] as const;
  for (const side of [1, -1] as const)
    for (let column = 0; column < columns; column += 1) {
      const x = plan.left + column * wide;
      const last = Math.round(courses * coveredAt(plan, x + wide / 2, side));
      for (let course = 0; course < last; course += 1) {
        // A tile begins where the nose of the one above ends. What lies hidden below that one is left
        // out, so that every corner stands in the light and the field does not fade to black.
        const [upper, lower] = [
          course === 0 ? 0 : (course + 0.16) / courses,
          (course + 1.16) / courses,
        ];
        const slip = between(-0.012, 0.012);
        const tilt = between(-0.006, 0.01);
        const row = (share: number, lift: number): Vector3[] =>
          across.map(([dx, y]) => {
            const p = at(x + dx * wide, Math.min(share, last / courses + 0.02), side);
            return p.add(v3(slip, y + lift, 0));
          });
        const nose = row(lower, 0.044 + tilt);
        // Fired in many batches, and gray with lichen where the rain runs longest.
        const batch = blend(
          TINT.tile,
          random() < 0.2 ? PALETTE.clay : PALETTE.canvasSoil,
          0.45 * random(),
        );
        const old = smoothstep(0.25, 1, uneven(x, course * 0.3, side, 1.6, 5) + 0.35);
        const tint = vary(blend(batch, PALETTE.shell, 0.42 * old * random()), random, 0.13);
        parts.add('hard', toward(gridSurface([row(upper, 0.012), nose]), UP), tint);
        parts.add(
          'hard',
          toward(gridSurface([nose, row(lower, 0.008)]), v3(0, 0, side)),
          shade(tint, 0.8),
        );
      }
    }
  // Round tiles close the ridge.
  const caps = Math.round((plan.right - plan.left) / 0.36);
  for (let i = 0; i < caps; i += 1) {
    const [a, b] = [i, i + 1.12].map((n) => plan.left + (n / caps) * (plan.right - plan.left));
    const arc = (x: number, radius: number, lift: number): Vector3[] =>
      range(-1.75, 1.75, 6).map((angle) =>
        at(x, 0, 1).add(v3(0, Math.cos(angle) * radius + lift, Math.sin(angle) * radius)),
      );
    parts.add(
      'hard',
      toward(
        gridSurface([arc(a!, 0.105, -0.02), arc(Math.min(b!, plan.right + 0.03), 0.125, -0.005)]),
        UP,
      ),
      vary(blend(TINT.tile, PALETTE.shell, 0.4 * random()), random, 0.12),
    );
  }
}

/** Posts, beams, and rafters of bamboo, tied and not nailed, so that the frame gives in a gust. */
function addRoofFrame(site: Site, plan: RoofPlan, at: RoofAt): void {
  const { parts, endX } = site;
  const share = 0.955;
  for (const side of [1, -1] as const) {
    // At the front, the last two stand at the corners of the porch, in line with its screens.
    const posts =
      side === 1
        ? [...frontPosts(site, plan.left + 0.3, SCREENS.left - 0.3), SCREENS.right]
        : range(plan.left + 0.3, plan.step - 0.1, 4);
    const beamAt = (x: number): Vector3 => {
      const edge = edgeOf(plan, x, side);
      return v3(x, edge.y - 0.13, edge.z * share);
    };
    const ends = [plan.left - 0.1, ...posts.slice(1, -1), side === 1 ? plan.right : plan.step + 0.06];
    // One culm from post to post, wherever the eave bends.
    const joints = side === 1 ? ends : [ends[0]!, ends.at(-1)!];
    joints.slice(1).forEach((to, i) =>
      bamboo(parts, beamAt(joints[i]!), beamAt(to), 0.062, { tint: TINT.bambooOld }),
    );
    for (const x of posts) {
      const { y, z } = beamAt(x);
      bamboo(parts, v3(x, 0.1, z), v3(x, y - 0.05, z), 0.06, { sides: 8 });
      lash(parts, v3(x, y - 0.12, z), v3(0, 1, 0), 0.075);
      // A stone keeps the foot out of the wet. It was set deep.
      parts.add(
        'earth',
        stone(
          [0.34, 0.2 + SUNK_METERS, 0.32],
          v3(x, 0.12 - (0.2 + SUNK_METERS) / 2, z),
          facing(v3(1, 0, x)),
          site.random,
        ),
        TINT.stone,
      );
      for (const dx of [-1, 1]) {
        if (x + dx * 0.5 > ends.at(-1)! || x + dx * 0.5 < plan.left) continue;
        const high = beamAt(x + dx * 0.46);
        parts.add(
          'hard',
          rod(v3(x, y - 0.52, z), high.setY(high.y - 0.03), 0.026, 6),
          TINT.bamboo,
        );
      }
    }
    // Rafters. Only their lower ends show, so only these have knots.
    const count = Math.round((plan.right - plan.left) / 0.62);
    for (let i = 0; i <= count; i += 1) {
      const x = lerp(plan.left + 0.06, plan.right - 0.06, i / count);
      const end = coveredAt(plan, x, side);
      const p = (s: number): Vector3 => at(x, s, side).add(v3(0, -0.085, 0));
      bamboo(parts, p(end * 0.5), p(end + 0.012), 0.036, { tint: TINT.bambooOld });
      parts.add('hard', rod(p(0), p(end * 0.5), 0.034, 5), TINT.bambooOld);
    }
    // Seen from below: a mat of reeds on the rafters.
    const mat = (from: number, to: number, end: number): void => {
      parts.add(
        'hard',
        toward(
          gridSurface(
            range(from, to, Math.max(2, Math.round((to - from) / 0.5))).map((x) =>
              [0, 0.33, 0.67, 1].map((s) => at(x, s * end, side).add(v3(0, -0.035, 0))),
            ),
          ),
          v3(0, -1, 0),
        ),
        (p) => shade(TINT.reedDark, 0.9 + 0.12 * Math.sin(p.x * 9)),
      );
    };
    mat(plan.left + 0.02, plan.step, 0.985);
    mat(plan.step, plan.right - 0.02, coveredAt(plan, plan.right, side) - 0.012);
  }
  const ridge = [plan.left - 0.08, plan.right + 0.02].map((x) => at(x, 0, 1).add(v3(0, -0.13, 0)));
  bamboo(parts, ridge[0]!, ridge[1]!, 0.055, { tint: TINT.bambooOld });
  // What carries the ridge: a tall post at the end, and a short one on the roof of the crate.
  const x = endX - 1.52;
  post(parts, v3(x, 0, 0), at(x, 0, 1).add(v3(0, -0.17, 0)), 0.07, { sides: 8 });
  for (const side of [-1, 1])
    parts.add(
      'hard',
      rod(v3(x, 4.2, 0), at(x, 0.4, side as 1 | -1).add(v3(0, -0.11, 0)), 0.03, 6),
      TINT.bamboo,
    );
  for (const px of [3.6, 5.2])
    bamboo(parts, v3(px, 3.2, 0.12), at(px, 0, 1).add(v3(0, -0.15, 0)), 0.045);
}

/** Half a culm under the eave leads the rain from the porch to the jars beside the kitchen. */
function addGutter(site: Site, plan: RoofPlan): void {
  const { parts, endX, random } = site;
  const [from, to] = [plan.right - 0.04, plan.left + 0.08];
  const y = (x: number): number =>
    plan.front(x).y - lerp(0.02, 0.13, (from - x) / (from - to));
  const outAt = (x: number): number => plan.front(x).z + 0.05;
  const trough = (radius: number): Vector3[][] =>
    range(from, to, 16).map((x) =>
      range(Math.PI, Math.PI * 2, 6).map((angle) =>
        v3(x, y(x) + Math.sin(angle) * radius, outAt(x) + Math.cos(angle) * radius),
      ),
    );
  parts.add('hard', gridSurface(trough(0.062)), TINT.bamboo);
  parts.add('hard', gridSurface(trough(0.05), { flip: true }), TINT.bambooNode);
  for (const x of range(from - 0.3, to + 0.3, 8))
    lash(parts, v3(x, y(x) - 0.012, outAt(x)), v3(1, 0, 0), 0.066);
  // A chain of cups, down which the water runs without a splash.
  const spout = to + 0.1;
  const z = outAt(spout);
  const jarTop = 1.02;
  cord(parts, [v3(spout, y(spout) - 0.05, z), v3(spout, jarTop - 0.1, z)], 0.006, PALETTE.fitting);
  for (let cup = y(spout) - 0.16; cup > jarTop + 0.02; cup -= 0.15) {
    const ring = (radius: number, height: number): Vector3[] =>
      Array.from({ length: 8 }, (_, i) => {
        const angle = (i / 8) * Math.PI * 2;
        return v3(spout + Math.cos(angle) * radius, cup + height, z + Math.sin(angle) * radius);
      });
    parts.add(
      'fittings',
      gridSurface([ring(0.018, -0.035), ring(0.048, 0.035)], { closed: true }),
      PALETTE.steel,
    );
  }
  // The jars stand on one long slab, clear of the wet ground.
  parts.add(
    'earth',
    softBox([1.98, SUNK_METERS, 0.86], [spout + 0.56, 0.05 - SUNK_METERS / 2, z - 0.02], 0.04),
    TINT.stoneDark,
  );
  jar(parts, v3(spout, 0.03, z), 1.0, { tint: TINT.jar });
  jar(parts, v3(spout + 0.72, 0.03, z - 0.1), 0.82, {
    tint: blend(TINT.jar, PALETTE.woodDark, 0.35),
    lid: true,
  });
  if (endX + 0.1 > spout + 1.3)
    jar(parts, v3(spout + 1.25, 0.03, z + 0.06), 0.56, {
      tint: blend(TINT.jar, PALETTE.canvasSoil, 0.4),
      lid: random() < 0.5,
    });
}

/** Reeds in thick courses, combed downward. Each course shows its cut ends. */
function addThatch(site: Site, at: (u: number, v: number) => Vector3, columns: number): void {
  const { parts, random } = site;
  const courses = 6;
  for (let course = 0; course < courses; course += 1) {
    const [upper, lower] = [course / courses, (course + 1.25) / courses];
    const jag = Array.from({ length: columns + 1 }, () => random());
    const row = (share: number, lift: number, rough: number): Vector3[] =>
      jag.map((j, i) =>
        at(i / columns, Math.min(1.05, share + rough * (j - 0.5) * 0.1)).add(
          v3(0, lift + rough * 0.018 * Math.sin(i * 2.4 + course), 0),
        ),
      );
    parts.add(
      'hard',
      toward(
        gridSurface([row(upper, 0.05, 0), row(lower, 0.1, 1), row(lower - 0.03, 0.02, 1)]),
        UP,
      ),
      (_p, _n, index) => {
        const k = index % (columns + 1);
        const isCut = index >= columns + 1;
        return shade(blend(TINT.reed, TINT.reedDark, jag[k]! * 0.7), isCut ? 0.8 : 0.96);
      },
    );
  }
}

/** The kitchen that the house from the hold never had: a fire outside, under a roof of its own. */
function addLeanTo(site: Site): void {
  const { parts, endX, random, between } = site;
  const [inner, outer] = [endX - 0.72, endX - 2.06];
  const [back, front] = [-2.1, 1.85];
  const [high, low] = [2.72, 2.1];
  const slope = (x: number): number => lerp(high, low, (inner - x) / (inner - outer));
  addThatch(
    site,
    (u, v) => {
      const x = lerp(inner + 0.1, outer - 0.12, v);
      return v3(x, slope(x), lerp(back - 0.2, front + 0.2, u));
    },
    34,
  );
  parts.add(
    'hard',
    toward(
      gridSurface(
        [inner + 0.1, outer - 0.1].map((x) =>
          [back - 0.16, front + 0.16].map((z) => v3(x, slope(x) + 0.012, z)),
        ),
      ),
      v3(0, -1, 0),
    ),
    TINT.reedDark,
  );
  for (const z of [back, -0.2, front]) {
    post(parts, v3(outer, 0, z), v3(outer, slope(outer) - 0.02, z), 0.045);
    bamboo(
      parts,
      v3(inner + 0.12, slope(inner) - 0.03, z),
      v3(outer - 0.14, slope(outer - 0.14) - 0.03, z),
      0.036,
      {
        tint: TINT.bambooOld,
      },
    );
    standing(site, outer, z, 0.1);
  }
  bamboo(
    parts,
    v3(outer, slope(outer) - 0.07, back - 0.14),
    v3(outer, slope(outer) - 0.07, front + 0.14),
    0.042,
  );
  post(parts, v3(inner, 0, front), v3(inner, slope(inner) - 0.05, front), 0.045);
  // Screens against the wind. The upper half of the long side stays open to let the smoke out.
  woven(parts, v3(outer, 0.06, back + 0.05), v3(0, 0, front - back - 0.1), v3(0, 1.18, 0), {
    stakes: 14,
  });
  woven(parts, v3(inner, 0.06, back), v3(outer - inner, 0, 0), v3(0, 2.0, 0), { seed: 5 });
  // A worktop along the screen, with the stove at its end.
  const top = 0.84;
  const middleX = outer + 0.36;
  parts.add('hard', softBox([0.56, 0.05, 2.1], [middleX, top, 0.55], 0.016), PALETTE.wood);
  for (const z of [-0.4, 1.5])
    parts.add('hard', softBox([0.46, 1.3, 0.07], [middleX, 0.15, z], 0.016), PALETTE.woodDark);
  parts.add('hard', softBox([0.46, 0.035, 1.9], [middleX, 0.32, 0.55], 0.012), PALETTE.woodDark);
  const wares = [TINT.jar, PALETTE.ink, PALETTE.linen, PALETTE.clay, PALETTE.leafDark];
  for (let i = 0; i < 5; i += 1)
    jar(
      parts,
      v3(middleX + between(-0.12, 0.1), top + 0.025, -0.25 + i * 0.4),
      between(0.17, 0.32),
      {
        tint: wares[(i + Math.floor(random() * 2)) % wares.length]!,
        sides: 9,
        lid: i % 2 === 0,
      },
    );
  crateBox(parts, v3(middleX, 0.34, 1.05), [0.4, 0.26, 0.5], 0, PALETTE.ballast);
  jar(parts, v3(middleX, 0.34, 0.35), 0.36, { sides: 10 });
  // The stove: clay on stones, and its pipe, made of the tube that once fed the landing engine.
  const stove = v3(outer + 0.5, 0, -1.2);
  parts.add(
    'earth',
    softBox([0.72, 1.3, 0.86], [stove.x, 0.12, stove.z], 0.12, [0, 0, 0], 2),
    TINT.earth,
  );
  parts.add(
    'hard',
    softBox([0.05, 0.26, 0.34], [stove.x + 0.36, 0.42, stove.z], 0.02),
    PALETTE.rubber,
  );
  parts.add(
    'fittings',
    rod(v3(stove.x + 0.05, 0.77, stove.z), v3(stove.x + 0.05, 0.93, stove.z), 0.16, 14),
    PALETTE.fitting,
  );
  const pipe = v3(outer - 0.02 + 0.2, 0, stove.z - 0.25);
  parts.add(
    'hard',
    rod(v3(pipe.x, 0.7, pipe.z), v3(pipe.x, 3.25, pipe.z), 0.07, 10),
    PALETTE.shellDark,
  );
  parts.add(
    'hard',
    rod(v3(pipe.x, 3.33, pipe.z), v3(pipe.x, 3.36, pipe.z), 0.15, 12),
    PALETTE.shellDark,
  );
  parts.add(
    'hard',
    rod(v3(pipe.x, 3.2, pipe.z), v3(pipe.x, 3.35, pipe.z), 0.018, 5),
    PALETTE.steel,
  );
  // Herbs and ladles hang from the beam, where the eye of a visitor falls first.
  const beamY = slope(outer) - 0.12;
  for (let i = 0; i < 5; i += 1) {
    const z = front - 0.3 - i * 0.27;
    bunch(
      site,
      v3(outer + 0.06, beamY, z),
      blend(PALETTE.leafDark, i % 2 === 0 ? PALETTE.webbing : PALETTE.accent, 0.32),
    );
  }
}

/** Herbs, hung head down to dry. */
function bunch({ parts, random }: Site, at: Vector3, tint: typeof PALETTE.leaf): void {
  cord(parts, [at, at.clone().add(v3(0, -0.07, 0))], 0.005);
  for (let i = 0; i < 6; i += 1) {
    const angle = (i / 6) * Math.PI * 2 + random();
    const tip = at
      .clone()
      .add(v3(Math.cos(angle) * 0.075, -0.3 - 0.07 * random(), Math.sin(angle) * 0.075));
    parts.add(
      'hard',
      rope(
        [
          at.clone().add(v3(0, -0.06, 0)),
          at
            .clone()
            .lerp(tip, 0.6)
            .add(v3(0, -0.02, 0)),
          tip,
        ],
        (t) => 0.008 + 0.022 * Math.sin(Math.PI * t ** 1.3),
        4,
      ),
      vary(tint, random, 0.2),
    );
  }
}

/** Lines of the two woven screens beside the porch. */
const SCREENS = { left: 2.98, right: RIGHT + 0.36 } as const;

/** Mats against wind and glare: one beside the door, one rolled up over the window. */
function addScreens(site: Site, plan: RoofPlan): void {
  const { parts, windowX, random } = site;
  // Rolled up, high over the window. It comes down when a storm is on its way.
  const eave = plan.front(windowX);
  const [y, z] = [eave.y - 0.3, eave.z * 0.955 - 0.13];
  const half = 1.18;
  // Its turns do not lie quite even, so the ends are stepped, and every reed shows.
  const turns = 5;
  const sides = 15;
  for (let i = 0; i < turns; i += 1) {
    const radius = lerp(0.036, 0.092, i / (turns - 1));
    const slip = 0.03 * Math.sin(i * 4.1);
    const ends = [-half + slip, half + slip].map((dx) =>
      Array.from({ length: sides }, (_, k) => {
        const angle = (k / sides) * Math.PI * 2;
        const bulge = radius * (k % 2 === 0 ? 1.03 : 0.95);
        return v3(windowX + dx, y + Math.cos(angle) * bulge, z + Math.sin(angle) * bulge);
      }),
    );
    parts.add('hard', gridSurface(ends, { closed: true }), (_p, _n, index) =>
      shade(TINT.reed, 0.84 + 0.04 * (((index % sides) * 7) % 5)),
    );
  }
  for (const x of [-0.85, 0, 0.85]) {
    parts.add(
      'cloth',
      rod(v3(windowX + x - 0.02, y, z), v3(windowX + x + 0.02, y, z), 0.101, 12),
      PALETTE.webbing,
    );
    cord(
      parts,
      [v3(windowX + x, y + 0.08, z), v3(windowX + x, eave.y - 0.12, z + 0.08)],
      0.007,
    );
  }
  const { left: low, right } = SCREENS;
  const run = 2.2;
  for (const [dz, height] of [
    [0, 2.1],
    [run / 2, 2.0],
    [run, 1.72],
  ] as const)
    post(parts, v3(right, 0, 2.1 + dz), v3(right, height, 2.1 + dz), 0.045);
  woven(parts, v3(right, 0.08, 2.14), v3(0, 0, run / 2 - 0.08), v3(0, 1.86, 0), { seed: 2 });
  woven(parts, v3(right, 0.08, 2.14 + run / 2), v3(0, 0, run / 2 - 0.08), v3(0, 1.5, 0), {
    seed: 7,
  });
  for (const dz of [0, 1.45]) post(parts, v3(low, 0, 3.1 + dz), v3(low, 1.22, 3.1 + dz), 0.042);
  woven(parts, v3(low, 0.08, 3.14), v3(0, 0, 1.38), v3(0, 0.98, 0), { seed: 11 });
  bench(
    site,
    'stones',
    v3(low - 0.34, 0, 3.86),
    1.3,
    -Math.PI / 2,
    random() < 0.5 ? PALETTE.wool : PALETTE.ink,
  );
}

function buildRoof(site: Site): void {
  const { endX, household } = site;
  const plan: RoofPlan = {
    left: endX - 1.72,
    right: RIGHT + 0.56,
    step: 3.04,
    // Toward the door the eave swings out and up, so that one steps from the lock under a roof. The
    // rain runs along it the other way, to the jars.
    front: (x) => {
      const porch = smoothstep(0.5, 3.1, x);
      return { z: 3.1 + 0.98 * porch, y: 3.08 + 0.5 * porch };
    },
    // It clears the eave of the house, and where that is propped up, it reaches out over the poles.
    back: household.raised ? { z: RAISED.z - 0.2, y: 3.36 } : { z: -3.14, y: 2.98 },
  };
  const at = roofSurface(site, plan);
  addTiles(site, plan, at);
  addRoofFrame(site, plan, at);
  addGutter(site, plan);
  addLeanTo(site);
  addScreens(site, plan);
  addPath(site, plan);
}

/**
 * Trodden soil along the front with flat stones in it, laid when somebody was tired of the mud. The
 * house stands level and the land does not, so the soil was heaped a little toward its low side.
 */
function addPath({ parts, endX, random, between }: Site, { left, right }: RoofPlan): void {
  const across = [
    [2.35, 0.03],
    [3.1, 0.045],
    [4.05, 0.035],
    [4.45, -0.03],
    [4.95, -0.26],
    [5.45, -0.7],
  ] as const;
  const along = [left - 1.1, left - 0.75, left - 0.35, ...range(left, right, 12), right + 0.5];
  const down = (x: number): number => 0.7 * smoothstep(left - 0.2, left - 1.1, x);
  parts.add(
    'ground',
    toward(
      gridSurface(
        along.map((x) =>
          across.map(([z, y]) =>
            v3(
              x,
              y - down(x) + 0.012 * Math.sin(x * 2.9 + z * 4),
              z + 0.12 * Math.sin(x * 1.3 + z),
            ),
          ),
        ),
      ),
      UP,
    ),
    PALETTE.linen,
  );
  for (let x = 2.5; x > endX - 0.1; x -= between(0.52, 0.66)) {
    const size = between(0.36, 0.5);
    parts.add(
      'earth',
      stone(
        [size, 0.16, size * 0.78],
        v3(x, 0.02, 3.62 + 0.12 * Math.sin(x * 2.3)),
        facing(v3(1, 0, between(-0.5, 0.5))),
        random,
      ),
      vary(TINT.stone, random),
    );
  }
}

export function buildRoofed(site: Site): void {
  if (site.stage === 2) buildRoof(site);
  else buildFly(site);
  addPatches(site, site.stage === 1 ? 3 : 5);
}

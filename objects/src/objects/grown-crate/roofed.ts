import type { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  clamp01,
  gridSurface,
  lerp,
  rod,
  rope,
  smoothstep,
  softBox,
  stage,
} from '../../kit/shapes';
import { contactShade, boxLoop } from '../../kit/soft-parts';
import {
  bamboo,
  cord,
  crateBox,
  jar,
  lash,
  slack,
  stone,
  facing,
  TINT,
  uneven,
  v3,
  vary,
  woven,
} from './make';
import { addPatches } from './mending';
import { range } from './mound';
import { RIGHT, type Site, spineTop } from './site';
import { bench } from './walls';

/**
 * Worlds with air as thick as on Earth, or thicker. Nothing falls from this sky but rain, but the
 * wind works on the cloth day and night, and wet cloth rots. So the house gets a roof, first in a
 * hurry and then for good, and people begin to live under its edge.
 */

/** Dark spot under whatever stands on the ground. */
function standing({ parts }: Site, x: number, z: number, size: number): void {
  contactShade(parts, boxLoop(v3(x, 0, z), size, size), {
    reachMeters: 0.1,
    strength: 0.55,
    detail: 0.2,
    steps: 2,
  });
}

/** Posts along the front stand where nobody looks through: beside the window, never before it. */
function frontPosts({ form, windowX }: Site, left: number, right: number): number[] {
  const small = form.smallWindow;
  return [left, windowX - 1.55, windowX + 1.55, right].filter(
    (x, i, all) =>
      (!small || Math.abs(x - small.center.x) > small.width / 2 + 0.16) &&
      all.every((other, k) => k >= i || Math.abs(other - x) > 0.6),
  );
}

// --- About eight years after the landing ---

const PIECES = [
  PALETTE.ballast,
  blend(PALETTE.canvas, PALETTE.canvasSoil, 0.3),
  blend(PALETTE.ink, PALETTE.canvas, 0.3),
  blend(PALETTE.shell, PALETTE.canvas, 0.25),
  blend(PALETTE.accent, PALETTE.canvas, 0.4),
  blend(PALETTE.webbing, PALETTE.canvas, 0.25),
] as const;

/** A second roof of old cloth over the ridge, on poles, with air between it and the house. */
function buildFly(site: Site): void {
  const { parts, form, endX, random, between } = site;
  const [left, right] = [endX - 1.45, 3.02];
  const width = right - left;
  const front = { z: 3.05, y: 2.98 };
  const back = { z: -3.05, y: 2.35 };
  const ridgeY = (x: number): number =>
    spineTop(form, Math.max(x, endX - 0.95)) + 0.42 + 0.1 * smoothstep(right - 2, right, x);
  const posts = frontPosts(site, left + 0.12, right - 0.08);
  const backPosts = range(left + 0.12, right - 0.1, Math.max(3, Math.round(width / 2.4)));
  /** 0 at a post, 1 midway between two. */
  const away = (x: number, list: readonly number[]): number => {
    const next = list.findIndex((p) => p >= x);
    if (next <= 0) return 0;
    const [a, b] = [list[next - 1]!, list[next]!];
    return Math.sin((Math.PI * (x - a)) / (b - a)) * Math.min(1, (b - a) / 2.6);
  };
  /** `v` runs from the front edge (-1) over the ridge (0) to the back edge (1). */
  const at = (x: number, v: number): Vector3 => {
    const edge = v < 0 ? front : back;
    const q = Math.abs(v);
    const slackness = away(x, v < 0 ? posts : backPosts);
    // Between two posts the edge draws in and hangs, and the middle of each side sags a little.
    const z = edge.z * q * (1 - 0.075 * slackness * q ** 3);
    const belly = 0.13 * Math.sin(Math.PI * q) + 0.1 * slackness * q ** 2;
    const y = lerp(ridgeY(x), edge.y, q ** 0.94) - belly + 0.02 * uneven(x, 0, z, 0.8, 4);
    return v3(x, y, z);
  };

  // Strips of whatever cloth there was, each lapped over the next like shingles.
  const strips: { from: number; to: number }[] = [];
  for (let x = left; x < right - 0.01;) {
    let to = x + between(0.95, 1.75);
    if (right - to < 0.7) to = right;
    strips.push({ from: x, to });
    x = to;
  }
  const first = Math.floor(random() * PIECES.length);
  const vs = [
    -1, -0.97, -0.85, -0.7, -0.52, -0.34, -0.16, -0.05, 0, 0.05, 0.16, 0.34, 0.52, 0.7, 0.85, 0.97,
    1,
  ];
  strips.forEach((strip, i) => stage('fly', () => addStrip(strip, i)));
  function addStrip({ from, to }: { from: number; to: number }, i: number): void {
    const tint = PIECES[(first + i * (i % 2 === 0 ? 1 : 2)) % PIECES.length]!;
    const lift = (i % 2) * 0.02;
    const xs = range(
      from - 0.04,
      Math.min(right, to + 0.04),
      Math.max(4, Math.round((to - from) / 0.24)),
    );
    parts.add(
      'cloth',
      gridSurface(xs.map((x) => vs.map((v) => at(x, v).add(v3(0, lift, 0))))),
      (p) =>
        // Rain has run down it for years, and dust has gone with the rain.
        shade(tint, 0.92 + 0.1 * uneven(p.x * 3, p.y * 0.4, p.z * 0.4, 0.9, i)),
    );
    if (i === 0) return;
    for (const [a, b] of [
      [-1, 0],
      [0, 1],
    ] as const)
      parts.add(
        'cloth',
        rope(
          range(a, b, 9).map((v) => at(from, v).add(v3(0, 0.026, 0))),
          0.012,
          4,
        ),
        PALETTE.webbing,
      );
  }
  // Sheet metal where the cloth has torn out: panels from the hold, tied down through their holes.
  for (const [x, v0, v1, tint] of [
    [left + width * 0.3, -0.72, -0.34, PALETTE.shell],
    [left + width * 0.68, -0.5, -0.12, PALETTE.shellInside],
    [left + width * 0.55, 0.3, 0.78, PALETTE.shell],
  ] as const) {
    const half = between(0.42, 0.62);
    const columns = range(-half, half, 12);
    const plate = (lift: number): Vector3[][] =>
      columns.map((dx, i) =>
        [v0, (v0 + v1) / 2, v1].map((v) =>
          at(x + dx, v).add(v3(0, 0.055 + lift + (i % 2) * 0.022, 0)),
        ),
      );
    parts.add('hard', gridSurface(plate(0)), tint);
    for (const v of [v0 + 0.05 * Math.sign(v1 - v0), v1 - 0.05 * Math.sign(v1 - v0)])
      cord(
        parts,
        range(x - half - 0.2, x + half + 0.2, 4).map((px) => at(px, v).add(v3(0, 0.09, 0))),
        0.008,
      );
  }
  // Edge ropes, posts, and guys.
  for (const v of [-1, 1])
    cord(
      parts,
      range(left, right, 40).map((x) => at(x, v)),
      0.014,
      PALETTE.rope,
    );
  for (const x of [left, right])
    cord(
      parts,
      vs.map((v) => at(x, v)),
      0.014,
      PALETTE.rope,
    );
  for (const [list, edge] of [
    [posts, front],
    [backPosts, back],
  ] as const)
    for (const [i, x] of list.entries()) {
      const out = Math.sign(edge.z);
      const top = v3(x, edge.y + 0.14, edge.z + out * 0.02);
      bamboo(parts, v3(x + 0.02 * out, -0.05, edge.z + out * 0.12), top, 0.042);
      lash(parts, top.clone().add(v3(0, -0.1, 0)), v3(0, 1, 0), 0.055);
      const aside = i === 0 ? -0.5 : i === list.length - 1 ? 0.12 : x < site.windowX ? -0.3 : 0.3;
      const peg = v3(x + aside, 0.02, edge.z + out * 1.0);
      cord(parts, slack(top.clone().add(v3(0, -0.06, 0)), peg, 0.02, 3), 0.008);
      parts.add(
        'hard',
        rod(
          peg.clone().add(v3(0, -0.06, -0.05 * out)),
          peg.clone().add(v3(0, 0.12, 0.05 * out)),
          0.014,
          5,
        ),
        PALETTE.woodDark,
      );
      standing(site, x + 0.02 * out, edge.z + out * 0.12, 0.09);
    }
  // The pole under the ridge, on crutches that stand on the spine.
  const ridge = range(left - 0.12, right + 0.1, 12).map((x) => v3(x, ridgeY(x) - 0.05, 0));
  parts.add('hard', rope(ridge, 0.045, 7), TINT.bamboo);
  for (const x of form.straps.slice(1).map((t) => form.shiftAlong(t, 4) + 0.16))
    for (const side of [-1, 1])
      parts.add(
        'hard',
        rod(
          v3(x + side * 0.02, spineTop(form, x) - 0.2, side * 0.11),
          v3(x, ridgeY(x) - 0.04, -side * 0.05),
          0.024,
          6,
        ),
        TINT.bambooOld,
      );

  buildWindbreak(site, endX - 2.12);
}

/** A fence on the side where the wind meets the house: poles, old cloth, and lids of crates. */
function buildWindbreak(site: Site, x: number): void {
  const { parts, random, between } = site;
  const stops = range(-3.4, 2.5, 5);
  const top = (z: number): number => 1.75 + 0.12 * Math.sin(z * 2.3);
  const lean = 0.16;
  const at = (z: number, y: number): Vector3 => v3(x + lean * (y / 1.8), y, z);
  for (const z of stops) {
    bamboo(parts, at(z, -0.06), at(z, top(z) + between(0.08, 0.3)), 0.04);
    // A strut on the lee side carries the push.
    parts.add(
      'hard',
      rod(at(z, top(z) * 0.72), v3(x + 0.72, 0, z + 0.05), 0.024, 6),
      TINT.bambooOld,
    );
    standing(site, x, z, 0.09);
  }
  for (let i = 0; i + 1 < stops.length; i += 1) {
    const [a, b] = [stops[i]!, stops[i + 1]!];
    const kind = i % 3;
    if (kind === 1) {
      woven(parts, at(a + 0.03, 0.08), v3(0, 0, b - a - 0.06), v3(lean * 0.86, 1.52, 0), {
        seed: i,
      });
      continue;
    }
    if (kind === 2) {
      for (const [k, y] of [0.42, 1.2].entries()) {
        const middle = at((a + b) / 2, y);
        parts.add(
          'hard',
          softBox([0.05, 0.74, b - a - 0.05], middle.toArray(), 0.03, [0, 0, -lean / 1.8]),
          k === 0 ? PALETTE.shell : PALETTE.shellInside,
        );
      }
      continue;
    }
    // Cloth fills with wind like a sail, and is laced to its poles.
    const tint = PIECES[Math.floor(random() * PIECES.length)]!;
    parts.add(
      'cloth',
      gridSurface(
        range(0, 1, 8).map((u) =>
          range(0, 1, 7).map((v) => {
            const p = at(lerp(a + 0.05, b - 0.05, u), lerp(0.1, top(lerp(a, b, u)) - 0.06, v));
            return p.add(v3(0.17 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v) ** 0.7, 0, 0));
          }),
        ),
      ),
      tint,
    );
    for (const z of [a, b])
      for (let k = 0; k < 6; k += 1) lash(parts, at(z, 0.2 + k * 0.28), v3(0, 1, 0), 0.043);
  }
}

// --- About thirty-five years after the landing ---

interface RoofPlan {
  left: number;
  right: number;
  /** Where the eave steps back, so that the hood over the door can stay open. */
  step: number;
  front: { z: number; y: number };
  back: { z: number; y: number };
}
type RoofAt = (x: number, share: number, side: 1 | -1) => Vector3;

function roofSurface({ form, endX }: Site, plan: RoofPlan): RoofAt {
  const high = Math.max(5.95, spineTop(form, endX - 0.95) + 0.36);
  return (x, share, side) => {
    const edge = side === 1 ? plan.front : plan.back;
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
    [0, 0.012],
    [0.22, 0.048],
    [0.44, 0.03],
    [0.72, -0.008],
    [1.1, 0.02],
  ] as const;
  for (const side of [1, -1] as const)
    for (let column = 0; column < columns; column += 1) {
      const x = plan.left + column * wide;
      const last = x + wide / 2 > plan.step ? 8 : courses;
      for (let course = 0; course < last; course += 1) {
        const [upper, lower] = [course / courses, (course + 1.16) / courses];
        const slip = between(-0.012, 0.012);
        const tilt = between(-0.006, 0.01);
        const row = (share: number, lift: number): Vector3[] =>
          across.map(([dx, y]) => {
            const p = at(x + dx * wide, Math.min(share, last / courses + 0.02), side);
            return p.add(v3(slip, y + lift, 0));
          });
        const rows = [row(upper, 0.006), row(lower, 0.036 + tilt), row(lower, 0.012 + tilt)];
        // Fired in many batches, and gray with lichen where the rain runs longest.
        const batch = blend(
          TINT.tile,
          random() < 0.2 ? PALETTE.clay : PALETTE.canvasSoil,
          0.45 * random(),
        );
        const old = smoothstep(0.25, 1, uneven(x, course * 0.3, side, 1.6, 5) + 0.35);
        const tint = vary(blend(batch, PALETTE.shell, 0.42 * old * random()), random, 0.13);
        parts.add('hard', gridSurface(rows, { flip: side === -1 }), tint);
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
      gridSurface([arc(a!, 0.105, -0.02), arc(Math.min(b!, plan.right + 0.03), 0.125, -0.005)]),
      vary(blend(TINT.tile, PALETTE.shell, 0.4 * random()), random, 0.12),
    );
  }
}

/** Posts, beams, and rafters of bamboo, tied and not nailed, so that the frame gives in a gust. */
function addRoofFrame(site: Site, plan: RoofPlan, at: RoofAt): void {
  const { parts } = site;
  const share = 0.955;
  for (const side of [1, -1] as const) {
    const edge = side === 1 ? plan.front : plan.back;
    const z = edge.z * share;
    const posts =
      side === 1
        ? frontPosts(site, plan.left + 0.3, plan.step - 0.1)
        : range(plan.left + 0.3, plan.step - 0.1, 4);
    const y = edge.y - 0.13;
    bamboo(parts, v3(plan.left - 0.1, y, z), v3(plan.step + 0.06, y, z), 0.062, {
      tint: TINT.bambooOld,
    });
    for (const x of posts) {
      bamboo(parts, v3(x, 0.1, z), v3(x, y - 0.05, z), 0.06, { sides: 8 });
      lash(parts, v3(x, y - 0.12, z), v3(0, 1, 0), 0.075);
      // A flat stone keeps the foot out of the wet.
      parts.add(
        'earth',
        stone([0.34, 0.2, 0.32], v3(x, 0.02, z), facing(v3(1, 0, x)), site.random),
        TINT.stone,
      );
      for (const dx of [-1, 1]) {
        if (x + dx * 0.5 > plan.step || x + dx * 0.5 < plan.left) continue;
        parts.add(
          'hard',
          rod(v3(x, y - 0.52, z), v3(x + dx * 0.46, y - 0.03, z), 0.026, 6),
          TINT.bamboo,
        );
      }
    }
    // Rafters. Only their lower ends show, so only these have knots.
    const count = Math.round((plan.right - plan.left) / 0.62);
    for (let i = 0; i <= count; i += 1) {
      const x = lerp(plan.left + 0.06, plan.right - 0.06, i / count);
      const end = x > plan.step ? 8 / 12 : 1;
      const p = (s: number): Vector3 => at(x, s, side).add(v3(0, -0.085, 0));
      stage('rafters', () => {
        bamboo(parts, p(end * 0.5), p(end + 0.012), 0.036, { tint: TINT.bambooOld });
        parts.add('hard', rod(p(0), p(end * 0.5), 0.034, 5), TINT.bambooOld);
      });
    }
    // Seen from below: a mat of reeds on the rafters.
    const mat = (from: number, to: number, end: number): void => {
      parts.add(
        'hard',
        gridSurface(
          range(from, to, Math.max(2, Math.round((to - from) / 0.5))).map((x) =>
            [0, 0.33, 0.67, 1].map((s) => at(x, s * end, side).add(v3(0, -0.035, 0))),
          ),
        ),
        (p) => shade(TINT.reedDark, 0.9 + 0.12 * Math.sin(p.x * 9)),
      );
    };
    stage('mat', () => {
      mat(plan.left + 0.02, plan.step, 0.985);
      mat(plan.step, plan.right - 0.02, 8 / 12 - 0.01);
    });
  }
  stage('ridge', () => addRidge(site, plan, at));
}

/** The pole under the ridge, and what carries it. It stands before any rafter is tied to it. */
function addRidge({ parts, endX }: Site, plan: RoofPlan, at: RoofAt): void {
  const ridge = [plan.left - 0.08, plan.right + 0.02].map((x) => at(x, 0, 1).add(v3(0, -0.13, 0)));
  bamboo(parts, ridge[0]!, ridge[1]!, 0.055, { tint: TINT.bambooOld });
  // What carries the ridge: a tall post at the end, and a short one on the roof of the crate.
  const x = endX - 1.52;
  bamboo(parts, v3(x, 0.1, 0), at(x, 0, 1).add(v3(0, -0.17, 0)), 0.07, { sides: 8 });
  for (const side of [-1, 1])
    parts.add(
      'hard',
      rod(v3(x, 4.2, 0), at(x, 0.4, side as 1 | -1).add(v3(0, -0.11, 0)), 0.03, 6),
      TINT.bamboo,
    );
  for (const px of [3.6, 5.2])
    bamboo(parts, v3(px, 3.2, 0.12), at(px, 0, 1).add(v3(0, -0.15, 0)), 0.045);
}

/** Half a culm under the eave leads the rain to the jars beside the kitchen. */
function addGutter(site: Site, plan: RoofPlan): void {
  const { parts, endX, random } = site;
  const z = plan.front.z + 0.05;
  const [from, to] = [plan.step + 0.02, plan.left + 0.08];
  const y = (x: number): number =>
    lerp(plan.front.y - 0.02, plan.front.y - 0.13, (from - x) / (from - to));
  const trough = (radius: number): Vector3[][] =>
    range(from, to, 14).map((x) =>
      range(Math.PI, Math.PI * 2, 6).map((angle) =>
        v3(x, y(x) + Math.sin(angle) * radius, z + Math.cos(angle) * radius),
      ),
    );
  parts.add('hard', gridSurface(trough(0.062)), TINT.bamboo);
  parts.add('hard', gridSurface(trough(0.05), { flip: true }), TINT.bambooNode);
  for (const x of range(from - 0.3, to + 0.3, 7))
    lash(parts, v3(x, y(x) - 0.012, z), v3(1, 0, 0), 0.066);
  // A chain of cups, down which the water runs without a splash.
  const spout = to + 0.1;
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
  jar(parts, v3(spout, -0.02, z), 1.02, { tint: TINT.jar });
  jar(parts, v3(spout + 0.72, -0.02, z - 0.1), 0.82, {
    tint: blend(TINT.jar, PALETTE.woodDark, 0.35),
    lid: true,
  });
  if (endX + 0.1 > spout + 1.3)
    jar(parts, v3(spout + 1.25, -0.02, z + 0.06), 0.56, {
      tint: blend(TINT.jar, PALETTE.canvasSoil, 0.4),
      lid: random() < 0.5,
    });
  for (const [dx, size] of [
    [0, 0.42],
    [0.72, 0.34],
  ] as const)
    standing(site, spout + dx, z, size);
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
      gridSurface([row(upper, 0.05, 0), row(lower, 0.1, 1), row(lower - 0.03, 0.02, 1)]),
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
    gridSurface(
      [inner + 0.1, outer - 0.1].map((x) =>
        [back - 0.16, front + 0.16].map((z) => v3(x, slope(x) + 0.012, z)),
      ),
    ),
    TINT.reedDark,
  );
  for (const z of [back, -0.2, front]) {
    bamboo(parts, v3(outer, -0.05, z), v3(outer, slope(outer) - 0.02, z), 0.045);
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
  bamboo(parts, v3(inner, -0.05, front), v3(inner, slope(inner) - 0.05, front), 0.045);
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
    parts.add('hard', softBox([0.46, 0.8, 0.07], [middleX, 0.4, z], 0.016), PALETTE.woodDark);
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
    softBox([0.72, 0.78, 0.86], [stove.x, 0.38, stove.z], 0.12, [0, 0, 0], 2),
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

/** Mats against wind and glare: one beside the door, one rolled up over the window. */
function addScreens(site: Site, plan: RoofPlan): void {
  const { parts, windowX, random } = site;
  // Rolled up, high over the window. It comes down when a storm is on its way.
  const [y, z] = [plan.front.y - 0.3, plan.front.z * 0.955 - 0.13];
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
      [v3(windowX + x, y + 0.08, z), v3(windowX + x, plan.front.y - 0.12, z + 0.08)],
      0.007,
    );
  }
  const right = RIGHT + 0.36;
  const run = 2.2;
  for (const [dz, height] of [
    [0, 2.1],
    [run / 2, 2.0],
    [run, 1.72],
  ] as const)
    bamboo(parts, v3(right, -0.05, 2.1 + dz), v3(right, height, 2.1 + dz), 0.045);
  woven(parts, v3(right, 0.08, 2.14), v3(0, 0, run / 2 - 0.08), v3(0, 1.86, 0), { seed: 2 });
  woven(parts, v3(right, 0.08, 2.14 + run / 2), v3(0, 0, run / 2 - 0.08), v3(0, 1.5, 0), {
    seed: 7,
  });
  const low = 2.98;
  for (const dz of [0, 1.45])
    bamboo(parts, v3(low, -0.05, 3.1 + dz), v3(low, 1.22, 3.1 + dz), 0.042);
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

const roofPlan = ({ endX }: Site): RoofPlan => ({
  left: endX - 1.72,
  right: RIGHT + 0.22,
  step: 3.04,
  front: { z: 3.08, y: 3.02 },
  back: { z: -3.0, y: 2.84 },
});

/** Where the ridge pole lies, for those who tie rafters to it. */
export function ridgeOf(site: Site): { left: number; right: number; y: (x: number) => number } {
  const plan = roofPlan(site);
  const at = roofSurface(site, plan);
  return { left: plan.left, right: plan.right, y: (x) => at(x, 0, 1).y - 0.09 };
}

function buildRoof(site: Site): void {
  const { endX } = site;
  const plan = roofPlan(site);
  const at = roofSurface(site, plan);
  stage('tiles', () => addTiles(site, plan, at));
  stage('posts', () => addRoofFrame(site, plan, at));
  stage('gutter', () => addGutter(site, plan));
  stage('kitchen', () => addLeanTo(site));
  stage('screens', () => addScreens(site, plan));
  // Flat stones from the door to the kitchen, laid when somebody was tired of the mud.
  const { parts, random, between } = site;
  stage('path', () => {
    for (let x = 2.5; x > endX - 0.1; x -= between(0.52, 0.66)) {
      const size = between(0.36, 0.5);
      parts.add(
        'earth',
        stone(
          [size, 0.09, size * 0.78],
          v3(x, 0.005, 3.62 + 0.12 * Math.sin(x * 2.3)),
          facing(v3(1, 0, between(-0.5, 0.5))),
          random,
        ),
        vary(TINT.stone, random),
      );
    }
  });
}

export function buildRoofed(site: Site): void {
  if (site.stage === 2) buildRoof(site);
  else buildFly(site);
  stage('patches', () => addPatches(site, site.stage === 1 ? 3 : 5));
}

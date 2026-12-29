import type { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, rod, rope, softBox, webbing } from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import type { Side } from '../house/form';
import { buildGarden } from './garden';
import { bamboo, lash, slack, TINT, toward, uneven, v3, vary } from './make';
import { addPatches } from './mending';
import { range } from './mound';
import { roofPlace, type Site, spineTop } from './site';

/**
 * A deck in the clouds. The mist is acid and eats whatever cloth it wets, so the house wears a coat
 * of small cloths that are hung like shingles and changed one by one. The air has to carry every
 * kilogram, so whatever people add brings gas that lifts it. And where there is no ground, one clips
 * oneself to a line before the door closes behind one.
 */

const ROWS = 5;
/** The coat begins below the ridge, where the light of the room comes through. */
const COAT = { from: 0.07, to: 0.985 } as const;

/** Cloths in rows on battens. New ones are white, and the mist turns them brown and eats their hems. */
function addCoat(site: Site): void {
  const { parts, form, random, between, stage } = site;
  const [first, last] = [form.fromCrate(0.14), 1 - form.fromCrate(0.1)];
  const deep = (COAT.to - COAT.from) / ROWS;
  const wide = 0.6 / form.lengthMeters;
  const seed = random() * 40;
  for (const side of [1, -1] as Side[]) {
    // One begins at the ridge, where the mist settles first, and gets to the eave with the years.
    const rows = stage === 2 ? ROWS : 3;
    for (let row = rows - 1; row >= 0; row -= 1) {
      const top = COAT.from + row * deep;
      const batten = range(first, last, 12).map((t) => roofPlace(site, t, top, side, 0.075).point);
      parts.add('hard', rope(batten, 0.017, 4), TINT.bambooOld);
      // A stouter one weighs the lowest hem down, so that no gust gets under the coat.
      if (row === rows - 1) {
        const hem = range(first, last, 14).map(
          (t) => roofPlace(site, t, Math.min(1.01, top + deep * 1.17), side, 0.075).point,
        );
        parts.add('hard', rope(hem, 0.036, 6), TINT.bamboo);
        for (let i = 1; i < hem.length - 1; i += 4) lash(parts, hem[i]!, v3(1, 0, 0), 0.046);
      }
      const count = Math.round((last - first) / wide);
      for (let i = row % 2 === 0 ? 0 : -0.5; i < count; i += 1) {
        const [from, to] = [Math.max(0, i), Math.min(count, i + 1)].map((n) =>
          lerp(first, last, n / count),
        ) as [number, number];
        // People change them in runs, as far as an evening goes. 0 is new, and 1 is eaten.
        const run = 0.5 + 0.75 * uneven(i * 0.6, row * 0.9, side * 3, 1.5, seed);
        const age = Math.min(1, Math.max(0, run + between(-0.12, 0.12) - (stage === 1 ? 0.12 : 0)));
        if (age > 0.93 && random() < 0.6) continue;
        const eaten = Math.max(0, age - 0.42);
        const loose = random() < 0.16 ? between(0.05, 0.13) : 0;
        const bite = random() * 6;
        // A little beyond its hem it is folded under, which gives it an edge that throws a shadow.
        const places = [0, 0.5, 1, 1.02].map((v, line) =>
          range(0.03, 0.97, 6).map((u, k) => {
            // The mist gnaws at the lower hem, where drops hang longest.
            const gone =
              v < 0.7 ? 0 : eaten * (0.3 + 1.1 * Math.abs(Math.sin(k * 2.3 + bite)) ** 1.5);
            const sway = 0.02 * Math.sin(Math.PI * u) * v;
            const curl = loose * v ** 3 * (bite > 3 ? u : 1 - u);
            return roofPlace(
              site,
              lerp(from, to, u),
              Math.min(COAT.to, top + deep * (1.16 - gone * 0.95) * v),
              side,
              line === 3 ? 0.03 : 0.05 + 0.065 * v + sway + curl,
            ).point;
          }),
        );
        const tint = vary(
          age < 0.3
            ? blend(PALETTE.linen, PALETTE.canvas, age)
            : blend(PALETTE.canvas, PALETTE.webbing, Math.min(1, (age - 0.3) * 1.5)),
          random,
          0.05,
        );
        parts.add('cloth', gridSurface(places, { flip: side === -1 }), (_p, _n, index) =>
          index >= 21
            ? shade(tint, 0.62)
            : index >= 14 && age > 0.3
              ? shade(tint, 1 - 0.4 * age)
              : tint,
        );
      }
    }
  }
}

/** Half a pipe under each eave. Nobody wants the drops on the skin, and every drop is water. */
function addGutters(site: Site): void {
  const { parts, form, endX } = site;
  const ends = range(form.fromCrate(0.16), 1 - form.fromCrate(0.06), 14);
  const low = (side: Side): Vector3[] =>
    ends.map((t, i) => {
      const { point } = roofPlace(site, t, 1, side, 0);
      // It falls toward the tall end, and it hangs a little between its hooks.
      return point.add(v3(0, -0.07 - 0.05 * (i / ends.length), -side * 0.03));
    });
  for (const side of [1, -1] as Side[]) {
    const line = low(side);
    for (const [radius, tint, up] of [
      [0.078, PALETTE.shell, -1],
      [0.064, PALETTE.ink, 1],
    ] as const)
      parts.add(
        'hard',
        toward(
          gridSurface(
            line.map((p) =>
              range(Math.PI, Math.PI * 2, 5).map((angle) =>
                v3(p.x, p.y + Math.sin(angle) * radius, p.z + Math.cos(angle) * radius),
              ),
            ),
          ),
          v3(0, up, 0),
        ),
        tint,
      );
  }
  const front = low(1).pop()!;
  const back = low(-1).pop()!;
  // The front one ends in a tank, whose water is made sweet with ash and rinses the coat.
  const tank = v3(endX - 0.62, 0, 2.62);
  parts.add(
    'hard',
    rope(
      [
        front.clone().add(v3(0.04, -0.06, 0)),
        v3(front.x - 0.08, front.y - 0.32, front.z),
        v3(tank.x + 0.02, 1.5, tank.z),
        v3(tank.x, 1.0, tank.z),
      ],
      0.032,
      6,
    ),
    PALETTE.shell,
  );
  parts.add(
    'hard',
    rod(v3(tank.x, 0.14, tank.z), v3(tank.x, 1.02, tank.z), 0.27, 16),
    PALETTE.linen,
  );
  for (const y of [0.16, 0.58, 1.0])
    parts.add(
      'fittings',
      rod(v3(tank.x, y - 0.02, tank.z), v3(tank.x, y + 0.02, tank.z), 0.279, 16),
      PALETTE.steel,
    );
  parts.add('hard', softBox([0.5, 0.13, 0.5], [tank.x, 0.065, tank.z], 0), PALETTE.shellDark);
  contactShade(parts, boxLoop(tank, 0.5, 0.5), {
    reachMeters: 0.1,
    strength: 0.6,
    detail: 0.3,
    steps: 2,
  });
  parts.add(
    'hard',
    rope([back, v3(back.x - 0.1, back.y - 0.35, back.z), v3(back.x - 0.14, 0.02, back.z)], 0.03, 5),
    PALETTE.shell,
  );
  // The next cloths lie ready beside it.
  for (const [i, tint] of [PALETTE.linen, PALETTE.canvas, PALETTE.linen].entries())
    parts.add(
      'cloth',
      softBox(
        [0.44, 0.075, 0.34],
        [tank.x + 0.62, 0.18 + i * 0.07, tank.z + 0.36],
        0.03,
        [0, 0.12 * Math.sin(i * 5), 0],
        2,
      ),
      tint,
    );
  parts.add(
    'hard',
    softBox([0.6, 0.15, 0.44], [tank.x + 0.62, 0.075, tank.z + 0.36], 0.02),
    PALETTE.shellInside,
  );
  // From the tank a hose runs up the frame and along the ridge, and drips on both sides.
  const ridge = range(1 - form.fromCrate(0.1), form.fromCrate(0.3), 16).map((t) => {
    const on = form.spinePoint(t);
    return v3(on.x, on.y + 0.08, 0.04);
  });
  const foot = v3(tank.x + 0.12, 0.98, tank.z - 0.1);
  const bend = v3(form.shiftAlong(1, 2.6) - 0.16, 2.6, 2.5);
  const head = ridge[0]!;
  parts.add(
    'hard',
    rope(
      [
        foot,
        foot.clone().add(v3(0.04, 0.35, -0.02)),
        bend,
        head.clone().add(v3(-0.1, -0.35, 0.35)),
        ...ridge,
      ],
      0.022,
      5,
    ),
    PALETTE.ink,
  );
  for (let i = 1; i < ridge.length; i += 3) lash(parts, ridge[i]!, v3(1, 0, 0), 0.034);
}

/** Share of its full girth that a lift bag has at places along it. The straps cut into it. */
const BAG = [
  [0, 0.02],
  [0.012, 0.3],
  [0.06, 0.7],
  [0.12, 0.9],
  [0.18, 0.92],
  [0.25, 1],
  [0.42, 1.03],
  [0.5, 0.95],
  [0.58, 1.03],
  [0.75, 1],
  [0.82, 0.92],
  [0.88, 0.9],
  [0.94, 0.7],
  [0.988, 0.3],
  [1, 0.02],
] as const;

/**
 * A bag of gas that takes the weight of what was added off the house. It lies along the ridge, close
 * above it, so that the wind finds little to pull at. Its gas is won from the acid of the mist, and a
 * cubic meter lifts a little more than a kilogram. Broad straps run over it down to the spine.
 */
function addLiftBag(site: Site, from: number, to: number, radius: number): void {
  const { parts, form, random } = site;
  const sides = 14;
  const clear = radius + 0.2;
  const [a, b] = [from, to].map((x) => v3(x, spineTop(form, x) + clear, 0)) as [Vector3, Vector3];
  // Gas rises, so a bag lies flatter than the ridge near the tall end.
  b.y = Math.max(b.y, a.y - 0.2 * (to - from));
  const along = b.clone().sub(a).normalize();
  const up = v3(-along.y, along.x, 0);
  /** `angle` 0 points up. */
  const place = (u: number, angle: number, wide: number): Vector3 =>
    a
      .clone()
      .lerp(b, u)
      .addScaledVector(up, Math.cos(angle) * wide * radius)
      .addScaledVector(v3(0, 0, 1), Math.sin(angle) * wide * radius);
  const girth = (u: number): number => {
    const next = BAG.findIndex(([at]) => at >= u);
    const [u0, w0] = BAG[Math.max(0, next - 1)]!;
    const [u1, w1] = BAG[next]!;
    return u1 > u0 ? lerp(w0, w1, (u - u0) / (u1 - u0)) : w1;
  };
  const colors = [
    blend(PALETTE.linen, PALETTE.canvas, 0.15 + 0.3 * random()),
    blend(PALETTE.canvas, PALETTE.webbing, 0.65 + 0.3 * random()),
  ] as const;
  // Lengths of cloth from end to end. It swells between their seams.
  const loops = BAG.map(([u, wide]) =>
    Array.from({ length: sides }, (_, i) =>
      place(u, (i / sides) * Math.PI * 2, wide * (i % 2 === 0 ? 0.94 : 1.03)),
    ),
  );
  for (let i = 0; i + 1 < sides + 1; i += 2) {
    const gore = loops.map((loop) => [0, 1, 2].map((k) => loop[(i + k) % sides]!.clone()));
    const middle = ((i + 1) / sides) * Math.PI * 2;
    const out = up
      .clone()
      .multiplyScalar(Math.cos(middle))
      .add(v3(0, 0, Math.sin(middle)));
    parts.add('cloth', toward(gridSurface(gore), out), i % 4 === 2 ? colors[1] : colors[0]);
  }
  for (const u of [0.18, 0.5, 0.82]) {
    const x = lerp(from, to, u);
    const wide = girth(u) * 1.035;
    const spine = v3(x, spineTop(form, x) - 0.03, 0);
    const turns = range(-0.72, 0.72, 10).map((turn) => turn * Math.PI);
    const strap = turns.map((angle) => place(u, angle, wide));
    const out = turns.map((angle) =>
      up
        .clone()
        .multiplyScalar(Math.cos(angle))
        .add(v3(0, 0, Math.sin(angle))),
    );
    parts.add('cloth', webbing(strap, out, 0.1, 0.014), PALETTE.webbing);
    // Below the bag it is seen from both sides, so there it is drawn as a round cord.
    for (const [end, side] of [
      [strap[0]!, -1],
      [strap.at(-1)!, 1],
    ] as const)
      parts.add(
        'cloth',
        rope([end, spine.clone().add(v3(0, 0, side * 0.07))], 0.026, 6),
        PALETTE.webbing,
      );
    // It is buckled to a clamp around the spine.
    parts.add('fittings', softBox([0.16, 0.13, 0.2], spine.toArray(), 0.02), PALETTE.fitting);
  }
}

/** A striped sock at the highest point tells everybody where the wind goes, and how hard. */
function addWindsock({ parts, form, endX }: Site): void {
  const head = v3(form.shiftAlong(1, 5), spineTop(form, endX - 1) - 0.12, -0.1);
  const mouth = head.clone().add(v3(0, 0.78, 0));
  bamboo(parts, head, mouth, 0.022, { knotMeters: 0.4 });
  const rings = range(0, 1, 6).map((u) => {
    const at = mouth.clone().add(v3(0.06 + 0.92 * u, -0.04 - 0.3 * u ** 1.8, -0.1 * u));
    const radius = lerp(0.15, 0.065, u);
    return Array.from({ length: 10 }, (_, i) => {
      const angle = (i / 10) * Math.PI * 2;
      return at
        .clone()
        .add(
          v3(0.25 * radius * Math.sin(angle), radius * Math.sin(angle), radius * Math.cos(angle)),
        );
    });
  });
  for (let i = 0; i + 1 < rings.length; i += 1)
    parts.add(
      'cloth',
      gridSurface([rings[i]!, rings[i + 1]!], { closed: true, flip: true }),
      i % 2 === 0 ? PALETTE.wool : PALETTE.linen,
    );
}

/** Height at which one clips oneself in, below what is seen from the window. */
const LINE_METERS = 1.02;

/** A steel line from strap to strap along the front, and two harnesses that wait on it. */
function addLifeline(site: Site): void {
  const { parts, form, random } = site;
  const rings = [form.fromCrate(0.1), ...form.straps.slice(1, -1), 1].map((t) =>
    v3(form.shiftAlong(t, LINE_METERS), LINE_METERS, 2.75),
  );
  const line = rings.flatMap((ring, i) =>
    i === 0 ? [ring] : slack(rings[i - 1]!, ring, 0.035, 4).slice(1),
  );
  parts.add('fittings', rope(line, 0.013, 5), PALETTE.steel);
  for (const { x, y, z } of rings)
    parts.add('fittings', rod(v3(x - 0.03, y, z), v3(x + 0.03, y, z), 0.036, 8), PALETTE.steel);
  // They hang beside the door, where one puts them on.
  for (const [i, tint] of [PALETTE.wool, PALETTE.accent].entries()) {
    const hook = rings[0]!.clone().add(v3(-0.26 - i * 0.3, -0.035, 0.02));
    parts.add(
      'fittings',
      rod(hook.clone().add(v3(0, 0.03, 0)), hook.clone().add(v3(0, -0.07, 0)), 0.02, 6),
      PALETTE.fitting,
    );
    for (const wide of [0.06, 0.1]) {
      const long = 0.38 + wide + 0.05 * random();
      const loop = range(0, 1, 8).map((u) => {
        const angle = u * Math.PI * 2;
        return hook
          .clone()
          .add(v3(Math.sin(angle) * wide, -0.07 - (long / 2) * (1 - Math.cos(angle)), wide * 0.3));
      });
      parts.add(
        'cloth',
        webbing(
          loop,
          loop.map(() => v3(0, 0, 1)),
          0.045,
          0.008,
        ),
        tint,
      );
    }
  }
}

export function buildAfloat(site: Site): void {
  addCoat(site);
  addGutters(site);
  addWindsock(site);
  addLifeline(site);
  if (site.stage === 1) addLiftBag(site, -0.5, 2.9, 0.44);
  else {
    buildGarden(site);
    addLiftBag(site, -1.5, 1.35, 0.52);
    addLiftBag(site, 1.65, 4.8, 0.54);
  }
  addPatches(site, site.stage === 1 ? 2 : 5);
}

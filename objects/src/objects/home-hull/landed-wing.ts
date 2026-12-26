import type { Vector3 } from 'three';
import { bolt } from '../../kit/hard-space';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, rod, rope, softBox, webbing } from '../../kit/shapes';
import { v3 } from './furnish';
import { DECK, type LandedForm, PORCH } from './landed-form';
import { DARK, landingLeg, PRIMER, prop, WHITE, WHITE_OLD } from './landed-hull';

const RAD = Math.PI / 180;

const WING = { radius: 2.78, wall: 0.09, x: PORCH.right - 2.72, y: DECK + 0.12 };
/** Where a line that rises from a place meets the inner side of the door. */
export const belowWing = ({ x, z }: Vector3): Vector3 =>
  v3(x, WING.y + Math.sqrt((WING.radius - WING.wall - 0.05) ** 2 - (x - WING.x) ** 2), z);

/**
 * A door of the cargo bay, set up on its edge beside the lock. It leans over whoever comes home like
 * a wave, and breaks the wind. Drawn in the space of the porch, where it stands at the right.
 */
export function addWing(ground: PartBin, porch: PartBin, form: LandedForm): void {
  const { weight, build } = form;
  const { radius: r, wall, x, y } = WING;
  const middle = v3(x, y, 0);
  const [z0, z1] = [-1.25, 2.62];
  // Where much weighs, a door that hangs over so far would bend, so they cut its upper edge off.
  const end = (weight === 2 ? 72 : weight === 1 ? 104 : 112) * RAD;
  const at = (angle: number, z: number, radius = r): Vector3 =>
    v3(middle.x + radius * Math.cos(angle), middle.y + radius * Math.sin(angle), z);
  const start = -3 * RAD;
  const steps = 26;
  const face = (radius: number): Vector3[][] =>
    Array.from({ length: steps + 1 }, (_, i) =>
      Array.from({ length: 7 }, (__, k) =>
        at(lerp(start, end, i / steps), lerp(z0, z1, k / 6), radius),
      ),
    );
  porch.add('hard', gridSurface(face(r), { flip: true }), WHITE);
  porch.add('porch', gridSurface(face(r - wall)), PRIMER);
  const arc = (z: number, radius: number, count = 30): Vector3[] =>
    Array.from({ length: count + 1 }, (_, i) => at(lerp(start, end, i / count), z, radius));
  // A round bar along every edge.
  const rim = [
    ...arc(z0, r - wall / 2),
    ...[0.25, 0.5, 0.75].map((u) => at(end, lerp(z0, z1, u), r - wall / 2)),
    ...arc(z1, r - wall / 2).reverse(),
    ...[0.75, 0.5, 0.25].map((u) => at(start, lerp(z0, z1, u), r - wall / 2)),
  ];
  porch.add('hard', rope(rim, 0.075, 9, true), WHITE_OLD);
  // Frames on its inner side, and stringers between them.
  for (const u of [0.18, 0.5, 0.82]) {
    const path = arc(lerp(z0, z1, u), r - wall);
    const inward = path.map((p) => v3(middle.x - p.x, middle.y - p.y, 0).normalize());
    porch.add('porch', webbing(path, inward, 0.075, 0.1), shade(PRIMER, 0.8));
  }
  for (let k = 1; k < 5; k += 1) {
    const angle = lerp(start, end, k / 5);
    porch.add(
      'porch',
      rod(at(angle, z0, r - wall - 0.02), at(angle, z1, r - wall - 0.02), 0.026, 7),
      shade(PRIMER, 0.88),
    );
  }
  // Its outer side was the belly of the ship. The tiles that split the heat are still on it, but for
  // those that came off on the way down or cover somebody's oven now.
  const [columns, courses] = [6, 7];
  const missing = new Set([4, 9, 10, 22, 29, 33, 39]);
  const top = Math.min(end - 0.1, 66 * RAD);
  for (let i = 0; i < columns * courses; i += 1) {
    if (missing.has(i)) continue;
    const [c, k] = [i % columns, Math.floor(i / columns)];
    const [a0, a1] = [k, k + 1].map((n) => lerp(8 * RAD, top, n / courses));
    const [b0, b1] = [c, c + 1].map((n) => lerp(z0 + 0.16, z1 - 0.16, n / columns));
    const plate = [
      [0.012, 0],
      [0.018, 0.026],
      [0.5, 0.032],
      [0.982, 0.026],
      [0.988, 0],
    ].map(([u, out]) =>
      [
        [0.012, 0],
        [0.018, 0.026],
        [0.982, 0.026],
        [0.988, 0],
      ].map(([v, rim]) =>
        at(lerp(a0!, a1!, u!), lerp(b0!, b1!, v!), r + Math.min(out!, rim!) + 0.002),
      ),
    );
    porch.add(
      'hard',
      gridSurface(plate, { flip: true }),
      shade(blend(PALETTE.ink, PALETTE.steel, 0.3), 0.6 + 0.16 * ((i * 0.618) % 1)),
    );
  }
  // The hinges that held it to the ship now hold it to the platform.
  for (const z of [-0.7, 0.7, 2.1]) {
    const foot = at(start, z, r + 0.03);
    porch.add(
      'hard',
      softBox([0.16, 0.34, 0.3], [foot.x, foot.y + 0.02, z], 0.03, [0, 0, 0], 2),
      DARK,
    );
    porch.add(
      'fittings',
      rod(
        v3(foot.x + 0.06, foot.y - 0.1, z - 0.2),
        v3(foot.x + 0.06, foot.y - 0.1, z + 0.2),
        0.03,
        10,
      ),
      PALETTE.steel,
    );
  }
  for (const z of [z0 + 0.3, 0.7, z1 - 0.3])
    porch.add('fittings', bolt(PORCH.right + 0.07, DECK + 0.35, z, 0.03), PALETTE.steel);

  // Struts from outside take the push of the wind, and one inside carries the free edge.
  const up = v3(0, build.lift, 0);
  for (const z of [-0.8, 2.1]) {
    const head = at(48 * RAD, z, r + 0.04).add(up);
    if (weight === 2) prop(ground, v3(head.x + 0.95, 0, z), head, build.leg * 0.6);
    else landingLeg(ground, head, v3(head.x + 0.75, 0, z), build.leg * 0.9);
    ground.add('hard', softBox([0.24, 0.32, 0.3], head.toArray(), 0.03, [0, 0, 42 * RAD], 2), DARK);
  }
  const edge = at(end, 2.35, r - wall / 2);
  const foot = v3(weight === 2 ? edge.x : 1.62, DECK, 2.35);
  if (weight < 2) porch.add('hard', rod(foot, edge, 0.032 + build.leg * 0.12, 10), DARK);
}

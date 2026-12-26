/** What meets the waves: a bundle of bamboo on cast floats, and the two booms that hold it off the raft. */
import { type Color, Vector3 } from 'three';
import { SEA, type SeaPlace, seaworn, tube } from '../../kit/sea';
import { blend, shade } from '../../kit/palette';
import { lerp, type PartBin } from '../../kit/shapes';
import { bamboo, bind, plate, UP, v3, wheel } from '../raft-stand/pieces';
import { BAR, BOOM, FLOAT, LOST, onBoom, ROLLER, sagAt } from './plan';

export interface Field {
  isWorn: boolean;
  place: SeaPlace;
}

const X = v3(1, 0, 0);
const POLE = 0.063;
/** Where the poles lie in the bundle: up and toward the sea from its middle, in radii of a pole. */
const BUNDLE = [
  [-0.95, 1.02],
  [-0.95, -1.02],
  [0.78, 0],
  [0.62, 1.95],
  [0.62, -1.95],
] as const;

const canes = (i: number): Color =>
  shade(blend(SEA.bamboo, SEA.oldBamboo, [0.35, 0.8, 0.15, 0.6, 0.45][i]!), 1.05);

/** Five poles in one bundle: each is weak where it was joined, but never all at the same place. */
function addBundle(parts: PartBin, { isWorn, place }: Field): void {
  const bend = (p: Vector3): Vector3 => p.setY(p.y - sagAt(p.x, isWorn));
  const lost = FLOAT.at[LOST];
  BUNDLE.forEach(([up, out], i) => {
    const at = (x: number): Vector3 => v3(x, BAR.y + up * POLE, BAR.z + out * POLE);
    const shape = { radius: POLE, tone: canes(i), step: 1.7, sides: 6, bend };
    const end = BAR.half - [0.05, 0.22, 0, 0.15, 0.1][i]!;
    // Without the float, the upper poles broke first.
    if (!isWorn || up < 0) return bamboo(parts, at(-end), at(end), shape, place);
    const broke = lost + [0, 0, -0.35, 0.3, 0.05][i]!;
    const splint = (side: number, high: number): void => {
      const free = broke + side * 0.12;
      const from = broke + side * 1.15;
      const lifts = (p: Vector3): Vector3 => {
        const share = Math.max(0, 1 - Math.abs(p.x - free) / 1.05);
        return bend(p).add(v3(0, high * share, out * 0.1 * share));
      };
      bamboo(parts, at(from), at(free), { ...shape, step: 0.5, bend: lifts }, place);
      bamboo(parts, at(side * end), at(from), shape, place);
    };
    splint(-1, [0, 0, 0.42, 0.2, 0.3][i]!);
    splint(1, [0, 0, 0.16, 0.36, 0.1][i]!);
  });
  for (const x of [-4.5, -1.5, 1.5, 4.5].flatMap((x) => [x - 0.62, x + 0.62]))
    bind(
      parts,
      { center: bend(v3(x, BAR.y, BAR.z)), axis: X, radius: BAR.radius - 0.012, turns: 2 },
      { radius: 0.017, color: SEA.oldRope },
    );
}

/** Two hollow halves, cast in the same mold, close around the bundle. Rope in a groove holds them. */
function addFloat(parts: PartBin, x: number, { isWorn, place }: Field): void {
  const { radius: r, half } = FLOAT;
  const at = v3(x, BAR.y - 0.02 - sagAt(x, isWorn), BAR.z);
  const metal = seaworn(shade(SEA.magnesium, 1.05), place, { chalks: true });
  const side = [
    [0.15, half],
    [0.25, half - 0.015],
    [r - 0.045, half - 0.1],
    [r, half - 0.2],
    [r + 0.004, half - 0.23],
    [r - 0.022, half - 0.235],
    [r - 0.022, half - 0.275],
    [r + 0.004, half - 0.28],
  ] as const;
  const outline = [...side.map(([a, b]) => [a, -b] as const), ...side.toReversed()];
  parts.add('cast', wheel(outline, at, X, 14), metal);
  // The rims of both halves lie one on the other.
  const rim = side.slice(1, 5).map(([a, b]) => [a + 0.05, b] as const);
  const around = [1, -1].flatMap((ahead) => {
    const edge = [...rim, ...rim.toReversed().map(([a, b]) => [a, -b] as const)];
    return edge.map(([a, b]) => at.clone().add(v3(ahead * b, 0, ahead * a)));
  });
  parts.add('cast', plate(around, UP, 0.044, 0.01), metal);
  for (const way of [-1, 1])
    bind(
      parts,
      { center: at.clone().setX(x + way * (half - 0.255)), axis: X, radius: r - 0.02, turns: 1 },
      { radius: 0.02, color: SEA.rope },
    );
}

/** Two lengths of bamboo, joined over 2 m.  */
function addBoom(parts: PartBin, side: number, { isWorn, place }: Field): void {
  const at = (z: number, up = 0, beside = 0): Vector3 =>
    onBoom(side, z, isWorn).add(v3(beside, up, 0));
  const r = BOOM.radius;
  const splice = [-1.4, 0.9] as const;
  const poles = [
    { from: BOOM.outer, to: splice[0], beside: 0, tone: blend(SEA.bamboo, SEA.oldBamboo, 0.3) },
    {
      from: BOOM.raft + 0.34,
      to: splice[1],
      beside: side * r * 1.9,
      tone: blend(SEA.bamboo, SEA.oldBamboo, 0.8),
    },
  ];
  for (const { from, to, beside, tone } of poles)
    bamboo(
      parts,
      at(from, 0, beside),
      at(to, 0, beside),
      { radius: r, tone: shade(tone, 1.05), step: 0.95, bend: (p) => at(p.z, 0, beside) },
      place,
    );
  const along = v3(0, 0, 1);
  for (const z of [splice[0] + 0.25, (splice[0] + splice[1]) / 2, splice[1] - 0.25])
    bind(
      parts,
      { center: at(z, 0, side * r * 0.95), axis: along, radius: r * 1.72, turns: 3 },
      { radius: 0.017, color: SEA.rope },
    );
  for (const across of [-1, 1])
    bind(
      parts,
      {
        center: v3(side * BOOM.x, BAR.y + 0.05 - sagAt(BOOM.x * side, isWorn), BAR.z),
        axis: v3(1, 0, across),
        radius: BAR.radius + 0.062,
        turns: 2,
      },
      { radius: 0.02 },
    );
  addRoller(parts, v3(side * (BOOM.x + r * 1.9), at(BOOM.raft).y, ROLLER.z), place);
}

/** Old rope wound around a pole of bamboo, in a fork at the end of the boom. */
function addRoller(parts: PartBin, center: Vector3, place: SeaPlace): void {
  const { radius, half } = ROLLER;
  // Thick in the middle, so that it rolls and does not scrape when the raft lies askew.
  const turns = 5;
  const outline = Array.from({ length: turns * 2 + 1 }, (_, i) => {
    const along = i / turns - 1;
    const full = radius * (1 - 0.16 * along * along);
    return [i % 2 === 0 ? full - 0.02 : full, along * half * 0.82] as const;
  });
  const ends = (sign: number) => [[0.05, sign * half * 0.82] as const];
  parts.add(
    'rope',
    wheel([...ends(-1), ...outline, ...ends(1)], center, X, 12),
    shade(SEA.oldRope, 0.72),
  );
  const metal = seaworn(SEA.magnesium, place);
  const axle = [-half, half].map((x) => center.clone().add(v3(x, 0, 0)));
  parts.add('wood', tube([axle[0]!, axle[1]!], 0.045, 7), SEA.bamboo);
  // The fork leaves the boom well before the roller.
  for (const side of [-1, 1]) {
    const tine = [
      center.clone().add(v3(side * 0.05, 0, 0.62)),
      center.clone().add(v3(side * (half - 0.05), 0, 0.27)),
      center.clone().add(v3(side * (half - 0.03), 0, -0.05)),
    ];
    parts.add('cast', tube(tine, 0.035, 7), metal);
  }
  bind(
    parts,
    { center: center.clone().add(v3(0, 0, 0.58)), axis: v3(0, 0, 1), radius: 0.098, turns: 3 },
    { radius: 0.017 },
  );
}

/** The sling of the lost float still hangs on the bar. */
function addLostSling(parts: PartBin, { isWorn }: Field): void {
  const x = FLOAT.at[LOST] - 0.45;
  const y = BAR.y - sagAt(x, isWorn);
  const line = [0, 0.3, 0.7, 1].map((t) =>
    v3(x + 0.1 * t, lerp(y + 0.16, y - 0.35, t), BAR.z + 0.2 + 0.12 * Math.sin(t * 3)),
  );
  parts.add('rope', tube(line, 0.018, 5), SEA.oldRope);
}

export function addBar(parts: PartBin, field: Field): void {
  addBundle(parts, field);
  FLOAT.at.forEach((x, i) => {
    if (field.isWorn && i === LOST) addLostSling(parts, field);
    else addFloat(parts, x, field);
  });
}

export function addBooms(parts: PartBin, field: Field): void {
  for (const side of [-1, 1]) addBoom(parts, side, field);
}

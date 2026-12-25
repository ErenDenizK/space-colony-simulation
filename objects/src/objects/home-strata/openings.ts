import { Vector2 } from 'three';

/**
 * A hole in a wall, in the wall's own plane: `s` runs along the foot of the wall and `y` up. Its
 * outline is a superellipse, so one shape gives a circle, a tall oval, a low lens, or a rounded
 * rectangle. With `base` it is an arch: straight sides that stand on that height.
 */
export interface Hole {
  s: number;
  y: number;
  /** Half of its width and of its height. */
  a: number;
  b: number;
  /** 2 is an ellipse; 6 is close to a rectangle. */
  power: number;
  base?: number;
}

const signedPower = (value: number, power: number): number =>
  Math.sign(value) * Math.abs(value) ** power;

/** From where to where a hole is open at a distance from its middle, or nothing beside it. */
export function spanAt(hole: Hole, distance: number, grow = 0): [number, number] | undefined {
  const a = hole.a + grow;
  const share = Math.abs(distance) / a;
  if (share > 1 + 1e-6) return undefined;
  const half =
    (hole.b + grow) * Math.max(0, 1 - Math.min(1, share) ** hole.power) ** (1 / hole.power);
  return [hole.base === undefined ? hole.y - half : hole.base, hole.y + half];
}

/**
 * The outline as points from the middle, evenly spaced, with the same count for every `grow`, so
 * that a ring around the hole has straight joints. A closed outline starts at the bottom and runs
 * clockwise for whoever looks at the wall; an arch runs from its left foot to its right one.
 */
export function outlineOf(hole: Hole, steps: number, grow = 0): Vector2[] {
  const { b, power, base } = hole;
  const point = (turn: number, extra: number): Vector2 =>
    new Vector2(
      -signedPower(Math.sin(turn), 2 / power) * (hole.a + extra),
      -signedPower(Math.cos(turn), 2 / power) * (b + extra),
    );
  const isArch = base !== undefined;
  // Many small steps first, then even ones.
  const fine = 720;
  const [from, to] = isArch ? [Math.PI / 2, (Math.PI * 3) / 2] : [0, Math.PI * 2];
  const turns = Array.from({ length: fine + 1 }, (_, i) => from + ((to - from) * i) / fine);
  const lengths = [0];
  turns.forEach((turn, i) => {
    if (i > 0) lengths.push(lengths[i - 1]! + point(turn, 0).distanceTo(point(turns[i - 1]!, 0)));
  });
  const curve = lengths[fine]!;
  const at = (meters: number): number => {
    let i = 1;
    while (i < fine && lengths[i]! < meters) i += 1;
    const share = (meters - lengths[i - 1]!) / Math.max(1e-9, lengths[i]! - lengths[i - 1]!);
    return turns[i - 1]! + (turns[i]! - turns[i - 1]!) * Math.min(1, Math.max(0, share));
  };
  if (!isArch) return Array.from({ length: steps }, (_, i) => point(at((curve * i) / steps), grow));
  const jamb = hole.y - base;
  const whole = curve + 2 * jamb;
  const sides = Math.max(1, Math.round((steps * jamb) / whole));
  const over = steps - 2 * sides;
  return [
    ...Array.from(
      { length: sides },
      (_, i) => new Vector2(-hole.a - grow, -jamb + (jamb * i) / sides),
    ),
    ...Array.from({ length: over + 1 }, (_, i) => point(at((curve * i) / over), grow)),
    ...Array.from(
      { length: sides },
      (_, i) => new Vector2(hole.a + grow, (-jamb * (i + 1)) / sides),
    ),
  ];
}

import { type BufferGeometry, Color, Vector3 } from 'three';
import { clamp01, gridSurface, lerp, type PartBin, smoothstep } from '../../kit/shapes';
import type { Form } from './form';
import { wobble } from './wall';

const WHITE = new Color(1, 1, 1);

/** A low heap of blown soil with a soft edge. */
export function drift(
  at: Vector3,
  length: number,
  width: number,
  height: number,
  turn = 0,
): BufferGeometry {
  const rows = Array.from({ length: 11 }, (_, r) =>
    Array.from({ length: 34 }, (_c, c) => {
      const angle = (c / 34) * Math.PI * 2;
      const share = r / 10;
      const edge = 1 + 0.12 * wobble(Math.cos(angle) * 2 + at.x * 3, Math.sin(angle) * 2 + 7);
      const along = Math.cos(angle) * share * length * edge;
      const across = Math.sin(angle) * share * width * edge;
      const rise = ((1 + Math.cos(Math.PI * share)) / 2) ** 1.15;
      return new Vector3(
        at.x + along * Math.cos(turn) - across * Math.sin(turn),
        at.y + height * rise - 0.02 * share,
        at.z + along * Math.sin(turn) + across * Math.cos(turn),
      );
    }),
  );
  return gridSurface(rows, { closed: true });
}

/** Over the rooms the dune stays level, so that meters of it lie on every ceiling. Then it runs out. */
function runOf(form: Form, s: number): { level: number; run: number } {
  const high = form.wall.shape.crest(s);
  const level = 3.1 * smoothstep(1.4, 3.4, high) * (1 - smoothstep(2.4, 6, Math.abs(s + 0.6)));
  // To the right the wind lays the sand down long and flat.
  const long = 1.7 * smoothstep(1.2, 3.4, s) * smoothstep(0.3, 1.6, high);
  return { level: level + long * 0.6, run: 1 + high * 1.85 + long * 0.6 };
}

/** Height of the dune behind the curve, as a share of the crest, at a distance behind it. */
function fall(form: Form, s: number, back: number): number {
  const high = form.wall.shape.crest(s);
  const { level, run } = runOf(form, s);
  const t = clamp01((back - level) / run);
  // It leaves the crest round and meets the plain almost level.
  const slope = (1 - t) ** 2.4 * (1 + 2.2 * t);
  return high * slope * (1 - 0.055 * clamp01(back / 2.5));
}

/** The dune that closes over the house of the born, up to the lip of its wall. */
export function addDune(parts: PartBin, form: Form): (s: number, back: number) => Vector3 {
  const { wall } = form;
  const { from, to, crest } = wall.shape;
  const columns = 110;
  const edgeOf = (s: number): number => {
    const [low, high] = wall.shoulderOf(s);
    return (
      lerp(low, high, 0.7 + 0.16 * wobble(s * 1.3, 3)) + Math.max(0, wall.topOf(s) - high) * 0.08
    );
  };
  const surface = (s: number, back: number): Vector3 => {
    const { at, out } = wall.station(s);
    const start = wall.point(s, wall.topOf(s)).sub(at).dot(out);
    // Its end runs out below the ground, so that no edge of it shows.
    const alive = smoothstep(0, 1.8, to - s) * smoothstep(0, 0.5, s - from);
    const { level, run } = runOf(form, s);
    // Toward its foot the dune lies down flat and ends in the ground without a lip.
    const settled = 1 - smoothstep(level + run * 0.55, level + run * 0.97, back);
    const swell =
      0.07 * wobble(s * 0.9, back * 0.55) * smoothstep(0, 1.5, back) * clamp01(crest(s) / 2);
    return at
      .addScaledVector(out, start - back)
      .setY(
        lerp(
          -0.4,
          fall(form, s, back) + swell * settled + 0.05 * settled - 0.03,
          lerp(1, alive, smoothstep(0, 0.35, back)),
        ),
      );
  };
  const rows: Vector3[][] = [];
  const along = Array.from({ length: columns + 1 }, (_, i) =>
    lerp(from + 0.02, to - 0.02, i / columns),
  );
  rows.push(along.map((s) => wall.point(s, edgeOf(s), -0.03)));
  for (const [t, lift] of [
    [0.1, 0.03],
    [0.35, 0.05],
    [0.75, 0.045],
  ] as const)
    rows.push(along.map((s) => wall.point(s, lerp(edgeOf(s), wall.topOf(s), t), lift)));
  const steps = 26;
  for (let i = 0; i <= steps; i += 1)
    rows.push(
      along.map((s) => {
        const { level, run } = runOf(form, s);
        const p = surface(s, 0.02 + (level + run) * (i / steps));
        if (i === steps) p.y = -0.12;
        return p;
      }),
    );
  parts.add('ground', gridSurface(rows), WHITE);
  return surface;
}

/** Soil blown against the foot of a wall: a small hollow slope. */
export function addFoot(
  parts: PartBin,
  form: Form,
  from: number,
  to: number,
  size: (s: number) => number,
): void {
  const { wall } = form;
  const columns = Math.max(8, Math.round((to - from) / 0.16));
  const rows = Array.from({ length: 7 }, (_, r) =>
    Array.from({ length: columns + 1 }, (_c, c) => {
      const s = lerp(from, to, c / columns);
      const high = size(s) * Math.sqrt(smoothstep(0, 0.45, Math.min(s - from, to - s)));
      const share = r / 6;
      return wall
        .atHeight(s, high)
        .addScaledVector(wall.station(s).out, -0.02 + high * 3 * share)
        .setY(high * (1 - share) ** 2.1 - 0.05 * share ** 3);
    }),
  );
  parts.add('ground', gridSurface(rows, { flip: true }), WHITE);
}

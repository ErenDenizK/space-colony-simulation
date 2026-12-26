import { type BufferGeometry, Color, Vector2, Vector3 } from 'three';
import { clamp01, gridSurface, lerp, type PartBin, smoothstep } from '../../kit/shapes';
import { caveOf } from './cave';
import type { BornForm } from './form';
import { DEPTH, type Wall, wobble } from './wall';

const WHITE = new Color(1, 1, 1);

/** A low heap of blown soil with a soft edge. Its foot goes on below the ground. */
export function drift(
  at: Vector3,
  length: number,
  width: number,
  height: number,
  turn = 0,
): BufferGeometry {
  const rows = Array.from({ length: 12 }, (_, r) =>
    Array.from({ length: 34 }, (_c, c) => {
      const angle = (c / 34) * Math.PI * 2;
      const share = r === 11 ? 1.25 : r / 10;
      const edge = 1 + 0.12 * wobble(Math.cos(angle) * 2 + at.x * 3, Math.sin(angle) * 2 + 7);
      const along = Math.cos(angle) * share * length * edge;
      const across = Math.sin(angle) * share * width * edge;
      const rise = r === 11 ? 0 : ((1 + Math.cos(Math.PI * share)) / 2) ** 1.15;
      return new Vector3(
        at.x + along * Math.cos(turn) - across * Math.sin(turn),
        at.y + (r === 11 ? DEPTH : height * rise - 0.02 * share),
        at.z + along * Math.sin(turn) + across * Math.cos(turn),
      );
    }),
  );
  return gridSurface(rows, { closed: true });
}

/** Two heights with a soft valley instead of a fold where they meet. */
export function softMore(a: number, b: number, k: number): number {
  const h = clamp01(0.5 + (0.5 * (a - b)) / k);
  return lerp(b, a, h) + k * h * (1 - h);
}

/** A line of the dune from the top of the front to the top of the wall behind, or to the plain. */
interface Column {
  start: Vector3;
  end: Vector3;
  long: number;
}

/** The land that closes over a house of the born. */
export interface Dune {
  geometry: BufferGeometry;
  /** Height of the land at any place on it. */
  heightAt: (x: number, z: number) => number;
}

/** Height that the earth over the rooms needs, in meters. It rests at an angle that sand can hold. */
function coverOf(form: BornForm): (x: number, z: number) => number {
  const cave = caveOf(form);
  const { glass, ceiling, floor, wall, door, leaf, porchDepth, small } = form;
  const { bed } = cave;
  /** A round hill over a level place: `far` is the way from there, `flat` the radius of its top. */
  const hill = (high: number, far: number, flat: number): number =>
    high - 0.8 * (Math.hypot(Math.max(0, far - flat), 0.5) - 0.5);
  const box = (x0: number, x1: number, z0: number, z1: number) => (x: number, z: number) =>
    Math.hypot(Math.max(x0 - x, x - x1, 0), Math.max(z0 - z, z - z1, 0));
  const [vault, alcove] = [
    box(
      glass.x + cave.left + 0.5,
      glass.x + cave.right - 0.3,
      glass.z + cave.back + 0.4,
      glass.z - 1.4,
    ),
    box(
      glass.x + bed.s - bed.a,
      glass.x + bed.s + bed.a,
      glass.z + cave.back - 0.8,
      glass.z + cave.back,
    ),
  ];
  // The lock and the hollows behind the small windows lie across the line of the wall.
  const across = [
    { s: door.s, high: leaf.y + leaf.b + 0.75, deep: porchDepth + 1.2, flat: 1.1 },
    ...small.map(({ s, y, a, b }) => ({ s, high: y + b + 0.45, deep: 1, flat: a + 0.1 })),
  ].map(({ s, ...rest }) => ({ ...rest, ...wall.station(s) }));
  return (x, z) => {
    const over = Math.max(
      hill(ceiling + 0.62, vault(x, z), 0),
      hill(floor + bed.y + bed.b + 0.55, alcove(x, z), 0.25),
    );
    return across.reduce((most, { at, out, high, deep, flat }) => {
      const [dx, dz] = [x - at.x, z - at.z];
      const along = -Math.min(0, Math.max(-deep, dx * out.x + dz * out.z));
      return softMore(
        most,
        hill(high, Math.hypot(dx + out.x * along, dz + out.z * along), flat),
        0.4,
      );
    }, over);
  };
}

/** The dune from the lip of the front, over the rooms, to the wall that holds it back behind them. */
export function createDune(form: BornForm): Dune {
  const { wall, back, ends, backEnds, about } = form;
  const { crest } = wall.shape;
  const cover = coverOf(form);
  const [from, to] = [ends.left + 0.05, ends.right - 0.05];
  const topOf = (line: Wall, s: number, share: number, lift: number): Vector3 =>
    line.point(s, lerp(line.shoulderOf(s)[1], line.topOf(s), share)).add(new Vector3(0, lift, 0));
  const columnAt = (s: number): Column => {
    const start = topOf(wall, s, wall.shape.brim!(s) > 0.05 ? 0.3 : 0.5, 0);
    const { out } = wall.station(s);
    const u = (s - from) / (to - from);
    // The far wall runs the other way, because it looks away from the front.
    const held = clamp01((u - 0.1) / 0.8);
    const end = topOf(back, lerp(backEnds.right, backEnds.left, held), 0.55, 0.02);
    const free = smoothstep(0, 0.14, u) * (1 - smoothstep(0.86, 1, u));
    const run = 1.4 + crest(s) * 1.9;
    const toe = start.clone().addScaledVector(out, -run).setY(DEPTH);
    end.lerp(toe, 1 - free);
    return { start, end, long: Math.hypot(end.x - start.x, end.z - start.z) };
  };
  const flat = { light: 1.5, usual: 1.7, heavy: 1.9 }[about.weight];
  const place = (s: number, { start, end, long }: Column, back_: number): Vector3 => {
    const share = clamp01(back_ / long);
    const p = start.clone().lerp(end, share);
    const high = start.y;
    const low = end.y;
    const t = clamp01((back_ - Math.min(flat, long * 0.3)) / (long - Math.min(flat, long * 0.3)));
    let y = low + (high + 0.05 - low) * (1 - t) ** 1.3 * (1 + 1.3 * t);
    const inside = smoothstep(0, 0.6, back_) * (1 - smoothstep(0.95, 1, share));
    y = lerp(y, softMore(y, cover(p.x, p.z), 0.5), inside);
    y += 0.05 * wobble(p.x * 0.9, p.z * 0.8) * inside * clamp01(high / 2);
    // Beside the blunt ends the land has already sunk below the plain.
    const alive = smoothstep(0.35, 1.3, Math.min(s - ends.left, ends.right - s));
    return p.setY(lerp(DEPTH, y, lerp(1, alive, smoothstep(0, 0.3, back_))));
  };

  const count = 116;
  const steps = 30;
  const along = Array.from({ length: count + 1 }, (_, i) => lerp(from, to, i / count));
  const columns = along.map(columnAt);
  const rows: Vector3[][] = [];
  // It begins in a thin round edge on the flat top of the wall.
  rows.push(columns.map(({ start }) => start.clone().setY(start.y - 0.05)));
  for (let r = 0; r <= steps; r += 1)
    rows.push(
      columns.map((column, i) => {
        const p = place(along[i]!, column, (column.long * r) / steps);
        if (r === 0) p.y -= 0.012;
        return p;
      }),
    );
  rows.push(
    rows.at(-1)!.map((p, i) =>
      p
        .clone()
        .lerp(columns[i]!.start, 0.01)
        .setY(p.y - 0.12),
    ),
  );
  return {
    geometry: gridSurface(rows),
    heightAt: (x, z) => {
      const q = new Vector2(x, z);
      let best = Infinity;
      let y = 0;
      const seek = (s: number): void => {
        const column = columnAt(s);
        const { start, end, long } = column;
        const way = new Vector2(end.x - start.x, end.z - start.z).divideScalar(long);
        const reach = q.clone().sub(new Vector2(start.x, start.z)).dot(way);
        const near = Math.min(long, Math.max(0, reach));
        const off = Math.hypot(start.x + way.x * near - x, start.z + way.y * near - z);
        if (off >= best) return;
        best = off;
        y = place(s, column, near).y;
      };
      for (const [i, { start, end }] of columns.entries())
        if (Math.abs(x - start.x) < 7 || Math.abs(x - end.x) < 7) if (i % 2 === 0) seek(along[i]!);
      return y;
    },
  };
}

/** Soil blown against the foot of a wall: a small hollow slope. */
export function addFoot(
  parts: PartBin,
  wall: Wall,
  from: number,
  to: number,
  size: (s: number) => number,
): void {
  const columns = Math.max(8, Math.round((to - from) / 0.16));
  const rows = Array.from({ length: 8 }, (_, r) =>
    Array.from({ length: columns + 1 }, (_c, c) => {
      const s = lerp(from, to, c / columns);
      const high = size(s) * Math.sqrt(smoothstep(0, 0.45, Math.min(s - from, to - s)));
      const share = Math.min(1, r / 6);
      return wall
        .atHeight(s, high)
        .addScaledVector(wall.station(s).out, -0.02 + high * 3 * share + (r === 7 ? 0.4 : 0))
        .setY(r === 7 ? DEPTH : high * (1 - share) ** 2.1 - 0.05 * share ** 3);
    }),
  );
  parts.add('ground', gridSurface(rows, { flip: true }), WHITE);
}

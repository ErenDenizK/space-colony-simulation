import { BoxGeometry, type Color, ConeGeometry, CylinderGeometry, Matrix4, Vector3 } from 'three';
import { beam, cane, type Site, type Stay, tilted } from './making-site';
import { blend, PALETTE, shade } from './palette';

export interface HeapOptions {
  paint: Color;
  radius: number;
  high: number;
  comes: number;
  done: number;
  /** While it is used up, from the first basket to the last. */
  used: readonly [from: number, to: number];
}

const SHELLS = 5;

/**
 * Loose ground beside the work, which gets less with every basket. A corner can leave only once, so
 * the heap is made of shells that lie in each other, and one after another sinks away.
 */
export function addHeap(site: Site, at: Vector3, options: HeapOptions): void {
  const { paint, radius, high, comes, done, used } = options;
  const sinks = (used[1] - used[0]) / SHELLS;
  // As fast as it came, it goes.
  const long = Math.min(done - comes, sinks * 1.4);
  for (let i = 0; i < SHELLS; i += 1) {
    const share = 1 - i / SHELLS;
    const stay: Stay = { comes: done - long, done, goes: used[0] + sinks * i };
    const wide = radius * (0.45 + 0.55 * share);
    const shell = new ConeGeometry(wide, 1, 11, 3, true);
    const position = shell.getAttribute('position');
    for (let k = 0; k < position.count; k += 1) {
      const [x, y, z] = [position.getX(k), position.getY(k), position.getZ(k)];
      const uneven = 1 + 0.1 * Math.sin(Math.atan2(z, x) * 3 + y * 4);
      // Loose ground has a round top.
      const rise = 1 - Math.exp(-(y + 0.5) * 2);
      position.setXYZ(k, x * uneven, high * 1.1 * share * rise - 0.04 - 0.002 * i, z * uneven);
    }
    shell.translate(at.x, at.y, at.z).computeVertexNormals();
    site.add('heap', shell, shade(paint, 1 - 0.03 * (i % 2)), stay, (p) => p.setY(at.y - 0.1));
  }
}

/** A ladder of two poles. It is tilted up against the wall, and laid down when nobody climbs. */
export function addLadder(
  site: Site,
  foot: Vector3,
  head: Vector3,
  stay: Stay,
  paint: Color = PALETTE.shell,
): void {
  const up = head.clone().sub(foot);
  const flat = up.clone().setY(0).normalize();
  const side = new Vector3(flat.z, 0, -flat.x);
  const down = flat.clone().negate();
  const add = (from: Vector3, to: Vector3, radius: number): void =>
    void site.add('ladder', cane(from, to, radius, 4), paint, stay, tilted(foot, down));
  for (const x of [-0.21, 0.21])
    add(
      foot.clone().addScaledVector(side, x),
      head.clone().addScaledVector(side, x).addScaledVector(up.clone().normalize(), 0.35),
      0.03,
    );
  const rungs = Math.max(3, Math.round(up.length() / 0.42));
  for (let i = 0; i < rungs; i += 1) {
    const middle = foot.clone().addScaledVector(up, (i + 0.7) / rungs);
    add(
      middle.clone().addScaledVector(side, -0.24),
      middle.clone().addScaledVector(side, 0.24),
      0.018,
    );
  }
}

/** A barrow with its load and a shovel, put down for a moment. `heading` is where it was pushed. */
export function addBarrow(
  site: Site,
  at: Vector3,
  heading: number,
  stay: Stay,
  { load, paint = PALETTE.shell }: { load: Color; paint?: Color },
): void {
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const on = (x: number, y: number, z: number): Vector3 =>
    new Vector3(at.x + x * cos + z * sin, at.y + y, at.z - x * sin + z * cos);
  const place = (geometry: BoxGeometry | CylinderGeometry): typeof geometry =>
    geometry.applyMatrix4(new Matrix4().makeRotationY(heading).setPosition(at)) as typeof geometry;
  // It is tipped up on its wheel, from a line on the ground.
  const ahead = new Vector3(sin, 0, cos);
  const start = tilted(at, ahead);
  const add = (geometry: Parameters<Site['add']>[1], color: Color): void =>
    void site.add('barrow', geometry, color, stay, start);
  const tub = new CylinderGeometry(0.52, 0.34, 0.34, 4, 1, true);
  add(
    place(
      tub
        .rotateY(Math.PI / 4)
        .scale(0.8, 1, 1.15)
        .translate(0, 0.52, 0),
    ),
    paint,
  );
  const heaped = new ConeGeometry(0.5, 0.22, 4, 1, true);
  add(
    place(
      heaped
        .rotateY(Math.PI / 4)
        .scale(0.78, 1, 1.12)
        .translate(0, 0.76, 0),
    ),
    load,
  );
  add(
    place(new CylinderGeometry(0.21, 0.21, 0.09, 9).rotateZ(Math.PI / 2).translate(0, 0.21, 0.62)),
    PALETTE.shellDark,
  );
  for (const x of [-0.25, 0.25]) {
    add(cane(on(x * 0.4, 0.21, 0.62), on(x * 1.15, 0.6, -1.05), 0.026, 4), PALETTE.steel);
    add(cane(on(x, 0.4, -0.35), on(x * 1.1, 0, -0.45), 0.024, 4), PALETTE.steel);
  }
  // Somebody left the shovel standing in the ground.
  const [blade, grip] = [on(-0.95, 0.02, 0.1), on(-1.02, 1.3, 0.02)];
  add(cane(blade, grip, 0.022, 4), blend(PALETTE.wood, PALETTE.canvasSoil, 0.3));
  add(beam(on(-0.95, -0.12, 0.1), on(-0.965, 0.3, 0.088), 0.03, 0.24), PALETTE.steel);
}

/**
 * Plain stand-ins with the right size. Batch 1b designs the real objects.
 *
 * They only have to say what a structure is, how large it is, and where its
 * light comes from.
 */

import { RandomStream } from '../../core/random.ts';
import type { Rgb } from '../look.ts';
import { FINISH, type ObjectModel, type WindowSlot } from './model.ts';
import { Shape, roundedRectangle, type Paint, type Point } from './shape.ts';

const SHELL: Rgb = [0.6, 0.58, 0.53];
const TRIM: Rgb = [0.13, 0.135, 0.145];
const METAL: Rgb = [0.34, 0.35, 0.36];
const PANEL: Rgb = [0.02, 0.03, 0.052];
const ACCENT: Rgb = [0.42, 0.1, 0.045];
const WALL: Rgb = [0.74, 0.6, 0.41];

const shell = (color: Rgb = SHELL): Paint => ({ color, gloss: 0.2, soiled: 1.1 });
const soil: Paint = { color: SHELL, finish: FINISH.soil, gloss: 0 };

/**
 * Soil banked along the two sides of a hall, which also shields it from radiation.
 *
 * Each side is one heap: high against the wall, round at both ends, and running
 * out flat, so that no edge shows where it meets the ground.
 */
function addBanks(shape: Shape, width: number, height: number, length: number): void {
  shape.use(soil);
  const parts = 22;
  const steps = 11;
  const wall = width / 2 - 0.55;
  for (const side of [1, -1]) {
    const at = (t: number, u: number): Point => {
      const along = 2 * t - 1;
      const round = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(along), 3.2)), 0.7);
      // Nobody shovels a straight line.
      const uneven = 1 + 0.05 * Math.sin(along * 3.1 + side * 1.3);
      const reach = height * (0.12 + 1.95 * round * uneven);
      const crest = height * 0.64 * Math.pow(round, 0.8) * uneven;
      const x = wall + u * reach;
      const heap = 0.5 + 0.5 * Math.cos(Math.PI * u);
      const y = crest * (0.7 * heap + 0.3 * Math.pow(1 - u, 1.7)) - 0.09 * u * u;
      // The ends lean inward, around the corner of the hall.
      return [side * x, y, along * (length / 2 + 0.7 - 0.5 * u * Math.abs(along))];
    };
    const rows: number[][] = [];
    for (let k = 0; k <= parts; k += 1) {
      const t = k / parts;
      const row: number[] = [];
      for (let i = 0; i <= steps; i += 1) {
        const u = i / steps;
        const d = 0.012;
        const [a, b] = [at(Math.max(0, t - d), u), at(Math.min(1, t + d), u)];
        const [c, e] = [at(t, Math.max(0, u - d)), at(t, Math.min(1, u + d))];
        const [px, py, pz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const [qx, qy, qz] = [e[0] - c[0], e[1] - c[1], e[2] - c[2]];
        const n: Point = [
          side * (py * qz - pz * qy),
          side * (pz * qx - px * qz),
          side * (px * qy - py * qx),
        ];
        const l = Math.hypot(...n) || 1;
        row.push(shape.vertex(at(t, u), [n[0] / l, n[1] / l, n[2] / l]));
      }
      // The edge goes on below the ground, so that it stays closed over a hollow.
      const [x, , z] = at(t, 1);
      row.push(shape.vertex([x + side * 1.6, -0.9, z], [0, 1, 0]));
      rows.push(row);
    }
    for (let k = 0; k < parts; k += 1)
      for (let i = 0; i <= steps; i += 1) {
        const a = rows[k]![i]!;
        const b = rows[k]![i + 1]!;
        const c = rows[k + 1]![i]!;
        const d = rows[k + 1]![i + 1]!;
        if (side > 0) shape.triangle(a, c, d).triangle(a, d, b);
        else shape.triangle(a, d, c).triangle(a, b, d);
      }
  }
}

/** Walls go on below the floor, so that nothing hovers over a slope. */
function addFooting(shape: Shape, width: number, length: number): void {
  shape.use(shell([0.4, 0.39, 0.37]));
  shape.box([0, -2.4, 0], [width - 0.25, 2.42, length - 0.9], 0.02);
}

function archOutline(width: number, height: number, steps = 26): [number, number][] {
  const points: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const a = (i / steps) * Math.PI;
    points.push([(Math.cos(a) * width) / 2, Math.sin(a) * height]);
  }
  return points;
}

/** A round lamp or porthole with a dark rim. */
function addPorthole(
  shape: Shape,
  center: Point,
  outward: Point,
  radius: number,
  slot: number,
): void {
  const [cx, cy, cz] = center;
  const back: Point = [cx - outward[0] * 0.3, cy - outward[1] * 0.3, cz - outward[2] * 0.3];
  const front: Point = [cx + outward[0] * 0.07, cy + outward[1] * 0.07, cz + outward[2] * 0.07];
  shape.use({ color: TRIM, gloss: 0.35 }).bar(back, front, radius * 1.24, 18);
  const lens: Point = [cx + outward[0] * 0.085, cy + outward[1] * 0.085, cz + outward[2] * 0.085];
  shape
    .use({ color: [1, 0.86, 0.66], finish: FINISH.lamp, slot, gloss: 0.8 })
    .bar(front, lens, radius, 18);
}

/** Mixes a small number into choices, so that variants differ but stay the same every time. */
function chooser(variant: number): (count: number) => number {
  let state = (variant * 2654435761 + 97) >>> 0;
  return (count) => {
    state = Math.imul(state ^ (state >>> 13), 1597334677) >>> 0;
    return state % count;
  };
}

export const HOUSE_VARIANTS = 6;

/**
 * A home for five people: an arched hall with one large window in front and
 * small round ones along its sides. Slot 0 is the large window.
 */
export function house(variant: number): ObjectModel {
  const shape = new Shape();
  const pick = chooser(variant + 1);
  const width = 8;
  const height = 4.3;
  const length = 12;
  const front = length / 2 - 0.75;
  const floor = 0.42;

  shape.use(shell()).vault(width, height, length, 0.34, 48);
  // Two ribs give the shell a scale.
  for (const z of [-3.4, 0.4]) {
    shape.use(shell([0.5, 0.48, 0.44])).at(0, 0, z);
    shape.vault(width + 0.16, height + 0.08, 0.34, 0.2, 48);
  }
  shape.at(0, 0, 0);
  addBanks(shape, width, height, length - 3.3);
  addFooting(shape, width, length);
  // Behind the house: a tank, a hatch, and the pipe between them.
  shape.use({ color: METAL, soiled: 0.5 });
  shape.lathe([[0.001, 0], [0.62, 0], [0.62, 1.7], [0.45, 1.95], [0.001, 2.02]], 18, [1.5, 0, -length / 2 - 0.15]);
  shape.bar([1.5, 1.6, -length / 2 - 0.15], [-0.9, 2.35, -length / 2 + 0.55], 0.07, 8);
  shape.use({ color: [0.3, 0.3, 0.29], gloss: 0.2, soiled: 0.5 });
  shape.box([-1.2, 0.05, -length / 2 + 0.62], [1.25, 2.0, 0.24], 0.06);

  const mirror = variant % 2 === 0 ? 1 : -1;
  const window = { x: -0.85 * mirror, y: 1.92, w: 2.5, h: 1.42 };
  const door = { x: 1.95 * mirror, y: 1.3, w: 1.0, h: 1.95 };
  const windowHole = roundedRectangle(window.x, window.y, window.w, window.h, 0.3, 7);
  const doorHole = roundedRectangle(door.x, door.y, door.w, door.h, 0.42, 7);
  const inner = archOutline(width - 0.66, height - 0.33, 48);
  shape.use(shell([0.4, 0.4, 0.4])).wall(inner, [windowHole, doorHole], front, 0.3);
  shape.use(shell([0.4, 0.4, 0.4])).wall(inner, [], -front, 0.3);

  // Window frame, sill, and one slim bar.
  shape
    .use({ color: TRIM, gloss: 0.4 })
    .frame(
      windowHole,
      roundedRectangle(window.x, window.y, window.w + 0.24, window.h + 0.24, 0.4, 7),
      front,
      0.07,
    );
  shape.box([window.x, window.y - window.h / 2 - 0.2, front + 0.16], [window.w + 0.5, 0.09, 0.36], 0.03);
  shape.box([window.x + 0.78 * mirror * -1, window.y - window.h / 2, front - 0.17], [0.055, window.h, 0.08], 0.015);

  // The door sits back in its opening.
  const paint = [ACCENT, [0.05, 0.2, 0.22], [0.42, 0.25, 0.05]][Math.floor(variant / 2) % 3] as Rgb;
  shape.use({ color: paint, gloss: 0.3, soiled: 0.5 });
  shape.plate(doorHole, front - 0.17);
  shape
    .use({ color: TRIM, gloss: 0.4 })
    .frame(doorHole, roundedRectangle(door.x, door.y, door.w + 0.2, door.h + 0.2, 0.5, 7), front, 0.05);
  shape.box([door.x - 0.34 * mirror, 1.12, front - 0.1], [0.05, 0.42, 0.06], 0.02);
  addPorthole(shape, [door.x, 1.78, front - 0.2], [0, 0, 1], 0.15, 1);
  shape.use({ color: METAL, soiled: 0.5 }).box([door.x, 0, front + 0.62], [1.4, 0.22, 1.15], 0.05);

  // The room behind the window. `belongings.ts` furnishes it for whoever lives there.
  const depth = 3.1;
  const left = window.x - 1.75;
  const right = window.x + 1.75;
  const top = 2.85;
  const near = front - 0.3;
  const far = near - depth;
  const room = (color: Rgb, gloss = 0.05): Paint => ({ color, gloss, finish: FINISH.room, slot: 0 });
  const wallColor: Rgb = [WALL, [0.66, 0.6, 0.48], [0.72, 0.52, 0.36]][pick(3)] as Rgb;
  shape.use(room(wallColor));
  shape.face([[left, floor, far], [right, floor, far], [right, top, far], [left, top, far]]);
  // Under the shell, the outer wall leans inward.
  const bend = 1.75;
  const lean = 0.75;
  const outer = mirror > 0 ? left : right;
  const upper = outer + lean * mirror;
  const wall = (x0: number, y0: number, x1: number, y1: number, x: 'left' | 'right'): void => {
    if (x === 'left') shape.face([[x0, y0, near], [x0, y0, far], [x1, y1, far], [x1, y1, near]]);
    else shape.face([[x0, y0, far], [x0, y0, near], [x1, y1, near], [x1, y1, far]]);
  };
  const side = mirror > 0 ? 'left' : 'right';
  wall(outer, floor, outer, bend, side);
  wall(outer, bend, upper, top, side);
  const other = mirror > 0 ? right : left;
  wall(other, floor, other, top, mirror > 0 ? 'right' : 'left');
  shape.use(room([0.68, 0.6, 0.48]));
  shape.face([[left, top, far], [right, top, far], [right, top, near], [left, top, near]]);
  shape.use(room([0.24, 0.13, 0.065]));
  shape.face([[left, floor, near], [right, floor, near], [right, floor, far], [left, floor, far]]);
  shape.use(room(wallColor));
  shape.face([[left, floor, near], [left, 1.21, near], [right, 1.21, near], [right, floor, near]]);

  // The lamp hangs where it throws the figure's shadow onto the ground outside.
  const lamp: Point = [window.x + 0.25 * mirror, 2.5, near - 1.95];
  shape
    .use({ color: [1, 0.87, 0.66], finish: FINISH.lamp, slot: 0 })
    .ball([lamp[0], lamp[1] + 0.02, lamp[2]], [0.13, 0.1, 0.13], 14);
  shape.use(room([0.2, 0.18, 0.16])).bar([lamp[0], lamp[1] + 0.1, lamp[2]], [lamp[0], top, lamp[2]], 0.012, 6);

  const windows: WindowSlot[] = [
    {
      center: [window.x, window.y, front],
      heading: 0,
      width: window.w,
      height: window.h,
      lamp,
    },
    { center: [door.x, 1.78, front - 0.1], heading: 0, width: 0.3, height: 0.3, lamp: [door.x, 1.9, front - 1] },
  ];
  // Round side windows, one per remaining person.
  let slot = 2;
  for (const side of [1, -1])
    for (const z of [2.6, -0.9, -4.4]) {
      const a = 0.93;
      const x = (Math.cos(a) * width) / 2;
      const y = Math.sin(a) * height;
      const n: Point = [side * 0.72, 0.69, 0];
      const center: Point = [side * x, y, z];
      addPorthole(shape, center, n, 0.33, slot);
      windows.push({
        center,
        heading: (side * Math.PI) / 2,
        width: 0.66,
        height: 0.66,
        lamp: [side * (x - 1), y, z],
      });
      slot += 1;
    }
  // Vents on the ridge.
  shape.use({ color: METAL, soiled: 0 });
  shape.lathe([[0.22, 0], [0.22, 0.5], [0.34, 0.55], [0.34, 0.66], [0.001, 0.74]], 14, [0.6, height - 0.08, -2]);
  shape.lathe([[0.14, 0], [0.14, 0.8], [0.001, 0.82]], 10, [-0.7, height - 0.12, -4.1]);
  return { geometry: shape.build(), width: 17, depth: 14, height: 5.2, windows };
}

function hall(
  width: number,
  height: number,
  length: number,
  color: Rgb,
  extras: (shape: Shape, front: number) => void,
  windows: WindowSlot[],
): ObjectModel {
  const shape = new Shape();
  shape.use(shell(color)).vault(width, height, length, 0.45, 26);
  const front = length / 2 - 0.9;
  const gate = roundedRectangle(0, height * 0.31, width * 0.42, height * 0.62 - 0.1, 0.4, 5);
  const outline = archOutline(width - 0.88, height - 0.44);
  shape.use(shell([0.36, 0.36, 0.36])).wall(outline, [gate], front, 0.4);
  shape.wall(outline, [], -front, 0.4);
  shape
    .use({ color: [1, 0.8, 0.52], finish: FINISH.lamp, slot: 0, gloss: 0.2 })
    .plate(gate, front - 0.32);
  shape.use({ color: TRIM, gloss: 0.3 });
  for (let i = 1; i < 5; i += 1)
    shape.box([0, height * 0.12 * i, front - 0.28], [width * 0.42, 0.06, 0.06], 0.01);
  extras(shape, front);
  addBanks(shape, width, height * 0.7, length - 3);
  addFooting(shape, width, length);
  return { geometry: shape.build(), width: width + 8, depth: length + 3, height, windows };
}

function gateSlot(width: number, height: number, length: number): WindowSlot {
  return {
    center: [0, height * 0.31, length / 2 - 0.9],
    heading: 0,
    width: width * 0.42,
    height: height * 0.6,
    lamp: [0, height * 0.6, length / 2 - 4],
  };
}

export function workshop(): ObjectModel {
  return hall(14, 6.4, 22, [0.5, 0.49, 0.46], (shape, front) => {
    shape.use({ color: METAL }).box([4.6, 0, front + 2.4], [2.2, 1.5, 3.4], 0.1);
    shape.lathe([[0.35, 0], [0.35, 2.2], [0.5, 2.3], [0.5, 2.5], [0.001, 2.6]], 14, [2.2, 5.9, -4]);
  }, [gateSlot(14, 6.4, 22)]);
}

export function foundry(): ObjectModel {
  return hall(16, 7.6, 26, [0.37, 0.34, 0.31], (shape) => {
    for (const [x, z] of [[3, -5], [-3, -8]] as const)
      shape
        .use({ color: METAL, soiled: 0 })
        .lathe([[1, 0], [0.8, 7], [0.95, 7.1], [0.95, 7.6], [0.6, 7.6], [0.6, 6]], 18, [x, 6, z]);
  }, [gateSlot(16, 7.6, 26)]);
}

export function clinic(): ObjectModel {
  return hall(11, 5, 17, [0.66, 0.65, 0.62], (shape, front) => {
    // Green, because the red cross belongs to the Red Cross.
    shape.use({ color: [0.05, 0.27, 0.17] }).box([0, 3.95, front + 0.02], [1.2, 0.3, 0.1], 0.02);
    shape.box([0, 3.95, front + 0.02], [0.3, 1.2, 0.1], 0.02);
  }, [gateSlot(11, 5, 17)]);
}

export function school(): ObjectModel {
  const shape = new Shape();
  const radius = 12.5;
  const height = 8.2;
  shape.use(shell([0.62, 0.55, 0.43]));
  const dome: [number, number][] = [];
  for (let i = 0; i <= 18; i += 1) {
    const a = (i / 18) * (Math.PI / 2) * 0.93;
    dome.push([Math.cos(a) * radius, Math.sin(a) * height]);
  }
  shape.lathe(dome, 56);
  // Ribs run up to a lantern that lights the hall below.
  shape.use(shell([0.44, 0.4, 0.33]));
  for (let i = 0; i < 8; i += 1) {
    const angle = ((i + 0.5) / 8) * Math.PI * 2;
    let before: Point | null = null;
    for (const [r, y] of dome) {
      const next: Point = [Math.sin(angle) * r, y, Math.cos(angle) * r];
      if (before) shape.bar(before, next, 0.16, 8);
      before = next;
    }
  }
  shape.use({ color: TRIM, gloss: 0.3 }).lathe([[2.0, 7.9], [2.0, 8.25], [1.7, 8.3]], 28);
  shape
    .use({ color: [1, 0.86, 0.66], finish: FINISH.lamp, slot: 0, gloss: 0.8 })
    .lathe([[1.55, 8.2], [1.55, 9.1]], 28);
  shape.use({ color: TRIM, gloss: 0.3 }).lathe([[1.95, 9.1], [1.9, 9.25], [0.001, 9.9]], 28);
  const windows: WindowSlot[] = [];
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2;
    const rise = 2.5;
    const out = radius * Math.sqrt(1 - (rise / height) ** 2);
    const n: Point = [Math.sin(angle) * 0.94, 0.34, Math.cos(angle) * 0.94];
    const center: Point = [Math.sin(angle) * out, rise, Math.cos(angle) * out];
    addPorthole(shape, center, n, 0.95, i);
    windows.push({
      center,
      heading: angle,
      width: 1.8,
      height: 1.8,
      lamp: [Math.sin(angle) * (out - 1.5), 2.8, Math.cos(angle) * (out - 1.5)],
    });
  }
  shape.use(soil).lathe([[16.5, -0.05], [14.6, 0.4], [13.2, 0.95], [12.1, 1.2]], 48);
  return { geometry: shape.build(), width: 32, depth: 32, height: 10, windows };
}

export function electronicsWorks(): ObjectModel {
  const shape = new Shape();
  shape.use(shell([0.55, 0.56, 0.56])).box([0, 0, 0], [18, 4.4, 13], 0.35);
  const windows: WindowSlot[] = [];
  for (let i = 0; i < 4; i += 1) {
    const x = -6 + i * 4;
    const pane = roundedRectangle(x, 2.4, 2.9, 1, 0.2, 4);
    shape
      .use({ color: TRIM, gloss: 0.4 })
      .frame(pane, roundedRectangle(x, 2.4, 3.15, 1.25, 0.28, 4), 6.5, 0.07);
    shape
      .use({ color: [1, 0.9, 0.74], finish: FINISH.lamp, slot: i })
      .plate(pane, 6.53);
    windows.push({ center: [x, 2.4, 6.5], heading: 0, width: 2.9, height: 1, lamp: [x, 3, 4.5] });
  }
  shape.use({ color: METAL });
  for (const x of [-5, 0, 5]) shape.box([x, 4.4, -1], [3, 1.1, 5], 0.12);
  return { geometry: shape.build(), width: 20, depth: 15, height: 5.5, windows };
}

/** Two long houses under a milky skin that shows light but no detail. Slot 0 is the grow light. */
export function greenhouse(): ObjectModel {
  const shape = new Shape();
  const length = 38;
  const windows: WindowSlot[] = [];
  for (const [i, x] of [-4.9, 4.9].entries()) {
    shape.at(x, 0, 0);
    shape
      .use({ color: [0.62, 0.74, 0.62], finish: FINISH.membrane, slot: 0, gloss: 0.7, soiled: 0.8 })
      .vault(8.4, 4.2, length, 0.08, 20);
    shape.use({ color: METAL, gloss: 0.3, soiled: 0.5 });
    for (let k = 0; k <= 6; k += 1) {
      shape.at(x, 0, -length / 2 + 0.3 + (k * (length - 0.6)) / 6);
      shape.vault(8.62, 4.31, 0.24, 0.16, 20);
    }
    shape.at(x, 0, 0);
    const end = archOutline(8.3, 4.15, 18);
    shape.use({ color: [0.45, 0.46, 0.45], soiled: 1 });
    shape.wall(end, [roundedRectangle(0, 1.2, 1.3, 2.1, 0.4, 4)], length / 2 - 0.4, 0.2);
    shape.wall(end, [], -length / 2 + 0.6, 0.2);
    windows.push({
      center: [x, 2.4, 0],
      heading: i === 0 ? -Math.PI / 2 : Math.PI / 2,
      width: 20,
      height: 2,
      lamp: [x, 3, 0],
    });
  }
  return { geometry: shape.build(), width: 21, depth: 40, height: 4.4, windows };
}

/** Rows of tilted panels, 2,000 square meters in all. */
export function solarField(): ObjectModel {
  const shape = new Shape();
  const tilt = 0.5;
  for (let row = 0; row < 8; row += 1) {
    const z = -31.5 + row * 9;
    for (let part = 0; part < 6; part += 1) {
      const x = -25 + part * 10;
      const h = 2.35;
      const dy = Math.sin(tilt) * h;
      const dz = Math.cos(tilt) * h;
      const y = 1.75;
      shape.use({ color: PANEL, gloss: 0.85 });
      shape.face([[x - 4.8, y - dy, z + dz], [x + 4.8, y - dy, z + dz], [x + 4.8, y + dy, z - dz], [x - 4.8, y + dy, z - dz]]);
      shape.use({ color: METAL, gloss: 0.2 });
      const b = 0.1;
      shape.face([[x - 4.8, y + dy - b, z - dz], [x + 4.8, y + dy - b, z - dz], [x + 4.8, y - dy - b, z + dz], [x - 4.8, y - dy - b, z + dz]]);
      shape.face([[x - 4.8, y - dy - b, z + dz], [x + 4.8, y - dy - b, z + dz], [x + 4.8, y - dy, z + dz], [x - 4.8, y - dy, z + dz]]);
      shape.face([[x + 4.8, y + dy - b, z - dz], [x - 4.8, y + dy - b, z - dz], [x - 4.8, y + dy, z - dz], [x + 4.8, y + dy, z - dz]]);
      for (const leg of [-3.2, 3.2]) shape.bar([x + leg, 0, z], [x + leg, y - 0.05, z], 0.09, 6);
    }
  }
  return { geometry: shape.build(), width: 62, depth: 72, height: 3, windows: [] };
}

export function reactor(): ObjectModel {
  const shape = new Shape();
  shape.use(shell([0.48, 0.48, 0.47]));
  shape.lathe([[5.2, 0], [5.2, 3.2], [4.7, 4.6], [3.3, 5.8], [1.4, 6.4], [0.001, 6.5]], 32);
  shape.use({ color: METAL, gloss: 0.35 });
  // Radiator fins shed the heat that a reactor cannot turn into power.
  for (let i = 0; i < 6; i += 1) {
    const angle = (i / 6) * Math.PI * 2;
    shape.at(Math.sin(angle) * 9, 0, Math.cos(angle) * 9, angle);
    shape.box([0, 0.7, 0], [0.14, 4.6, 5.4], 0.04);
    shape.bar([0, 0.4, -4], [0, 0.4, 2.6], 0.16, 8);
  }
  shape.at(0, 0, 0);
  // A ring of soil shields the settlement.
  shape.use(soil).lathe([[21, -0.05], [18.6, 1.4], [16.6, 2.9], [15.4, 3.1], [14.2, 1.7], [12.6, -0.05]], 48);
  return { geometry: shape.build(), width: 43, depth: 43, height: 6.5, windows: [] };
}

export function heatWell(): ObjectModel {
  const shape = new Shape();
  shape.use(shell([0.45, 0.44, 0.42])).box([0, 0, 0], [11, 3.4, 8], 0.3);
  shape.use({ color: METAL, gloss: 0.3 });
  const top: Point = [-1.5, 15, 0];
  for (const [x, z] of [[-4, -2.4], [1, -2.4], [1, 2.4], [-4, 2.4]] as const)
    shape.bar([x, 3.3, z], [top[0] + (x + 1.5) * 0.18, top[1], z * 0.18], 0.16, 8);
  for (const y of [6.2, 9.2, 12]) {
    const k = 1 - ((y - 3.3) / 11.7) * 0.82;
    shape.box([-1.5, y, 0], [5 * k, 0.14, 4.8 * k], 0.03);
  }
  shape.use({ color: ACCENT, gloss: 0.3 }).box([-1.5, 14.8, 0], [1.4, 0.8, 1.4], 0.1);
  shape.use({ color: [0.55, 0.54, 0.5], gloss: 0.4 });
  for (const z of [-1.6, 0, 1.6]) {
    shape.bar([5.2, 1.4, z], [11, 1.4, z], 0.35, 12);
    shape.bar([11, 1.4, z], [11, 0, z], 0.35, 12);
  }
  addPorthole(shape, [2.6, 2, 4], [0, 0, 1], 0.4, 0);
  return {
    geometry: shape.build(),
    width: 24,
    depth: 10,
    height: 15.6,
    windows: [{ center: [2.6, 2, 4], heading: 0, width: 0.8, height: 0.8, lamp: [2.6, 2.4, 3] }],
  };
}

export function windTurbine(): ObjectModel {
  const shape = new Shape();
  const hub = 27;
  shape.use({ color: SHELL, gloss: 0.3 }).lathe([[1.5, 0], [1.25, 8], [0.85, hub]], 20);
  shape.box([0, hub - 0.9, 0.6], [2, 2, 5], 0.4);
  shape.ball([0, hub, 3.5], [1.05, 1.05, 1.3], 16);
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2 + 0.35;
    const tip: Point = [Math.sin(a) * 17, hub + Math.cos(a) * 17, 3.8];
    const mid: Point = [Math.sin(a) * 4, hub + Math.cos(a) * 4, 3.7];
    const across: Point = [Math.cos(a), -Math.sin(a), 0];
    const wide = 0.95;
    const p = (c: Point, w: number, z: number): Point => [c[0] + across[0] * w, c[1] + across[1] * w, c[2] + z];
    shape.bar([Math.sin(a) * 0.7, hub + Math.cos(a) * 0.7, 3.6], mid, 0.32, 10);
    const front: Point[] = [p(mid, -wide, 0.1), p(tip, -0.18, 0), p(tip, 0.18, 0), p(mid, wide, 0.3)];
    shape.face(front).face([...front].reverse());
  }
  shape.use({ color: METAL, soiled: 0.5 }).lathe([[3.4, 0], [3.4, 0.3], [3.2, 0.4], [0.001, 0.4]], 28);
  return { geometry: shape.build(), width: 10, depth: 10, height: 45, windows: [] };
}

export function batteryBank(): ObjectModel {
  const shape = new Shape();
  for (const x of [-6.2, 0, 6.2])
    for (const z of [-2.6, 2.6]) {
      shape.use(shell([0.5, 0.5, 0.48])).box([x, 0.25, z], [5.2, 2.6, 2.7], 0.1);
      shape.use({ color: TRIM, gloss: 0.2 });
      for (let i = 0; i < 5; i += 1) shape.box([x - 1.9 + i * 0.95, 0.6, z + 1.35], [0.6, 1.8, 0.08], 0.02);
    }
  shape.use({ color: METAL, soiled: 0.5 }).box([0, 0, 0], [19.4, 0.26, 9.2], 0.05);
  return { geometry: shape.build(), width: 21, depth: 11, height: 2.9, windows: [] };
}

function tank(shape: Shape, x: number, z: number, radius: number, height: number, color: Rgb): void {
  shape.use(shell(color)).lathe(
    [
      [radius, 0],
      [radius, height],
      [radius * 0.86, height + radius * 0.24],
      [radius * 0.45, height + radius * 0.4],
      [0.001, height + radius * 0.44],
    ],
    28,
    [x, 0, z],
  );
  shape.use({ color: METAL, gloss: 0.35 });
  for (const y of [height * 0.3, height * 0.68])
    shape.lathe([[radius + 0.01, y - 0.12], [radius + 0.09, y - 0.08], [radius + 0.09, y + 0.08], [radius + 0.01, y + 0.12]], 28, [x, 0, z]);
}

export function waterPlant(): ObjectModel {
  const shape = new Shape();
  tank(shape, -5, 0, 3.3, 5, [0.5, 0.56, 0.58]);
  tank(shape, 2.4, -2.6, 2.6, 4, [0.55, 0.57, 0.56]);
  shape.use(shell()).box([4, 0, 3.4], [6.4, 3, 4.2], 0.2);
  shape.use({ color: METAL, gloss: 0.3 }).bar([-5, 1.1, 2], [2.4, 1.1, 2], 0.24, 10);
  addPorthole(shape, [4, 1.8, 5.5], [0, 0, 1], 0.42, 0);
  return {
    geometry: shape.build(),
    width: 19,
    depth: 13,
    height: 6.6,
    windows: [{ center: [4, 1.8, 5.5], heading: 0, width: 0.85, height: 0.85, lamp: [4, 2.2, 4] }],
  };
}

export function oxygenPlant(): ObjectModel {
  const shape = new Shape();
  shape.use(shell([0.63, 0.63, 0.61]));
  for (const [x, z] of [[-4.6, -1.8], [0, -1.8], [4.6, -1.8]] as const) {
    shape.use(shell([0.64, 0.63, 0.6])).ball([x, 3, z], 2, 24);
    shape.use({ color: METAL });
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2 + 0.6;
      shape.bar([x + Math.sin(a) * 1.7, 0, z + Math.cos(a) * 1.7], [x + Math.sin(a) * 1.5, 2.4, z + Math.cos(a) * 1.5], 0.1, 6);
    }
  }
  shape.use(shell()).box([0, 0, 3.2], [11, 2.8, 3.6], 0.2);
  addPorthole(shape, [-3, 1.7, 5], [0, 0, 1], 0.4, 0);
  return {
    geometry: shape.build(),
    width: 15,
    depth: 12,
    height: 5.2,
    windows: [{ center: [-3, 1.7, 5], heading: 0, width: 0.8, height: 0.8, lamp: [-3, 2, 3.5] }],
  };
}

/** One gas envelope of a floating settlement. Its origin is where the ropes meet the deck. */
export function liftingEnvelope(): ObjectModel {
  const shape = new Shape();
  const radius = 26;
  const y = 62;
  const skin: Rgb = [0.62, 0.55, 0.44];
  const rows = 26;
  const profile: [number, number][] = [];
  for (let i = 0; i <= rows; i += 1) {
    const a = (i / rows - 0.5) * Math.PI;
    // Slightly pointed below, where the ropes gather.
    const drop = Math.max(0, -Math.sin(a)) ** 3 * 3.6;
    profile.push([Math.max(0.001, Math.cos(a) * radius), y + Math.sin(a) * radius - drop]);
  }
  shape.use({ color: skin, gloss: 0.25 }).lathe(profile, 56);
  shape.use({ color: [0.36, 0.3, 0.24], gloss: 0.2 });
  for (let i = 0; i < 12; i += 1) {
    const angle = (i / 12) * Math.PI * 2;
    let before: Point | null = null;
    for (const [r, h] of profile.filter((_, k) => k % 2 === 0)) {
      const p: Point = [Math.sin(angle) * (r + 0.02), h, Math.cos(angle) * (r + 0.02)];
      if (before) shape.bar(before, p, 0.09, 5);
      before = p;
    }
  }
  shape.use({ color: TRIM, gloss: 0.3 }).lathe([[3.4, y - 29.4], [3.6, y - 29.8], [3.6, y - 30.8], [3.3, y - 31], [0.001, y - 31]], 28);
  for (let i = 0; i < 6; i += 1) {
    const angle = (i / 6) * Math.PI * 2;
    shape.bar([Math.sin(angle) * 3.4, y - 30.6, Math.cos(angle) * 3.4], [Math.sin(angle) * 9, 0, Math.cos(angle) * 9], 0.085, 6);
  }
  return { geometry: shape.build(), width: 0, depth: 0, height: y + radius, windows: [] };
}

/** One deck of a floating settlement, 34 m in radius, with its keel below. */
export function platform(): ObjectModel {
  const shape = new Shape();
  const r = 34;
  shape.use({ color: [0.36, 0.3, 0.24], gloss: 0.1 }).lathe([[r, -0.5], [r, -0.05], [r - 0.3, 0], [0.001, 0]], 72);
  shape.use({ color: [0.24, 0.09, 0.055], gloss: 0.25 });
  shape.lathe([[1.2, -12.5], [4, -12], [15, -7.4], [27, -3.4], [r, -1.4], [r, -0.5]], 72);
  shape.use({ color: METAL, gloss: 0.3 });
  const posts = 60;
  for (let i = 0; i < posts; i += 1) {
    const a = (i / posts) * Math.PI * 2;
    const b = ((i + 1) / posts) * Math.PI * 2;
    const p = (angle: number, h: number): Point => [Math.sin(angle) * (r - 0.35), h, Math.cos(angle) * (r - 0.35)];
    shape.bar(p(a, 0), p(a, 1.15), 0.05, 5);
    shape.bar(p(a, 1.15), p(b, 1.15), 0.05, 5);
    shape.bar(p(a, 0.6), p(b, 0.6), 0.03, 5);
  }
  const windows: WindowSlot[] = [];
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2 + 0.2;
    const center: Point = [Math.sin(angle) * 21.8, -5.1, Math.cos(angle) * 21.8];
    addPorthole(shape, center, [Math.sin(angle) * 0.32, -0.95, Math.cos(angle) * 0.32], 0.5, i);
    windows.push({ center, heading: angle, width: 1, height: 1, lamp: [0, -3, 0] });
  }
  shape.use({ color: TRIM }).bar([0, -12, 0], [0, -44, 0], 0.16, 8);
  shape.use({ color: METAL }).ball([0, -46, 0], [1.3, 2.2, 1.3], 16);
  return { geometry: shape.build(), width: 2 * r, depth: 2 * r, height: 1.2, windows };
}

/** A covered walkway between two decks, along z. */
export function gangway(): ObjectModel {
  const shape = new Shape();
  const half = 9.4;
  shape.use({ color: [0.36, 0.3, 0.24], gloss: 0.1 }).box([0, -0.12, 0], [2.6, 0.2, half * 2], 0.03);
  shape.use({ color: METAL, gloss: 0.3 });
  for (const side of [-1.2, 1.2]) {
    for (const h of [0.6, 1.15]) shape.bar([side, h, -half], [side, h, half], 0.045, 5);
    // The span hangs from two ropes that sag less than it is long.
    let before: Point | null = null;
    for (let i = 0; i <= 12; i += 1) {
      const t = i / 6 - 1;
      const p: Point = [side, 1.5 + 2.6 * t * t, t * half];
      if (before) shape.bar(before, p, 0.06, 5);
      if (i % 2 === 0) shape.bar([side, -0.1, t * half], p, 0.035, 5);
      before = p;
    }
  }
  return { geometry: shape.build(), width: 2.8, depth: half * 2, height: 4.1, windows: [] };
}

/** A slim mast with a lamp, so that the settlement has one clear landmark. */
export function mast(): ObjectModel {
  const shape = new Shape();
  shape.use({ color: METAL, gloss: 0.3 }).bar([0, 0, 0], [0, 26, 0], 0.32, 10, 0.1);
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2;
    shape.bar([Math.sin(a) * 9, 0, Math.cos(a) * 9], [0, 17, 0], 0.035, 5);
  }
  for (const [y, w] of [[19, 2.6], [21.5, 1.8], [23.5, 1.1]] as const) shape.box([0, y, 0], [w, 0.1, 0.1], 0.02);
  shape.use({ color: [1, 0.35, 0.16], finish: FINISH.lamp, slot: 0 }).ball([0, 26.2, 0], 0.32, 12);
  return {
    geometry: shape.build(),
    width: 4,
    depth: 4,
    height: 26.5,
    windows: [{ center: [0, 26.2, 0], heading: 0, width: 0.6, height: 0.6, lamp: [0, 26.2, 0] }],
  };
}

/** Where ships land: baked ground with a rim. It stays when no ship comes any more. */
export function landingPad(): ObjectModel {
  const shape = new Shape();
  shape.use({ color: [0.3, 0.29, 0.28], soiled: 0.4 }).lathe([[15, -0.05], [15, 0.16], [14.6, 0.25], [0.001, 0.25]], 56);
  shape.use({ color: [0.12, 0.115, 0.11], soiled: 0.2 });
  shape.lathe([[8.5, 0.262], [0.001, 0.262]], 48);
  shape.use({ color: ACCENT, soiled: 0.4 });
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    shape.at(Math.sin(a) * 12.4, 0.25, Math.cos(a) * 12.4, a).box([0, 0, 0], [0.7, 0.025, 2.2], 0.004);
  }
  shape.at(0, 0, 0);
  return { geometry: shape.build(), width: 32, depth: 32, height: 0.3, windows: [] };
}

/** The ship that comes and goes, on its pad. */
export function landingShip(): ObjectModel {
  const shape = new Shape();
  shape.use({ color: [0.66, 0.65, 0.62], gloss: 0.4 });
  shape.lathe([[2.2, 3.2], [2.9, 4.2], [3.25, 7], [3.2, 11], [2.8, 15], [2, 18.6], [1, 21], [0.001, 22]], 36);
  shape.use({ color: TRIM }).lathe([[1.7, 2.3], [1.35, 3.2], [2.2, 3.25]], 28);
  shape.use({ color: METAL, gloss: 0.35 });
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const foot: Point = [Math.sin(a) * 6.4, 0.55, Math.cos(a) * 6.4];
    shape.bar([Math.sin(a) * 2.9, 6.4, Math.cos(a) * 2.9], foot, 0.2, 8);
    shape.bar([Math.sin(a) * 2.6, 3.8, Math.cos(a) * 2.6], foot, 0.13, 8);
    shape.lathe([[0.9, -0.3], [0.9, -0.14], [0.4, 0], [0.001, 0]], 16, [foot[0], foot[1], foot[2]]);
  }
  addPorthole(shape, [0.95, 15.4, 2.55], [0.34, 0.2, 0.92], 0.42, 0);
  addPorthole(shape, [-0.95, 15.4, 2.55], [-0.34, 0.2, 0.92], 0.42, 0);
  addPorthole(shape, [0, 7.4, 3.22], [0, 0, 1], 0.5, 0);
  return {
    geometry: shape.build(),
    width: 32,
    depth: 32,
    height: 22.5,
    windows: [{ center: [0, 7.4, 3.3], heading: 0, width: 1, height: 1, lamp: [0, 8, 2] }],
  };
}

export const BOULDER_VARIANTS = 5;

/** A loose block of rock, about a meter across. */
export function boulder(variant: number): ObjectModel {
  const random = new RandomStream('boulder', variant);
  const shape = new Shape().use({ color: [0.4, 0.38, 0.36], finish: FINISH.rock, gloss: 0 });
  // A ball cut by a few planes looks like broken stone.
  const cuts = Array.from({ length: 9 }, () => {
    const y = random.between(-0.3, 1);
    const angle = random.between(0, Math.PI * 2);
    const flat = Math.sqrt(1 - y * y);
    return { n: [flat * Math.cos(angle), y, flat * Math.sin(angle)], d: random.between(0.3, 0.46) };
  });
  const squash = random.between(0.6, 0.95);
  const rows = 9;
  const columns = 14;
  const at = (row: number, column: number): Point => {
    const a = (row / rows) * Math.PI;
    const b = ((column % columns) / columns) * Math.PI * 2;
    const d = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)] as const;
    let r = 0.55;
    for (const cut of cuts) {
      const facing = d[0] * cut.n[0]! + d[1] * cut.n[1]! + d[2] * cut.n[2]!;
      if (facing > 0.05) r = Math.min(r, cut.d / facing);
    }
    return [d[0] * r, d[1] * r * squash + 0.16, d[2] * r];
  };
  for (let row = 0; row < rows; row += 1)
    for (let column = 0; column < columns; column += 1) {
      const p = at(row, column);
      const q = at(row, column + 1);
      const r = at(row + 1, column + 1);
      const s = at(row + 1, column);
      if (row > 0) shape.face([p, q, r]);
      if (row < rows - 1) shape.face([p, r, s]);
    }
  return { geometry: shape.build(), width: 1, depth: 1, height: 0.8, windows: [] };
}

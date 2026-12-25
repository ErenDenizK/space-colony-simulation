import { type BufferGeometry, Color, Euler, Float32BufferAttribute, Matrix4, Vector3 } from 'three';
import { PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, loftLoops, orientOutward, rope, smoothstep } from '../../kit/shapes';
import { cast } from './mesher';
import { addBolt, addRing, at, band, circle, hoop, oval } from './parts';
import { type Frames, SIZE } from './rig';
import {
  blendMax,
  blendMin,
  closeness,
  ellipsoid,
  type Field,
  inFrame,
  leave,
  reach,
} from './sculpt';
import type { SkinBin } from './skin-bin';

/** The middle of the head, in the space of the head bone, whose origin is the neck ring. */
const CENTER = at(0, 0.161, 0.006);
const VISOR = { halfWidth: 0.119, halfHeight: 0.112, plane: 0.098, bulge: 0.052, power: 2.45 };
/** The visor looks a little downward, to where the hands work. */
const VISOR_FRAME = new Matrix4().makeRotationFromEuler(new Euler(0.09, 0, 0)).setPosition(CENTER);
/** Angles around the ears: 0 is ahead, a quarter turn is straight up. */
const SHADE = { angle: 1.44, half: 0.055 } as const;
/** One band behind the shade gathers the hood, from pin to pin. */
const BAND = 2.5;
const PIVOT = at(0, 0.142, -0.004);

/** A lamp for the face, in the space of the head: in front of the chin, where the collar shines. */
export const FACE_LAMP = at(0.015, 0.105, 0.235);

function visorLoop(offset: number, z: number, scale = 1, count = 52): Vector3[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const [s, c] = [Math.sin(angle), Math.cos(angle)];
    const { power } = VISOR;
    const k = (Math.abs(s) ** power + Math.abs(c) ** power) ** (-1 / power);
    const x = s * k * (VISOR.halfWidth + offset) * scale;
    const y = c * k * (VISOR.halfHeight + offset) * scale;
    return at(x, y, z).applyMatrix4(VISOR_FRAME);
  });
}

function hoodForm(shrink: number): Field {
  const toVisor = VISOR_FRAME.clone().invert();
  const p = new Vector3();
  const dome = ellipsoid(
    [CENTER.x, CENTER.y, CENTER.z - 0.002],
    [0.15 - shrink, 0.159 - shrink, 0.158 - shrink],
  );
  return (x, y, z) => {
    // The hem comes straight up out of the ring, all the way around. In front it stays low, or it
    // would swallow the lower edge of the frame.
    const front = smoothstep(-0.02, 0.085, z);
    const neck = Math.max(
      blendMax(Math.hypot(x, z) - (0.1185 - shrink), y - (0.055 - 0.041 * front), 0.014),
      -0.02 - y,
    );
    const [dy, dz] = [y - PIVOT.y, z - PIVOT.z];
    const angle = Math.atan2(dy, dz) < -1.2 ? Math.atan2(dy, dz) + Math.PI * 2 : Math.atan2(dy, dz);
    // Cloth swells between the ribs and gathers toward the ears, where all ribs meet.
    const away = Math.min(1, Math.hypot(dy, dz) / 0.13) ** 2;
    const stops = [0.4, BAND, 4.1];
    let fold = 0;
    for (let i = 0; i + 1 < stops.length; i += 1) {
      if (angle < stops[i]! || angle > stops[i + 1]!) continue;
      const u = (2 * (angle - stops[i]!)) / (stops[i + 1]! - stops[i]!) - 1;
      fold = 0.0125 * (1 - Math.abs(u) ** 3.4);
    }
    // In front the cloth is drawn flat behind the frame that clamps it.
    p.set(x, y, z).applyMatrix4(toVisor);
    const hood = blendMax(
      dome(x, y, z) - (shrink > 0 ? 0 : fold * away),
      p.z - VISOR.plane + 0.0115,
      0.012,
    );
    return blendMin(hood, neck, 0.05 - 0.026 * front);
  };
}

/**
 * Quilted cloth, gathered by one band that turns on a pin at each ear. In front it is held open by
 * the frame of the visor, a small brother of the house window, and above that rests the sunshade.
 */
export function addHelmet(bin: SkinBin, rest: Frames): void {
  const form = hoodForm(0);
  const put: Put = (group, geometry, paint) => {
    bin.addTo('head', group, geometry, paint);
  };
  const toVisor = VISOR_FRAME.clone().invert();
  const p = new Vector3();
  /** 1 on the edge of the opening for the pane, which the frame covers; less inside of it. */
  const openness = (q: Vector3): number => {
    p.copy(q).applyMatrix4(toVisor);
    if (p.z < 0.05) return 9;
    const { power } = VISOR;
    return (
      (Math.abs(p.x / (VISOR.halfWidth + 0.004)) ** power +
        Math.abs(p.y / (VISOR.halfHeight + 0.004)) ** power) **
      (1 / power)
    );
  };
  const skin = (shell: Field, cell: number, triangles: number) =>
    cast(shell, at(-0.19, -0.01, -0.2), at(0.19, 0.36, 0.17), {
      cell,
      triangles,
      keep: (q) => q.y > 0.004 && openness(q) > 1.005,
    });
  put('cloth', skin(form, 0.0068, 2700), (position, normal) =>
    shade(PALETTE.canvas, 1 - 0.16 * closeness(form, position, normal, 0.02)),
  );
  put('face', skin(hoodForm(0.014), 0.016, 700), shade(PALETTE.lining, 0.62));
  // A cord in the hem locks the cloth into the ring, with one bar around all of it.
  put(
    'cloth',
    hoop(oval(0.1205, 0.1205), circle(0.0042, 6), 56).translate(0, 0.0205, 0),
    shade(PALETTE.webbing, 1.1),
  );

  const world = inFrame(rest.head, form);
  const path = Array.from({ length: 41 }, (_, i) => {
    const ray = aroundEars(0.1 + (i / 40) * (Math.PI - 0.2), BAND).transformDirection(rest.head);
    return leave(world, PIVOT.clone().applyMatrix4(rest.head), ray, 0.3);
  });
  bin.add(
    'cloth',
    band(path, world, { width: 0.02, thickness: 0.004 }).geometry,
    PALETTE.webbing,
    'head',
  );
  for (const sign of [-1, 1]) {
    const ear = leave(form, PIVOT, at(sign, 0, 0), 0.3);
    const cap = (radius: number, out: number): Vector3[] =>
      Array.from({ length: 36 }, (_, i) => {
        const angle = (i / 36) * Math.PI * 2;
        return at(
          ear.x + sign * out,
          ear.y + Math.cos(angle) * radius,
          ear.z + Math.sin(angle) * radius,
        );
      });
    put(
      'hard',
      loftLoops(
        [
          cap(0.026, -0.012),
          cap(0.026, 0.0145),
          cap(0.0235, 0.018),
          cap(0.013, 0.018),
          cap(0.012, 0.016),
        ],
        {
          capEnd: true,
        },
      ),
      PALETTE.shell,
    );
    addBolt(bin, 'head', at(ear.x + sign * 0.016, ear.y, ear.z), at(sign, 0, 0), 0.006);
  }

  addShade(put, form);
  const { plane } = VISOR;
  put(
    'hard',
    loftLoops([
      visorLoop(0.0155, plane - 0.024),
      visorLoop(0.0165, plane - 0.01),
      visorLoop(0.0145, plane - 0.0075),
      visorLoop(0.005, plane - 0.0065),
      visorLoop(0.0035, plane + 0.007),
      visorLoop(0.0005, plane + 0.0098),
      visorLoop(-0.0045, plane + 0.0098),
      visorLoop(-0.007, plane + 0.0075),
    ]),
    PALETTE.shell,
  );
  // The seal and the sleeve behind it are seen from inside too, so they go with the lined parts.
  put(
    'face',
    loftLoops([
      visorLoop(-0.0068, plane + 0.0078),
      visorLoop(-0.0105, plane + 0.0055),
      visorLoop(-0.0115, plane + 0.001),
      visorLoop(-0.007, plane - 0.025),
      visorLoop(0.004, plane - 0.05),
    ]),
    shade(PALETTE.rubber, 1.1),
  );
  const forward = at(0, 0, 1).transformDirection(VISOR_FRAME);
  const bolts = visorLoop(0.0102, plane - 0.0072, 1, 80);
  for (let i = 5; i < 80; i += 10) addBolt(bin, 'head', bolts[i]!, forward, 0.0032);

  // The pane bulges, so that there is room for a nose and a wide view to both sides.
  const rows = PANE.map((scale) => visorLoop(-0.0105, paneDepth(scale), scale));
  put('glass', gridSurface(rows.map((row) => [...row, row[0]!])), new Color(1, 1, 1));
  // Its cut edge is as thick as a finger and stands in the seal, where it catches the light.
  put(
    'fittings',
    loftLoops([
      visorLoop(-0.0062, plane + 0.0085),
      visorLoop(-0.0066, plane + 0.0128),
      visorLoop(-0.0082, plane + 0.0142),
      visorLoop(-0.0108, plane + 0.0138),
      visorLoop(-0.0122, plane + 0.0085),
    ]),
    shade(PALETTE.steel, 1.05),
  );

  // A knitted collar keeps the neck off the ring.
  put(
    'face',
    hoop(oval(0.07, 0.068), circle(0.021, 7), 30).translate(0, 0.03, -0.02),
    shade(PALETTE.ink, 0.9),
  );

  // The collar light: a strip along the lower edge, just inside the pane.
  const strip = visorLoop(-0.0125, plane - 0.012, 1, 72).filter((_, i) => i >= 30 && i <= 42);
  put(
    'glow',
    rope(strip, (t) => 0.0004 + 0.0022 * Math.sin(Math.PI * t) ** 0.4, 6),
    new Color(1, 1, 1),
  );

  addRing(bin, 'head', new Matrix4().setPosition(0, 0.006, 0), oval(0.12, 0.12), {
    height: 0.018,
    depth: 0.0095,
    sides: 64,
  });
  // The lower half of the collar belongs to the suit; the helmet turns on it.
  addRing(
    bin,
    'chest',
    new Matrix4().setPosition(0, SIZE.neckUp - 0.017, 0.004),
    oval(0.12, 0.12),
    {
      height: 0.026,
      depth: 0.0135,
      sides: 64,
    },
  );
  // The dark seal between them.
  put(
    'hard',
    hoop(
      oval(0.12, 0.12),
      [
        [0.005, -0.014],
        [0.005, 0.01],
      ],
      64,
      false,
    ),
    shade(PALETTE.rubber, 0.8),
  );
}

const PANE = [1, 0.95, 0.82, 0.6, 0.3, 0.001] as const;
const paneDepth = (scale: number): number =>
  VISOR.plane + 0.006 + VISOR.bulge * Math.sqrt(1 - scale ** 2.4);

/**
 * One soft reflection of the sky, high on the pane. Without it nothing says that there is a pane.
 * Colors carry their own opacity, which fades to every side.
 */
export function visorGleam(): BufferGeometry {
  const rows: Vector3[][] = [];
  const colors: number[] = [];
  const [across, deep] = [24, 7];
  for (let r = 0; r <= deep; r += 1) {
    const v = r / deep;
    const scale = lerp(0.9, 0.7, v);
    const loop = visorLoop(-0.0105, paneDepth(scale) + 0.0008, scale, 120);
    rows.push(Array.from({ length: across + 1 }, (_, i) => loop[(98 + i - 12 + 120) % 120]!));
    for (let i = 0; i <= across; i += 1) {
      const u = i / across;
      const fade = Math.sin(Math.PI * u) ** 1.2 * Math.sin(Math.PI * v) ** 0.8;
      colors.push(1, 1, 1, fade);
    }
  }
  const geometry = gridSurface(rows);
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 4));
  return geometry;
}

/** A direction from the pin at one ear over the head to the other, at an angle around that axis. */
const aroundEars = (lean: number, angle: number): Vector3 =>
  at(Math.cos(lean), Math.sin(lean) * Math.sin(angle), Math.sin(lean) * Math.cos(angle));

/** The front edge of the shade runs along the frame of the visor, a finger above it. */
const frontOf = (lean: number): number =>
  Math.acos(Math.min(0.86, 0.0715 / (0.155 * Math.max(0.1, Math.sin(lean)))));

/**
 * The sunshade, pushed up: a curved plate as thick as a finger that turns on the pins at the ears,
 * as the lid of the house turns over its door. It narrows to an arm at each end.
 */
function addShade(put: Put, form: Field): void {
  const steps = 48;
  const thick = 0.0125;
  const round = 0.0042;
  // Around the cross-section: across the plate from -1 to 1, and up from the hood in meters.
  const section: readonly (readonly [number, number, number])[] = [
    [-1, round, 0],
    [-1, thick - round, 0],
    [-1, thick - round * 0.3, 0.3],
    [-1, thick, 1],
    [-0.66, thick, 0],
    [-0.33, thick, 0],
    [0, thick, 0],
    [0.33, thick, 0],
    [0.66, thick, 0],
    [1, thick, -1],
    [1, thick - round * 0.3, -0.3],
    [1, thick - round, 0],
    [1, round, 0],
    [1, 0, -1],
    [-1, 0, 1],
  ];
  const rows = Array.from({ length: steps + 1 }, (_, i) => {
    const lean = lerp(0.115, Math.PI - 0.115, i / steps);
    const wide = Math.sin(lean);
    const far = reach(form, PIVOT, aroundEars(lean, SHADE.angle), 0, 0.3);
    const per = 1 / Math.max(0.017, far * wide);
    const rear = SHADE.angle + lerp(0.0085, SHADE.half, smoothstep(0.2, 0.85, wide)) * per;
    const front = lerp(SHADE.angle - 0.0085 * per, frontOf(lean), smoothstep(0.42, 0.78, wide));
    return section.map(([across, up, inward]) => {
      const angle = lerp(rear, front, (across + 1) / 2) - inward * round * per;
      const ray = aroundEars(lean, angle);
      // It bridges the hollow of the cloth near the pins and lies on it everywhere else.
      const r = Math.max(reach(form, PIVOT, ray, 0, 0.3), far - 0.006);
      return PIVOT.clone().addScaledVector(ray, r + 0.0015 + up);
    });
  });
  put('hard', orientOutward(gridSurface(rows, { closed: true })), PALETTE.shell);
  // Pull it down by this: a short tab under the front edge.
  const lip = Array.from({ length: 9 }, (_, i) => {
    const lean = Math.PI / 2 + ((i / 8) * 2 - 1) * 0.135;
    const ray = aroundEars(lean, frontOf(lean) - 0.009);
    return PIVOT.clone().addScaledVector(ray, reach(form, PIVOT, ray, 0, 0.3) + 0.0085);
  });
  put(
    'hard',
    rope(lip, (t) => 0.0052 * Math.sin(Math.PI * lerp(0.12, 0.88, t)) ** 0.35, 10),
    PALETTE.accent,
  );
}

type Put = (
  group: string,
  geometry: Parameters<SkinBin['add']>[1],
  paint: Parameters<SkinBin['add']>[2],
) => void;

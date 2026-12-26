import { BufferAttribute, Color, type Mesh, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { pressedField } from '../../kit/hall/lock';
import { Nook, type Triple } from '../../kit/hall/nook';
import { blend, PALETTE, shade } from '../../kit/palette';
import { clamp01, lerp, loftLoops, type PartBin, profileRing, smoothstep } from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import type { SurfaceKit } from '../../kit/surfaces';
import { createLitCloth } from '../house/glow';

/**
 * Linen dries indoors on a world without rain, because its water is worth more than its cloth. A
 * long lean-to of thin skin leans on the ward and shares its warm air. What the sheets give off
 * freezes to the far wall, melts, and runs back into the pipes. At night the wash of the day hangs
 * in its light, and everybody who passes sees how many lie in there.
 */

type Wash = 'sheet' | 'gown' | 'blanket' | 'none';
/** Broad bays for sheets and narrow ones for gowns, from the door to the far end. */
const BAYS: readonly (readonly [width: number, hangs: Wash])[] = [
  [1.95, 'sheet'],
  [1.2, 'gown'],
  [1.95, 'sheet'],
  [1.2, 'none'],
  [2.0, 'blanket'],
];
export const GALLERY = { from: 0.45, to: 0.45 + 8.3, front: -5.3, sill: 0.34 } as const;
/** From the rail down over the shoulder to the sill, as pairs of height and depth. */
const SECTION: readonly (readonly [y: number, z: number])[] = [
  [3.74, -3.14],
  [3.52, -3.72],
  [3.26, -4.22],
  [2.98, -4.64],
  [2.7, -4.94],
  [2.4, -5.12],
  [2.36, -5.135],
  [1.98, -5.22],
  [1.94, -5.225],
  [1.4, -5.28],
  [0.98, -5.3],
  [0.94, -5.3],
  [0.66, -5.3],
  [0.62, -5.3],
  [GALLERY.sill, -5.3],
];
/** The line hangs where a nurse reaches it with her arms raised a little. */
const LINE_METERS = 2.38;
const HEMS: Readonly<Record<Wash, number>> = { sheet: 0.64, blanket: 0.96, gown: 0.96, none: 9 };
/** Places in a bay where the outline of a wash falls, in pairs so that its edge stays sharp. */
const LINES: Readonly<Record<Wash, readonly number[]>> = {
  sheet: [0, 0.05, 0.12, 0.15, 0.27, 0.42, 0.58, 0.73, 0.85, 0.88, 0.95, 1],
  blanket: [0, 0.05, 0.12, 0.15, 0.27, 0.42, 0.58, 0.73, 0.85, 0.88, 0.95, 1],
  gown: [0, 0.07, 0.12, 0.16, 0.26, 0.3, 0.44, 0.56, 0.7, 0.74, 0.84, 0.88, 0.93, 1],
  none: [0, 0.07, 0.2, 0.5, 0.8, 0.93, 1],
};

/**
 * How far the outline of a wash strays from its line: pegs hold it up at both ends, its foot swings
 * out a little, and no hem hangs level.
 */
function stray(wash: Wash, across: number, y: number): readonly [aside: number, up: number] {
  if (wash === 'none' || y > LINE_METERS + 0.1 || y < 0.6) return [0, 0];
  const side = across * 2 - 1;
  const inside = 1 - smoothstep(0.72, 0.9, Math.abs(side));
  const down = clamp01((LINE_METERS - y) / 1.8);
  const sag = -0.075 * (1 - (side / 0.72) ** 2) * (1 - down);
  const hem = 0.05 * Math.sin(across * 13 + wash.length) * smoothstep(0.5, 1, down);
  return [0.05 * side * inside * down + 0.03 * down * inside, inside * (sag + hem)];
}

/** Whether a wash hangs behind a place of its bay. */
function isBehind(wash: Wash, across: number, y: number): boolean {
  if (wash === 'none' || y > LINE_METERS || y < HEMS[wash]) return false;
  const aside = Math.abs(across - 0.5);
  if (wash !== 'gown') return aside < 0.36;
  // Sleeves reach out below the line, and the neck is cut out of its middle.
  if (y > 1.96) return aside < 0.35 && !(aside < 0.06 && y > 2.3);
  return aside < 0.21;
}

const warm = new Color(1, 0.86, 0.64);
const deep = new Color(0.95, 0.5, 0.2);
/** What cloth lets through of the light behind it. */
const shadow = new Color(0.4, 0.32, 0.25);
const rust = new Color(0.62, 0.13, 0.07);

/** The bay at a place from 0 to 1 along the gallery, and how far across it lies. */
function bayAt(u: number): { wash: Wash; across: number } {
  let left = u * (GALLERY.to - GALLERY.from);
  for (const [width, wash] of BAYS) {
    if (left <= width) return { wash, across: left / width };
    left -= width;
  }
  return { wash: 'none', across: 1 };
}

const heightAt = (v: number): number => {
  const row = Math.min(SECTION.length - 1.0001, v * (SECTION.length - 1));
  const i = Math.floor(row);
  return lerp(SECTION[i]![0], SECTION[i + 1]![0], row - i);
};

/** All lines along the gallery, and what hangs behind each. */
function columns(): { x: number; across: number; wash: Wash }[] {
  let x: number = GALLERY.from;
  return BAYS.flatMap(([width, wash], bay) => {
    const own = LINES[wash].slice(bay ? 1 : 0).map((across) => ({
      x: x + across * width,
      across,
      wash,
    }));
    x += width;
    return own;
  });
}

/** Thin skin that swells between the ribs, with the wash of the day as a shade in it. */
export function createGallery(surfaces: SurfaceKit, light: number): Mesh {
  const lines = columns();
  const rows = SECTION.map(([y, z], r) => {
    const loose = Math.sin((Math.PI * r) / (SECTION.length - 1)) ** 0.6;
    const [before, after] = [SECTION[Math.max(0, r - 1)]!, SECTION[Math.min(14, r + 1)]!];
    const out = new Vector3(0, before[1] - after[1], after[0] - before[0]).normalize();
    return lines.map(({ x, across, wash }) => {
      const swell = 0.13 * loose * (1 - Math.abs(across * 2 - 1) ** 3);
      const [aside, up] = stray(wash, across, y);
      return new Vector3(x + aside, y + up, z).addScaledVector(out, swell);
    });
  });
  const long = GALLERY.to - GALLERY.from;
  const mesh = createLitCloth(surfaces, rows, {
    // The same lamps shine through it as through the row above the front rail.
    name: 'skylight',
    color: PALETTE.linen,
    strength: 1.5 * light,
    texels: [336, 112],
    glowAt: (u, v) => {
      const { wash, across } = bayAt(u);
      const y = heightAt(v);
      const aside = Math.abs(across * 2 - 1);
      // One lamp hangs below the ridge of each bay, so the light runs out toward the ribs and the sill.
      const lamp = smoothstep(0.2, 2.9, y) * (1 - 0.6 * smoothstep(2.9, 3.7, y));
      const glow = (0.16 + 0.6 * lamp) * (1 - 0.62 * aside ** 2.6);
      const light = deep
        .clone()
        .lerp(warm, 0.25 + glow)
        .multiplyScalar(glow);
      if (!isBehind(wash, across, y)) return light;
      return light.multiply(wash === 'blanket' ? rust : shadow);
    },
  });
  // By day the wash is only a shade in the skin.
  const { geometry } = mesh;
  const uv = geometry.getAttribute('uv');
  const colors = new Float32Array(uv.count * 3);
  const gray = blend(PALETTE.canvas, PALETTE.webbing, 0.42);
  const skin = shade(PALETTE.canvas, 0.93);
  const red = blend(PALETTE.wool, PALETTE.canvas, 0.45);
  for (let i = 0; i < uv.count; i += 1) {
    const { across, wash } = lines[i % lines.length]!;
    const y = SECTION[Math.floor(i / lines.length)]![0];
    const cloth = wash === 'blanket' ? red : gray;
    // It hangs in folds, and where one touches the skin it shows more clearly.
    const fold = 1 + 0.13 * Math.sin(across * 24 + wash.length);
    (isBehind(wash, across, y) ? shade(cloth, fold) : skin).toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  const material = mesh.material as ReturnType<SurfaceKit['createSurface']>;
  material.color.set(0xffffff);
  material.vertexColors = true;
  // A place along the gallery is not a share of its lines, so the light is laid out in meters.
  for (let i = 0; i < uv.count; i += 1)
    uv.setX(i, (lines[i % lines.length]!.x - GALLERY.from) / long);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** A stiff wall that closes one end. It follows the section and runs into the ward. */
function addEnd(parts: PartBin, x: number, way: 1 | -1): void {
  const outline = [
    ...SECTION.filter((_, i) => ![6, 8, 11, 13].includes(i)),
    [0.02, -5.3],
    [0.02, -4.0],
    [2.2, -3.8],
  ] as const;
  const loop = (grow: number, at: number): Vector3[] =>
    outline.map(
      ([y, z]) => new Vector3(x + way * at, 1.7 + (y - 1.7) * grow, -4.2 + (z + 4.2) * grow),
    );
  parts.add(
    'hard',
    loftLoops([loop(1.03, -0.05), loop(1.03, 0.05), loop(1, 0.08)], {
      capStart: true,
      capEnd: true,
    }),
    PALETTE.shell,
  );
}

/** The way in, just as wide as a cart. */
function addHatch(parts: PartBin): void {
  const at: Triple = [GALLERY.from - 0.08, 1.2, -4.72];
  const nook = new Nook(parts, 'hard', at, -Math.PI / 2);
  nook.add(
    profileRing(
      { width: 0.8, height: 1.72, radius: 0.2, cornerSteps: 5 },
      [
        [0.1, 0],
        [0.1, 0.07],
        [0.05, 0.1],
        [0, 0.08],
        [0, 0.01],
      ],
      (x, y, z) => new Vector3(x, y, z),
      { orient: false },
    ),
    PALETTE.shellDark,
  );
  nook.add(
    profileRing(
      { width: 0.78, height: 1.7, radius: 0.19, cornerSteps: 5 },
      [
        [0, 0],
        [0, 0.04],
        [-0.03, 0.055],
      ],
      (x, y, z) => new Vector3(x, y, z),
      { capEnd: true, orient: false },
    ),
    PALETTE.accent,
  );
  nook.box([0.05, 0.34, 0.06], [0.26, 0, 0.1], PALETTE.shellDark, 0.015);
  // A tread, because the floor of the ward lies higher than the yard.
  nook.box([1.0, 0.16, 0.5], [0, -1.12, 0.3], PALETTE.fitting, 0.03);
}

export function addGallery(parts: PartBin, footing: Footing): void {
  const hard = new Nook(parts, 'hard');
  const { from, to, front, sill } = GALLERY;
  const middle = (from + to) / 2;
  addEnd(parts, from, -1);
  addEnd(parts, to, 1);
  addHatch(parts);
  const far = new Nook(parts, 'hard', [to + 0.08, 1.45, -4.62], Math.PI / 2);
  pressedField(far, [0.8, 1.7], [0, 0, 0], PALETTE.shell, 0.18);
  hard.box([to - from, sill + 0.06, 0.2], [middle, sill / 2 - 0.03, front], PALETTE.shell, 0.03);
  hard.box([to - from, 0.07, 0.27], [middle, sill, front], PALETTE.shellDark, 0.025);
  let x: number = from;
  for (const [width] of [[0], ...BAYS] as (readonly [number])[]) {
    x += width;
    hard.cord(
      SECTION.filter((_, i) => ![6, 8, 11, 13].includes(i)).map(([y, z]): Triple => [
        x,
        y,
        z - 0.01,
      ]),
      0.052,
      PALETTE.shellDark,
      7,
    );
  }
  contactShade(parts, boxLoop(new Vector3(middle, 0, -4.7), to - from, 1.2, 0.05), {
    reachMeters: 0.5,
    strength: footing === 'deck' ? 0.5 : 0.72,
    detail: 0.35,
    steps: 3,
  });
}

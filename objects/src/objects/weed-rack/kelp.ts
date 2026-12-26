/**
 * Weed that people eat, drawn as a plant: a holdfast that once held on to a hull, stems, bladders that
 * lift it toward the light, and long blades with ruffled edges. Both sides of a blade are drawn, each
 * facing its own way.
 */
import { type Color, type Mesh, Vector3 } from 'three';
import type { BuildContext } from '../../contract';
import { blend, PALETTE, shade } from '../../kit/palette';
import { SEA } from '../../kit/sea';
import {
  gridSurface,
  lerp,
  loftLoops,
  type Paint,
  type PartBin,
  smoothstep,
} from '../../kit/shapes';

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** The group that all of this goes to. It shines a little while it is wet. */
export const WEED = 'weed';

/** Tones from the sea to the pantry. Dry weed turns pale and grows a bloom of its own salt. */
const WET = shade(blend(PALETTE.leafDark, PALETTE.woodDark, 0.46), 0.82);
const DRY = blend(blend(PALETTE.leaf, PALETTE.ballast, 0.62), PALETTE.canvas, 0.16);

/** Tone of weed: 0 just out of the water, 1 dry. */
export function weedTone(dry: number, luck = 0.5): Color {
  return blend(WET, DRY, dry).multiplyScalar(lerp(0.78, 1.24, luck));
}

export interface Blade {
  /** Its middle line, from the stem to the tip. */
  path: readonly Vector3[];
  /** Which way its flat side looks at the stem, before it twists. */
  facing: Vector3;
  /** Width at its widest place. */
  width: number;
  dry: number;
  /** How far its edges rise and fall. Dry ones curl more. */
  ruffle?: number;
  twist?: number;
  /** Width at its start, as a share of its widest place: 1 where a blade is folded over something. */
  neck?: number;
  /** How much of its length the sea has torn off on one side of the tip, up to a half. */
  torn?: number;
}

/** Width of a strap along its length: soon as wide as it gets, and a little less toward the tip. */
const girth = (share: number, neck: number): number =>
  lerp(neck, 1, smoothstep(0, 0.22, share)) * (1 - 0.45 * smoothstep(0.7, 1, share));

/** One long strap of weed with a thick middle and ruffled edges, and an end that waves have torn. */
export function blade(parts: PartBin, shape: Blade, random: () => number): void {
  const { path, facing, width, dry, ruffle = 0.016 + 0.006 * dry, twist = 0, neck = 0.4 } = shape;
  const { torn = 0.06 + 0.16 * random() } = shape;
  const last = path.length - 1;
  const [phase, pace, luck] = [random() * 6.28, lerp(2.5, 3.0, random()), random()];
  const sections = path.map((point, i) => {
    const share = i / last;
    const along = path[Math.min(last, i + 1)]!.clone()
      .sub(path[Math.max(0, i - 1)]!)
      .normalize();
    const front = facing.clone().addScaledVector(along, -facing.dot(along)).normalize();
    front.applyAxisAngle(along, twist * share);
    const across = along.clone().cross(front);
    const half =
      (width / 2) *
      girth(share, neck) *
      (1 + 0.16 * Math.sin(phase * 2 + i * 2.7) * Math.min(1, share * 3));
    const wave = ruffle * smoothstep(0.02, 0.25, share) * Math.min(1, half * 40);
    const edge = (side: number, turn: number): Vector3 =>
      point
        .clone()
        .addScaledVector(across, side * half)
        .addScaledVector(front, wave * Math.sin(phase + i * pace + turn));
    const thick = 0.005;
    return {
      left: edge(-1, 0),
      right: edge(1, 1.9),
      over: point.clone().addScaledVector(front, thick),
      under: point.clone().addScaledVector(front, -thick),
    };
  });
  // The tip runs out at a slant, and its short side is as good as a tear.
  const [end, before] = [sections[last]!, sections[last - 1]!];
  const side = luck > 0.5 ? 'left' : 'right';
  end[side].lerp(before[side], Math.min(0.9, torn * last));
  const tone = weedTone(dry, luck);
  const pale = blend(tone, SEA.salt, 0.05 + 0.3 * dry);
  /** The middle rib is thick and light comes through the edges, so they differ even in flat light. */
  const paint: Paint = (_p, _n, index) => {
    const share = Math.floor(index / 3) / last;
    const isRib = index % 3 === 1;
    const color = isRib ? shade(tone, 0.72) : blend(tone, pale, 0.4 + 0.6 * share);
    return color.multiplyScalar(lerp(0.86, 1.12, share));
  };
  parts.add(WEED, gridSurface(sections.map((s) => [s.left, s.over, s.right])), paint);
  // The back is cut into the same triangles, or it would come through the front where a blade twists.
  // It is paler, because light comes through a blade.
  const back = gridSurface(
    sections.map((s) => [s.left, s.under, s.right]),
    { flip: true },
  );
  parts.add(WEED, back, (_p, _n, index) =>
    blend(tone, pale, 0.3).multiplyScalar(lerp(0.95, 1.25, Math.floor(index / 3) / last)),
  );
}

/** A bladder full of gas, as big as a plum. */
export function bladder(
  parts: PartBin,
  at: Vector3,
  along: Vector3,
  radius: number,
  tone: Color,
): void {
  const axis = along.clone().normalize();
  let side = axis.clone().cross(v3(0, 0, 1));
  if (side.lengthSq() < 0.1) side = axis.clone().cross(v3(1, 0, 0));
  side.normalize();
  const other = axis.clone().cross(side);
  const ring = (r: number, h: number): Vector3[] =>
    Array.from({ length: 5 }, (_, k) => {
      const angle = (k / 5) * Math.PI * 2;
      return at
        .clone()
        .addScaledVector(axis, h * radius)
        .addScaledVector(side, Math.cos(angle) * r * radius)
        .addScaledVector(other, Math.sin(angle) * r * radius);
    });
  const skin = gridSurface([ring(0.12, -1.5), ring(0.86, -0.6), ring(0.9, 0.5), ring(0.1, 1.3)], {
    closed: true,
  });
  parts.add(WEED, outward(skin, at), tone);
}

/** The claw with which it held on. People leave it on, because the cord finds a hold there. */
export function holdfast(
  parts: PartBin,
  at: Vector3,
  down: Vector3,
  size: number,
  tone: Color,
): void {
  const axis = down.clone().normalize();
  const side = axis
    .clone()
    .cross(v3(0.3, 0.1, 1))
    .normalize();
  const other = axis.clone().cross(side);
  const sides = 6;
  const ring = (r: number, h: number, claw: number): Vector3[] =>
    Array.from({ length: sides }, (_, k) => {
      const angle = (k / sides) * Math.PI * 2;
      const reach = r * (k % 2 === 0 ? 1 + claw : 1 - claw);
      return at
        .clone()
        .addScaledVector(axis, (h + (k % 2 === 0 ? claw * 0.35 : 0)) * size)
        .addScaledVector(side, Math.cos(angle) * reach * size)
        .addScaledVector(other, Math.sin(angle) * reach * size);
    });
  const skin = loftLoops([ring(0.3, -0.7, 0), ring(0.62, -0.1, 0.1), ring(0.8, 0.45, 0.38)], {
    capStart: true,
    capEnd: true,
  });
  parts.add(WEED, skin, (_p, n) => shade(tone, 0.8 + 0.3 * Math.max(0, n.y)));
}

function outward(
  skin: ReturnType<typeof gridSurface>,
  inside: Vector3,
): ReturnType<typeof gridSurface> {
  const position = skin.getAttribute('position');
  const normal = skin.getAttribute('normal');
  let sum = 0;
  for (let i = 0; i < position.count; i += 1)
    sum += new Vector3()
      .fromBufferAttribute(position, i)
      .sub(inside)
      .dot(new Vector3().fromBufferAttribute(normal, i));
  if (sum >= 0) return skin;
  const index = Array.from(skin.index!.array);
  for (let i = 0; i < index.length; i += 3)
    [index[i + 1], index[i + 2]] = [index[i + 2]!, index[i + 1]!];
  skin.setIndex(index);
  skin.computeVertexNormals();
  return skin;
}

/** The mesh of all weed in a bin, or nothing if there is none. */
export function weedMesh(parts: PartBin, { surfaces }: BuildContext, wet = 1): Mesh | null {
  if (!parts.count()[WEED]) return null;
  const surface = surfaces.createSurface({
    vertexColors: true,
    color: 0xffffff,
    dust: 0,
    variation: 0.08,
    // Below 0.38, the page lets hardly any salt settle: nothing dries on what still drips.
    roughness: lerp(0.9, 0.34, wet),
  });
  return parts.mesh(WEED, surface);
}

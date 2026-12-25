import { Color, Matrix4, type Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { crateShell, grabRail, type Space } from '../../objects/src/kit/hard-parts';
import { blend, PALETTE, shade } from '../../objects/src/kit/palette';
import { gridSurface, lerp, type PartBin, softBox } from '../../objects/src/kit/shapes';
import { boxLoop, contactShade } from '../../objects/src/kit/soft-parts';
import { lump } from '../hall-parts/lump';
import { Nook } from '../hall-parts/nook';
import { roofPad } from '../hall-parts/pad';
import { plainFoot, plainStrut } from '../hall-parts/plain';
import { plainLip, v } from '../power-kit/plain';
import { MELTER, melterPlace } from './form';

const ICE = new Color(0xa9c4cc);
const MUD = new Color(0x8a6a50);
export const MELT_LAMP = melterPlace(0, -0.55, 0.3);

/** Ice from below the ground is never clean. */
const dirty = (tone: number): Color =>
  blend(shade(ICE, 0.86 + 0.24 * tone), MUD, 0.06 + 0.62 * tone ** 3);

/** A warm crate that takes ice at one end and gives brown water at the other. */
export function addMelter(
  parts: PartBin,
  footing: Footing,
  load: number,
  random: () => number,
): void {
  const { width, height, depth, heading, lift } = MELTER;
  const space: Space = melterPlace;
  crateShell(parts, {
    at: space,
    groups: { lining: 'melt' },
    width,
    height,
    depth,
    radius: 0.36,
    recess: depth - 0.2,
    hoops: [-0.95],
  });
  roofPad(parts, {
    space,
    width,
    height,
    radius: 0.36,
    from: -1.35,
    to: 1.18,
    straps: 3,
    drop: 0.95,
  });
  const inside = (at: Vector3): Vector3 => space(at.x, at.y, at.z);
  // Bars with warmth below them, and the ice that lies on top.
  parts.add(
    'melt',
    softBox([2.5, 0.05, 0.05], [0, 0, 0], 0).applyMatrix4(matrixOf(space, 0, -0.6, 1.2)),
    PALETTE.fitting,
  );
  for (let i = 0; i < 9; i += 1)
    parts.add(
      'melt',
      softBox([0.06, 0.08, 2.5], [0, 0, 0], 0).applyMatrix4(
        matrixOf(space, -1.1 + i * 0.275, -0.6, 0.05),
      ),
      PALETTE.fitting,
    );
  for (let i = 0; i < 3; i += 1)
    parts.add(
      'warm',
      softBox([0.5, 0.04, 1.9], [0, 0, 0], 0).applyMatrix4(
        matrixOf(space, -0.75 + i * 0.75, -0.98, 0.1),
      ),
      PALETTE.linen,
    );
  for (let i = 0; i < 16; i += 1) {
    const u = random();
    const at = inside(
      v(
        lerp(-0.92, 0.92, (i % 4) / 3) * (i < 8 ? 1 : 0.72),
        -0.38 + 0.26 * Math.floor(i / 8) * (0.6 + 0.4 * u),
        lerp(-0.8, 0.95, (Math.floor(i / 4) % 2) * 0.55 + 0.45 * u),
      ),
    );
    parts.add('melt', lump(at, 0.66 + 0.14 * random(), random), dirty(random() * 0.7));
  }
  // The lid is the ramp over which the blocks are pushed in.
  const ramp = new Nook(parts, 'hard', MELTER_FOOT.toArray(), [0, heading, 0]).nook(
    [0, 0, 0],
    [0.16, 0, 0],
  );
  ramp.box([2.5, 0.08, 1.9], [0, -0.02, 0.98], PALETTE.shell, 0.03);
  for (let i = 0; i < 7; i += 1)
    ramp.bar([-1.12, 0.07, 0.2 + i * 0.27], [1.12, 0.07, 0.2 + i * 0.27], 0.05, PALETTE.steel, 8);
  for (const side of [-1, 1]) {
    ramp.box([0.09, 0.2, 1.92], [side * 1.24, 0.08, 0.98], PALETTE.shellDark, 0.02);
    plainStrut(
      parts,
      space(side * 1.38, 0.35, depth / 2),
      ramp.place([side * 1.24, 0.16, 1.2]),
      0.022,
    );
    plainFoot(
      parts,
      footing,
      space(side * (width / 2 + 0.12), -lift - height / 2, -0.7).setY(0),
      0.5,
    );
    plainFoot(
      parts,
      footing,
      space(side * (width / 2 + 0.12), -lift - height / 2, 0.8).setY(0),
      0.5,
    );
    parts.add(
      'hard',
      softBox([0.2, lift + 0.12, depth - 0.3], [0, 0, 0], 0.02).applyMatrix4(
        matrixOf(space, side * 0.95, -height / 2 - lift / 2, 0),
      ),
      PALETTE.fitting,
    );
  }
  grabRail(parts, {
    at: {
      position: space(width / 2 + 0.01, 0.1, 1.05),
      facing: space(1, 0, 0).sub(space(0, 0, 0)),
    },
    length: 0.6,
    detail: 0.5,
  });
  const loop = boxLoop(v(MELTER.x, 0, MELTER.z), width - 0.1, depth - 0.1, 0.3, heading);
  contactShade(parts, loop, { reachMeters: 0.5, strength: 0.75, detail: 0.3, steps: 3 });
  plainLip(parts, footing, loop, { height: 0.1, reach: 0.5, seed: 2 });
  addHeap(parts, footing, load, random);
}

const MELTER_FOOT = melterPlace(0, -MELTER.height / 2 + 0.08, MELTER.depth / 2 + 0.02);

/** Blocks as they were cut, thrown down in front of the ramp. */
function addHeap(parts: PartBin, footing: Footing, load: number, random: () => number): void {
  const center = v(-7.6, 0, 4.25);
  const radius = 1.65;
  const tall = 0.55 + 0.75 * load;
  const heightAt = (r: number): number => tall * Math.max(0, 1 - r) ** 0.9;
  const sides = 40;
  if (footing !== 'deck')
    parts.add(
      'canvas',
      gridSurface(
        [0.02, 0.3, 0.6, 0.8, 0.94].map((r) =>
          Array.from({ length: sides }, (_, i) => {
            const angle = (i / sides) * Math.PI * 2;
            const reach = r * radius * (1 + 0.1 * Math.sin(angle * 3));
            return v(
              center.x + Math.cos(angle) * reach,
              r > 0.9 ? -0.05 : heightAt(r) * 0.7,
              center.z + Math.sin(angle) * reach,
            );
          }),
        ),
        { closed: true, flip: true },
      ),
      blend(MUD, ICE, 0.2),
    );
  const count = Math.round(34 + 34 * load);
  for (let i = 0; i < count; i += 1) {
    const r = Math.sqrt((i + 0.5) / count);
    const angle = i * 2.39996;
    const size = 0.38 + 0.4 * random() * (1 - 0.4 * r);
    parts.add(
      'canvas',
      lump(
        v(
          center.x + Math.cos(angle) * r * radius,
          heightAt(r) * 0.8 + size * 0.16,
          center.z + Math.sin(angle) * r * radius,
        ),
        size,
        random,
      ),
      dirty(random()),
    );
  }
}

/** Places a box that was made around the origin into a crate. */
function matrixOf(space: Space, x: number, y: number, z: number) {
  const origin = space(x, y, z);
  const [right, up, out] = [v(1, 0, 0), v(0, 1, 0), v(0, 0, 1)].map((way) =>
    space(x + way.x, y + way.y, z + way.z).sub(origin),
  );
  return new Matrix4().makeBasis(right!, up!, out!).setPosition(origin);
}

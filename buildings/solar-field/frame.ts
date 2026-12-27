import { Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { PALETTE, shade } from '../../objects/src/kit/palette';
import { chamferedOutline, lerp, type PartBin } from '../../objects/src/kit/shapes';
import { sweepFrames } from '../../objects/src/kit/soft-strap';
import { plainBag, plainPlate, thinTube, v } from '../power-kit/plain';
import type { RowForm } from './form';

const X = new Vector3(1, 0, 0);
const SPINE_RADIUS = 0.058;

/** Where the spine ends in the last frame. */
function mastHead(form: RowForm): Vector3 {
  const [end, before] = [form.spine(form.bays), form.spine(form.bays - 1)];
  return end.addScaledVector(end.clone().sub(before).normalize(), 0.3);
}

/** The dark line along the upper edge: lengths of tube that were pushed together one by one. */
export function addSpine(parts: PartBin, form: RowForm): void {
  const steps = Math.round(form.bays / 2);
  const path = Array.from({ length: steps + 1 }, (_, i) => form.spine((i / steps) * form.bays));
  path.push(mastHead(form));
  const first = path[0]!.clone().setX(form.start + 0.1);
  parts.add('hard', thinTube([first, ...path.slice(1)], SPINE_RADIUS, 6), PALETTE.shellDark);
  for (const rib of form.frames) {
    const middle = form.spine(rib);
    const along = form
      .spine(rib - 0.2)
      .sub(form.spine(rib))
      .normalize();
    parts.add(
      'hard',
      thinTube(
        [middle.clone().addScaledVector(along, -0.2), middle.clone().addScaledVector(along, 0.2)],
        SPINE_RADIUS + 0.022,
        7,
      ),
      PALETTE.fitting,
    );
  }
}

/** A frame of two legs: one below the sail, and one behind it that holds it up. */
export function addFrames(parts: PartBin, form: RowForm, footing: Footing, seed: number): void {
  for (const [index, rib] of form.frames.entries()) {
    const { low, high } = form.edges(rib);
    const spine = form.spine(rib);
    const down = low.clone().sub(high).normalize();
    const reach = (low.y - 0.05) / -down.y;
    const foot = low.clone().addScaledVector(down, reach);
    const below = form.normal(rib).multiplyScalar(-0.055);
    const isLast = index === form.frames.length - 1;
    if (isLast) addEndFrame(parts, form, foot);
    else
      parts.add(
        'hard',
        thinTube([foot.clone().add(below), spine.clone().add(below)], 0.038, 7),
        PALETTE.shellDark,
      );
    // Its head is a sleeve on the spine; its foot is pushed out until the sail is tight.
    const back = spine
      .clone()
      .add(v(0.16, 0, -(0.35 + 0.34 * spine.y)))
      .setY(0.03);
    parts.add('hard', thinTube([spine, back], 0.034, 7), PALETTE.shellDark);
    plainPlate(parts, footing, back, 0.19, 9);
    // A strap from the head to the ground behind keeps the wind from lifting it.
    const anchor = back.clone().add(v(-0.1, 0, -0.85));
    parts.add('canvas', thinTube([spine, anchor], 0.013, 4), PALETTE.webbing);
    plainPlate(parts, footing, anchor, 0.1, 6, false);
    // Elsewhere a bag hides it.
    if (footing === 'deck') plainPlate(parts, footing, foot, 0.16, 8);
    const s = seed + index * 1.7;
    plainBag(parts, footing, {
      from: foot.clone().add(v(-0.52 + 0.06 * Math.sin(s), 0, 0.02)),
      to: foot.clone().add(v(0.5 + 0.06 * Math.cos(s), 0, 0.02 + 0.05 * Math.sin(s * 2))),
      press: 0.5,
      seed: s,
      height: 0.34,
      depth: 0.5,
      detail: [6, 8],
    });
  }
}

/** The last frame is a mast of its own. It bends like a bow under the pull of the row. */
function addEndFrame(parts: PartBin, form: RowForm, foot: Vector3): void {
  // Its bow is deepest above the middle, and its tip leans on over the end of the spine.
  const bow = (t: number): number => 1.7 * (t / 1.35) * (1 - t / 1.35);
  const head = mastHead(form).add(v(bow(1), 0, 0));
  const steps = 8;
  const path = Array.from({ length: steps + 1 }, (_, i) => {
    const t = (i / steps) * 1.13;
    const p = foot.clone().lerp(head, t);
    return p.setX(p.x - bow(t));
  });
  const alongMast = (t: number): Vector3 => {
    const at = (t / 1.13) * steps;
    const i = Math.min(steps - 1, Math.floor(at));
    return path[i]!.clone().lerp(path[i + 1]!, at - i);
  };
  // One cord from strap to mast and back pulls the end of the sail out flat.
  if (form.drawn === form.bays) {
    const cord = Array.from({ length: 13 }, (_, i) => {
      const t = lerp(0.16, 0.97, i / 12);
      const { low, high } = form.edges(form.bays);
      return i % 2 === 0
        ? alongMast(t)
        : low.lerp(high, (t - 0.1) / 0.9).setX(form.x(form.bays) - 0.02);
    });
    parts.add('canvas', thinTube(cord, 0.009, 4), PALETTE.rope);
  }
  const frames = path.map((origin, i) => {
    const along = path[Math.min(steps, i + 1)]!.clone()
      .sub(path[Math.max(0, i - 1)]!)
      .normalize();
    const side = X.clone().addScaledVector(along, -X.dot(along)).normalize();
    return { origin, side, up: along.clone().cross(side) };
  });
  parts.add('hard', sweepFrames(frames, chamferedOutline(0.15, 0.17, 0.035)), (_p, n) =>
    shade(PALETTE.shellDark, Math.abs(n.x) > 0.4 && Math.abs(n.x) < 0.9 ? 1.6 : 1),
  );
}

/** Two stays hold the last frame against the pull of the whole row. */
export function addStays(parts: PartBin, form: RowForm, footing: Footing): void {
  const top = mastHead(form).add(v(-0.09, 0.2, -0.12));
  for (const z of [1.5, -2.7]) {
    const at = v(form.x(form.bays) - 1.6, 0, z);
    parts.add('canvas', thinTube([top, at], 0.016, 4), PALETTE.webbing);
    plainPlate(parts, footing, at, 0.15, 8);
    const toward = top.clone().sub(at).normalize();
    parts.add(
      'fittings',
      thinTube(
        [at.clone().addScaledVector(toward, 1), at.clone().addScaledVector(toward, 1.34)],
        0.03,
        6,
      ),
      PALETTE.fitting,
    );
  }
}

import { Matrix4, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { lerp, rod, rope, softBox, turned } from '../../kit/shapes';
import type { GroundAt } from '../../kit/soft-parts';
import { slabs, sleepers } from '../../kit/worn';
import type { Airlock } from './traits';

/**
 * The back of the hill. Whoever lives below has no window, so a mirror on the slope follows the sun
 * and throws its light into a cowl over the crest. A round hatch is the second way out, for the day
 * on which the first one does not open. Both are used, and the ways to them are worn.
 */
export function addBackOfHill(airlock: Airlock, heightAt: GroundAt): void {
  addCowl(airlock, heightAt);
  addMirror(airlock, heightAt);
  addSecondWayOut(airlock, heightAt);
  const up = [
    [0.5, -7],
    [0.62, -6.3],
    [0.5, -5.7],
    [0.3, -5.1],
  ] as const;
  sleepers(airlock.parts, heightAt, up, { count: 6, width: 0.82 });
  // Both ways meet on the plain, where a few slabs are enough.
  slabs(
    airlock.parts,
    [
      [HATCH.x + 0.02, HATCH.mouth - 0.55],
      [HATCH.x + 0.22, HATCH.mouth - 1.15],
      [-1.0, -7.4],
      [-0.2, -7.42],
    ],
    { size: [0.7, 0.46], top: 0.055 },
  );
}

const COWL = { x: -0.34, z: -3.05 } as const;
const MIRROR = { x: -0.42, z: -4.95, radius: 0.86 } as const;
const HATCH = { x: -1.95, mouth: -6.05, radius: 0.6 } as const;

/** Where the mirror throws the light. */
const mouthOf = (heightAt: GroundAt): Vector3 =>
  new Vector3(COWL.x, heightAt(COWL.x, COWL.z) + 0.74, COWL.z - 0.42);

/** A light well with a bent head: its mouth looks at the mirror, so no sand falls in. */
function addCowl({ parts }: Airlock, heightAt: GroundAt): void {
  const ground = heightAt(COWL.x, COWL.z);
  const mouth = mouthOf(heightAt);
  const bend = Array.from({ length: 9 }, (_, i) => {
    const angle = (i / 8) * (Math.PI / 2);
    return new Vector3(
      COWL.x,
      mouth.y - 0.36 + 0.36 * Math.sin(angle),
      COWL.z - 0.36 * (1 - Math.cos(angle)),
    );
  });
  const path = [new Vector3(COWL.x, ground - 0.2, COWL.z), ...bend, mouth];
  parts.add(
    'hard',
    rope(path, (t) => lerp(0.27, 0.42, Math.max(0, t - 0.3) / 0.7), 20),
    shade(PALETTE.shell, 1.06),
  );
  parts.add(
    'hard',
    turned(
      [
        [0.44, 0],
        [0.44, 0.07],
        [0.36, 0.13],
        [0.3, 0.13],
      ],
      [COWL.x, ground - 0.03, COWL.z],
      20,
    ),
    PALETTE.shellDark,
  );
  // The lip, and the lens behind it, which is full of sky.
  const lookBack = new Matrix4()
    .makeRotationX(-Math.PI / 2)
    .setPosition(mouth.clone().setZ(mouth.z - 0.02));
  const head = [
    [
      PALETTE.shellDark,
      [
        [0.4, -0.05],
        [0.475, -0.03],
        [0.48, 0.05],
        [0.43, 0.075],
        [0.385, 0.05],
      ],
    ],
    [
      blend(PALETTE.lining, PALETTE.linen, 0.6),
      [
        [0.39, 0.02],
        [0.3, 0.055],
        [0.16, 0.075],
        [0.04, 0.08],
      ],
    ],
  ] as const;
  for (const [paint, outline] of head)
    parts.add('hard', turned(outline, [0, 0, 0], 24).applyMatrix4(lookBack), paint);
}

/** A mirror pressed from a tank end, on a fork that turns with the sun. */
function addMirror({ parts }: Airlock, heightAt: GroundAt): void {
  const { x, z, radius } = MIRROR;
  const ground = heightAt(x, z);
  const center = new Vector3(x, ground + 1.62, z);
  // Halfway between the sun of the morning and the mouth of the cowl.
  const toMouth = mouthOf(heightAt).sub(center).normalize();
  const face = toMouth.add(new Vector3(-0.42, 0.72, 0.34).normalize()).normalize();
  const side = new Vector3(0, 1, 0).cross(face).normalize();
  const own = new Matrix4().makeBasis(side, face, side.clone().cross(face)).setPosition(center);
  const put = (outline: [number, number][], paint = PALETTE.shell, group = 'hard'): void => {
    parts.add(group, turned(outline, [0, 0, 0], 28).applyMatrix4(own), paint);
  };
  put(
    [
      [0.1, -0.2],
      [radius * 0.5, -0.155],
      [radius * 0.86, -0.05],
      [radius, 0.03],
    ],
    shade(PALETTE.shell, 0.98),
  );
  put(
    [
      [radius - 0.05, 0.015],
      [radius + 0.03, 0.01],
      [radius + 0.03, 0.06],
      [radius - 0.05, 0.065],
    ],
    PALETTE.shellDark,
  );
  put(
    [
      [radius - 0.03, 0.045],
      [radius * 0.6, 0.01],
      [0.02, -0.01],
    ],
    blend(PALETTE.shellInside, PALETTE.linen, 0.75),
    'fittings',
  );
  addMirrorBack(parts, own, radius);
  addFork(parts, center, side, ground, heightAt);
}

type Parts = Airlock['parts'];

/** Ribs keep the sheet true, and a weight on an arm lets one hand turn it. */
function addMirrorBack(parts: Parts, own: Matrix4, radius: number): void {
  const at = (r: number, y: number, angle: number): Vector3 =>
    new Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r).applyMatrix4(own);
  for (let i = 0; i < 6; i += 1) {
    const angle = ((i + 0.5) / 6) * Math.PI * 2;
    parts.add(
      'hard',
      rope(
        [at(0.08, -0.24, angle), at(radius * 0.5, -0.19, angle), at(radius, 0, angle)],
        (t) => lerp(0.045, 0.026, t),
        6,
      ),
      PALETTE.shellDark,
    );
  }
  const ring = Array.from({ length: 24 }, (_, i) =>
    at(radius * 0.52, -0.195, (i / 24) * Math.PI * 2),
  );
  parts.add('hard', rope(ring, 0.026, 6, true), PALETTE.shellDark);
  const [root, end] = [at(0, -0.2, 0), at(0, -0.78, 0)];
  parts.add('hard', rod(root, end, 0.035, 8), PALETTE.shellDark);
  const weight = own.clone().setPosition(end);
  parts.add(
    'hard',
    softBox([0.3, 0.2, 0.22], [0, 0, 0], 0.045).applyMatrix4(weight),
    PALETTE.ballast,
  );
}

/** A fork on a mast, and three legs that the slope does not carry away. */
function addFork(
  parts: Parts,
  center: Vector3,
  side: Vector3,
  ground: number,
  heightAt: GroundAt,
): void {
  const { radius } = MIRROR;
  const neck = center.clone().setY(ground + 0.62);
  const arms = [-1, 1].map((hand) => center.clone().addScaledVector(side, hand * (radius + 0.1)));
  const low = arms.map((end) =>
    end
      .clone()
      .lerp(neck, 0.45)
      .setY(neck.y + 0.24),
  );
  parts.add(
    'hard',
    rope(
      [
        arms[0]!,
        arms[0]!.clone().setY(center.y - 0.4),
        low[0]!,
        neck,
        low[1]!,
        arms[1]!.clone().setY(center.y - 0.4),
        arms[1]!,
      ],
      0.045,
      8,
    ),
    PALETTE.shellDark,
  );
  for (const [i, hand] of [-1, 1].entries())
    parts.add(
      'fittings',
      rod(
        arms[i]!.clone().addScaledVector(side, hand * 0.07),
        arms[i]!.clone().addScaledVector(side, -hand * 0.14),
        0.07,
        10,
      ),
      PALETTE.steel,
    );
  parts.add('hard', rod(neck.clone().setY(ground - 0.2), neck, 0.085, 12), PALETTE.shellDark);
  parts.add(
    'hard',
    turned(
      [
        [0.2, -0.1],
        [0.2, 0.05],
        [0.09, 0.12],
      ],
      [center.x, ground, center.z],
      14,
    ),
    PALETTE.shellInside,
  );
  for (let i = 0; i < 3; i += 1) {
    const angle = 0.5 + (i / 3) * Math.PI * 2;
    const [x, z] = [center.x + Math.cos(angle) * 0.72, center.z + Math.sin(angle) * 0.72];
    const foot = new Vector3(x, heightAt(x, z), z);
    parts.add('hard', rod(neck.clone().setY(ground + 0.5), foot, 0.035, 7), PALETTE.shellDark);
    parts.add(
      'hard',
      softBox([0.3, 0.09, 0.3], [x, foot.y + 0.01, z], 0.025, [0, angle, 0]),
      PALETTE.shellInside,
    );
  }
}

/** A ring of a ship's tunnel under the slope, with a round lid that opens from both sides. */
function addSecondWayOut({ parts }: Airlock, heightAt: GroundAt): void {
  const { x, mouth, radius } = HATCH;
  const y = radius - 0.12;
  const out = new Matrix4().makeRotationX(-Math.PI / 2).setPosition(x, y, mouth);
  const put = (outline: [number, number][], paint = PALETTE.shell, sides = 28): void => {
    parts.add('hard', turned(outline, [0, 0, 0], sides).applyMatrix4(out), paint);
  };
  // Hoops stand closer toward the mouth, where the soil lets go of the sheet.
  put(
    [
      [radius, -1.75],
      [radius, 0],
    ],
    shade(PALETTE.shell, 1.05),
  );
  for (const at of [-0.95, -0.48, -0.2])
    put(
      [
        [radius, at - 0.045],
        [radius + 0.045, at - 0.03],
        [radius + 0.045, at + 0.03],
        [radius, at + 0.045],
      ],
      PALETTE.shellDark,
    );
  put(
    [
      [radius - 0.02, -0.06],
      [radius + 0.1, -0.05],
      [radius + 0.1, 0.05],
      [radius + 0.05, 0.085],
      [radius - 0.06, 0.085],
    ],
    PALETTE.shellDark,
  );
  // The lid is dished against the pressure from inside, with two pressed rings.
  put(
    [
      [radius - 0.05, 0.05],
      [radius - 0.07, 0.12],
      [radius - 0.14, 0.15],
      [radius - 0.19, 0.125],
      [radius - 0.25, 0.165],
      [0.16, 0.205],
      [0.05, 0.21],
    ],
    PALETTE.shellInside,
  );
  const wheel = Array.from({ length: 16 }, (_, i) => {
    const angle = (i / 16) * Math.PI * 2;
    return new Vector3(Math.cos(angle) * 0.17, 0.29, Math.sin(angle) * 0.17).applyMatrix4(out);
  });
  parts.add('hard', rope(wheel, 0.02, 6, true), PALETTE.accent);
  for (const turn of [0.4, 0.4 + Math.PI / 2]) {
    const [cos, sin] = [Math.cos(turn) * 0.17, Math.sin(turn) * 0.17];
    parts.add(
      'hard',
      rod(
        new Vector3(cos, 0.285, sin).applyMatrix4(out),
        new Vector3(-cos, 0.285, -sin).applyMatrix4(out),
        0.014,
        6,
      ),
      PALETTE.accent,
    );
  }
  parts.add(
    'hard',
    softBox([0.12, 0.42, 0.16], [x - radius - 0.06, y, mouth - 0.05], 0.03),
    PALETTE.shellDark,
  );
  // Soil that slides down the slope is kept off the sill by two boards.
  for (const side of [-1, 1]) {
    const [px, pz] = [x + side * (radius + 0.22), mouth + 0.12];
    const top = heightAt(px, pz) + 0.15;
    parts.add(
      'hard',
      softBox([0.07, top + 0.4, 0.95], [px + side * 0.06, top / 2 - 0.2, pz - 0.1], 0.02, [
        0,
        -side * 0.22,
        side * 0.08,
      ]),
      side < 0 ? PALETTE.shellInside : shade(PALETTE.shell, 1.15),
    );
  }
}

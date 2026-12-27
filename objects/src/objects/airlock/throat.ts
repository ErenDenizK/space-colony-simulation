import { Color, Vector3 } from 'three';
import { grabRail, jackFoot } from '../../kit/hard-parts';
import { PALETTE, wornEdges } from '../../kit/palette';
import {
  button,
  chamferedOutline,
  gridSurface,
  lerp,
  type PartBin,
  profileRing,
  rod,
  smoothstep,
  softBox,
  sweepInPlane,
} from '../../kit/shapes';
import {
  circleLoop,
  clampRing,
  contactShade,
  type GroundAt,
  quilt,
  type Spot,
  strap,
} from '../../kit/soft-parts';
import { type AirlockForm, CRATE, evenBend, FLAP_LENGTH, HOOPS, JOINT } from './form';
import { film } from './shade';
import { lidOf } from './shell';
import { CHAMBER } from './suit';
import type { Airlock } from './traits';

const BEAM = { width: 0.1, height: 0.09 };
/** Middle of the spine above the roof: it stands on the hoops and holds the blanket down. */
const RISE = 0.105;

const at = (y: number, z: number): Vector3 => new Vector3(0, y, z);

/**
 * The spine, in two pieces with a joint above the front rim: one lies on the canopy and carries it,
 * the other runs over the roof and falls with the throat. Folded, the joint let the front close.
 */
function addSpine({ parts, form }: Airlock): void {
  const { edge, along, below } = lidOf(form.top);
  const onLid = (meters: number): Vector3 =>
    edge
      .clone()
      .addScaledVector(along, meters)
      .addScaledVector(below, -BEAM.height / 2 - 0.004);
  const beam = (line: Vector3[]): void => {
    parts.add(
      'hard',
      sweepInPlane(line, new Vector3(1, 0, 0), chamferedOutline(BEAM.height, BEAM.width, 0.016)),
      PALETTE.shellDark,
    );
  };
  const joint = at(form.top + RISE, CRATE.front - 0.02);
  const crest = CRATE.back + 0.06;
  // It keeps clear of the falling skin and stands on the ring that holds the end of it.
  const seat = form.crown(form.foot);
  const steps = 18;
  const landing = form.foot + 0.03;
  beam([
    joint,
    at(form.top + RISE, crest + 0.22),
    ...Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      const z = lerp(crest, landing, t);
      const skin = form.crown(Math.min(z, CRATE.back - JOINT)) + 0.06 + RISE;
      const eased = lerp(form.top + RISE, skin, smoothstep(0, 0.45, t));
      return at(lerp(eased, seat + 0.105, smoothstep(0.82, 1, t)), z);
    }),
    at(seat + 0.095, form.foot - 0.05),
  ]);
  beam([joint.clone().add(at(0.002, 0.02)), onLid(0.16), onLid(FLAP_LENGTH + 0.006)]);
  addGrip(parts, onLid(FLAP_LENGTH + 0.004), along);

  // The joint: two cheeks, a pin through both pieces, and a lock pin that a glove can pull.
  for (const side of [-1, 1]) {
    const x = side * (BEAM.width / 2 + 0.011);
    parts.add(
      'hard',
      softBox([0.02, 0.13, 0.3], [x, joint.y + 0.004, joint.z + 0.0], 0.0095, [-0.07, 0, 0], 2),
      PALETTE.fitting,
    );
    for (const z of [-0.105, 0.105])
      parts.add(
        'fittings',
        button(
          new Vector3(x + side * 0.009, joint.y + 0.004 + z * 0.07, joint.z + z),
          new Vector3(side, 0, 0),
          0.017,
          0.01,
          6,
        ),
        PALETTE.steel,
      );
  }
  const reach = BEAM.width / 2 + 0.034;
  parts.add(
    'fittings',
    rod(joint.clone().setX(-reach), joint.clone().setX(reach), 0.025, 20),
    PALETTE.steel,
  );
  // Sleeves bolt the front piece to the canopy.
  for (const meters of [0.44, FLAP_LENGTH - 0.22]) {
    const p = onLid(meters);
    parts.add(
      'hard',
      softBox(
        [BEAM.width + 0.03, BEAM.height + 0.022, 0.15],
        p.toArray(),
        0.014,
        [-Math.atan2(along.y, along.z), 0, 0],
        2,
      ),
      PALETTE.fitting,
    );
    for (const side of [-1, 1]) {
      const plate = p
        .clone()
        .addScaledVector(below, BEAM.height / 2 - 0.004)
        .setX(side * (BEAM.width / 2 + 0.05));
      parts.add(
        'hard',
        softBox([0.09, 0.016, 0.13], plate.toArray(), 0.009, [-Math.atan2(along.y, along.z), 0, 0]),
        PALETTE.fitting,
      );
      const up = below.clone().negate();
      parts.add(
        'fittings',
        button(
          plate.addScaledVector(up, 0.007).add(new Vector3(side * 0.015, 0, 0)),
          up,
          0.016,
          0.012,
          6,
        ),
        PALETTE.steel,
      );
    }
  }
  // Shoes on the two hoops. The straps start under them.
  for (const z of HOOPS) {
    parts.add(
      'hard',
      softBox([0.22, 0.036, 0.13], [0, form.top + 0.054, z], 0.012, [0, 0, 0], 2),
      PALETTE.fitting,
    );
    parts.add(
      'hard',
      softBox([BEAM.width + 0.03, BEAM.height + 0.02, 0.12], [0, form.top + RISE, z], 0.014),
      PALETTE.fitting,
    );
    for (const side of [-1, 1])
      parts.add(
        'fittings',
        button(
          new Vector3(side * 0.086, form.top + 0.071, z),
          new Vector3(0, 1, 0),
          0.016,
          0.012,
          6,
        ),
        PALETTE.steel,
      );
  }
  // The last shoe is bolted to the collar, so that the load of the canopy ends in something.
  const tilt: [number, number, number] = [-0.12, 0, 0];
  parts.add(
    'hard',
    softBox([0.3, 0.03, 0.13], [0, seat + 0.052, form.foot], 0.012, [0, 0, 0], 2),
    PALETTE.fitting,
  );
  parts.add(
    'hard',
    softBox(
      [BEAM.width + 0.036, BEAM.height + 0.036, 0.13],
      [0, seat + 0.096, form.foot + 0.01],
      0.014,
      tilt,
      2,
    ),
    PALETTE.fitting,
  );
  for (const side of [-1, 1])
    parts.add(
      'fittings',
      button(
        new Vector3(side * 0.112, seat + 0.066, form.foot),
        new Vector3(0, 1, 0),
        0.018,
        0.014,
        6,
      ),
      PALETTE.steel,
    );
  parts.add(
    'fittings',
    rod(
      new Vector3(-BEAM.width / 2 - 0.032, seat + 0.1, form.foot + 0.01),
      new Vector3(BEAM.width / 2 + 0.032, seat + 0.1, form.foot + 0.01),
      0.018,
      16,
    ),
    PALETTE.steel,
  );
}

/** The front piece grips the lip of the canopy, so that wind cannot lift the sheet off it. */
function addGrip(parts: PartBin, lip: Vector3, along: Vector3): void {
  const down = new Vector3(0, -along.z, along.y);
  const tilt: [number, number, number] = [-Math.atan2(along.y, along.z), 0, 0];
  const face = lip.clone().addScaledVector(along, 0.012);
  parts.add(
    'hard',
    softBox(
      [BEAM.width + 0.036, 0.17, 0.022],
      face.clone().addScaledVector(down, 0.034).toArray(),
      0.0105,
      tilt,
      2,
    ),
    PALETTE.fitting,
  );
  for (const x of [-0.045, 0.045])
    parts.add(
      'fittings',
      button(
        face.clone().addScaledVector(down, 0.075).addScaledVector(along, 0.01).setX(x),
        along,
        0.014,
        0.011,
        6,
      ),
      PALETTE.steel,
    );
}

/** Where nothing is clamped on yet, a pressed cover keeps the ring clean. Two feet carry it. */
function addOpenEnd({ parts, form }: Airlock): void {
  const { ring } = form;
  const middle = (ring.top + ring.bottom) / 2;
  // The plate stands off the ring by its seal, and the clamps bridge both.
  const back = ring.z - 0.095;
  const shape = {
    width: ring.width + 0.02,
    height: ring.top - ring.bottom + 0.02,
    radius: ring.radius,
    cornerSteps: 18,
  };
  parts.add(
    'hard',
    profileRing(
      shape,
      [
        [0, -0.05],
        [0, 0.012],
        [-0.01, 0.022],
        [-0.12, 0.022],
        [-0.16, -0.022],
        [-0.2, -0.026],
      ],
      (x, y, z) => new Vector3(-x, middle + y, back - z),
      { capEnd: true, orient: false },
    ),
    wornEdges(PALETTE.shell),
  );
  parts.add(
    'hard',
    profileRing(
      { ...shape, width: shape.width - 0.02, height: shape.height - 0.02, cornerSteps: 14 },
      [
        [0, -0.062],
        [0.012, -0.05],
        [0.012, -0.03],
      ],
      (x, y, z) => new Vector3(-x, middle + y, back - z - 0.1),
      { orient: false },
    ),
    PALETTE.rubber,
  );
  addSwingBolts(parts, form, back);
  for (const side of [-1, 1])
    grabRail(parts, {
      at: { position: [side * 0.42, middle + 0.1, back + 0.026], facing: [0, 0, -1] },
      length: 0.4,
    });
  for (const side of [-1, 1]) {
    const x = side * (ring.width / 2 - 0.42);
    jackFoot(parts, {
      at: { position: [x, 0, ring.z - 0.03] },
      height: ring.bottom - 0.07,
      plate: 0.22,
      head: 'plate',
      footing: form.footing,
    });
    contactShade(parts, circleLoop(new Vector3(x, 0, ring.z - 0.03), 0.12), { reachMeters: 0.1 });
  }
}

/**
 * Eight swing bolts press whatever comes against the ring onto its seal: a lug on the ring, a bolt
 * that turns out of its slot, and a wing nut for a gloved hand.
 */
function addSwingBolts(parts: PartBin, { ring }: AirlockForm, back: number): void {
  const middle = (ring.top + ring.bottom) / 2;
  const [w, h] = [ring.width / 2, (ring.top - ring.bottom) / 2];
  const reach = ring.radius * (1 - Math.SQRT1_2);
  const places = [-1, 1].flatMap((side) => [
    { x: side * w, y: 0.36, nx: side, ny: 0 },
    { x: side * w, y: -0.36, nx: side, ny: 0 },
    { x: side * (w - reach), y: h - reach, nx: side * Math.SQRT1_2, ny: Math.SQRT1_2 },
    { x: side * (w - reach), y: reach - h, nx: side * Math.SQRT1_2, ny: -Math.SQRT1_2 },
  ]);
  for (const { x, y, nx, ny } of places) {
    const turn: [number, number, number] = [0, 0, Math.atan2(ny, nx)];
    const out = new Vector3(nx, ny, 0);
    const on = (lift: number, z: number): Vector3 =>
      new Vector3(x, middle + y, z).addScaledVector(out, lift);
    parts.add(
      'hard',
      softBox([0.07, 0.085, 0.05], on(0.075, ring.z + 0.02).toArray(), 0.0095, turn, 2),
      PALETTE.shellDark,
    );
    // The claw takes the edge of the plate.
    parts.add(
      'hard',
      softBox([0.115, 0.07, 0.022], on(0.055, back - 0.034).toArray(), 0.0095, turn, 2),
      PALETTE.fitting,
    );
    parts.add(
      'fittings',
      rod(on(0.085, ring.z + 0.05), on(0.085, back - 0.085), 0.0125, 12),
      PALETTE.steel,
    );
    parts.add(
      'fittings',
      button(on(0.085, back - 0.045), new Vector3(0, 0, -1), 0.026, 0.022, 14),
      PALETTE.steel,
    );
    const along = new Vector3(-ny, nx, 0);
    parts.add(
      'hard',
      rod(
        on(0.085, back - 0.064).addScaledVector(along, -0.058),
        on(0.085, back - 0.064).addScaledVector(along, 0.058),
        0.0105,
        12,
      ),
      PALETTE.accent,
    );
  }
}

/**
 * In the ground, a collar holds the skin where the soil begins: the hill leans on metal, and the
 * spine has something to stand on.
 */
function addCollar({ parts, form }: Airlock): void {
  const v = form.along(form.foot);
  const outward = (u: number, lift: number): Vector3 => {
    const { point, normal } = form.neck(u, v);
    return point.addScaledVector(normal, lift);
  };
  const line = cornered((u) => outward(lerp(0.2, 0.8, u), 0.008), false);
  parts.add(
    'hard',
    sweepInPlane(line, new Vector3(0, 0, 1), chamferedOutline(0.064, 0.115, 0.014)),
    PALETTE.shellDark,
  );
  for (const u of [0.36, 0.4, 0.45, 0.55, 0.6, 0.64]) {
    const { point, normal } = form.neck(u, v);
    parts.add(
      'fittings',
      button(point.addScaledVector(normal, 0.038), normal, 0.017, 0.012, 6),
      PALETTE.steel,
    );
  }
}

/**
 * The one place where the chamber shines through the construction: thin cloth in the joint between
 * the crate and its skin, held apart by short posts. By night it draws the arch of the way in.
 */
function addLightJoint({ parts, form }: Airlock): void {
  const [from, to] = form.isBuried ? [0.2, 0.8] : [0, 1];
  const inset = 0.03;
  const at = (u: number, z: number): Vector3 => {
    const { point, normal } = form.neck(lerp(from, to, u), 0);
    return point.addScaledVector(normal, -inset).setZ(z);
  };
  const [near, far] = [CRATE.back + 0.01, CRATE.back - JOINT - 0.02];
  const line = cornered((u) => at(u, 0), !form.isBuried);
  if (!form.isBuried) line.push(line[0]!.clone());
  // Wound inward, so that the material lights it as a cloth with the lamp behind it.
  const band = gridSurface([
    line.map((p) => p.clone().setZ(near)),
    line.map((p) => p.clone().setZ(far)),
  ]);
  parts.add(CHAMBER, band, new Color(2.3, 1.3, 0.55));
  const posts = form.isBuried ? 13 : 20;
  for (let i = 0; i < posts; i += 1) {
    const u = lerp(from, to, (i + 0.5) / posts);
    const { point, normal } = form.neck(u, 0);
    parts.add(
      'hard',
      softBox(
        [0.028, 0.05, JOINT + 0.03],
        point
          .addScaledVector(normal, -0.02)
          .setZ(CRATE.back - JOINT / 2)
          .toArray(),
        0.0085,
        [0, 0, Math.atan2(normal.y, normal.x)],
      ),
      PALETTE.shellDark,
    );
  }
}

/** Points on an outline: close together where it bends, far apart where it runs straight. */
function cornered(at: (u: number) => Vector3, isClosed: boolean): Vector3[] {
  const fine = Array.from({ length: 481 }, (_, i) => at(i / 480));
  const kept = [0];
  for (let i = 1; i < 480; i += 1) {
    const last = kept.at(-1)!;
    const before = fine[last + 1]!.clone().sub(fine[last]!).normalize();
    const now = fine[i + 1]!.clone().sub(fine[i]!).normalize();
    if (before.dot(now) < 0.985 || fine[i]!.distanceTo(fine[last]!) > 0.4) kept.push(i);
  }
  if (!isClosed) kept.push(480);
  return kept.map((i) => fine[i]!);
}

/** Where it lies, as a share of the length of the throat. */
const GIRTHS = [0.25] as const;

/** A strap presses the skin of the throat down and goes into the hill with it. */
function addGirths(
  { parts }: Airlock,
  on: (u: number, v: number, liftMeters?: number) => Spot,
  heightAt: GroundAt,
): void {
  for (const v of GIRTHS) {
    const path: Spot[] = [];
    for (let i = 0; i <= 60; i += 1) {
      const spot = on(i / 60, v, 0.004);
      // The strap goes on below the soil, but nobody sees it there.
      if (spot.point.y > heightAt(spot.point.x, spot.point.z) - 0.12) path.push(spot);
    }
    if (path.length > 2) strap(parts, path, { stitched: false });
  }
}

/** The skin gets darker toward the soil that lies on it. */
function addHillShade(
  { parts }: Airlock,
  on: (u: number, v: number, liftMeters?: number) => Spot,
  heightAt: GroundAt,
): void {
  const strengths = [0.62, 0.42, 0.18, 0];
  const columns = 40;
  const rows = strengths.map(() => [] as Vector3[]);
  for (let i = 0; i <= columns; i += 1) {
    const u = lerp(0.02, 0.98, i / columns);
    let v = 0;
    const isFree = (): boolean => {
      const { point } = on(u, v);
      return point.y > heightAt(point.x, point.z) - 0.01;
    };
    while (v < 1 && isFree()) v += 0.004;
    strengths.forEach((_, row) =>
      rows[row]!.push(on(u, Math.max(0, v + 0.02 - row * 0.05), 0.03).point),
    );
  }
  parts.add('contact', gridSurface(rows), (_p, _n, index) =>
    film(strengths[Math.floor(index / (columns + 1))]!),
  );
}

/** The soft throat: drawn out of the crate, pulled tight by the ring at its end. */
export function addThroat(airlock: Airlock, heightAt: GroundAt): void {
  const { parts, form } = airlock;
  const { ring } = form;
  // What lies below the soil is never seen, so there the skin ends a little under it.
  const [from, to] = form.isBuried ? [0.2, 0.8] : [0, 1];
  const skin = (u: number, v: number): Spot => form.neck(lerp(from, to, u), v);
  const walk = evenBend((u) => skin(u, 0));
  const on = quilt(parts, (u, v) => skin(walk(u), v), {
    sizeMeters: [7.2 * (to - from), CRATE.back - ring.z],
    strapsU: [0.5],
    strapsV: form.isBuried ? [...GIRTHS, form.along(form.foot)] : [0.52],
    perMeter: form.isBuried ? 10 : 9,
    swellMeters: 0.075,
    hemRadius: 0,
    seed: airlock.traits.seed + 2,
  });
  const loop = (v: number): Vector3[] => cornered((u) => skin(u, v).point, !form.isBuried);
  const inside = new Vector3(0, (ring.top + ring.bottom) / 2, ring.z);
  clampRing(parts, loop(0.02), {
    toHard: new Vector3(0, 0, 1),
    inside: inside.clone().setZ(CRATE.back - JOINT),
    closed: !form.isBuried,
    boltsAboveMeters: form.isBuried ? 1.5 : 0,
    boltSpacingMeters: 0.42,
    hemMeters: 0.06,
    stitched: false,
  });
  // In the ground, the hill hides the ring and what it is clamped to.
  if (!form.isBuried)
    clampRing(parts, loop(1), {
      toHard: new Vector3(0, 0, -1),
      inside,
      closed: true,
      barWidthMeters: 0.09,
      barHeightMeters: 0.07,
      barDepthMeters: 0.08,
      boltSpacingMeters: 0.3,
      boltsAboveMeters: 0,
      stitched: false,
    });
  addSpine(airlock);
  addLightJoint(airlock);
  if (form.isBuried) {
    addCollar(airlock);
    addGirths(airlock, on, heightAt);
    addHillShade(airlock, on, heightAt);
  } else addOpenEnd(airlock);
}

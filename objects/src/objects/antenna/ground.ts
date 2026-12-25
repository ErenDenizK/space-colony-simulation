import { Color, Vector3 } from 'three';
import { gridSurface, lerp, type PartBin, rope, smoothstep, softBox } from '../../kit/shapes';
import { hexagon, stud, toSpace } from '../../kit/hard-space';
import { PALETTE } from '../../kit/palette';
import { boxLoop, contactShade, groundAnchor, soilLip, stay } from '../../kit/soft-parts';
import { RUNNER, socketAt } from './crate';
import { type AntennaForm, CRATE, TUBE } from './form';
import { gland } from './gland';
import { HEEL, smooth } from './mast';

const X = new Vector3(1, 0, 0);
const CABLE = 0.024;

/** Two guys hold the mast back, two lines hold the sails down. Each pair shares one anchor. */
export function addRigging(
  parts: PartBin,
  form: AntennaForm,
  lugs: readonly [Vector3, Vector3],
): void {
  const highest = form.sails.at(-1)!;
  const joint = form.sails[Math.floor((form.sails.length - 1) / 2)]!;
  const arc =
    joint === highest ? highest.start + TUBE.radius : joint.start + joint.length - TUBE.radius;
  for (const [i, side] of [-1, 1].entries()) {
    const at = form.anchors[i]!;
    const lug = lugs[i]!;
    const ring = groundAnchor(parts, form.footing, {
      at,
      pull: lug.clone().sub(at),
      across: X,
      plateRadius: 0.17,
      detail: 0.25,
    });
    stay(parts, lug, ring, { radiusMeters: 0.012, screwMeters: 1.35, detail: 0.3 });
    const low = form.line(arc, side * (form.halfWidth(arc) - 0.24), -0.034).point;
    stay(parts, low, ring, { radiusMeters: 0.01, screwMeters: 0.85, detail: 0.4 });
  }
}

export function addContacts(parts: PartBin, form: AntennaForm): void {
  const { footing, crateCenter } = form;
  const heel = form.mast(0).point;
  const crateFoot = crateCenter.clone().setY(0);
  contactShade(parts, boxLoop(crateFoot, RUNNER.x * 2, CRATE.depth - 0.2, 0.1), {
    reachMeters: 0.2,
    strength: 0.72,
    detail: 0.25,
  });
  for (const side of [-1, 1]) {
    const at = crateFoot.clone().setX(side * RUNNER.x);
    soilLip(parts, footing, boxLoop(at, RUNNER.width, RUNNER.length, 0.02), {
      heightMeters: 0.04,
      reachMeters: 0.2,
      overlapMeters: 0.004,
      shade: 1.3,
      detail: 0.25,
      seed: side + 3,
    });
    contactShade(parts, boxLoop(at, RUNNER.width, RUNNER.length, 0.02), {
      reachMeters: 0.09,
      strength: 0.5,
      detail: 0.25,
    });
  }
  const plate = boxLoop(heel.clone().setY(0), HEEL.width, HEEL.depth, 0.022);
  soilLip(parts, footing, plate, {
    heightMeters: 0.018,
    reachMeters: 0.26,
    overlapMeters: 0.003,
    shade: 1.7,
    detail: 0.4,
    seed: 8,
  });
  if (footing !== 'deck') addDrift(parts, heel.z);
  contactShade(parts, plate, { reachMeters: 0.12, strength: 0.6, detail: 0.25 });
}

/** The wind has laid soil over two edges of the mast plate and over the corner between them. */
function addDrift(parts: PartBin, heelZ: number): void {
  const [x, z, corner] = [HEEL.width / 2, heelZ + HEEL.depth / 2, 0.09];
  const line: { at: Vector3; out: Vector3 }[] = [];
  const put = (px: number, pz: number, angle: number): void => {
    line.push({
      at: new Vector3(px, 0, pz),
      out: new Vector3(Math.sin(angle), 0, Math.cos(angle)),
    });
  };
  for (let i = 0; i < 12; i += 1) put(lerp(-x - 0.12, x - corner, i / 12), z, 0);
  for (let i = 0; i <= 6; i += 1) {
    const angle = (i / 6) * (Math.PI / 2);
    put(x - corner + Math.sin(angle) * corner, z - corner + Math.cos(angle) * corner, angle);
  }
  for (let i = 1; i <= 10; i += 1)
    put(x, lerp(z - corner, z - HEEL.depth - 0.02, i / 10), Math.PI / 2);
  const steps = [-1, -0.8, -0.55, -0.3, 0, 0.25, 0.5, 0.75, 1];
  const rows = steps.map((u) =>
    line.map(({ at, out }, i) => {
      const along = i / (line.length - 1);
      const full = smoothstep(0, 0.4, along) * smoothstep(1, 0.72, along);
      const uneven = 1 + 0.3 * Math.sin(along * 17) + 0.16 * Math.sin(along * 41 + 1);
      const inward = 0.085 * uneven * (0.25 + 0.75 * full);
      const point = at
        .clone()
        .addScaledVector(out, u < 0 ? u * inward : u * (0.22 + 0.05 * uneven));
      const crest = HEEL.top * 0.5 + 0.034 * full;
      // Its inner rim dips just under the face of the plate, so that no gap shows.
      const height =
        u < 0
          ? lerp(HEEL.top - 0.004, crest, Math.sin(((u + 1) * Math.PI) / 2))
          : crest * (1 - smoothstep(0, 1, u)) - 0.004 * smoothstep(0.8, 1, u);
      return point.setY(height);
    }),
  );
  parts.add('ground', gridSurface(rows, { flip: true }), PALETTE.linen);
}

/** The line to the colony. It leaves its socket, lies in the soil, and sinks into its trench. */
export function addCable(parts: PartBin, form: AntennaForm, random: () => number): void {
  const start = socketAt(form).add(new Vector3(0.12, 0, 0));
  const isDeck = form.footing === 'deck';
  const down = CABLE * (isDeck ? 1 : 0.5);
  const swing = 0.2 + random() * 0.2;
  const lie = (dx: number, dz: number): Vector3 => new Vector3(start.x + dx, down, start.z + dz);
  const way = [
    lie(0.36, 0.05),
    lie(0.62, 0.1),
    lie(1.2, -swing * 0.3),
    lie(1.9, -swing * 1.1),
    lie(2.7, -swing * 1.3),
    lie(3.5, -swing * 1.9),
  ];
  const drop = [
    start,
    start.clone().add(new Vector3(0.09, -0.01, 0)),
    start.clone().add(new Vector3(0.185, -0.11, 0.01)),
    start.clone().add(new Vector3(0.25, -0.33, 0.025)),
  ];
  if (isDeck) {
    const end = way.at(-1)!;
    const along = end.clone().sub(way.at(-2)!).setY(0).normalize();
    const port = end.clone().addScaledVector(along, 0.36).setY(0.062);
    const path = smooth([...drop, ...way, port.clone().addScaledVector(along, -0.12), port], 6);
    parts.add('hard', rope(path, CABLE, 12), PALETTE.rubber);
    addCableShade(
      parts,
      path.filter((p) => p.y < down + 0.012),
    );
    addDeckSocket(parts, port, along);
    return;
  }
  const trench = [lie(4.3, -swing * 2.9), lie(5.2, -swing * 3.6), lie(6.3, -swing * 5)];
  const line = smooth([...drop, ...way, ...trench], 6);
  // It goes under little by little, while the soil thrown back over it rises to a low ridge.
  const [from, to] = [start.x + 2.5, start.x + 4.1];
  const sunk = line.map((p) => p.clone().setY(p.y - CABLE * 1.9 * smoothstep(from, to, p.x)));
  const seen = sunk.filter((p) => p.x < to + 0.3);
  parts.add('hard', rope(seen, CABLE, 12), PALETTE.rubber);
  addCableShade(
    parts,
    seen.filter((p) => p.y < down + 0.012 && p.x < to - 0.4),
  );
  addRidge(
    parts,
    line.filter((p) => p.x > from - 0.5),
    from,
  );
}

/** The soil thrown back into the trench. */
function addRidge(parts: PartBin, path: readonly Vector3[], from: number): void {
  const shares = [-1, -0.75, -0.5, -0.3, -0.15, 0, 0.15, 0.3, 0.5, 0.75, 1];
  const last = path.at(-1)!.x;
  const rows = path.map((point, i) => {
    const way = path[Math.min(path.length - 1, i + 1)]!.clone().sub(path[Math.max(0, i - 1)]!);
    const side = new Vector3(-way.z, 0, way.x).normalize();
    const height =
      0.052 *
      smoothstep(from - 0.4, from + 1.3, point.x) *
      (1 - smoothstep(last - 2, last, point.x));
    const width = 0.24 + 0.05 * Math.sin(point.x * 5.3) + 0.03 * Math.sin(point.x * 11.1);
    return shares.map((share) => {
      const lump =
        1 + 0.2 * Math.sin(point.x * 8.7 + share * 3) + 0.12 * Math.sin(point.x * 17 - share * 5);
      const fall = Math.exp(-((share * 1.9) ** 2)) - Math.exp(-(1.9 ** 2));
      return point
        .clone()
        .addScaledVector(side, share * width)
        .setY(height * fall * lump - 0.004 * smoothstep(0.8, 1, Math.abs(share)) + 0.0015);
    });
  });
  parts.add('ground', gridSurface(rows), PALETTE.linen);
}

/** The socket of the deck: a housing on a bolted plate, with the same ring as on the crate. */
function addDeckSocket(parts: PartBin, port: Vector3, along: Vector3): void {
  const space = toSpace({ position: port.clone().setY(0), facing: along.clone().negate() });
  const at = (x: number, y: number, z: number): Vector3 => space(x, y, z);
  const up = new Vector3(0, 1, 0);
  const turn = Math.atan2(-along.x, -along.z);
  parts.add(
    'hard',
    softBox([0.32, 0.022, 0.32], at(0, 0.011, -0.13).toArray(), 0.0098, [0, turn, 0], 2),
    PALETTE.fitting,
  );
  for (const x of [-0.125, 0.125])
    for (const z of [-0.255, -0.005])
      parts.add('fittings', hexagon(at(x, 0.021, z), up, 0.018, 0.015), PALETTE.steel);
  parts.add(
    'hard',
    softBox([0.17, 0.13, 0.19], at(0, 0.075, -0.13).toArray(), 0.035, [0, turn, 0], 4),
    PALETTE.shell,
  );
  const out = along.clone().negate();
  parts.add('fittings', stud(at(0, 0.066, -0.037), out, 0.052, 0.014, 30), PALETTE.steel);
  parts.add('hard', stud(at(0, 0.066, -0.024), out, 0.045, 0.045, 12), PALETTE.accent);
  gland(parts, at(0, 0.064, 0.02), out, CABLE * 0.9);
  contactShade(
    parts,
    boxLoop(port.clone().addScaledVector(along, 0.13).setY(0), 0.32, 0.32, 0.02, turn),
    {
      reachMeters: 0.08,
      strength: 0.6,
    },
  );
}

/** A soft dark line under the cable, in the material of all contact films. */
function addCableShade(parts: PartBin, path: readonly Vector3[]): void {
  const offsets = [-3.4, -2.2, -1.2, 0, 1.2, 2.2, 3.4];
  const rows = path.map((point, i) => {
    const way = path[Math.min(path.length - 1, i + 1)]!.clone().sub(path[Math.max(0, i - 1)]!);
    const side = new Vector3(-way.z, 0, way.x).normalize();
    return offsets.map((o) =>
      point
        .clone()
        .setY(0.003)
        .addScaledVector(side, o * CABLE),
    );
  });
  parts.add('contact', gridSurface(rows), (_p, _n, index) => {
    const row = Math.floor(index / offsets.length);
    const ends = smoothstep(0, 4, Math.min(row, path.length - 1 - row));
    const share = 1 - Math.abs(offsets[index % offsets.length]!) / 3.4;
    const strength = 0.7 * share ** 1.5 * ends;
    return new Color(1 - strength * 0.9, 1 - strength * 0.95, 1 - strength);
  });
}

import { type BufferGeometry, Vector3 } from 'three';
import { clamp01, gridSurface, lerp, type PartBin, smoothstep } from '../../kit/shapes';
import { PALETTE } from '../../kit/palette';

/** The footprint of the whole house, in meters: canvas and crate stand on one long rectangle. */
const FOOTPRINT = { left: -5.0, right: 5.72, halfDepth: 2.02, corner: 0.55 };
/** The sand of the grid starts this far inside the footprint, hidden under the house. */
const INSET_METERS = 0.3;

/**
 * From the rear corner, where the wind first meets the house, the bank runs out into one long, low
 * tail. It is highest at the corner and dies out on the plain.
 */
const CREST = {
  start: new Vector3(-4.6, 0, -2.5),
  bend: new Vector3(-3.2, 0, -4.3),
  end: new Vector3(1.0, 0, -5.4),
  heightMeters: 0.5,
};
/** The crest of ripples runs across the wind, as in the terrain's own material. */
const WIND = { x: 0.927, z: 0.375 };

/** The larger of two heights, with a rounded valley between them. */
function smoothMax(a: number, b: number, softness: number): number {
  const share = Math.max(softness - Math.abs(a - b), 0) / softness;
  return Math.max(a, b) + share * share * softness * 0.25;
}

/** Distance in meters from the footprint; negative under the house. */
function distanceToHouse(x: number, z: number): number {
  const { left, right, halfDepth, corner } = FOOTPRINT;
  const qx = Math.abs(x - (left + right) / 2) - (right - left) / 2 + corner;
  const qz = Math.abs(z) - halfDepth + corner;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - corner;
}

const crestLine = Array.from({ length: 61 }, (_, i) => {
  const q = i / 60;
  return CREST.start
    .clone()
    .multiplyScalar((1 - q) ** 2)
    .addScaledVector(CREST.bend, 2 * q * (1 - q))
    .addScaledVector(CREST.end, q * q);
});

function duneHeight(x: number, z: number): number {
  let best = Infinity;
  let place = 0;
  let lee = 0;
  for (let i = 0; i + 1 < crestLine.length; i += 1) {
    const a = crestLine[i]!;
    const b = crestLine[i + 1]!;
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const share = clamp01(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz));
    const [rx, rz] = [x - a.x - dx * share, z - a.z - dz * share];
    const distance = Math.hypot(rx, rz);
    if (distance >= best) continue;
    best = distance;
    place = (i + share) / (crestLine.length - 1);
    // 0 on the side the wind comes from, 1 behind the crest, and in between around its start.
    lee = 0.5 - (0.5 * (dx * rz - dz * rx)) / Math.max(1e-6, Math.hypot(dx, dz) * distance);
  }
  const crest = CREST.heightMeters * (1 - place) ** 1.25;
  // Steep where the wind drops the sand, long where it carries it up; round at the crest and flat
  // at the foot, so that light rolls over it without an edge.
  const width = lerp(1.2 + crest * 3.8, 0.7 + crest * 2.3, lee);
  // The wall shelters the front corner.
  const body = smoothstep(0.6, -1.8, z) * crest * Math.max(0, 1 - (best / width) ** 2) ** 3;
  const bend = (x * WIND.x + z * WIND.z) * 9;
  const ripple = (0.5 + 0.5 * Math.sin(bend + 1.6 * Math.sin(x * 0.9 + z * 1.3))) ** 1.6;
  return (
    body + 0.02 * ripple * smoothstep(0.06, 0.3, body) * (1 - lee) * smoothstep(0.1, 0.8, best)
  );
}

/** How high the sand lies at a place around the house, in meters above the plain. */
export function sandHeight(x: number, z: number): number {
  const atCanvas = 1 - smoothstep(2.6, 3.9, x);
  // On the canvas side the sand leans on the bags, which stand out from the wall.
  const away = Math.max(0, distanceToHouse(x, z) - 0.3 * atCanvas);
  const behind = lerp(0.15, 0.4, smoothstep(4.4, -0.6, x)) + 0.2 * smoothstep(-0.9, -3.2, x);
  const uneven = 1 + atCanvas * (0.1 * Math.sin(x * 1.7 + 0.4) + 0.05 * Math.sin(x * 3.9 + 1));
  const atWall = lerp(behind * uneven, 0.05, smoothstep(-2.3, 1.5, z));
  const run = 0.7 + atWall * 4.4 * (1 + 0.12 * Math.sin(x * 1.1 + z * 0.7));
  const bank = atWall * Math.max(0, 1 - away / run) ** 2.6;
  const dune = duneHeight(x, z);
  // Rounds the valley between them, but adds nothing where both are flat.
  return smoothMax(bank, dune, Math.max(0.001, Math.min(0.3, bank + dune)));
}

/** Points around the footprint: from the front corner of the crate, behind the house, to the front. */
function footLine(): { at: Vector3; out: Vector3 }[] {
  const { left, right, halfDepth, corner } = FOOTPRINT;
  const stations: { at: Vector3; out: Vector3 }[] = [];
  const run = (from: [number, number], to: [number, number], count: number): void => {
    const out = new Vector3(from[1] - to[1], 0, to[0] - from[0]).normalize();
    for (let i = 0; i < count; i += 1)
      stations.push({
        at: new Vector3(lerp(from[0], to[0], i / count), 0, lerp(from[1], to[1], i / count)),
        out: out.clone(),
      });
  };
  const turn = (x: number, z: number, fromAngle: number, count: number): void => {
    for (let i = 0; i < count; i += 1) {
      const angle = fromAngle - (i / count) * (Math.PI / 2);
      const out = new Vector3(Math.cos(angle), 0, Math.sin(angle));
      stations.push({ at: new Vector3(x, 0, z).addScaledVector(out, corner), out });
    }
  };
  const [x0, x1] = [left + corner, right - corner];
  const depth = halfDepth - corner;
  run([x1 - 0.5, halfDepth], [x1, halfDepth], 3);
  turn(x1, depth, Math.PI / 2, 5);
  run([right, depth], [right, -depth], 13);
  turn(x1, -depth, 0, 6);
  run([x1, -halfDepth], [x0, -halfDepth], 40);
  turn(x0, -depth, -Math.PI / 2, 14);
  run([left, -depth], [left, depth], 14);
  turn(x0, depth, -Math.PI, 5);
  // The front side of the crate looks the other way.
  stations.forEach((station) => {
    if (station.at.z > 0 && Math.abs(station.out.z) > 0.99) station.out.z = 1;
    if (station.at.z < 0 && Math.abs(station.out.z) > 0.99) station.out.z = -1;
    if (Math.abs(station.out.x) > 0.99) station.out.x = Math.sign(station.at.x);
  });
  return stations;
}

/** Normals of the sand itself, so that light does not show the grid. */
function smoothSand(
  geometry: BufferGeometry,
  heightAt: (x: number, z: number) => number,
): BufferGeometry {
  const position = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const e = 0.04;
  for (let index = 0; index < position.count; index += 1) {
    const [x, z] = [position.getX(index), position.getZ(index)];
    // Toward its rim the sand takes the normal of the plain, so that light crosses without a step.
    const share = smoothstep(0.004, 0.09, position.getY(index));
    const normal = new Vector3(
      (heightAt(x - e, z) - heightAt(x + e, z)) * share,
      2 * e,
      (heightAt(x, z - e) - heightAt(x, z + e)) * share,
    ).normalize();
    normals.setXYZ(index, normal.x, normal.y, normal.z);
  }
  return geometry;
}

/** One body of soil, in the terrain's own material. It runs out flat, so that no rim shows. */
function addBank(parts: PartBin): void {
  const rings = 34;
  const stations = footLine();
  const rows = Array.from({ length: rings + 1 }, (_, ring) => {
    const u = (ring / rings) ** 1.25;
    return stations.map(({ at, out }) => {
      const reach =
        1.2 + 4.6 * smoothstep(3.4, 0, at.x) * smoothstep(2.4, -1.2, at.z) + INSET_METERS;
      const point = at.clone().addScaledVector(out, u * reach - INSET_METERS);
      const height = sandHeight(point.x, point.z) * (1 - smoothstep(0.86, 1, u));
      return point.setY(height - 0.008);
    });
  });
  parts.add('ground', smoothSand(gridSurface(rows, { flip: true }), sandHeight), PALETTE.linen);
}

/** Wind leaves a low ridge along the front bags, so that they lie in the ground and not on it. */
function addDrift(parts: PartBin): void {
  const columns = 60;
  const rows = Array.from({ length: 10 }, (_, ring) => {
    const u = ring / 9;
    return Array.from({ length: columns + 1 }, (_, column) => {
      const share = column / columns;
      const end = smoothstep(0, 0.14, share) * smoothstep(0, 0.06, 1 - share);
      const wave = 1 + 0.3 * Math.sin(share * 17 + 1) + 0.16 * Math.sin(share * 41);
      const x = -4.95 + share * 8.6;
      return new Vector3(
        x,
        0.16 * wave * end * (1 - smoothstep(0, 1, u)) ** 1.2 - 0.008,
        2.25 + u * (0.16 + (0.36 + 0.16 * wave) * end),
      );
    });
  });
  const geometry = gridSurface(rows, { flip: true });
  const [position, normals] = [geometry.getAttribute('position'), geometry.getAttribute('normal')];
  const normal = new Vector3();
  for (let index = 0; index < position.count; index += 1) {
    const share = smoothstep(0.002, 0.07, position.getY(index));
    normal.fromBufferAttribute(normals, index);
    normal.set(normal.x * share, normal.y, normal.z * share).normalize();
    normals.setXYZ(index, normal.x, normal.y, normal.z);
  }
  parts.add('ground', geometry, PALETTE.linen);
}

export function addGround(parts: PartBin): void {
  addBank(parts);
  addDrift(parts);
}

import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  LinearFilter,
  Mesh,
  RGBAFormat,
} from 'three';
import type { SurfaceKit } from '../../kit/surfaces';
import { FLOOR_METERS, type HouseForm } from './form';
import { KITCHEN, kitchenCrates, type RoomPlan, STOOLS } from './room';
import { clamp01, lerp, smoothstep } from '../../kit/shapes';

/**
 * Soft shade where things touch the floor, the table, and the worktop. The room is lit in the
 * material and throws no shadows, so without this the furniture would float. It is a thin dark film
 * just above each surface, painted from the plan of the room.
 */
interface Surface {
  y: number;
  x: readonly [number, number];
  z: readonly [number, number];
  /** 0 is clear, 1 is black. */
  shadeAt: (x: number, z: number) => number;
}

const spot = (dx: number, dz: number, radius: number): number =>
  Math.exp(-(dx * dx + dz * dz) / (radius * radius));

/** Shade around a box on the floor: full under it, gone after `reach` meters. */
function boxShade(
  x: number,
  z: number,
  box: readonly [centerX: number, centerZ: number, width: number, depth: number],
  reach: number,
): number {
  const qx = Math.max(0, Math.abs(x - box[0]) - box[2] / 2);
  const qz = Math.max(0, Math.abs(z - box[1]) - box[3] / 2);
  return (1 - clamp01(Math.hypot(qx, qz) / reach)) ** 2;
}

/** Several shades in one place darken each other, but never add up past black. */
const layer = (...shades: number[]): number => 1 - shades.reduce((left, s) => left * (1 - s), 1);

const TABLE = { x: -1.5, z: 0.15 };
/** Shade on the floor. `x` counts from the living end, `bedX` from the bed. */
function floorShade(x: number, bedX: number, z: number, crates: number): number {
  const width = KITCHEN.pitch * crates;
  const shades = [
    0.6 * boxShade(x, z, [TABLE.x, TABLE.z, 0.95, 0.4], 0.62),
    0.8 * boxShade(x, z, [KITCHEN.left + width / 2, KITCHEN.z, width, 0.44], 0.3),
    // The berth hangs a foot above the floor, so its shade is wide and soft.
    0.66 * boxShade(bedX, z, [-3.15, -0.85, 1.1, 0.75], 0.42),
    // Along the walls.
    0.4 * smoothstep(1.1, 1.62, Math.abs(z)),
  ];
  for (const dx of [-0.52, 0.52])
    for (const dz of [-0.32, 0.32])
      shades.push(0.75 * spot(x - TABLE.x - dx, z - TABLE.z - dz, 0.085));
  for (const [sx, sz, turn] of STOOLS) {
    shades.push(0.55 * spot(x - sx, z - sz, 0.25));
    // It stands on two bars.
    const [dx, dz] = [x - sx, z - sz];
    const across = dx * Math.cos(turn) - dz * Math.sin(turn);
    const along = dx * Math.sin(turn) + dz * Math.cos(turn);
    for (const side of [-1, 1])
      shades.push(0.6 * boxShade(across, along, [side * 0.18, 0, 0.02, 0.32], 0.07));
  }
  for (const rail of [0.18, 0.52]) shades.push(0.65 * spot(bedX + 2.45, z - rail, 0.07));
  return layer(...shades);
}

const surfacesOf = (form: HouseForm, plan: RoomPlan): readonly Surface[] => [
  {
    y: FLOOR_METERS + 0.0175,
    x: [form.shiftAlong(1, 0) + 0.7, 2.8],
    z: [-1.6, 1.6],
    shadeAt: (x, z) => floorShade(x - plan.living, x - plan.bed, z, kitchenCrates(form)),
  },
  {
    y: FLOOR_METERS + 0.7415,
    x: [-2.17, -0.83],
    z: [-0.23, 0.53],
    shadeAt: (x, z) =>
      layer(
        0.5 * spot(x + 1.86, z - 0.27, 0.062),
        0.5 * spot(x + 1.1, z - 0.07, 0.062),
        0.6 * spot(x + 1.45, z - 0.05, 0.105),
        0.42 * boxShade(x, z, [-1.63, 0.35, 0.22, 0.15], 0.06),
      ),
  },
  {
    y: FLOOR_METERS + 0.904,
    x: [KITCHEN.left - 0.03, KITCHEN.left + KITCHEN.pitch * kitchenCrates(form) + 0.03],
    z: [-1.5, -1.02],
    shadeAt: (x, z) =>
      layer(
        0.6 * spot(x + 1.75, z + 1.27, 0.13),
        0.5 * spot(x + 1.42, z + 1.35, 0.075),
        0.5 * spot(x + 1.3, z + 1.37, 0.075),
        0.45 * boxShade(x, z, [-0.95, -1.24, 0.28, 0.16], 0.07),
        0.35 * smoothstep(-1.3, -1.5, z),
      ),
  },
];

export function createContactShade(form: HouseForm, plan: RoomPlan, surfaces: SurfaceKit): Mesh {
  // The table and the worktop are drawn at their places in a house of six bays.
  const [floor, ...tops] = surfacesOf(form, plan);
  const moved = tops.map((top): Surface => ({
    ...top,
    x: [top.x[0] + plan.living, top.x[1] + plan.living],
    shadeAt: (x, z) => top.shadeAt(x - plan.living, z),
  }));
  const all = [floor!, ...moved];
  const [width, height] = [448, 256];
  const data = new Uint8Array(width * height * all.length * 4);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  all.forEach((surface, band) => {
    for (let row = 0; row < height; row += 1)
      for (let column = 0; column < width; column += 1) {
        const shade = surface.shadeAt(
          lerp(...surface.x, (column + 0.5) / width),
          lerp(...surface.z, (row + 0.5) / height),
        );
        data.set(
          [255, 255, 255, Math.round(shade * 255)],
          ((band * height + row) * width + column) * 4,
        );
      }
    const base = positions.length / 3;
    // Half a texel inside its band, so that no surface samples the shade of its neighbor.
    const [low, high] = [band + 0.5 / height, band + 1 - 0.5 / height];
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as const) {
      positions.push(lerp(...surface.x, u), surface.y, lerp(...surface.z, v));
      normals.push(0, 1, 0);
      uvs.push(u, lerp(low, high, v) / all.length);
    }
    indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(indices);

  const map = new DataTexture(data, width, height * all.length, RGBAFormat);
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  const material = surfaces.createSurface({
    // The brown of deep shade on wood, not black.
    color: new Color(0x1c0d05),
    map,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    roughness: 1,
    dust: 0,
    variation: 0,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'contact';
  // Before the glass of the window, which one looks through.
  mesh.renderOrder = -1;
  return mesh;
}

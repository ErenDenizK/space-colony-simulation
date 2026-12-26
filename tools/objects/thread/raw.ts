/**
 * Turns a built object into one plain mesh.
 *
 * Objects arrive as a tree of meshes with about a dozen materials. The picture
 * draws a whole object in one call, so what the materials say is written down
 * per corner here: color, finish, gloss, and the room whose lamps light it.
 */

import {
  Color,
  Matrix3,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  SkinnedMesh,
  Vector3,
  type BufferGeometry,
  type DataTexture,
  type Object3D,
} from 'three';
import { FINISH, type Finish } from '../../../src/view/objects/model.ts';
import type { Joints } from './joints.ts';

/** Where each number of a corner stands. */
export const AT = {
  place: 0,
  facing: 3,
  color: 6,
  finish: 9,
  /** Room or lamp. */
  slot: 10,
  gloss: 11,
  /** Height up to which dust clings, in meters. */
  soiled: 12,
  /** Radius of a thin bar in meters, or 0. */
  bar: 13,
  /** Share of the light around that reaches the corner. */
  open: 14,
  /** Light of lamps outside that falls on the corner while they burn. */
  spill: 15,
  /** Number of the joint that moves the corner most, or 0 for what never moves. */
  joint: 16,
  /** Number of the next strongest joint, and the share of the first one, from 0 to 1. */
  second: 17,
  share: 18,
  /** 1 on a skin that bends between bones. */
  skin: 19,
} as const;
export const STRIDE = 20;

/** A mesh whose corners hold `STRIDE` numbers each. */
export interface RawMesh {
  corners: Float32Array;
  indices: Uint32Array;
}

export interface Reading {
  /** The material of the terrain. What wears it is soil. */
  ground: MeshStandardMaterial;
  /** Room of each group of parts that lamps light, by the name of its mesh. */
  rooms: Readonly<Record<string, number>>;
  /** What each group without a color of its own is, by the name of its mesh. */
  dyed?: Readonly<Record<string, Finish>>;
  /** Share of the planet's soil in each group made of it, by the name of its mesh. */
  earth?: Readonly<Record<string, number>>;
  /** Lamp of each shining group, by the name of its mesh. */
  lamps: Readonly<Record<string, number>>;
  /** Groups that the picture draws in its own way or not at all. */
  skip?: readonly string[];
}

interface Surface {
  finish: Finish;
  gloss: number;
  slot: number;
  soiled: number;
  /** Color of a corner, given its own paint. */
  tint: (paint: Color) => Color;
  /** How much lamp light comes through at a corner, for cloth in front of a lamp. */
  through?: (corner: number) => number;
}

const WHITE = new Color(1, 1, 1);

/** Reads the light that a painted cloth gives off at a corner. */
function readMap(map: DataTexture, geometry: BufferGeometry, corner: number): Color {
  const uv = geometry.getAttribute('uv');
  const { width, height } = map.image;
  const data = map.image.data as Uint8Array;
  const x = Math.min(width - 1, Math.max(0, Math.floor(uv.getX(corner) * width)));
  const y = Math.min(height - 1, Math.max(0, Math.floor(uv.getY(corner) * height)));
  const at = (y * width + x) * 4;
  return new Color().setRGB(data[at]! / 255, data[at + 1]! / 255, data[at + 2]! / 255, 'srgb');
}

function surfaceOf(mesh: Mesh, reading: Reading): Surface | null {
  const material = mesh.material;
  if (Array.isArray(material)) throw new Error(`"${mesh.name}" has several materials`);
  const { name } = mesh;
  if (reading.skip?.includes(name)) return null;
  // Films of painted shade under furniture. The picture works out its own shade.
  if (material instanceof MeshBasicMaterial || name === 'contact') return null;
  if (material === reading.ground)
    return { finish: FINISH.soil, gloss: 0, slot: 0, soiled: 0, tint: (paint) => paint };
  if (!(material instanceof MeshStandardMaterial)) throw new Error(`Unknown material of "${name}"`);
  if (material instanceof MeshPhysicalMaterial) {
    // Clear glass is all gloss. A film also scatters some light.
    const gloss = name.startsWith('film') ? 0.5 : 1;
    return { finish: FINISH.film, gloss, slot: reading.rooms[name] ?? 0, soiled: 0, tint: () => WHITE };
  }
  const light = material.emissive;
  if (light.r + light.g + light.b > 0) {
    const slot = reading.lamps[name];
    if (slot === undefined) throw new Error(`"${name}" shines, but no lamp was named for it`);
    const map = material.emissiveMap as DataTexture | null;
    const strength = Math.min(1, material.emissiveIntensity / 3);
    if (map)
      return {
        finish: FINISH.membrane,
        gloss: 0,
        slot,
        soiled: 0,
        tint: (paint) => paint.multiply(material.color),
        through: (corner) => {
          const { r, g, b } = readMap(map, mesh.geometry, corner);
          return Math.min(1, Math.max(r, g, b)) * strength;
        },
      };
    return { finish: FINISH.lamp, gloss: 0.1, slot, soiled: 0, tint: () => light.clone() };
  }
  const surface = material.userData.surface as Record<string, { value: number }> | undefined;
  const dusty = surface?.surfaceDust?.value ?? 0;
  const room = reading.rooms[name];
  const dyed = reading.dyed?.[name];
  // The picture brings the color, so what the material says is only for the stage.
  if (dyed !== undefined)
    return { finish: dyed, gloss: 0, slot: room ?? 0, soiled: 0, tint: (paint) => paint };
  const earth = reading.earth?.[name];
  const solid = earth === undefined ? FINISH.solid : FINISH.earth;
  return {
    finish: room === undefined ? solid : FINISH.room,
    gloss: earth ?? Math.max(0, 1 - material.roughness) * (material.metalness > 0.3 ? 1 : 0.8),
    slot: room ?? 0,
    soiled: dusty > 0 ? (surface?.surfaceDustBand?.value ?? 0.4) * 1.6 : 0,
    tint: (paint) => paint.multiply(material.color),
  };
}

/**
 * Joins all visible parts of an object, in the space of its root's parent. With `joints`, skins are
 * read as they lie around their bones at rest, and corners know what moves them.
 */
export function readObject(
  root: Object3D,
  reading: Reading,
  joints: Joints | null = null,
): RawMesh {
  root.updateMatrixWorld(true);
  const corners: number[] = [];
  const indices: number[] = [];
  const place = new Vector3();
  const facing = new Vector3();
  const paint = new Color();
  const seen: string[] = [];
  root.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    const mesh = child as Mesh;
    seen.push(mesh.name);
    const surface = surfaceOf(mesh, reading);
    if (!surface) return;
    const { geometry } = mesh;
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const color = geometry.getAttribute('color');
    const turn = new Matrix3().getNormalMatrix(mesh.matrixWorld);
    const first = corners.length / STRIDE;
    const bent = mesh instanceof SkinnedMesh && joints ? joints.skinOf(mesh) : null;
    const rigid = joints?.jointOf(mesh) ?? 0;
    if (bent) turn.getNormalMatrix(bent.place);
    for (let i = 0; i < position.count; i += 1) {
      place.fromBufferAttribute(position, i);
      facing.fromBufferAttribute(normal, i);
      if (mesh instanceof SkinnedMesh && !bent) {
        // Bent like the skin around it. A step along the normal shows where the normal goes.
        const tip = mesh.applyBoneTransform(i, facing.clone().multiplyScalar(0.01).add(place));
        facing.copy(tip).sub(mesh.applyBoneTransform(i, place));
      }
      place.applyMatrix4(bent ? bent.place : mesh.matrixWorld);
      facing.applyMatrix3(turn).normalize();
      if (color) paint.setRGB(color.getX(i), color.getY(i), color.getZ(i));
      else paint.copy(WHITE);
      const { r, g, b } = surface.tint(paint);
      corners.push(place.x, place.y, place.z, facing.x, facing.y, facing.z, r, g, b);
      corners.push(surface.finish, surface.slot, surface.through?.(i) ?? surface.gloss, surface.soiled, 0, 1, 0);
      corners.push(...(bent ? bent.carriers(i) : [rigid, 0, 1]), bent ? 1 : 0);
    }
    const index = geometry.index;
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i += 1) indices.push(first + (index ? index.getX(i) : i));
  });
  for (const name of [...Object.keys(reading.rooms), ...Object.keys(reading.lamps)])
    if (!seen.includes(name)) throw new Error(`No mesh is called "${name}". Found: ${seen.join(', ')}`);
  return { corners: Float32Array.from(corners), indices: Uint32Array.from(indices) };
}

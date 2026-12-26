import { type Color, DoubleSide, Group, type Material, Mesh, Vector3 } from 'three';
import type { BuildContext } from '../../contract';
import type { PartBin } from '../shapes';
import { contactMesh } from '../soft-parts';
import type { Leaf } from './door';

/** A group of parts that lamps light from inside. */
export interface Room {
  lamp: Vector3;
  color: Color;
  /** 1 is an ordinary room at night. */
  intensity: number;
  /** Half the length of a row of lamps along x, in meters. */
  reach?: number;
  roughness?: number;
}

export interface Dressing {
  /** Both from 0 to 1. Wear makes the paint uneven. */
  dust: number;
  wear: number;
  rooms: Readonly<Record<string, Room>>;
  /** Groups that shine, with their color and brightness. */
  glows: Readonly<Record<string, readonly [color: Color, brightness: number]>>;
  /** Groups so hot or so new that no dust has settled on them, with their roughness. */
  bare?: Readonly<Record<string, number>>;
  /** The door, which turns on its own but is made like the rest. */
  leaf?: Leaf;
}

/** Turns collected parts into a few meshes, each with the material that its name asks for. */
export function dress(
  parts: PartBin,
  { surfaces, footing }: BuildContext,
  { dust, wear, rooms, glows, bare = {}, leaf }: Dressing,
): Group {
  const root = new Group();
  const base = { vertexColors: true, color: 0xffffff, side: DoubleSide } as const;
  const used = new Set(Object.keys(parts.count()));
  const add = (group: string, material: Material, shadows = true): void => {
    if (used.delete(group)) root.add(parts.mesh(group, material, shadows));
    leaf?.dress(group, material, shadows);
  };
  add(
    'canvas',
    surfaces.createSurface({
      ...base,
      roughness: 0.86,
      dust: 0.68 * dust,
      dustBandMeters: 0.55,
      variation: 0.1 + 0.2 * wear,
    }),
  );
  add(
    'hard',
    surfaces.createSurface({
      ...base,
      roughness: 0.62,
      metalness: 0.05,
      dust: 0.7 * dust,
      dustBandMeters: 0.4,
      variation: 0.14 + 0.28 * wear,
    }),
  );
  add(
    'fittings',
    surfaces.createSurface({ ...base, roughness: 0.38, metalness: 0.55, dust: 0.5 * dust }),
  );
  for (const [name, { lamp, color, intensity, reach = 0, roughness = 0.78 }] of Object.entries(
    rooms,
  ))
    add(
      name,
      surfaces.createSurface({
        ...base,
        roughness,
        dust: 0,
        room: { position: lamp, color, intensity, halfLengthMeters: reach },
      }),
    );
  for (const [name, [color, brightness]] of Object.entries(glows))
    add(name, surfaces.createGlow(color, brightness), false);
  for (const [name, roughness] of Object.entries(bare))
    add(name, surfaces.createSurface({ ...base, roughness, dust: 0 }));
  if (footing !== 'deck') add('ground', surfaces.ground);
  used.delete('ground');
  if (used.delete('contact')) root.add(contactMesh(parts));
  add('glass', surfaces.createGlass({ dust: 0.3 * dust }), false);
  if (used.size > 0) throw new Error(`No material for ${[...used].join(', ')}`);
  if (leaf) root.add(leaf.hinge);
  return root;
}

export function trianglesOf(root: Group): number {
  let sum = 0;
  root.traverse((child) => {
    if (child instanceof Mesh) sum += (child.geometry.index?.count ?? 0) / 3;
  });
  return sum;
}

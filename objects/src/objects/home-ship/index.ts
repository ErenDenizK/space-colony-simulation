import { type BufferGeometry, Color, DoubleSide, Group, type Object3D, Vector3 } from 'three';
import type { BuildContext, ColonyObject, Lamp, ObjectDefinition } from '../../contract';
import type { Leaf } from '../../kit/hall/door';
import { type Paint, PartBin } from '../../kit/shapes';
import { contactMesh } from '../../kit/soft-parts';
import { addBerths, BERTHS } from './berths';
import { addCargo, addYard, cargoSpots, mouthPanes } from './cargo';
import { MovedBin, PLAIN, QUILT, SMALL } from './cloak';
import { addHull, type Piece } from './hull';
import {
  CARGO_STEPS,
  cargoAside,
  type CloakName,
  cloakHeight,
  CLOAKS,
  COMMONS,
  HOLD,
  SHIP_SIZES,
  SHIPS,
  type ShipSize,
  YARD_STEPS,
} from './plan';
import { browOf } from './port';
import { Veils } from './veils';

const WARM = new Color(1, 0.72, 0.42);
const NEUTRAL = new Color(1, 0.9, 0.76);

/** The pieces that a ship is made of, by the number that the parameter `piece` has. */
export const PIECES = ['whole', 'hull', 'wide', 'narrow', 'cargo', 'slim'] as const;

const descriptions = new WeakMap<Object3D, Piece>();

/** What a piece tells about its lamps, windows, and door. */
export function describeShip(root: Object3D): Piece {
  const piece = descriptions.get(root);
  if (!piece) throw new Error('This ship was not built here');
  return piece;
}

interface Made {
  parts: PartBin;
  veils: Veils;
  piece: Piece;
}

function dress(
  { parts, veils, piece }: Made,
  { surfaces, footing }: BuildContext,
  wear: number,
  isWhole: boolean,
): Group {
  const root = new Group();
  const leaf: Leaf | undefined = piece.entry?.leaf;
  const base = { vertexColors: true, color: 0xffffff, side: DoubleSide } as const;
  const surface = (options: Parameters<typeof surfaces.createSurface>[0]) =>
    surfaces.createSurface({ ...base, ...options });
  const add = (name: string, material: Parameters<PartBin['mesh']>[1], shadows = true): void => {
    root.add(parts.mesh(name, material, shadows));
    leaf?.dress(name, material, shadows);
  };
  for (const name of Object.keys(parts.count())) {
    const room = piece.rooms.find(({ mesh }) => mesh === name || browOf(mesh) === name);
    if (room)
      add(
        name,
        surface({
          roughness: 0.8,
          dust: 0,
          room: {
            position: room.lamps[0]!,
            color: room.mesh === 'lock' ? NEUTRAL : WARM,
            intensity: 1,
          },
        }),
      );
    else if (name === 'canvas' || name === QUILT || name === PLAIN)
      add(name, surface({ roughness: 0.86, dust: 0.16 - 0.08 * wear, variation: 0.12 }));
    else if (name === 'hard' || name === SMALL)
      add(
        name,
        surface({ roughness: 0.62, metalness: 0.05, dust: 0.2, variation: 0.14 + 0.2 * wear }),
      );
    // Metal and boards that boots keep clean. What dust there is has been laid out as a drift, so
    // the page must not put its own on them: it is as bright as the open ground.
    else if (name === 'footing')
      add(name, surface({ roughness: 0.5, metalness: 0.5, dust: 0, variation: 0.2 }));
    else if (name === 'drift')
      add(name, surface({ roughness: 0.95, dust: 0, color: surfaces.world.worldDust.value }));
    else if (name === 'fittings')
      add(name, surface({ roughness: 0.38, metalness: 0.55, dust: 0.1 }));
    else if (name === 'glass') add(name, surfaces.createGlass({ dust: 0.1 }), false);
    else if (name === 'doorlamp') add(name, surfaces.createGlow(NEUTRAL, 3), false);
    else if (name === 'ground') {
      if (footing !== 'deck') add(name, surfaces.ground);
    } else if (name === 'contact') root.add(contactMesh(parts));
    else throw new Error(`No material for ${name}`);
  }
  for (const mesh of veils.meshes(surfaces, WARM, 2.4, isWhole)) root.add(mesh);
  // The page shows it from afar, in place of what it stands for. Here one is always near.
  const plain = root.getObjectByName(PLAIN);
  if (plain) plain.visible = false;
  if (leaf) root.add(leaf.hinge);
  descriptions.set(root, piece);
  return root;
}

type Build = (made: { parts: PartBin; veils: Veils }) => Piece;

/** What groups of nearly the same surface become where the whole ship stands on the stage. */
const TOGETHER: Record<string, string> = {
  [QUILT]: 'canvas',
  [SMALL]: 'hard',
  footing: 'fittings',
};

/**
 * Parts of the whole ship, in as few meshes as its lamps allow. The page draws single pieces, and
 * only there can one thing stand in for another from afar.
 */
class WholeBin extends PartBin {
  override add(group: string, geometry: BufferGeometry, paint: Paint): this {
    if (group === PLAIN) return this;
    return super.add(TOGETHER[group] ?? group.replace(/-brow$/, ''), geometry, paint);
  }
}

export const definition: ObjectDefinition = {
  id: 'home-ship',
  title: 'Ship that people live in',
  radiusMeters: 12,
  heightMeters: 29.6,
  parameters: {
    crew: { label: 'For 12, 36, 80, 200', min: 0, max: 3, step: 1, initial: 2 },
    cargo: {
      label: 'Hold, from full to empty',
      min: 0,
      max: CARGO_STEPS - 1,
      step: 1,
      initial: 0,
    },
    wear: { label: 'Worn', min: 0, max: 1, step: 0.05, initial: 0 },
    piece: { label: 'Whole, or one piece', min: 0, max: PIECES.length - 1, step: 1, initial: 0 },
  },
  shots: {
    close: { position: [7, 2.4, 17], target: [0.5, 4.6, 3], fovDegrees: 48 },
    whole: { position: [16, 3, 44], target: [1, 13, 0], fovDegrees: 40 },
    door: { position: [6.4, 3, 11.2], target: [2.6, 3, 4], fovDegrees: 46 },
    hold: { position: [-2.6, 2.4, 11.5], target: [-1.5, 3.4, 3], fovDegrees: 50 },
    windows: { position: [13, 14, 15], target: [2.4, 13.4, 1], fovDegrees: 34 },
    back: { position: [-30, 8, -30], target: [0, 13, 0], fovDegrees: 42 },
    town: { position: [26, 6, 62], target: [12, 11, 0], fovDegrees: 46 },
  },
  build: (context, values): ColonyObject => {
    const size = SHIP_SIZES[Math.round(values.crew ?? 2)] ?? 80;
    const cargo = Math.round(values.cargo ?? 0);
    const wear = values.wear ?? 0;
    const { random } = context;
    const piece = PIECES[Math.round(values.piece ?? 0)] ?? 'whole';
    const make = (build: Build, at = new Vector3()): Group => {
      const isWhole = piece === 'whole';
      const made = { parts: isWhole ? new WholeBin() : new PartBin(), veils: new Veils() };
      const root = dress({ ...made, piece: build(made) }, context, wear, isWhole);
      root.position.copy(at);
      return root;
    };
    const hull =
      (name: ShipSize): Build =>
      (made) =>
        addHull(name, { ...made, context, wear });
    const berths =
      (name: CloakName): Build =>
      ({ parts, veils }) => ({
        rooms: addBerths(parts, veils, BERTHS[name], { wear, random }).rooms.map(
          ({ mesh, veil, lamp, panes, spots }) => ({
            mesh,
            shines: veil,
            lamps: [lamp],
            panes,
            spots,
          }),
        ),
        beams: [],
        entry: null,
        ropes: [],
      });
    const load: Build = ({ parts, veils }) => {
      if (size === 12) {
        addYard(parts, Math.min(cargo, YARD_STEPS - 1), random);
        return { rooms: [], beams: [], entry: null, ropes: [] };
      }
      // It is drawn in the space of the ship, but stands on the floor of the hold.
      const down = new Vector3(0, -HOLD.floor, 0);
      const lamp = addCargo(new MovedBin(parts, down), veils, cargo, random).add(down);
      veils.move('holdlamps', down);
      const spots = cargoSpots(cargo).map((spot) => ({ ...spot, at: spot.at.add(down) }));
      const panes = mouthPanes().map((pane) => ({ ...pane, center: pane.center.add(down) }));
      const room = { mesh: 'hold', shines: 'holdlamps', lamps: [lamp], panes, spots };
      return { rooms: [room], beams: [], entry: null, ropes: [] };
    };
    if (piece === 'wide' || piece === 'narrow' || piece === 'slim')
      return { root: make(berths(piece)) };
    if (piece === 'cargo') return { root: make(load) };
    const root = make(hull(size));
    const { entry } = describeShip(root);
    if (piece === 'whole') {
      for (const { x, z, ring, common, cloaks, turn } of SHIPS[size].towers) {
        let foot = ring + (size === 12 ? 0 : cloakHeight(COMMONS[common]));
        for (const name of cloaks) {
          const cabins = make(berths(name), new Vector3(x, foot, z));
          cabins.rotation.y = turn;
          root.add(cabins);
          foot += cloakHeight(CLOAKS[name]);
        }
      }
      if (size === 200) root.add(make(hull(80)));
      if (size !== 12 || cargo < YARD_STEPS - 1)
        root.add(make(load, new Vector3(cargoAside(size), size === 12 ? 0 : HOLD.floor, 0)));
    }
    const lamps: Lamp[] = describeShip(root).beams.map((beam) => ({ ...beam, color: NEUTRAL }));
    return { root, lamps, ...(entry && { motions: { door: entry.leaf.motion } }) };
  },
};

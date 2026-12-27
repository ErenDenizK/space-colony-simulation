import {
  type BufferGeometry,
  Color,
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Vector3,
} from 'three';
import type { BuildContext, Lamp } from '../../contract';
import type { Point3 } from './mesh-writer';
import type { ShellPlan } from './shell';
import { WINDOW } from './window-size';
import { block, button, join, paint, plate, rod, turned, wornPaint } from './shapes';

/**
 * The pressure vessel came by ship: light, exact, and pale. It never touches the printed wall; it
 * shows only where people look out, walk in, or service it.
 */
const ENAMEL = 0xe4dfd3;
const SHADED_ENAMEL = 0xb9b4a8;
const RUBBER = 0x2b2a29;
/** The one accent of the house: the paint of the door. */
const DOOR_PAINT = 0x3f6a63;
const WORN_PAINT = 0x9fb3a6;
const STEEL = 0x9c9a94;
const DARK_STEEL = 0x5d5b57;

interface Parts {
  enamel: BufferGeometry[];
  steel: BufferGeometry[];
  glass: BufferGeometry[];
}

/** Space of an opening: x to the right, y up from the ground, z outward. */
function openingSpace(plan: ShellPlan, s: number, inwardMeters: number): Matrix4 {
  const point = plan.ring.at(s);
  const outward = new Vector3(point.nx, 0, point.nz);
  const right = new Vector3(point.nz, 0, -point.nx);
  return new Matrix4()
    .makeBasis(right, new Vector3(0, 1, 0), outward)
    .setPosition(point.x - point.nx * inwardMeters, 0, point.z - point.nz * inwardMeters);
}

function clamp(at: Point3, turn: number): { enamel: BufferGeometry; steel: BufferGeometry } {
  const place = new Matrix4().makeRotationZ(turn).setPosition(...at);
  return {
    enamel: paint(block([0.11, 0.05, 0.035], [0, 0, 0.015], 0.012), SHADED_ENAMEL).applyMatrix4(
      place,
    ),
    steel: paint(button(0.014, 0.02, 0.004, 10).translate(-0.028, 0, 0.046), STEEL).applyMatrix4(
      place,
    ),
  };
}

function buildWindow(parts: Parts): void {
  const { x, y, width, height, front } = WINDOW;
  const place = (geometry: BufferGeometry, z: number): BufferGeometry =>
    geometry.translate(x, y, z);
  parts.enamel.push(
    paint(
      place(
        plate({
          width: width + 0.3,
          height: height + 0.3,
          radius: 0.46,
          depth: 0.64,
          bevel: 0.028,
          curveSegments: 6,
          holes: [{ width, height, radius: 0.32 }],
        }),
        front,
      ),
      ENAMEL,
    ),
    // The seal sits deep in the collar and shows as a thin dark line around the pane.
    paint(
      place(
        plate({
          width: width + 0.05,
          height: height + 0.05,
          radius: 0.34,
          depth: 0.05,
          curveSegments: 6,
          holes: [{ width: width - 0.07, height: height - 0.07, radius: 0.29 }],
        }),
        front - 0.13,
      ),
      RUBBER,
    ),
    // Skin of the vessel behind the printed wall, seen only through the gap.
    paint(
      plate({
        width: 3.7,
        height: 2.9,
        radius: 0.4,
        depth: 0.06,
        hidden: true,
        holes: [{ y: y - 1.5, width: width + 0.1, height: height + 0.1, radius: 0.36 }],
      }).translate(x, 1.5, 2.0),
      SHADED_ENAMEL,
    ),
  );
  // Ribs of the vessel. Between them and the wall is a hand of cold, empty space.
  for (const dx of [-1.32, 1.36])
    parts.enamel.push(paint(block([0.06, 2.6, 0.08], [x + dx, 1.45, 2.02], 0.014, 1), ENAMEL));
  parts.enamel.push(paint(block([3.4, 0.06, 0.08], [x, 2.5, 2.02], 0.014, 1), ENAMEL));
  parts.glass.push(
    place(plate({ width, height, radius: 0.32, depth: 0.02, bevel: 0.004 }), front - 0.145),
  );
  const halfWidth = width / 2 + 0.075;
  const halfHeight = height / 2 + 0.075;
  const clamps: [number, number, number][] = [
    [-0.62, halfHeight, -Math.PI / 2],
    [0, halfHeight, -Math.PI / 2],
    [0.62, halfHeight, -Math.PI / 2],
    [-0.62, -halfHeight, Math.PI / 2],
    [0, -halfHeight, Math.PI / 2],
    [0.62, -halfHeight, Math.PI / 2],
    [halfWidth, 0.14, Math.PI],
    [halfWidth, -0.14, Math.PI],
    [-halfWidth, 0.14, 0],
    [-halfWidth, -0.14, 0],
  ];
  for (const [dx, dy, turn] of clamps) {
    const pair = clamp([x + dx, y + dy, front], turn);
    parts.enamel.push(pair.enamel);
    parts.steel.push(pair.steel);
  }
}

const DOOR_FLOOR = 0.16;
const DOOR_MIDDLE = DOOR_FLOOR + 1.04;

function buildDoor(place: Matrix4): Parts {
  const parts: Parts = { enamel: [], steel: [], glass: [] };
  const port = { x: 0, y: 0.5, width: 0.36, height: 0.36, radius: 0.18 };
  parts.enamel.push(
    paint(
      plate({
        width: 2.5,
        height: 2.8,
        radius: 0.3,
        depth: 0.05,
        hidden: true,
        holes: [{ y: DOOR_MIDDLE - 0.9, width: 0.5, height: 0.5, radius: 0.25 }],
      }).translate(0, 1.4, -0.3),
      SHADED_ENAMEL,
    ),
    paint(
      plate({
        width: 1.46,
        height: 2.4,
        radius: 0.38,
        depth: 0.36,
        bevel: 0.03,
        curveSegments: 6,
        holes: [{ width: 1.1, height: 2.08, radius: 0.24 }],
      }).translate(0, DOOR_MIDDLE, 0),
      ENAMEL,
    ),
    paint(
      plate({
        width: 1.12,
        height: 2.1,
        radius: 0.25,
        depth: 0.05,
        holes: [{ width: 1.02, height: 2.0, radius: 0.2 }],
      }).translate(0, DOOR_MIDDLE, -0.1),
      RUBBER,
    ),
    wornPaint(
      plate({
        width: 1.07,
        height: 2.05,
        radius: 0.225,
        depth: 0.09,
        bevel: 0.022,
        curveSegments: 6,
        holes: [port],
      }).translate(0, DOOR_MIDDLE, -0.075),
      DOOR_PAINT,
      WORN_PAINT,
    ),
    // A pressed field stiffens the lower half, where boots and crates knock against it.
    wornPaint(
      plate({ width: 0.78, height: 0.86, radius: 0.13, depth: 0.05, bevel: 0.018 }).translate(
        0,
        DOOR_MIDDLE - 0.46,
        -0.055,
      ),
      DOOR_PAINT,
      WORN_PAINT,
    ),
  );
  parts.steel.push(
    paint(
      plate({
        width: 0.46,
        height: 0.46,
        radius: 0.23,
        depth: 0.05,
        bevel: 0.012,
        curveSegments: 6,
        holes: [{ width: 0.32, height: 0.32, radius: 0.16 }],
      }).translate(0, DOOR_MIDDLE + 0.5, -0.045),
      STEEL,
    ),
    // Lever: hub, arm, and a worn grip at hand height.
    paint(button(0.055, 0.07, 0.012).translate(0.38, DOOR_MIDDLE + 0.02, -0.02), DARK_STEEL),
    paint(
      rod(
        [
          [0.38, DOOR_MIDDLE + 0.02, -0.01],
          [0.38, DOOR_MIDDLE + 0.02, 0.05],
          [0.3, DOOR_MIDDLE + 0.02, 0.065],
          [0.08, DOOR_MIDDLE + 0.02, 0.065],
        ],
        0.016,
        18,
      ),
      STEEL,
    ),
    // Grab rail for a suited hand, worn bright.
    paint(
      rod(
        [
          [0.64, DOOR_MIDDLE - 0.42, 0],
          [0.64, DOOR_MIDDLE - 0.41, 0.075],
          [0.64, DOOR_MIDDLE - 0.3, 0.09],
          [0.64, DOOR_MIDDLE + 0.3, 0.09],
          [0.64, DOOR_MIDDLE + 0.41, 0.075],
          [0.64, DOOR_MIDDLE + 0.42, 0],
        ],
        0.017,
        30,
      ),
      STEEL,
    ),
  );
  for (const y of [-0.62, 0.62]) {
    parts.steel.push(
      paint(
        turned(
          [
            [0, -0.1],
            [0.03, -0.1],
            [0.03, 0.1],
            [0, 0.1],
          ],
          [-0.555, DOOR_MIDDLE + y, -0.03],
          14,
        ),
        DARK_STEEL,
      ),
    );
    parts.enamel.push(
      paint(block([0.24, 0.09, 0.03], [-0.43, DOOR_MIDDLE + y, -0.055], 0.012), DOOR_PAINT),
    );
  }
  // A grating to stamp dust off, let into the first printed step.
  parts.steel.push(
    ...Array.from({ length: 9 }, (_, index) =>
      paint(
        block([1.12, 0.035, 0.018], [0, DOOR_FLOOR - 0.02, 0.06 + index * 0.05], 0.005, 1),
        DARK_STEEL,
      ),
    ),
  );
  for (const x of [-0.56, 0, 0.56])
    parts.steel.push(
      paint(block([0.025, 0.045, 0.45], [x, DOOR_FLOOR - 0.025, 0.26], 0.005, 1), DARK_STEEL),
    );
  // Lamp under its own small hood.
  parts.enamel.push(paint(block([0.42, 0.045, 0.42], [0, DOOR_MIDDLE + 1.29, 0.19], 0.02), ENAMEL));
  parts.glass.push(
    plate({ width: 0.34, height: 0.34, radius: 0.17, depth: 0.012, bevel: 0.003 }).translate(
      0,
      DOOR_MIDDLE + 0.5,
      -0.09,
    ),
  );
  return {
    enamel: [join(parts.enamel, place)],
    steel: [join(parts.steel, place)],
    glass: [join(parts.glass, place)],
  };
}

/** Oxygen and water stand outside the living space, where they can be swapped without a suit lock. */
function buildService(place: Matrix4): Parts {
  const parts: Parts = { enamel: [], steel: [], glass: [] };
  parts.enamel.push(
    paint(
      plate({ width: 2.4, height: 2.2, radius: 0.2, depth: 0.05, hidden: true }).translate(
        0,
        1.15,
        -0.45,
      ),
      SHADED_ENAMEL,
    ),
  );
  const tank = (x: number, height: number): void => {
    parts.enamel.push(
      paint(
        turned(
          [
            [0, 0.3],
            [0.17, 0.32],
            [0.245, 0.42],
            [0.25, 0.46],
            [0.25, height - 0.16],
            [0.245, height - 0.12],
            [0.17, height - 0.02],
            [0.05, height],
          ],
          [x, 0, -0.1],
          28,
        ),
        ENAMEL,
      ),
    );
    for (const y of [0.62, height - 0.34])
      parts.steel.push(
        paint(
          turned(
            [
              [0.25, -0.025],
              [0.262, -0.02],
              [0.262, 0.02],
              [0.25, 0.025],
            ],
            [x, y, -0.1],
            28,
          ),
          DARK_STEEL,
        ),
      );
    parts.steel.push(
      paint(
        turned(
          [
            [0.05, 0],
            [0.05, 0.07],
            [0.025, 0.08],
            [0.025, 0.12],
            [0, 0.12],
          ],
          [x, height - 0.01, -0.1],
          14,
        ),
        STEEL,
      ),
      paint(
        rod(
          [
            [x, height + 0.09, -0.1],
            [x, height + 0.12, -0.2],
            [x, height + 0.02, -0.4],
          ],
          0.014,
          14,
        ),
        STEEL,
      ),
    );
  };
  tank(-0.56, 1.42);
  tank(0, 1.5);
  tank(0.56, 1.42);
  return {
    enamel: [join(parts.enamel, place)],
    steel: [join(parts.steel, place)],
    glass: [],
  };
}

/** Height of the middle of the small panes: eye level for someone sitting up in bed. */
const PORT_MIDDLE = 1.65;

/** A small pane beside a bed. */
function buildPort(place: Matrix4, width: number, height: number): Parts {
  const radius = Math.min(height / 2, 0.26);
  const collar = plate({
    width: width + 0.24,
    height: height + 0.24,
    radius: radius + 0.12,
    depth: 0.35,
    bevel: 0.025,
    curveSegments: 4,
    holes: [{ width, height, radius }],
  }).translate(0, PORT_MIDDLE, 0);
  const skin = plate({
    width: width + 1.1,
    height: 1.6,
    radius: 0.2,
    depth: 0.05,
    hidden: true,
    holes: [{ width: width + 0.08, height: height + 0.08, radius: radius + 0.04 }],
  }).translate(0, PORT_MIDDLE, -0.3);
  const pane = plate({
    width: width + 0.02,
    height: height + 0.02,
    radius: radius + 0.01,
    depth: 0.015,
    bevel: 0.003,
  }).translate(0, PORT_MIDDLE, -0.12);
  return {
    enamel: [join([paint(collar, ENAMEL), paint(skin, SHADED_ENAMEL)], place)],
    steel: [],
    glass: [pane.applyMatrix4(place)],
  };
}

/** What comes up through the soil: a round skylight and the chimney of the air plant. */
function buildRoof(): Parts {
  const skylight: Point3 = [0.55, 0, -0.35];
  const chimney: Point3 = [-2.75, 0, -1.15];
  return {
    enamel: [
      paint(
        turned(
          [
            [0.56, 2.9],
            [0.56, 3.78],
            [0.54, 3.82],
            [0.48, 3.82],
            [0.46, 3.78],
            [0.46, 3.2],
          ],
          skylight,
          32,
        ),
        ENAMEL,
      ),
      paint(
        turned(
          [
            [0.17, 2.7],
            [0.17, 3.25],
            [0.12, 3.32],
            [0.12, 4.82],
          ],
          chimney,
          20,
        ),
        ENAMEL,
      ),
      paint(
        turned(
          [
            [0, 4.86],
            [0.2, 4.86],
            [0.21, 4.88],
            [0.2, 4.9],
            [0.06, 4.97],
            [0, 4.97],
          ],
          chimney,
          20,
        ),
        ENAMEL,
      ),
    ],
    steel: [
      paint(
        turned(
          [
            [0.09, 4.7],
            [0.09, 4.88],
          ],
          chimney,
          14,
        ),
        DARK_STEEL,
      ),
      paint(
        turned(
          [
            [0.12, 4.3],
            [0.135, 4.3],
            [0.135, 4.35],
            [0.12, 4.35],
          ],
          chimney,
          20,
        ),
        DARK_STEEL,
      ),
    ],
    glass: [
      turned(
        [
          [0.47, 3.79],
          [0.36, 3.87],
          [0.18, 3.91],
          [0, 3.92],
        ],
        skylight,
        28,
      ),
    ],
  };
}

/**
 * Small lit spaces behind the side panes, so that they have depth instead of a painted glow. All
 * share one geometry and one material, because room light is computed in the space of each mesh.
 */
function buildAlcoves(
  { surfaces }: BuildContext,
  places: readonly (readonly [place: Matrix4, middleY: number])[],
  brightness: number,
): Mesh[] {
  const size = 1;
  const depth = 0.42;
  const panel = (width: number, height: number): BufferGeometry => new PlaneGeometry(width, height);
  const box = join([
    paint(panel(size, size).translate(0, 0, -depth), 0xdccdb4),
    paint(
      panel(depth, size)
        .rotateY(Math.PI / 2)
        .translate(-size / 2, 0, -depth / 2),
      0xdccdb4,
    ),
    paint(
      panel(depth, size)
        .rotateY(-Math.PI / 2)
        .translate(size / 2, 0, -depth / 2),
      0xc9b698,
    ),
    paint(
      panel(size, depth)
        .rotateX(-Math.PI / 2)
        .translate(0, -size / 2, -depth / 2),
      0x8a6848,
    ),
    paint(
      panel(size, depth)
        .rotateX(Math.PI / 2)
        .translate(0, size / 2, -depth / 2),
      0xe6dac4,
    ),
    // Folded cloth hangs at one side.
    ...[0, 1, 2, 3].map((fold) =>
      paint(
        turned(
          [
            [0.035, -size / 2],
            [0.03, 0],
            [0.035, size / 2],
          ],
          [size * 0.18 + fold * 0.05, 0, -0.14],
          10,
        ),
        fold % 2 === 0 ? 0x8c6a4e : 0x7d5c42,
      ),
    ),
  ]);
  const material = surfaces.createSurface({
    vertexColors: true,
    dust: 0,
    side: DoubleSide,
    room: {
      position: new Vector3(-0.15, 0.2, -0.18),
      color: new Color(1, 0.72, 0.43),
      intensity: brightness,
    },
  });
  return places.map(([place, middleY]) => {
    const alcove = new Mesh(box, material);
    // It also keeps low sun from passing through the house from pane to pane.
    alcove.castShadow = true;
    alcove.applyMatrix4(place.clone().multiply(new Matrix4().makeTranslation(0, middleY, -0.32)));
    return alcove;
  });
}

export function buildVessel(
  context: BuildContext,
  plan: ShellPlan,
): { group: Group; lamps: Lamp[] } {
  const { surfaces, nightness } = context;
  const group = new Group();
  const doorPlace = openingSpace(plan, plan.doorOpening.center, 0.62);
  const parts: Parts = { enamel: [], steel: [], glass: [] };
  buildWindow(parts);
  const portPlaces = plan.smallOpenings.map(({ center }) => openingSpace(plan, center, 0.55));
  for (const built of [
    buildDoor(doorPlace),
    buildService(openingSpace(plan, plan.backOpening.center, 0.62)),
    ...portPlaces.map((place, index) => buildPort(place, index === 2 ? 0.95 : 0.52, 0.52)),
    buildRoof(),
  ]) {
    parts.enamel.push(...built.enamel);
    parts.steel.push(...built.steel);
    parts.glass.push(...built.glass);
  }
  const enamel = new Mesh(
    join(parts.enamel),
    surfaces.createSurface({
      vertexColors: true,
      roughness: 0.6,
      dust: 0.3,
      dustBandMeters: 0.45,
      variation: 0.06,
    }),
  );
  const steel = new Mesh(
    join(parts.steel),
    surfaces.createSurface({ vertexColors: true, roughness: 0.34, metalness: 0.75, dust: 0.25 }),
  );
  const glass = new Mesh(join(parts.glass), surfaces.createGlass({ opacity: 0.08 }));
  enamel.castShadow = enamel.receiveShadow = true;
  steel.castShadow = steel.receiveShadow = true;

  const doorLight = new Mesh(
    paint(block([0.28, 0.02, 0.09], [0, DOOR_MIDDLE + 1.26, 0.32], 0.008), 0).applyMatrix4(
      doorPlace,
    ),
    surfaces.createGlow(0xffd2a0, 0.6 + nightness * 6),
  );
  const shaftGlow = new Mesh(
    turned(
      [
        [0.455, 3.74],
        [0.3, 3.81],
        [0.14, 3.845],
        [0, 3.85],
      ],
      [0.55, 0, -0.35],
      24,
    ),
    surfaces.createGlow(0xffc48a, 0.6 + nightness * 1.1),
  );
  group.add(
    shaftGlow,
    enamel,
    steel,
    glass,
    doorLight,
    ...buildAlcoves(
      context,
      [[doorPlace, DOOR_MIDDLE + 0.4], ...portPlaces.map((place) => [place, PORT_MIDDLE] as const)],
      0.55 + nightness * 0.5,
    ),
  );

  const warm = new Color(1, 0.7, 0.42);
  return {
    group,
    lamps: [
      {
        position: new Vector3(0, DOOR_MIDDLE + 1.22, 0.42).applyMatrix4(doorPlace),
        target: new Vector3(0.1, 0, 1.1).applyMatrix4(doorPlace),
        halfAngle: 1.2,
        color: warm,
        intensity: 1.0,
        sizeMeters: 0.2,
      },
      ...portPlaces.map((place): Lamp => ({
        position: new Vector3(0, PORT_MIDDLE + 0.26, -0.66).applyMatrix4(place),
        target: new Vector3(0, 0, 3).applyMatrix4(place),
        halfAngle: 0.85,
        color: warm,
        intensity: 1.3,
      })),
    ],
  };
}

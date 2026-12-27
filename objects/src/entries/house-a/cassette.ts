import type { Matrix4 } from 'three';
import { box, casing, fill, type PartBin, rim, roundedRectangle, turned } from './geometry';
import { ease } from './noise';
import type { Palette } from './palette';

/** A one-piece casting that carries a pane and seals it into the rough wall. */
export interface CassetteShape {
  /** Clear opening. */
  width: number;
  height: number;
  cornerRadius: number;
  /** Middle of the opening above the ground. */
  centerY: number;
  /** Width of the face around the opening. */
  lip: number;
  /** Where the face stands, out from the wall's face at the ground. */
  front: number;
  /** Where the pane sits. */
  glass: number;
  /** Where the casting ends inside the house. */
  back: number;
}

export function addCassette(
  bin: PartBin,
  palette: Palette,
  shape: CassetteShape,
  place: Matrix4,
): void {
  const { width, height, cornerRadius, centerY, lip, front, glass, back } = shape;
  const opening = roundedRectangle(width, height, cornerRadius, 0, centerY);
  const outside = roundedRectangle(width + 2 * lip, height + 2 * lip, 0.045, 0, centerY);
  bin.add(
    'enamel',
    casing(
      opening,
      outside,
      [
        [0.9, back],
        [0.9, front - 0.07, 0.006],
        [1, front - 0.06, 0.008],
        [1, front, 0.012],
        [0.72, front, 0.008],
        // The splay lets in light from the side and keeps the pane out of blown sand.
        [0.06, glass + 0.07, 0.008],
        [0, glass + 0.07, 0.006],
        [0, glass],
      ],
      lip,
    ),
    palette.enamel,
    // Fewer hands and less light reach the back of the reveal.
    { place, shade: ({ z }) => 0.72 + 0.28 * ease(glass, front - 0.05, z) },
  );
  addGlazing(bin, palette, opening, glass, place);
}

/** Pane, seal, and the bolted ring that presses them together. The ring is what wears out. */
function addGlazing(
  bin: PartBin,
  palette: Palette,
  opening: ReturnType<typeof roundedRectangle>,
  glass: number,
  place: Matrix4,
): void {
  bin.add(
    'dark',
    rim(opening, [
      [0.004, glass + 0.03],
      [-0.012, glass + 0.034, 0.006],
      [-0.05, glass + 0.024, 0.008],
      [-0.054, glass],
      [-0.054, glass - 0.03],
      [0, glass - 0.03],
    ]),
    palette.dark,
    { place },
  );
  const spacing = 0.155;
  let sinceLast = spacing / 2;
  opening.forEach((from, index) => {
    const to = opening[(index + 1) % opening.length] ?? from;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    let position = spacing - sinceLast;
    while (position < length) {
      const t = position / length;
      const nx = from.nx + (to.nx - from.nx) * t;
      const ny = from.ny + (to.ny - from.ny) * t;
      // Hardly larger than a pixel: a cone of six faces is all that light can show of a bolt.
      const bolt = turned(
        [
          [0.0095, 0],
          [0, 0.007],
        ],
        6,
      )
        .rotateX(Math.PI / 2)
        .translate(
          from.x + (to.x - from.x) * t - nx * 0.03,
          from.y + (to.y - from.y) * t - ny * 0.03,
          glass + 0.026,
        );
      bin.add('dark', bolt, palette.enamelShade, { place });
      position += spacing;
    }
    sinceLast = (sinceLast + length) % spacing;
  });
  bin.add('glass', fill(opening, glass, -0.05), palette.enamel, { place });
}

export function addPost(
  bin: PartBin,
  palette: Palette,
  shape: CassetteShape,
  x: number,
  place: Matrix4,
): void {
  const { height, centerY, glass } = shape;
  const post = box(0.06, height + 0.02, 0.09, 0.012).translate(x, centerY, glass + 0.055);
  bin.add('enamel', post, palette.enamel, {
    place,
    // Only its face is polished; the sides next to the panes are left as cast.
    shade: (_, normal) => (Math.abs(normal.x) > 0.5 ? 0.4 : 1),
  });
  const seal = box(0.084, height, 0.13, 0.008, 1).translate(x, centerY, glass - 0.04);
  bin.add('dark', seal, palette.dark, { place });
}

/** A sill that throws dust and frost clear of the wall below. */
export function addSillPlate(
  bin: PartBin,
  palette: Palette,
  shape: CassetteShape,
  place: Matrix4,
): void {
  const width = shape.width + 2 * shape.lip + 0.12;
  const y = shape.centerY - shape.height / 2 - shape.lip;
  const plate = box(width, 0.04, 0.5, 0.01).translate(0, y - 0.022, shape.front - 0.19);
  bin.add('enamel', plate, palette.enamel, { place });
}

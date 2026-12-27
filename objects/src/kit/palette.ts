import { Color, type Vector3 } from 'three';

/** Few colors: undyed canvas, one painted hard shell, dark fittings, and one warm accent. */
export const PALETTE = {
  canvas: new Color(0xe9dfca),
  canvasSoil: new Color(0xb79a7a),
  ballast: new Color(0xb8a686),
  webbing: new Color(0x8d8064),
  rope: new Color(0xcbbd9d),
  shell: new Color(0x5f6f68),
  shellDark: new Color(0x3c4744),
  shellInside: new Color(0xb9b7a6),
  fitting: new Color(0x2f3433),
  steel: new Color(0x9a9c96),
  accent: new Color(0xc08d47),
  rubber: new Color(0x1d2020),
  wood: new Color(0xb98554),
  woodDark: new Color(0x7d5636),
  lining: new Color(0xe6d5b4),
  leaf: new Color(0x5c7a3c),
  leafDark: new Color(0x3f5e33),
  clay: new Color(0xb8593a),
  wool: new Color(0xb5472f),
  linen: new Color(0xf0e6d2),
  ink: new Color(0x2f4858),
} as const;

export const shade = (color: Color, factor: number): Color => color.clone().multiplyScalar(factor);
export const blend = (from: Color, to: Color, share: number): Color => from.clone().lerp(to, share);

/** Paint wears thin on the bevels of frames that face the front or back. Hands and grit do that. */
export const wornEdges =
  (color: Color) =>
  (_position: Vector3, normal: Vector3): Color =>
    shade(color, Math.min(Math.abs(normal.z), Math.hypot(normal.x, normal.y)) > 0.3 ? 1.75 : 1);

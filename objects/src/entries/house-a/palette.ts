import { Color } from 'three';

const mixed = (from: Color, to: Color, share: number): Color => from.clone().lerp(to, share);

/**
 * Two families only. The heavy parts take their color from the ground they were made of, so the
 * house belongs to any world. The carried parts keep the color they had at home.
 */
export interface Palette {
  /** Tones of the rammed lifts, dark to pale. */
  strata: readonly Color[];
  /** Cast and polished: coping, beam, bench, paving. */
  stone: Color;
  stoneDark: Color;
  enamel: Color;
  enamelShade: Color;
  dark: Color;
  /** Everything a gloved hand should find. */
  touch: Color;
}

export function createPalette(dust: Color): Palette {
  const pale = new Color(0.8, 0.74, 0.66);
  const deep = dust.clone().multiplyScalar(0.42);
  return {
    strata: [
      mixed(dust, deep, 0.85),
      mixed(dust, deep, 0.42),
      dust.clone().multiplyScalar(0.88),
      mixed(dust, pale, 0.12),
      mixed(dust, pale, 0.42),
    ],
    stone: mixed(dust, pale, 0.45),
    stoneDark: mixed(dust, pale, 0.25).multiplyScalar(0.8),
    enamel: new Color(0.8, 0.77, 0.7),
    enamelShade: new Color(0.6, 0.57, 0.51),
    dark: new Color(0.045, 0.045, 0.048),
    touch: new Color(0.86, 0.43, 0.06),
  };
}

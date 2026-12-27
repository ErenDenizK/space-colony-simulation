/**
 * A setting describes light, air, and ground as plain data. The three below are for judging.
 * Colors are linear-light sRGB triples; intensities are relative, tuned by eye (assumed values).
 */
export type Rgb = readonly [number, number, number];

/** What the site is made of. It decides the shape of the land and how a building is founded. */
export type Land = 'soil' | 'ice' | 'cloud' | 'sea';

export interface Setting {
  title: string;
  land: Land;
  /** Direction toward the main light: elevation above the horizon and azimuth from +z toward +x. */
  sun: {
    elevationDegrees: number;
    azimuthDegrees: number;
    color: Rgb;
    intensity: number;
    /** Apparent half-width; decides how soft shadows get with distance. */
    softnessDegrees: number;
    /** Brightness of the visible disc; 0 hides it. */
    disc: number;
    discDegrees: number;
  };
  sky: {
    zenith: Rgb;
    horizon: Rgb;
    /** Light scattered around the sun: a wide warm part and a narrow core. */
    glow: Rgb;
    core: Rgb;
    /** Higher values keep the horizon color in a thinner band. */
    falloff: number;
    stars: number;
    ambient: number;
  };
  air: {
    /** Extinction per meter at the ground, and the height over which it falls by a factor e. */
    densityPerMeter: number;
    scaleHeightMeters: number;
    /** Share of the haze light that comes straight from the sun and can be shadowed. */
    sunShare: number;
    /** How strongly lamps light the air. */
    lampGlow: number;
  };
  ground: {
    light: Rgb;
    dark: Rgb;
    /** Fine material that settles on objects. */
    dust: Rgb;
    strata: readonly [Rgb, Rgb, Rgb, Rgb];
    roughness: number;
  };
  /** 0: lamps are off or unnoticed. 1: lamps carry the picture. */
  nightness: number;
  exposure: number;
  bloom: number;
}

const SAND = {
  light: [0.6, 0.37, 0.235],
  dark: [0.37, 0.19, 0.115],
  dust: [0.55, 0.34, 0.215],
  strata: [
    [0.5, 0.24, 0.13],
    [0.66, 0.42, 0.27],
    [0.33, 0.13, 0.08],
    [0.74, 0.55, 0.4],
  ],
  roughness: 0.95,
} as const satisfies Setting['ground'];

/** Open water under a gray sky. Only the first two colors are seen. */
const WATER = {
  light: [0.017, 0.03, 0.045],
  dark: [0.008, 0.016, 0.027],
  dust: [0.6, 0.6, 0.58],
  strata: SAND.strata,
  roughness: 0.3,
} as const satisfies Setting['ground'];

export const SETTINGS = {
  day: {
    title: 'Day',
    land: 'soil',
    sun: {
      elevationDegrees: 19,
      azimuthDegrees: -62,
      color: [1, 0.85, 0.67],
      intensity: 6.6,
      softnessDegrees: 0.9,
      disc: 14,
      discDegrees: 0.9,
    },
    sky: {
      zenith: [0.25, 0.33, 0.43],
      horizon: [0.98, 0.76, 0.57],
      glow: [1.05, 0.7, 0.42],
      // Martian dust scatters blue light forward, so the sky next to the sun is pale and cool.
      core: [0.62, 0.72, 0.8],
      falloff: 0.55,
      stars: 0,
      ambient: 0.72,
    },
    air: { densityPerMeter: 0.0021, scaleHeightMeters: 60, sunShare: 0.55, lampGlow: 0.2 },
    ground: SAND,
    nightness: 0,
    exposure: 1.25,
    bloom: 0.1,
  },
  night: {
    title: 'Night',
    land: 'soil',
    sun: {
      elevationDegrees: 36,
      azimuthDegrees: -74,
      color: [0.34, 0.6, 1],
      intensity: 1.05,
      softnessDegrees: 1.4,
      disc: 0,
      discDegrees: 0.6,
    },
    sky: {
      zenith: [0.01, 0.03, 0.075],
      horizon: [0.05, 0.125, 0.22],
      glow: [0.05, 0.1, 0.16],
      core: [0.05, 0.08, 0.12],
      falloff: 0.6,
      stars: 0.8,
      ambient: 1.35,
    },
    air: { densityPerMeter: 0.0028, scaleHeightMeters: 55, sunShare: 0.45, lampGlow: 0.9 },
    ground: SAND,
    nightness: 1,
    exposure: 1.7,
    bloom: 0.34,
  },
  starless: {
    title: 'Starless',
    land: 'soil',
    sun: {
      elevationDegrees: 50,
      azimuthDegrees: -140,
      color: [0.55, 0.65, 1],
      intensity: 0.05,
      softnessDegrees: 6,
      disc: 0,
      discDegrees: 0.6,
    },
    sky: {
      zenith: [0.003, 0.004, 0.0068],
      horizon: [0.0085, 0.0092, 0.0125],
      glow: [0, 0, 0],
      core: [0, 0, 0],
      falloff: 0.5,
      stars: 1,
      ambient: 1.6,
    },
    air: { densityPerMeter: 0.004, scaleHeightMeters: 30, sunShare: 0.2, lampGlow: 0.45 },
    ground: {
      light: [0.34, 0.35, 0.38],
      dark: [0.13, 0.13, 0.15],
      dust: [0.42, 0.43, 0.46],
      strata: [
        [0.22, 0.22, 0.25],
        [0.36, 0.36, 0.4],
        [0.1, 0.1, 0.12],
        [0.5, 0.52, 0.56],
      ],
      roughness: 0.8,
    },
    nightness: 1,
    exposure: 1.6,
    bloom: 0.4,
  },
  /** The edge between day and night on a world that always shows its red star the same side. */
  ice: {
    title: 'Ice under a red star',
    land: 'ice',
    sun: {
      elevationDegrees: 8,
      azimuthDegrees: -58,
      color: [1, 0.42, 0.2],
      intensity: 6.6,
      softnessDegrees: 1.6,
      disc: 9,
      discDegrees: 2.1,
    },
    sky: {
      zenith: [0.035, 0.085, 0.15],
      horizon: [0.3, 0.34, 0.4],
      glow: [1.25, 0.4, 0.16],
      core: [0.7, 0.3, 0.14],
      falloff: 0.5,
      stars: 0.5,
      ambient: 0.85,
    },
    air: { densityPerMeter: 0.0024, scaleHeightMeters: 42, sunShare: 0.5, lampGlow: 0.6 },
    ground: {
      light: [0.72, 0.8, 0.86],
      dark: [0.5, 0.64, 0.74],
      dust: [0.8, 0.86, 0.9],
      strata: [
        [0.5, 0.68, 0.78],
        [0.78, 0.86, 0.9],
        [0.26, 0.46, 0.6],
        [0.86, 0.9, 0.93],
      ],
      roughness: 0.62,
    },
    nightness: 0.55,
    exposure: 1.45,
    bloom: 0.24,
  },
  /** High in a thick atmosphere, where the air has the pressure and warmth of a mild evening. */
  clouds: {
    title: 'Above the clouds',
    land: 'cloud',
    sun: {
      elevationDegrees: 13,
      azimuthDegrees: -70,
      color: [1, 0.76, 0.46],
      intensity: 6.2,
      softnessDegrees: 2.4,
      disc: 7,
      discDegrees: 1.6,
    },
    sky: {
      zenith: [0.1, 0.24, 0.48],
      horizon: [0.92, 0.72, 0.58],
      glow: [0.95, 0.62, 0.3],
      core: [0.9, 0.75, 0.5],
      falloff: 0.42,
      stars: 0,
      ambient: 0.85,
    },
    air: { densityPerMeter: 0.00028, scaleHeightMeters: 60, sunShare: 0.45, lampGlow: 0.2 },
    ground: {
      light: [0.86, 0.8, 0.74],
      dark: [0.78, 0.68, 0.55],
      dust: [0.8, 0.72, 0.5],
      strata: [
        [0.8, 0.7, 0.55],
        [0.85, 0.75, 0.6],
        [0.7, 0.6, 0.5],
        [0.9, 0.82, 0.7],
      ],
      roughness: 1,
    },
    nightness: 0.12,
    exposure: 1.15,
    bloom: 0.14,
  },
  /** A town on rafts. The stage puts a raft there if a thing asks for it. */
  sea: {
    title: 'At sea',
    land: 'sea',
    sun: {
      elevationDegrees: 24,
      azimuthDegrees: -52,
      color: [1, 0.93, 0.82],
      intensity: 5.6,
      softnessDegrees: 1.2,
      disc: 8,
      discDegrees: 0.6,
    },
    sky: {
      zenith: [0.16, 0.25, 0.42],
      horizon: [0.66, 0.72, 0.8],
      glow: [0.6, 0.55, 0.45],
      core: [0.5, 0.48, 0.42],
      falloff: 0.5,
      stars: 0,
      ambient: 0.8,
    },
    air: { densityPerMeter: 0.0016, scaleHeightMeters: 60, sunShare: 0.5, lampGlow: 0.2 },
    ground: WATER,
    nightness: 0,
    exposure: 1.2,
    bloom: 0.08,
  },
  'sea-night': {
    title: 'At sea by night',
    land: 'sea',
    sun: {
      elevationDegrees: 36,
      azimuthDegrees: -74,
      color: [0.4, 0.6, 1],
      intensity: 0.5,
      softnessDegrees: 1.4,
      disc: 0,
      discDegrees: 0.6,
    },
    sky: {
      zenith: [0.006, 0.014, 0.035],
      horizon: [0.025, 0.05, 0.09],
      glow: [0.02, 0.04, 0.07],
      core: [0.02, 0.03, 0.05],
      falloff: 0.6,
      stars: 0.8,
      ambient: 1.2,
    },
    air: { densityPerMeter: 0.0028, scaleHeightMeters: 55, sunShare: 0.45, lampGlow: 0.7 },
    ground: WATER,
    nightness: 1,
    exposure: 1.7,
    bloom: 0.3,
  },
} as const satisfies Record<string, Setting>;

export const SETTING_IDS: readonly string[] = Object.keys(SETTINGS);

export function findSetting(id: string): Setting {
  const setting = (SETTINGS as Record<string, Setting>)[id];
  if (!setting) throw new Error(`Unknown setting "${id}". Known: ${SETTING_IDS.join(', ')}`);
  return setting;
}

/**
 * Draws a planet, its air, and its settlement.
 *
 * The origin is the settlement, so numbers stay small where the eye comes
 * close. One frame is: solid things into a high-range image, a march through
 * the air at half size, both joined, a soft glow, and the final tones.
 */

import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  Data3DTexture,
  DataTexture,
  DataUtils,
  DepthTexture,
  DoubleSide,
  FloatType,
  GLSL3,
  Group,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LessEqualCompare,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  NearestFilter,
  OneFactor,
  OneMinusDstAlphaFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  PerspectiveCamera,
  Points,
  RawShaderMaterial,
  RedFormat,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  type Object3D,
  Sphere,
  UnsignedByteType,
  UnsignedIntType,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
  ZeroFactor,
  type IUniform,
  type Material,
  type ShaderMaterialParameters,
  type Texture,
} from 'three';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { Planet } from '../core/planet/parameters.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import type { Unseen } from '../core/planet/unseen.ts';
import { bandFront, wayOf } from '../core/planet/weather-course.ts';
import {
  bandAt,
  frontOf,
  lightBeneath,
  tornOver,
  turnedBy,
  type Front as StormFront,
} from '../core/planet/weather-systems.ts';
import { RandomStream } from '../core/random.ts';
import { AIR_TABLES, lightAtSite, lightOnClouds, sidesOf, type AirTables } from './air.ts';
import { Eyes, type EyeName } from './eyes/eyes.ts';
import { towersAround } from './aloft.ts';
import { Bodies, type BodySight, type ShownBody } from './bodies.ts';
import { cloudGrowth, openToward, tornRank } from './clouds.ts';
import type { ModelMaterials } from './copies.ts';
import {
  adaptedBy,
  adaptedToLowStar,
  lightOnWalls,
  openedFor,
  openSeaShare,
  WHITE_SINE,
} from './exposure.ts';
import {
  brighterOn,
  dampUnder,
  deepOver,
  drawnUnder,
  lampsByDay,
  letsBy,
  LID,
  lineAhead,
  luxOf,
  mistGlow,
  NO_LID,
  paneOf,
  shineOf,
  skylineOf,
  tintOf,
  waterBehind,
  type Lid,
} from './lid.ts';
import { takeFirstCorner } from './first-corner.ts';
import { CloudShade } from './cloud-shade.ts';
import { Gathering, type Passerby } from './gathering.ts';
import { CONTRAST_COLORS, ORBIT_CONTRAST, ORBIT_PIVOT, shadeBeside } from './develop.ts';
import { Floor, feelUniforms } from './floor.ts';
import { GroundPages } from './ground-pages.ts';
import { shoreIceOf, standsOnShore, type ShoreIce } from './open-sea.ts';
import { rememberUnpacking } from './unpacking.ts';
import { showUnseen, unseenUniforms } from './unseen.ts';
import { CLOUD_SHADE_FRAGMENT } from './shaders/cloud-shade.ts';
import { WORN_MAP_FRAGMENT } from './shaders/worn-land.ts';
import { WornMap } from './worn-map.ts';
import { lotsOf } from './shaders/cut.ts';
import { LAND_FRAGMENT } from './shaders/land.ts';
import { PAGE_VERTEX } from './shaders/pages.ts';
import { UNSEEN_FRAGMENT } from './shaders/unseen.ts';
import { climateAt, pressed, type ClimateLook, type Look, type Medium, type Rgb } from './look.ts';
import { wallsAround } from './objects/frame.ts';
import { askForPlainest, decodeWith, onArrival } from './objects/library.ts';
import { MOTIONS } from './objects/motions.ts';
import { MAX_LAMPS, type ObjectModel } from './objects/model.ts';
import { Town, NO_ROOM } from './town.ts';
import { bareShare, blackDay, NO_BLACK_DAY, sidedNight, type BlackSky } from './black-sky.ts';
import { BlackSkyDrawn } from './black-sky-drawn.ts';
import {
  OBJECT_DEPTH_VERTEX,
  OBJECT_FRAGMENT,
  OBJECT_VERTEX,
  POOL_FRAGMENT,
  POOL_VERTEX,
  SPARK_FRAGMENT,
  SPARK_VERTEX,
  STAR_FRAGMENT,
  STAR_VERTEX,
} from './shaders/object.ts';
import {
  AIR_FRAGMENT,
  COMPOSE_FRAGMENT,
  DEVELOP_FRAGMENT,
  DOWN_FRAGMENT,
  FINISH_FRAGMENT,
  GALAXY_FRAGMENT,
  GALAXY_VERTEX,
  LENS_FRAGMENT,
  SCREEN_VERTEX,
  UP_FRAGMENT,
} from './shaders/passes.ts';
import { GATHER_FRAGMENT, SHARPEN_FRAGMENT } from './shaders/gather.ts';
import {
  DEPTH_FRAGMENT,
  TERRAIN_DEPTH_VERTEX,
  TERRAIN_FRAGMENT,
  TERRAIN_VERTEX,
} from './shaders/terrain.ts';
import { GROUND_PATCHES, LEAST_STEP } from './terrain-mesh.ts';
import { Craters, RAYS, craterNumbers } from './craters.ts';
import { Causes, type CausesShown } from './causes.ts';
import { fieldOfViewFor } from './orbit-view.ts';
import { isNewLook } from './figures.ts';
import { footShadeMaterial } from './foot-shade.ts';
import { Front } from './front.ts';
import { freeAir, type FreeAir } from './free-air.ts';
import { clearShare, clearnessAt, gloryOf } from './cloud-deck.ts';
import { nearPatch, NEAR_HALF, type NearPatch } from './ground-map.ts';
import { NearGround } from './near-ground.ts';
import {
  FirstDraws,
  tinyCopies,
  tinyLand,
  tinyLike,
  tinySquares,
  type Progress,
  type Use,
  type Behind,
} from './first-draws.ts';
import { landCorners } from './land-corners.ts';
import { chopImages, NOISE_SIDE, noiseBlock, type ChopImage } from './patterns.ts';
import { sendOnlyNew } from './only-new.ts';
import { PlaceMarks } from './place-marks.ts';
import { Programs } from './programs.ts';
import { NOT_THINNED, sunk, sunkClouds, thinningAt, type Thinning } from './rim.ts';
import { SWELL_WAVES } from './sea.ts';
import { SHADOW_HALVES } from './shadow-areas.ts';
import { SEA_LAMPS } from './shaders/sea.ts';
import { MirroredSky } from './mirrored-sky.ts';
import {
  dayInSight,
  heldWay,
  lampOver,
  landInSight,
  landShare,
  nightGain,
  nightLamp,
  type NightLamp,
  type Outlook,
} from './night.ts';
import { OPEN_SEA_FRAGMENT, OPEN_SEA_VERTEX } from './shaders/open-sea.ts';
import { RIM_SPRAY_VERTEX } from './shaders/rim-spray.ts';
import { SPRAY_FRAGMENT, SPRAY_VERTEX } from './shaders/spray.ts';
import { SHORE_STONES, pickStones } from './shore-stones.ts';
import { sprayPlaces } from './spray.ts';
import { nothingStands } from './sea-standing.ts';
import { hoodOf, suitDyes, type SuitedModel } from './suits.ts';
import { Water } from './water.ts';
import {
  buriedUnder,
  frontDepthOver,
  frontLawOf,
  FRONT_TEXELS,
  numbersOf,
  sparkOn,
  texelsOf,
  type DustKind,
  type FrontLaw,
  type FrontMoment,
  type FrontNumbers,
} from './dust-front.ts';
import { WATER_ANSWERS } from './wet-switch.ts';
import { airIn, hazeIn, stormCover, wetStorm, type StormAir } from './weather.ts';
import { WeatherMap, type Drawing, type WeatherMoment } from './weather-map.ts';
import type { Work } from './work.ts';
import { RIDE_CELLS } from './riding.ts';
import type { Shower } from './rain.ts';
import { Rainfall } from './rainfall.ts';
import { besideDay, DAY_SECONDS, LightningSky, type Lit } from './lightning.ts';
import { bowAngles, bowBlur, deepAt, thinsAt, throughPart, throughWater } from './storm-light.ts';
import { FAR_CUT, SURF_STEP, surfWidening } from './shore-mesh.ts';
import { sandOf } from './sea-bed.ts';
import { groundTable, TABLE_SIZE } from './ground-table.ts';
import { directionFromSite, type SiteFrame, type Vector } from './terrain.ts';
import { MAX_VENTS, ventNumbers } from './vents.ts';
import { afarPart, afarShare, drawersOf, type AfarPart } from './afar.ts';
import { FINE_SEGMENTS, type WorldData } from './world.ts';

/** How much work a frame may take. */
export interface Quality {
  name: 'low' | 'tablet' | 'medium' | 'high';
  /** Largest number of device pixels per CSS pixel. */
  pixelRatio: number;
  /** Most pixels in one picture, in millions, so that a huge screen does not become slow. */
  megapixels: number;
  samples: number;
  /** Size of the air image relative to the screen. */
  airScale: number;
  airSteps: number;
  cloudSteps: number;
  /** The same through the deck of clouds below a town that floats. */
  deckSteps: number;
  shadowSize: number;
  /** Width of the maps that hold the skin of the ground. */
  floorSize: number;
  /**
   * The same where the land has its pages, and only heaped soil and a shore beside the town still read the maps.
   * They have no footprints or tracks beyond the closest ones, so a town that stands on the shore needs the others.
   */
  soilSize: number;
  /** Segments of the terrain mesh around the settlement. */
  terrainSegments: number;
  /** Texels along each half of the map of what has settled around things. */
  settledSize: number;
  /** Distance between two corners of the fine ground around the eye, in meters. */
  nearStep: number;
  /** Most pages of the land that are kept. */
  pages: number;
  /** Texels of the map of the weather around the whole planet. */
  weatherSize: number;
}

export const QUALITIES: Record<Quality['name'], Quality> = {
  low: {
    name: 'low',
    pixelRatio: 1.25,
    megapixels: 1.6,
    samples: 0,
    airScale: 0.34,
    airSteps: 14,
    cloudSteps: 6,
    deckSteps: 18,
    shadowSize: 1024,
    floorSize: 768,
    soilSize: 768,
    terrainSegments: 360,
    settledSize: 512,
    nearStep: 0.5,
    pages: 384,
    weatherSize: 2048,
  },
  medium: {
    name: 'medium',
    pixelRatio: 1.5,
    megapixels: 3.6,
    // The ground out to the horizon is made of triangles thinner than a pixel, and each of them is worked out for
    // every pixel that one of its samples touches. Two samples bring a fifth more pictures in a town than four,
    // and once the eye rests, many pictures add up anyway.
    samples: 2,
    airScale: 0.5,
    airSteps: 22,
    cloudSteps: 9,
    deckSteps: 26,
    shadowSize: 2048,
    floorSize: 1536,
    soilSize: 768,
    terrainSegments: 560,
    settledSize: 1024,
    nearStep: 0.3125,
    pages: 768,
    weatherSize: 4096,
  },
  // Between the two in what it takes, but above all in memory: where that runs out, a tablet ends the
  // page without a word. Its screen is held closer, so the pixels are the last thing to go.
  tablet: {
    name: 'tablet',
    pixelRatio: 1.25,
    megapixels: 2.4,
    samples: 2,
    airScale: 0.5,
    airSteps: 22,
    cloudSteps: 9,
    deckSteps: 26,
    shadowSize: 2048,
    floorSize: 1024,
    soilSize: 768,
    terrainSegments: 560,
    settledSize: 1024,
    nearStep: 0.3125,
    pages: 384,
    weatherSize: 4096,
  },
  high: {
    name: 'high',
    pixelRatio: 2,
    megapixels: 6,
    samples: 4,
    airScale: 0.5,
    airSteps: 32,
    cloudSteps: 14,
    deckSteps: 36,
    shadowSize: 2048,
    floorSize: 2048,
    soilSize: 1024,
    terrainSegments: 768,
    settledSize: 1024,
    nearStep: 0.25,
    pages: 1024,
    weatherSize: 4096,
  },
};

/** Where the eye is, and how close it has come. */
export interface EyePose {
  position: Vector3;
  target: Vector3;
  up: Vector3;
  /** Vertical field of view in degrees. */
  fieldOfView: number;
  /** Moves the picture on the screen, as a share of its size. */
  shift: readonly [number, number];
  /** Distance to the nearest thing that must stay visible, in meters. */
  clearance: number;
  /** Distance at which the picture is sharpest, in meters. */
  focus: number;
  /** 0 on the ground, 1 in orbit. It decides how the eye adapts to the light. */
  height: number;
  /** 0 in orbit and below, 1 where the whole system is in view. */
  outside?: number;
  /** Only for an eye that a visitor moves. The film stays above its town. */
  hand?: HandPose;
  /**
   * Only for the eye of the film: the places with which it rises and falls where a town lies on the
   * sea. Their shares come to 1. Without them it rides whatever floats below it.
   */
  ridesWith?: readonly RidesWith[];
}

/** A place that an eye rides with, and how much of the motion it takes from there. */
export interface RidesWith {
  at: Vector3;
  share: number;
}

/** What a free eye tells about itself, because its distance does not say how large things look. */
export interface HandPose {
  /** The place that it looks at, on the ground. */
  focus: Vector3;
  /** Which way is up there, of length one. */
  up: Vector3;
  /** Height of the picture there, in meters. */
  size: number;
  /** Height of the eye above the ground at that place, in meters. */
  above: number;
  /** How much closer things look than through the usual lens, from 0 to 1: 1 is the usual one. */
  closer: number;
  /** 0 where the film has just let go of the eye, 1 as soon as nothing of it is left. */
  share?: number;
}

/** What stands in the sky at one moment, and what it does to the light. */
export interface Company {
  /** The star, the giant, home, neighbors, and a ship. */
  bodies: readonly ShownBody[];
  /** The settled world as the others see it. It takes over when the ground is too small to draw. */
  own: ShownBody;
  /** What explains them for an eye that sees the whole system. Null anywhere else. */
  causes: CausesShown | null;
  /** The star that lights them all, from the center of the world. Null without one. */
  star: Vector3 | null;
  /** Share of the star that nothing covers. */
  starShare: number;
  /** Light of a giant by night, where 1 is sunlight at Earth, and where it comes from. */
  giant: { light: number; direction: Vector3 } | null;
  /** How the sky of fixed stars has turned. */
  turn: Matrix4;
  /** The way that the plane of the orbits faces, in which the dust of the system lies too. */
  plane: Vector3;
}

/** Two towns in one picture: the second one begins at this share of its width. */
export interface Split {
  other: Town;
  at: number;
}

/** Half the width of the finer mesh against that of the finer map, so its steps fit a fixed grid. */
const NEAR_MESH = 25 / 32;
const WARM: Rgb = [1, 0.62, 0.27];
/**
 * How much of the sky's light is missing in the shade under a low star in dusty air, against the glow
 * around that star. Taken as it is, shade on level ground keeps more than half of the light, and a
 * picture of that is true and flat. Film sees less of it than the eye. Whatever the star reaches is as
 * bright as before.
 */
const GLOW_ON_FILM = 3.2;

/**
 * Heights of the eye between which the small clouds over a town end, in meters. From above them, they
 * would lie as a round patch in the gap that the weather leaves there.
 */
const FAIR_ENDS = [4000, 22_000] as const;
/** Share of the lost light, on a scale of powers, by which a storm looks darker than a clear day. */
const STORM_DIMMING = 0.42;
/**
 * The same for a shower, and what it adds to the contrast. A shower lasts, so an eye gets used to its
 * light. Below a closed cloud nothing throws a shadow, and a photographer develops such a picture
 * harder. Both chosen by looking.
 */
const RAIN_DIMMING = 0.34;
const RAIN_CONTRAST = 0.2;
/** How bright the middle of a spark in a front of dust is, for the eye of the moment (chosen by eye). */
const FRONT_SPARK = 0.3;
/** Share of the light of a usual cloud that the far deeper one of a storm lets through (estimate). */
const STORM_LETS = 0.36;
/** Lightning that the picture can hold at once. As `FLASHES` in the pass that draws the air. */
const MOST_FLASHES = 5;
/**
 * Light of a usual flash one kilometer away, against what the eye is open for, near the ground and in
 * orbit. A camera that is set for the night would show a white picture, and nobody should have to look at
 * that. So a flash is held back, and the brightest one lights the land about as a gray day does.
 */
const FLASH = { near: 1.1, orbit: 2.6, most: 0.6 };
/** Light of the channel of a stroke itself, for one pixel that it fills. */
const CHANNEL = 26;
/** How far an eye takes the light below a closed cloud for white. The rest still tells of the star (estimate). */
const CLOSED_WHITE = 0.4;
/** Focal length of a lens with this field of view on 35 mm film, in meters. */
const FOCAL_LENGTH = 0.037;
/** Light of the stars. Blue, but only as much as shade needs: more would lie over all as a veil. */
const NIGHT_BLUE: Rgb = [0.27, 0.48, 1.05];
/** Strength of a lamp over a door or in a store, next to one in a room that has a window. */
const PASSAGE_LAMP = 0.1;
/** Brightness of the finer stars against those of today, because most of them are faint. Chosen by eye. */
const FINER_STARS = 1.5;
/** Contrast that the picture has at dusk in clear air, where lamps look as they should. */
const CLEAR_CONTRAST = 1.32;
/** Steam above molten rock, lit from below. */
const HOT_STEAM: Rgb = [1, 0.16, 0.025];
/**
 * How bright molten rock is at most, against the light that the eye is used to. The town that people
 * found themselves has one picture that shows for years, and by night the ship is what counts in it.
 */
const MOLTEN_SHOWS = { usual: 3.2, surveyed: 0.8 };
/** How strongly molten rock shines on the sea before that town, against the rock itself. */
const MOLTEN_ON_SEA = 0.5;
/**
 * The picture shows the night far brighter than it is against a lamp, so that people can see
 * something. The lamps get a part of that back on the water, or their paths would drown in it.
 */
const NIGHT_LAMP_GAIN = 28;

/**
 * When the ground is drawn. A pixel of it costs more than one of anything else, so it comes after all that
 * is whole and stands on it, and what those hide costs nothing. The fine mesh below the eye hides the
 * coarse one, so it comes first of the two. What has holes comes after both, at 1. See `copies.ts`.
 */
const GROUND_ORDER = { near: 0.4, wide: 0.5 };

/** The band above a star that has set is a little warmer than its light, for the eye has the night's blue beside it. */
const DUSK_WARMTH: Rgb = [1.14, 1, 0.8];
/** Light of a clear night without a moon, in the same unit as starlight on the ground. */
const NIGHT_LIGHT = 0.0022;
/**
 * How far land loses the blue of the night sky for the silver of its lamps. Beside a lit window the eye has
 * closed, and next to that warm light the snow stays blue.
 */
const SILVERED = 0.4;
/** What level ground gets of that sky, as a share of a sky that is even. See `nightOver`. */
const NIGHT_LEVEL = 0.945;
/**
 * The maps of shadows begin to show what throws those of the night once no place that they reach and the
 * eye can see still has the star. `past` is how far it stands behind that, as a sine, for hills are lit a
 * little longer, and the shadows come in over `over`.
 */
const NIGHT_MAPS = { past: 0.01, over: 0.06 };
/** From the middle of the widest map to its corners, in meters. */
const SHADOWS_REACH = Math.max(...SHADOW_HALVES) * Math.SQRT2;
/** Share of the light of a lamp in the night sky that clouds spread out where they cover all of it. */
const CLOUDS_HOLD = 0.85;
/** Light of a giant after the eye has lost most of its color. */
const GIANT_WHITE: Rgb = [0.36, 0.42, 0.52];
/** Radius of the world, in pixels of the page, below which a plain body replaces the ground. */
const POINT = { from: 4, to: 2 };

/** Tells a material what it reads for objects without joints: nothing moves. */
function still(material: RawShaderMaterial): RawShaderMaterial {
  Object.assign(material.defaultAttributeValues, {
    joint: [0, 0, 255, 0],
    pose: [0, 0, 0, 0],
    other: [0, 0, 0, 0],
  });
  // Graphics cards are slow if the first attribute is one that has only such a value.
  material.index0AttributeName = 'position';
  return material;
}

/** A lamp over a door only shows the way in. The window is what the eye should find first. */
function lampStrength(room: number, windows: ObjectModel['windows']): number {
  return windows.length === 0 || windows.some((one) => one.room === room) ? 1 : PASSAGE_LAMP;
}

/** Whether a program of the ground, or what an eye has made of it, can only draw land that is seen from orbit. */
const isFromOrbit = ({ defines }: RawShaderMaterial): boolean =>
  (defines as Record<string, unknown> | undefined)?.ALL_AFAR !== undefined;

/** Something that is drawn by itself, once. */
const alone = (material: Material, corners: BufferGeometry, into: WebGLRenderTarget): Use => ({
  ...{ material, corners, into },
  way: 'one',
});

/** Milliseconds that a first draw may take at most before the page goes on without it. */
const LONGEST_DRAW = 10_000;
/** So often the page asks whether the card is done, in milliseconds: behind a still picture, and with a live one. */
const ASKS = { covered: 3, usual: 10 };
/** A first draw that takes this long beside a live picture shows that the card is new. In milliseconds. */
const STOPS = 200;
/** So many pictures come between two first draws while somebody does something. */
const PICTURES_OF_REST = 12;
/**
 * What can wait leaves the card alone for so many times as long as its last draw took. A town that somebody only
 * watches would stutter for half a minute otherwise.
 */
const TIMES_OF_REST = 4;

/**
 * What goes on while a first draw may come: somebody waits for it, nobody would see the picture stop, nobody
 * does anything while the picture goes on, or anything else.
 */
export type Occasion = 'awaited' | 'quiet' | 'calm' | 'busy';

/** Lamps and openings of a model, or none for a sample that stands for all models. */
function lampUniforms(model: ObjectModel | null): {
  uOutside: IUniform<number>;
  uLamps: IUniform<Vector4[]>;
  uLampShape: IUniform<Vector4[]>;
  uVents: IUniform<Vector4[]>;
} {
  const { lamps, windows, outside } = model ?? { lamps: [], windows: [] };
  const list = Array.from({ length: MAX_LAMPS }, (_, i) => lamps[i]);
  return {
    uOutside: { value: outside ?? -1 },
    uLamps: {
      value: list.map((lamp) =>
        lamp ? new Vector4(...lamp.at, lamp.room) : new Vector4(0, 0, 0, NO_ROOM),
      ),
    },
    uLampShape: {
      value: list.map((lamp) => {
        const [r, g, b] = lamp?.tint ?? [1, 1, 1];
        const strength = lamp ? lampStrength(lamp.room, windows) : 0;
        return new Vector4(r * strength, g * strength, b * strength, lamp?.reach ?? 0);
      }),
    },
    uVents: {
      value: model
        ? ventNumbers(model).map((vent) => new Vector4(...vent))
        : Array.from({ length: MAX_VENTS }, () => new Vector4()),
    },
  };
}

function tablesTexture(tables: AirTables): DataTexture {
  const { width, height } = AIR_TABLES;
  const half = new Uint16Array(width * height * 4);
  const texture = new DataTexture(half, width, height, RGBAFormat, HalfFloatType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  fillTables(texture, tables);
  return texture;
}

function fillTables(texture: DataTexture, tables: AirTables): void {
  const half = texture.image.data as Uint16Array;
  const alphas = Array.from({ length: FRONT_TEXELS }, (_, i) => half[i * 4 + 3]!);
  for (const name of ['transmittance', 'scatter', 'scatterOverDark', 'sky'] as const) {
    const { width, height, row, column } = AIR_TABLES.places[name];
    const { data } = tables[name];
    for (let y = 0; y < height; y += 1)
      for (let x = 0; x < width * 4; x += 1)
        half[((row + y) * AIR_TABLES.width + column) * 4 + x] = DataUtils.toHalfFloat(
          data[y * width * 4 + x]!,
        );
  }
  // A front writes its own numbers there.
  alphas.forEach((value, i) => (half[i * 4 + 3] = value));
  texture.needsUpdate = true;
}

/** Writes the front of a storm of dust where `pastFront` in the shaders looks for it. */
function writeFront(texture: DataTexture, front: FrontNumbers | null): void {
  const half = texture.image.data as Uint16Array;
  texelsOf(front).forEach((value, i) => {
    const number = DataUtils.toHalfFloat(value);
    if (half[i * 4 + 3] === number) return;
    half[i * 4 + 3] = number;
    texture.needsUpdate = true;
  });
}

/** Height at which the way through the air begins, as with `airEye` in the shaders. */
function altitudeOf(
  { position, target }: EyePose,
  skipped: number,
  { radius }: Look,
  center: Vector3,
): number {
  const from = target.clone().sub(position).setLength(skipped).add(position);
  return Math.max(from.distanceTo(center) - radius, 1);
}

/** How much of the air lies below an eye at a height: 0 on the ground and 1 in the first picture. */
function farShare(altitude: number, { airTop }: Look): number {
  return smoothstep(Math.log(0.6 * airTop), Math.log(3 * airTop), Math.log(altitude));
}

/** Way up at the place in the middle of a picture, or where the line of sight comes nearest to it. */
function upInView({ position, target }: EyePose, center: Vector3, radius: number): Vector3 {
  const ray = target.clone().sub(position).normalize();
  const from = position.clone().sub(center);
  const nearest = from.dot(ray);
  const beside = from.lengthSq() - nearest * nearest;
  const way = -nearest - Math.sqrt(Math.max(radius * radius - beside, 0));
  return from.addScaledVector(ray, Math.max(way, 0)).normalize();
}

/** The air over one of the towns, as thick as its weather makes it. */
interface ShownAir {
  /** Optical depth of the storm. 0 in calm weather. */
  depth: number;
  /** The same as the weather asks for it, before the body of a front adds its dust. */
  veil: number;
  /** The front of a storm of dust, or null. */
  front: FrontMoment | null;
  tables: AirTables;
  haze: Medium;
  texture: DataTexture;
  /** The sea below it, or null without one. */
  water: Water | null;
}

function vector(color: Rgb, factor = 1): Vector3 {
  return new Vector3(color[0] * factor, color[1] * factor, color[2] * factor);
}

function luminance(color: Rgb): number {
  return color[0] * 0.2126 + color[1] * 0.7152 + color[2] * 0.0722;
}

/** Whether a number of 16 bits is infinite, not a number, or below about -0.001. */
function isBrokenHalf(bits: number): boolean {
  return (bits & 0x7c00) === 0x7c00 || bits > 0x9400;
}

/** Snow and ice from pole to pole, for the ground's table. */
function climateRow({ snow, ice }: ClimateLook): Uint8Array<ArrayBuffer> {
  const row = new Uint8Array(TABLE_SIZE * 4);
  const last = snow.length - 1;
  for (let i = 0; i < TABLE_SIZE; i += 1) {
    const at = clamp(((i + 0.5) / TABLE_SIZE) * snow.length - 0.5, 0, last);
    const low = Math.min(Math.floor(at), last - 1);
    for (const [c, band] of [snow, ice].entries())
      row[i * 4 + c] = Math.round(255 * lerp(band[low]!, band[low + 1]!, at - low));
  }
  return row;
}

function layTexture({ lay, layHalves }: Pick<WorldData, 'lay' | 'layHalves'>): DataTexture {
  const size = lay?.size ?? 1;
  const texture = new DataTexture(
    layHalves ?? new Uint16Array(4),
    size,
    size,
    RGBAFormat,
    HalfFloatType,
  );
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

function bedTexture(bed: WorldData['bed']): DataTexture {
  const { values, size } = bed ?? { values: new Float32Array(4), size: 1 };
  const half = Uint16Array.from(values, (value) => DataUtils.toHalfFloat(value));
  const texture = new DataTexture(half, size, size, RGBAFormat, HalfFloatType);
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/** The texture of short waves, half a megabyte. All seas share it. */
function chopTexture(): DataTexture {
  const levels = chopImages();
  const [{ data, width, height }] = levels as [ChopImage];
  const texture = new DataTexture(data, width, height, RGBAFormat, HalfFloatType);
  texture.mipmaps = levels as unknown as DataTexture['mipmaps'];
  texture.generateMipmaps = false;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** Color of rock that has fallen from all layers and lies mixed. */
function rubbleColor(look: Look): Rgb {
  const { strata } = look.ground;
  const mean = (i: 0 | 1 | 2): number =>
    strata.reduce((sum, color) => sum + color[i], 0) / strata.length;
  return [mean(0), mean(1), mean(2)];
}

/** The bands of rock as one repeating strip. The fourth value is how well a band holds. */
function rockRow(look: Look): Uint8Array<ArrayBuffer> {
  const size = TABLE_SIZE;
  const random = new RandomStream(look.key, 'strata');
  const bands: { color: Rgb; end: number; hard: number }[] = [];
  let total = 0;
  const colors = look.ground.strata;
  for (let i = 0; i < 19; i += 1) {
    total += random.logBetween(0.35, 2.4);
    bands.push({
      color: colors[(i * 3 + random.integer(0, 2)) % colors.length]!,
      end: total,
      hard: 0,
    });
  }
  // Drawn after all others, so that the bands themselves stay as they were. Soft and hard take turns.
  for (const [i, band] of bands.entries())
    band.hard = i % 2 === 0 ? random.between(0.6, 1) : random.between(0, 0.4);
  const data = new Uint8Array(size * 4);
  for (let i = 0; i < size; i += 1) {
    const at = ((i + 0.5) / size) * total;
    const index = bands.findIndex((band) => at <= band.end);
    const band = bands[Math.max(index, 0)]!;
    for (let c = 0; c < 3; c += 1)
      data[i * 4 + c] = Math.round(255 * Math.sqrt(clamp(band.color[c]!, 0, 1)));
    data[i * 4 + 3] = Math.round(255 * band.hard);
  }
  // Stored as linear light, because the shader mixes colors.
  for (let i = 0; i < size * 4; i += 1)
    if (i % 4 !== 3) data[i] = Math.round((data[i]! / 255) ** 2 * 255);
  return data;
}

/** So many strips of the map of the weather are drawn before the page gets its turn. */
const WEATHER_STRIPS = 4;
/** What `uSpray` holds on a planet without a sea. */
const NO_SEA = new Float32Array(4);
/** What the shaders read of a town that stands on land. */
const ASHORE = [0, 1, 0];
const NO_DECKS = [-1e5, 0];

/** One triangle that covers the whole picture. */
function wholeScreen(): BufferGeometry {
  const triangle = new BufferGeometry();
  triangle.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
  );
  return triangle;
}

/**
 * What people see of the shore from their town lies within so many meters. The balls around its parts reach
 * farther than the ground in them, so more would only ask for a program that few pixels use.
 */
const SHORE_OF_TOWN = 1000;
/** Farther from the town, or for a wider piece of ground, nobody looks whether it has craters. */
const FARTHEST_SMOOTH = 700;

export class Stage {
  readonly renderer: WebGLRenderer;
  readonly camera = new PerspectiveCamera(36, 1, 0.1, 1000);
  private quality: Quality;
  private readonly scene = new Scene();
  private readonly shadowScene = new Scene();
  private readonly shared: Record<string, IUniform>;
  private readonly materials: ReturnType<Stage['createMaterials']>;
  /** The same ground for an eye far above it. See `createAfar`. */
  private readonly afar: ReadonlyMap<Material, Readonly<Record<'some' | 'all', RawShaderMaterial>>>;
  private readonly terrain = new Group();
  private readonly mirroredSky: MirroredSky;
  /** How far the air has sunk for the eye of this picture. */
  private thinning: Thinning = NOT_THINNED;
  /** `uCloud` as if it had not. */
  private readonly cloudsFromGround: IUniform<Vector4> = { value: new Vector4() };
  private readonly terrainDepth = new Group();
  private readonly nearGround: NearGround;
  /** Rain, and the water that it has left. A trial: only the lab asks for it. */
  readonly rainfall: Rainfall;
  private craters: Craters | null = null;
  /** The skin of the land, drawn once and kept. Null while each pixel works it out. */
  private pages: GroundPages | null = null;
  /** Whether the last picture lacked pages, so that another one of the same moment shows more. */
  private waitsForPages = false;
  /** The program of the fine mesh around the eye, as long as no pages are read. */
  private nearMaterial: Material | Material[] | null = null;
  /** The middle of the fine mesh for which it was chosen. */
  private nearFits = '';
  /** Whether the town stands so low that its ways lead over the shore, which has no pages. */
  private isOnShore = false;
  /** How much of the shore can freeze, and whether that at the town can. */
  private shoreIce: ShoreIce = 'none';
  private freezesAtTown = false;
  /** How much wider than usual the waves at the shore are drawn. See `surfWidening`. */
  private widening = 1;
  /** Whether the ground is drawn with the coarser cut of the surf. */
  private isFarCut = false;
  /** The step of the mesh in the surf that the shaders hear of. */
  private readonly surfStep = new Float32Array(2);
  /** Where the clouds of this planet are. */
  private readonly weatherMap: WeatherMap;
  /** How clouds shade the ground of each town. */
  private readonly shades = new Map<Town, CloudShade>();
  /** How the land away from the town has been worn, and where its hills shade it. */
  private readonly worn = new WornMap();
  private readonly wornMaterial: RawShaderMaterial;
  /** The map of the land around the settlement. */
  private layTexture: Texture | null = null;
  /** For a sea in which nothing stands. */
  private readonly emptyWater: Texture = nothingStands();
  private readonly barScene = new Scene();
  private readonly solids = new Group();
  private readonly depths = new Group();
  private readonly lines = new Group();
  private readonly modelMaterials = new Map<ObjectModel, ModelMaterials>();
  /** Materials with every program that an object needs, in a town and as part of another one. */
  private readonly samples: readonly RawShaderMaterial[];
  /** The same for objects of which parts are gone. */
  private readonly tornSample: RawShaderMaterial;
  /** The same for what an object writes into the shadow maps. */
  private readonly depthSample: RawShaderMaterial;
  /** Makes programs while the page goes on. */
  readonly programs: Programs;
  private foresees = false;
  /** Draws once with each program before a picture needs it. */
  private readonly firstDraws: FirstDraws;
  /** Tiny images of each kind that something is drawn into, and tiny corners of each layout. */
  private tiny: ReturnType<Stage['tinyThings']> | null = null;
  /** Until when what can wait leaves the card alone, by the clock of the page. */
  private restsUntil = 0;
  /** Pictures for which `warmUp` still leaves the card alone. */
  private rest = 0;
  /** Whether the last picture has left something out that has yet to draw for the first time. */
  private isMissing = false;
  /** Whether the card is still busy with the last first draw. */
  private isWarming = false;
  /** Whether first draws go on behind a still picture. Whoever draws live ones meanwhile only holds them up. */
  warmsBehind = false;
  /**
   * The first draws behind a still picture that have begun before their world was there. `hasWorld` tells
   * whether it has come since.
   */
  private ahead: { hasWorld: boolean } | null = null;
  private readonly front = new Front();
  /** Whether a first draw has shown that the card is new to these programs, so that each is a stop. */
  private isNewCard = false;
  /** Whether the programs of the other eyes have been asked for in this world. */
  private eyesAsked = false;
  /** The noise that all shaders share. It is empty until there is a world. */
  private readonly noise: Data3DTexture;
  /** Where long work waits for its turn between two pictures. Null where each picture has to be whole. */
  private work: Work | null = null;
  private readonly towns = new Set<Town>();
  /** The settlement, and the only one unless two futures are compared. */
  readonly town: Town;
  private readonly stars: Points;
  /** The disc of the galaxy, behind the stars. */
  private readonly galaxy: Mesh;
  /** What takes the place of both where somebody asks for a black sky. */
  private blackDrawn: BlackSkyDrawn | null = null;
  private blackNow = NO_BLACK_DAY;
  private way: BlackSky | null = null;
  private bare = 0;
  private readonly bodies: Bodies;
  /** The settled world from far away. */
  private readonly point: Bodies;
  private readonly placeMarks: PlaceMarks;
  /** Orbits, and the light and the shadows between the planets. */
  readonly causes: Causes;
  /** Spray above the surf. */
  private readonly spray: Mesh<InstancedBufferGeometry, RawShaderMaterial>;
  /** Spray at the outer rafts of a town at sea. Each town brings its own places. */
  private readonly rimSpray: Mesh<InstancedBufferGeometry, RawShaderMaterial>;
  /** How many times whoever takes a picture doubles its light. Below zero, it is halved. */
  stops = 0;
  private company: Company | null = null;
  /** What throws the shadows of the night where the eye looks, and the direction that they are drawn for. */
  private nightLamp: NightLamp | null = null;
  private nightWay = new Vector3(0, 1, 0);
  /** How far a lit window close by has dazzled the eye, from 0 to 1. */
  private dazzled = 0;
  /** Where the star stood when its shadows were last asked for. */
  private readonly shadesFrom = new Vector3(0, 1, 0);
  private world: WorldData | null = null;
  private moltenShows = MOLTEN_SHOWS.usual;
  private storms: StormAir = [];
  /** The front of the storms of this planet. */
  private stormFront: StormFront | null = null;
  private facts: PlanetFacts | null = null;
  /** What the weather follows from at this moment. */
  private moment: WeatherMoment = {
    ...{ day: 0, seconds: 0, runs: 'stands', seed: 0 },
    stormsOn: () => [],
  };
  private seaSeconds = 0;
  /** Seconds that somebody has watched the sky, by which it flashes while the day stands. */
  skySeconds = 0;
  private readonly airs = new Map<Town, ShownAir>();

  private readonly screen: Mesh;
  private readonly screenScene = new Scene();
  private readonly screenCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private airMaterial: RawShaderMaterial;
  /** The same air over a closed deck of clouds. */
  private deckMaterial: RawShaderMaterial;
  private readonly shadeMaterial: RawShaderMaterial;
  private readonly composeMaterial: RawShaderMaterial;
  private readonly downMaterial: RawShaderMaterial;
  private readonly upMaterial: RawShaderMaterial;
  /** Share of the light that each level of the glow takes from the wider ones. */
  private glowSpread = 0.6;
  private readonly lensMaterial: RawShaderMaterial;
  /** Made when somebody first asks for it. */
  private unseenMaterial: RawShaderMaterial | null = null;
  private readonly developMaterial: RawShaderMaterial;
  private readonly finishMaterial: RawShaderMaterial;
  /** Small pictures that add up to one of the size of the canvas, as long as it `gathers`. */
  private readonly gathering: Gathering;
  private gathers = false;
  private readonly gatherMaterial: RawShaderMaterial;
  private readonly sharpenMaterial: RawShaderMaterial;
  /** Size of the canvas in device pixels, and how many of them make one pixel of the page. */
  private readonly canvasSize = { width: 1, height: 1, ratio: 1 };
  /** Width of a picture as a share of the width of the canvas. */
  scale = 1;

  private sceneTarget: WebGLRenderTarget | null = null;
  private airTarget: WebGLRenderTarget | null = null;
  private composed: WebGLRenderTarget | null = null;
  private lensed: WebGLRenderTarget | null = null;
  private developed: WebGLRenderTarget | null = null;
  private downs: WebGLRenderTarget[] = [];
  private ups: WebGLRenderTarget[] = [];
  private readonly starDirection = new Vector3(0, 1, 0);
  private exposureNow = 1;
  /** Share of the sea that is frozen where the eye looks. */
  private seaIce = 0;
  /** 0 by night, 1 in full daylight. */
  private daylight = 0;
  /** What no eye can see around this planet, to be drawn into the scene. Null for the usual eye. */
  unseen: Unseen | null = null;
  /** Other ways of seeing the same scene. */
  readonly eyes: Eyes;
  /** Called when the picture would look different although nothing was asked of it. */
  onChange: () => void = () => {};
  /** Called when the graphics card refuses a program, so that something is missing in the picture. */
  onRefusal: (reason: string) => void = () => {};

  constructor(canvas: HTMLCanvasElement, quality: Quality) {
    this.quality = quality;
    this.gathering = new Gathering(quality.samples > 0);
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
    sendOnlyNew(this.renderer.getContext() as WebGL2RenderingContext);
    this.programs = new Programs(this.renderer);
    this.programs.onReady = () => this.onChange();
    this.firstDraws = new FirstDraws(
      this.renderer,
      (one) => this.programs.isReady(one),
      (one) => this.programs.numberOf(one),
    );
    this.firstDraws.onSlow = () => this.fitEyes();
    this.programs.onRefusal = (reason) => this.onRefusal(reason);
    this.prepareContext();
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.info.autoReset = false;
    // three.js only leaves out what cannot be drawn, and rooms without people look as if meant so.
    this.renderer.debug.onShaderError = (gl, program, ...shaders) => {
      const logs = [
        gl.getProgramInfoLog(program),
        ...shaders.map((one) => gl.getShaderInfoLog(one)),
      ];
      this.onRefusal(logs.filter(Boolean).join('\n') || 'The graphics card gives no reason.');
    };
    // The graphics card may drop everything. three.js uploads it again, but not what was drawn once.
    canvas.addEventListener('webglcontextrestored', () => {
      this.prepareContext();
      for (const town of this.towns) town.forget();
      this.weatherMap.forget();
      this.mirroredSky.forget();
      for (const shade of this.shades.values()) shade.forget();
      this.worn.forget();
      MOTIONS.forget();
      this.pages?.forget();
      this.programs.forget();
      this.firstDraws.forget();
      if (this.foresees && this.world) this.getReadyFor(this.world);
    });

    const noise = new Data3DTexture(null, NOISE_SIDE, NOISE_SIDE, NOISE_SIDE);
    noise.format = RGBAFormat;
    noise.type = UnsignedByteType;
    noise.wrapS = noise.wrapT = noise.wrapR = RepeatWrapping;
    noise.minFilter = LinearMipmapLinearFilter;
    noise.magFilter = LinearFilter;
    noise.generateMipmaps = true;
    noise.unpackAlignment = 1;
    this.noise = noise;

    const value = <T>(initial: T): IUniform<T> => ({ value: initial });
    this.shared = {
      uCenter: value(new Vector3(0, -1, 0)),
      uRadius: value(1),
      uThin: value(new Vector4(1, 0, 0, 0)),
      uAirShape: value(new Vector4(1, 1, 1, 0)),
      uGas: value(new Vector3()),
      uHaze: value(new Vector3()),
      uHazeAlbedo: value(new Vector3()),
      uHazeForward: value(new Vector3()),
      uStarDirection: value(this.starDirection),
      uStarLight: value(new Vector3()),
      uNight: value(new Vector3()),
      uNightSide: value(new Vector3(0, 0, 1)),
      uNightTo: value(new Vector4(0, 1, 0, 0)),
      uNightBeam: value(new Vector4()),
      uNightFrom: value(new Vector4(0, 1, 0, 0)),
      uAirTables: value<Texture | null>(null),
      uMirrored: value<Texture | null>(null),
      uNoise: value(noise),
      uLots: value(new Vector3()),
      uDrift: value(new Vector3()),
      uLow: value(new Vector4()),
      uFogBanks: value(0),
      uWellMixed: value(0),
      uSkySide: value(new Vector4(1, 1, 1, 0)),
      uSkyHalo: value(new Vector4()),
      uSkyFaces: value(new Vector4(0.5, 0.5, 0.5, 0)),
      uDusk: value(new Vector4(1, 1, 1, 0)),
      uLowColor: value(new Vector3()),
      uShells: value([new Vector3(), new Vector3()]),
      uVeil: value(new Vector4()),
      uCloud: value(new Vector4()),
      uCloudColor: value(new Vector4()),
      uFar: value(0),
      uCloudBodies: value(0),
      uFront: value(new Vector4()),
      uFrontSize: value(new Vector4(1, 1, 1, 0)),
      uFrontShape: value(new Vector4()),
      uFrontTint: value(new Vector4()),
      uFrontSpark: value(new Vector4()),
      uFrontSparkColor: value(new Vector3()),
      uAfar: value(0),
      uTones: value(new Vector4()),
      uBrightBelow: value(1),
      uShadow: value<Texture | null>(null),
      uShadowMatrix: value<Matrix4[]>([]),
      uShadowTexel: value(new Vector4()),
      uShadowOn: value(0),
      uPools: value<Texture | null>(null),
      uPoolArea: value(new Vector4()),
      uWindowLight: value(new Vector3()),
      uLampSeen: value(new Vector3(1, 0, 1)),
      uLampPosition: value(new Vector4()),
      uLampMatrix: value(new Matrix4()),
      uLampShadow: value<Texture | null>(null),
      uLampBackMatrix: value(new Matrix4()),
      uPlain: value(new Vector3()),
      uDyes: value([new Vector3(), new Vector3()]),
      uPatch: value(new Vector3()),
      uLava: value(0),
      uVents: value(0),
      uVent: value(Array.from({ length: 14 }, () => new Vector4())),
      uEmber: value(0),
      uEmberPath: value(new Vector3()),
      uCrater: value(new Vector4()),
      uCraterLean: value(new Vector3()),
      uCraterLight: value(new Vector3()),
      uFrostColor: value(new Vector3()),
      uFrost: value(0),
      uStrata: value<Texture | null>(null),
      uRubble: value(new Vector3()),
      uSand: value(new Vector4()),
      uDamp: value(0),
      uStrataHeight: value(1),
      uTurn: value([new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)]),
      uSeaColor: value(new Vector3()),
      uChop: value<Texture | null>(null),
      uWave: value(new Float32Array(SWELL_WAVES * 4)),
      uSeaScale: value(new Float32Array(4)),
      uChopPlace: value(new Float32Array(1)),
      uChopSlope: value(new Float32Array(4)),
      uRipple: value(new Float32Array(4)),
      uCaps: value(new Float32Array(4)),
      uTrain: value(new Float32Array(4)),
      uRun: value(new Float32Array(4)),
      uPlane: value(new Float32Array(4)),
      uBeyond: value(new Float32Array(4)),
      uSpray: value(new Float32Array(4)),
      uSurfStep: value(new Float32Array(2)),
      uIce: value(new Float32Array(4)),
      uSheet: value(new Float32Array(2)),
      uShell: value(new Float32Array(4)),
      uStone: value(new Float32Array(SHORE_STONES * 4)),
      uStones: value(0),
      ...(WATER_ANSWERS ? { uStanding: value<Texture>(this.emptyWater) } : {}),
      uSeaWind: value(new Float32Array(2)),
      uFoamDrift: value(new Float32Array(2)),
      uSwallow: value(new Float32Array(3)),
      uSeaLamp: value(new Float32Array(SEA_LAMPS * 4)),
      uSeaLampLight: value(new Float32Array(SEA_LAMPS * 4)),
      uSeaLamps: value(0),
      uSeaLampGain: value(1),
      uDarkness: value(1),
      uIceColor: value(new Vector3()),
      uFeel: value(new Vector4()),
      uSnowFeel: value(new Vector4()),
      uWindFeel: value(new Vector4()),
      uMiddle: value(new Vector4()),
      uMiddleSize: value(new Vector4()),
      uWind: value(new Vector2()),
      uFloor: value<Texture | null>(null),
      uFloorTiles: value([new Vector3(), new Vector3(), new Vector3()]),
      uFloorLeft: value(0),
      uGrain: value(new Vector3()),
      uBelts: value(new Vector2()),
      uDeckShade: value(new Vector4()),
      uCraters: value(new Vector4()),
      uFilled: value(0),
      uCraterSeed: value(new Vector3()),
      uRays: value(Array.from({ length: RAYS }, () => new Vector4())),
      uSeam: value(new Vector4()),
      uDuneShade: value(0),
      uSoil: value(new Vector4()),
      uLay: value<Texture | null>(null),
      uRide: value(new Float32Array(RIDE_CELLS * 4)),
      uRafts: value(new Uint32Array(4)),
      uSinking: value([0, 0, 0]),
      uAfloat: value(ASHORE),
      uDecks: value(NO_DECKS),
      uLayHalf: value(0),
      uWorn: value<Texture | null>(null),
      uWornHalf: value(new Vector4()),
      uBedMap: value<Texture | null>(null),
      uBed: value(new Vector4()),
      uBedSand: value(new Vector4(0.08, 0.2, 0, 1)),
      uStarFree: value(1),
      uDroplet: value(new Vector4()),
      uAirFoot: value(0),
      uStarWidth: value(0),
      uClearShare: value(1),
      uTowers: value(Array.from({ length: 3 }, () => new Vector4())),
      uSettled: value<Texture | null>(null),
      uSettledTown: value(new Vector4(0, 0, 1, 0)),
      uSettledNear: value(new Vector4(0, 0, 1, 0)),
      uTread: value(new Vector4()),
      uBodies: value(new Vector3()),
      uNearGround: value(new Vector4(0, 0, 1, 0)),
      uNearRelief: value(0),
      uGroundStep: value((Math.PI * 2) / quality.terrainSegments),
      uCloudMap: value<Texture | null>(null),
      uCloudShade: value<Texture | null>(null),
      uPageTable: value<Texture | null>(null),
      uPageColor: value<Texture | null>(null),
      uPageShape: value<Texture | null>(null),
      uPageBias: value(0),
      uShadeFrom: value(new Vector4()),
      uFair: value(new Vector4(0, 1, 1, 1)),
      uLit: value<Texture | null>(null),
      uPlaces: value<Texture | null>(null),
      uFirstGuest: value(0),
      uOutside: value(-1),
      uGlow: value<Vector4[]>([]),
      uGlowLight: value<Vector3[]>([]),
      uGlowBoost: value(1),
      uEye: value(new Vector3()),
      uRay: value(new Matrix4()),
      uToClip: value(new Matrix4()),
      uClip: value(new Vector2(0.1, 1000)),
      uForward: value(new Vector3()),
      uDepth: value<Texture | null>(null),
      uAirLight: value<Texture | null>(null),
      uAirKept: value<Texture | null>(null),
      uAirSize: value(new Vector2()),
      uNearLoss: value(new Vector3()),
      uPixelsPerRadian: value(1000),
      uLens: value(new Vector3()),
      uFree: value(new Vector4(1, 0, 0, 0)),
      uFreeUp: value(new Vector3(0, 1, 0)),
      uOpening: value(new Vector4()),
      uShadeLeft: value(new Vector4(1, 0, 0, 0)),
      uGap: value(1),
      uSkyTurn: value(new Matrix4()),
      uPixelRatio: value(1),
      uExposure: value(1),
      uMotions: MOTIONS.uniform,
      uRain: value(new Vector4()),
      uRainUp: value(new Vector4(0, 1, 0, 0)),
      uRainVeil: value(new Vector3()),
      uCloses: value(0),
      uShower: value(new Vector4(0, 0, 0, 1)),
      uShowerSky: value(new Vector4()),
      uLid: value(new Vector3()),
      uLidSky: value(new Vector3()),
      uLidTint: value(new Vector3(1, 1, 1)),
      uLidMist: value(new Vector3()),
      uThrough: value(new Vector4(1, 1, 1, 0)),
      uBow: value(new Vector4()),
      uSecondBow: value(new Vector4(0, 0, 0, 1)),
      uFlash: value(new Vector4()),
      uFlashLight: value(new Vector3()),
      uFlashes: value(Array.from({ length: MOST_FLASHES }, () => new Vector4())),
      uFlashColor: value(new Vector3()),
      uStroke: value(new Vector4()),
      uShelterMatrix: value(new Matrix4()),
      uShelter: value<Texture | null>(null),
    };
    this.rainfall = new Rainfall(this.shared);
    this.materials = this.createMaterials();
    this.afar = this.createAfar();
    this.weatherMap = new WeatherMap(this.shared.uNoise!, quality.weatherSize);
    // Whoever stands on the sea sees the same sky wherever the eye of the picture is. So its table is
    // not worked out anew while the air sinks.
    this.mirroredSky = new MirroredSky({
      ...this.shared,
      uCloud: this.cloudsFromGround,
      uThin: value(new Vector4(...NOT_THINNED, 0)),
    });
    this.eyes = new Eyes(this.renderer, this.shared, this.modelMaterials, quality.samples);
    this.nearGround = new NearGround(NEAR_HALF * NEAR_MESH, quality.nearStep);

    this.nearGround.mesh.renderOrder = GROUND_ORDER.near;

    this.stars = this.createStars();
    this.bodies = new Bodies(this.shared.uNoise!);
    this.point = new Bodies(this.shared.uNoise!);
    this.causes = new Causes(this.shared, wholeScreen());
    // After the stars, which they hide, and before everything that is thin enough to see through.
    this.bodies.mesh.renderOrder = 12;
    this.spray = new Mesh(new InstancedBufferGeometry(), this.materials.spray);
    this.spray.frustumCulled = false;
    this.spray.renderOrder = 15;
    this.rimSpray = new Mesh(new InstancedBufferGeometry(), this.materials.rimSpray);
    this.rimSpray.frustumCulled = false;
    this.rimSpray.visible = false;
    this.rimSpray.renderOrder = 15;
    this.galaxy = this.createGalaxy();
    this.scene.add(
      this.galaxy,
      this.stars,
      this.bodies.mesh,
      this.causes.mesh,
      this.terrain,
      this.nearGround.mesh,
      this.solids,
      this.spray,
      this.rimSpray,
    );
    this.shadowScene.add(this.terrainDepth, this.depths);
    this.placeMarks = new PlaceMarks(this.shared);
    this.barScene.add(this.lines, this.point.mesh, this.placeMarks.points);
    this.depthSample = this.objectDepth({ value: new Vector3(1, 1, 1) }, { value: new Vector4() });
    const [part, whole] = [true, false].map((hosted) =>
      this.objectMaterials({ hosted, width: 1, height: 1, depth: 1 }),
    ) as [ModelMaterials, ModelMaterials];
    // What is part of something else is a person, who has no films and does not fall apart.
    this.samples = [
      ...[whole.solid, whole.films, whole.bars, whole.lines],
      ...[part.solid, part.bars, part.lines],
    ];
    this.tornSample = whole.torn;
    this.town = this.addTown();
    onArrival((what) => {
      if (what) for (const town of this.towns) town.arrive(what);
      this.onChange();
    });
    this.scene.matrixWorldAutoUpdate = false;

    this.screen = new Mesh(wholeScreen());
    this.screen.frustumCulled = false;
    this.screenScene.add(this.screen);
    this.airMaterial = this.createAirMaterial();
    this.deckMaterial = this.createAirMaterial({ CLOUD_DECK: 1 });
    this.shadeMaterial = this.pass(CLOUD_SHADE_FRAGMENT, {});
    this.wornMaterial = this.pass(WORN_MAP_FRAGMENT, this.worn.own);
    this.composeMaterial = this.pass(COMPOSE_FRAGMENT, {
      uScene: value<Texture | null>(null),
      uAway: value(0),
      uMist: value(new Vector2()),
    });
    this.downMaterial = this.pass(DOWN_FRAGMENT, {
      uImage: value<Texture | null>(null),
      uTexel: value(new Vector2()),
      // Very bright spots are capped, so that a single pixel cannot flood the picture.
      uLimit: value(24),
      uLamps: value(new Vector2()),
    });
    this.upMaterial = this.pass(UP_FRAGMENT, {
      uImage: value<Texture | null>(null),
      uBelow: value<Texture | null>(null),
      uTexel: value(new Vector2()),
      uSpread: value(new Vector2()),
    });
    this.lensMaterial = this.pass(LENS_FRAGMENT, { uImage: value<Texture | null>(null) });
    this.developMaterial = this.pass(DEVELOP_FRAGMENT, {
      uImage: value<Texture | null>(null),
      uGlowImage: value<Texture | null>(null),
      uGlowShare: value(0.1),
      uContrast: value(new Vector2(1, 0)),
      uColorfulness: value(1),
      uPivot: value(0.2),
      uHalo: value(new Vector3()),
      uShade: value(new Vector3(1, 1, 1)),
    });
    this.finishMaterial = this.pass(FINISH_FRAGMENT, {
      uImage: value<Texture | null>(null),
      uTexel: value(new Vector2()),
      uSmooth: value(1),
    });
    this.gatherMaterial = this.pass(GATHER_FRAGMENT, this.gathering.uniforms);
    this.sharpenMaterial = this.pass(SHARPEN_FRAGMENT, this.gathering.sharpening);
  }

  /**
   * How many pixels of the last scene have no light that can be: less than none, or not a number.
   * The glow around bright spots spreads a single one of them over half of the picture.
   */
  brokenPixels(): number {
    if (!this.sceneTarget) return 0;
    const { width, height } = this.sceneTarget;
    const halves = new Uint16Array(width * height * 4);
    this.renderer.readRenderTargetPixels(this.sceneTarget, 0, 0, width, height, halves);
    let broken = 0;
    for (let i = 0; i < halves.length; i += 4)
      if ([0, 1, 2].some((channel) => isBrokenHalf(halves[i + channel]!))) broken += 1;
    return broken;
  }

  /** The most textures that one program really reads. Sixteen is all that every browser allows. */
  mostTextures(): number {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const kinds: number[] = [gl.INT, gl.FLOAT, gl.FLOAT_VEC2, gl.FLOAT_VEC3, gl.FLOAT_VEC4];
    kinds.push(gl.FLOAT_MAT2, gl.FLOAT_MAT3, gl.FLOAT_MAT4, gl.UNSIGNED_INT_VEC4);
    const counts = (this.renderer.info.programs ?? []).map(({ program }) => {
      const uniforms = gl.getProgramParameter(
        program as WebGLProgram,
        gl.ACTIVE_UNIFORMS,
      ) as number;
      return Array.from({ length: uniforms }, (_, i) =>
        gl.getActiveUniform(program as WebGLProgram, i),
      ).reduce((sum, one) => sum + (one && !kinds.includes(one.type) ? one.size : 0), 0);
    });
    return Math.max(0, ...counts);
  }

  /** Adds an empty settlement on the same ground. It is seen only where a `Split` shows it. */
  addTown(): Town {
    const town = new Town({
      renderer: this.renderer,
      shared: this.shared,
      materials: this.materials,
      materialsFor: (model) => this.materialsOf(model),
      canDraw: (material) => this.canTake(material),
      depthTarget: (width, height) => this.depthTarget(width, height),
      shadowSize: this.quality.shadowSize,
      floorSize: this.quality.floorSize,
      settledSize: this.quality.settledSize,
      shadows: this.shadowScene,
      ground: this.terrainDepth,
    });
    town.work = this.work;
    town.onChange = () => this.onChange();
    this.solids.add(town.solids);
    this.depths.add(town.depths);
    this.lines.add(town.lines);
    town.setStar(this.shadesFrom);
    this.towns.add(town);
    return town;
  }

  private materialsOf(model: ObjectModel): ModelMaterials {
    const known = this.modelMaterials.get(model);
    if (known) return known;
    const made = this.objectMaterials(model);
    this.modelMaterials.set(model, made);
    return made;
  }

  private depthTarget(width: number, height: number): WebGLRenderTarget {
    const depthTexture = new DepthTexture(width, height, UnsignedIntType);
    depthTexture.compareFunction = LessEqualCompare;
    depthTexture.minFilter = LinearFilter;
    depthTexture.magFilter = LinearFilter;
    return new WebGLRenderTarget(width, height, {
      depthTexture,
      format: RedFormat,
      type: UnsignedByteType,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
    });
  }

  private pass(fragmentShader: string, own: Record<string, IUniform>): RawShaderMaterial {
    return new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: SCREEN_VERTEX,
      fragmentShader,
      uniforms: { ...this.shared, ...own },
      depthTest: false,
      depthWrite: false,
    });
  }

  private createAirMaterial(defines: Record<string, number> = {}): RawShaderMaterial {
    const material = this.pass(
      AIR_FRAGMENT.replaceAll('__STEPS__', String(this.quality.airSteps))
        .replaceAll('__CLOUD_STEPS__', String(this.quality.cloudSteps))
        .replaceAll('__DECK_STEPS__', String(this.quality.deckSteps)),
      { uScene: { value: null } },
    );
    material.defines = defines;
    return material;
  }

  private createStars(): Points {
    const count = 2600;
    const random = new RandomStream('stars');
    const positions = new Float32Array(count * 3);
    const tints = new Float32Array(count * 4);
    for (let i = 0; i < count; i += 1) {
      const band = random.chance(0.45);
      let y = random.between(-1, 1);
      // Many stars crowd along one great circle, the disc of the galaxy.
      if (band) y = clamp(random.normal(0, 0.11), -1, 1);
      const angle = random.between(0, Math.PI * 2);
      const flat = Math.sqrt(1 - y * y);
      const p = new Vector3(Math.cos(angle) * flat, y, Math.sin(angle) * flat);
      p.applyAxisAngle(new Vector3(0.6, 0.1, 0.79).normalize(), 1.05);
      positions.set([p.x, p.y, p.z], i * 3);
      const bright = Math.min(1, 0.05 * Math.pow(1 - random.uniform(), -0.75));
      const warm = random.between(-0.18, 0.2);
      tints.set(
        [bright * (1 + warm), bright, bright * (1 - warm), 2.1 + 1.5 * Math.sqrt(bright)],
        i * 4,
      );
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('tint', new BufferAttribute(tints, 4));
    const material = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: STAR_VERTEX,
      fragmentShader: STAR_FRAGMENT,
      uniforms: {
        ...this.shared,
        uRotation: { value: new Matrix4() },
        uStars: { value: 1 },
      },
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    const stars = new Points(geometry, material);
    stars.name = 'stars';
    stars.frustumCulled = false;
    stars.renderOrder = 10;
    return stars;
  }

  /** It fills the sky before anything else does, and leaves free what solid things cover. */
  private createGalaxy(): Mesh {
    const material = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: GALAXY_VERTEX,
      fragmentShader: GALAXY_FRAGMENT,
      uniforms: this.shared,
      blending: CustomBlending,
      blendSrc: OneMinusDstAlphaFactor,
      blendDst: OneFactor,
      blendSrcAlpha: ZeroFactor,
      blendDstAlpha: OneFactor,
      transparent: true,
      depthWrite: false,
    });
    const galaxy = new Mesh(wholeScreen(), material);
    galaxy.frustumCulled = false;
    galaxy.renderOrder = 9;
    return galaxy;
  }

  /** Shows another planet. `isSurveyed` tells whether people build their town on it by a plan. */
  setWorld(world: WorldData, isSurveyed = false): void {
    this.world = world;
    this.bare = bareShare(world.look);
    this.moltenShows = isSurveyed ? MOLTEN_SHOWS.surveyed : MOLTEN_SHOWS.usual;
    // Of all volcanoes, the nearest one lights the sea.
    const near = world.vents.reduce<WorldData['vents'][number] | null>(
      (best, vent) => (best && best.direction[1] > vent.direction[1] ? best : vent),
      null,
    );
    const [east = 0, , south = 0] = near && isSurveyed ? near.direction : [];
    const level = Math.hypot(east, south) || 1;
    (this.shared.uEmberPath!.value as Vector3).set(east / level, 0, south / level);
    const { look, frame, mesh } = world;
    const set = (name: string, v: unknown): void => {
      this.shared[name]!.value = v;
    };
    set('uCenter', new Vector3(0, -frame.distance, 0));
    set('uRadius', look.radius);
    set(
      'uAirShape',
      new Vector4(
        look.airTop,
        look.gas.scaleHeight,
        look.haze.scaleHeight,
        look.cloudWorld ? 1 : 0,
      ),
    );
    set('uGas', vector(look.gas.extinction));
    (this.shared.uStrata!.value as Texture | null)?.dispose();
    this.layTexture?.dispose();
    this.storms = [];
    for (const shown of this.airs.values()) shown.texture.dispose();
    this.airs.clear();
    this.seaIce = climateAt(look.climate.ice, frame.up[1]);
    const { cloud, low } = look;
    set('uLowColor', vector(low.color));
    const shells = this.shared.uShells!.value as Vector3[];
    for (const shell of shells) shell.set(0, 1, 0);
    const thick = this.shared.uCloudColor!.value as Vector4;
    thick.set(...cloud.color, thick.w);
    set('uBrightBelow', 1 - openSeaShare(look));
    this.stormFront = null;
    this.facts = null;
    this.weatherMap.setWorld(world.clouds, null, look.radius);
    set('uPlain', vector(look.ground.plain));
    set(
      'uDyes',
      suitDyes(look).map((dye) => vector(dye)),
    );
    set('uPatch', vector(look.ground.patch));
    set('uLava', look.ground.lava);
    set('uVents', world.vents.length);
    world.vents.forEach(({ direction, radius }, i) =>
      (this.shared.uVent!.value as Vector4[])[i]!.set(...direction, radius),
    );
    (this.shared.uCrater!.value as Vector4).set(
      ...(world.crater?.at ?? [0, 0, 0]),
      world.crater?.radius ?? 0,
    );
    set('uFrostColor', vector(look.ground.frostColor));
    set('uFrost', Math.max(look.ground.frost, smoothstep(0.35, 0.95, world.surface.footing.snow)));
    set('uStrata', groundTable(rockRow(look), climateRow(look.climate)));
    set('uRubble', vector(rubbleColor(look)));
    set('uSand', new Vector4(...look.ground.sand, look.ground.sandShare));
    set('uDamp', world.surface.footing.wet);
    set('uStrataHeight', 240);
    const { dust, wet, slope, cut } = world.tones;
    set('uTones', new Vector4(dust, wet, slope, cut));
    set('uSeaColor', vector(look.sea.color));
    set('uIceColor', vector(look.sea.iceColor));
    if (world.sea) this.shared.uChop!.value ??= chopTexture();
    this.takeNoise();
    const { footing, wind, windMetersPerSecond, middle } = world.surface;
    const [feel, snowFeel, windFeel] = feelUniforms(footing, look.surfaceBar);
    set('uFeel', feel);
    set('uSnowFeel', snowFeel);
    set('uWindFeel', windFeel);
    const { rock, ridges, nets, pits, ridgeMeters, netMeters, plateMeters, rounded } = middle;
    set('uMiddle', new Vector4(rock, ridges, nets, pits));
    set('uMiddleSize', new Vector4(ridgeMeters, netMeters, plateMeters, rounded));
    set('uLots', new Vector3(...lotsOf(look.key)));
    set('uWind', new Vector2(Math.sin(wind), Math.cos(wind)));
    // Steam rises at about 6 m/s, and the wind carries it along (the speed is invented).
    const lean = Math.min(1.2, windMetersPerSecond / 6);
    set('uCraterLean', new Vector3(Math.sin(wind), 0, Math.cos(wind)).multiplyScalar(lean));
    set('uDroplet', new Vector4(...gloryOf(look.droplets)));
    set('uStarWidth', look.star?.angularRadius ?? 0);
    towersAround(world.front).forEach(({ x, z, rise }, i) => {
      const [east, up, south] = directionFromSite(frame, x, 0, z);
      const r = look.radius;
      (this.shared.uTowers!.value as Vector4[])[i]!.set(east * r, up * r, south * r, rise);
    });
    set('uGrain', new Vector3(look.grain.streaks, look.grain.pits, look.grain.nets));
    set('uBelts', new Vector2(look.belts.count, look.belts.contrast));
    const craters = new Craters(look);
    craters.settle(frame.up, !world.isWild);
    this.craters = craters;
    this.nearFits = '';
    this.shoreIce = world.sea ? shoreIceOf(world.mesh.patches) : 'none';
    this.freezesAtTown = this.canFreezeAround(world, 0, 0, SHORE_OF_TOWN);
    this.fitGround(world);
    const { shares, filled, seed, flatter } = craters.numbers;
    set('uCraters', new Vector4(...shares, filled));
    set('uCraterSeed', new Vector3(...seed, world.isWild ? -flatter : flatter));
    const young = craters.withRays();
    set(
      'uRays',
      Array.from({ length: RAYS }, (_, i) =>
        young[i] ? new Vector4(...young[i].direction, young[i].radius) : new Vector4(),
      ),
    );
    set('uSeam', new Vector4(...look.ground.seamColor, look.landforms.plates));
    set('uDuneShade', look.duneShade);
    set('uSoil', new Vector4(...world.soil, world.bed?.ebb ?? 0));
    this.layTexture = layTexture(world);
    set('uLay', this.layTexture);
    set('uLayHalf', world.lay?.half ?? 0);
    this.worn.setLand(world.worn);
    (this.shared.uBedMap!.value as Texture | null)?.dispose();
    set('uBedMap', bedTexture(world.bed));
    const { bed } = world;
    this.hideStar();
    set('uBed', bed ? new Vector4(...bed.middle, bed.half, bed.ebb) : new Vector4());
    set(
      'uBedSand',
      new Vector4(
        ...sandOf(footing.grainMillimeters, world.sea?.gravity ?? 9.81),
        -Math.sin(world.front),
        -Math.cos(world.front),
      ),
    );
    // Loaded now. In the middle of the first shadow pass, three.js would draw with the wrong map.
    this.renderer.initTexture(this.shared.uLay!.value as Texture);
    set('uTurn', [
      new Vector3(...frame.east),
      new Vector3(...frame.up),
      new Vector3(...frame.south),
    ]);
    set('uShadowOn', look.star ? 1 : 0);

    for (const patch of [...this.terrain.children, ...this.terrainDepth.children])
      (patch as Mesh).geometry.dispose();
    this.terrain.clear();
    this.terrainDepth.clear();
    this.isFarCut = false;
    const { corners, index } = landCorners(mesh);
    // A deck of clouds is no surface. The pass that draws the air draws it.
    const { terrain, smooth, blocks, dryLand, surf, openSea, terrainDepth } = this.materials;
    const { shore, mildShore } = this.materials;
    for (const [i, patch] of (look.cloudWorld ? [] : mesh.patches).entries()) {
      const isBlocks = i >= GROUND_PATCHES;
      const [x, , z] = patch.center;
      const dry = world.sea ? dryLand : this.isCratered(x, z, patch.radius) ? terrain : smooth;
      const kinds = patch.kinds ?? ([patch.count, 0, 0, 0] as const);
      const [land, edge] = kinds;
      const ball = new Sphere(new Vector3(...patch.center), patch.radius);
      type Run = readonly [start: number, count: number];
      const draw = (to: Group, name: string, material: Material, near: Run, far: Run = near) => {
        if (near[1] === 0 && far[1] === 0) return;
        const geometry = new BufferGeometry();
        for (const [attribute, values] of Object.entries(corners))
          geometry.setAttribute(attribute, values);
        geometry.setIndex(index);
        geometry.setDrawRange(...near);
        // three.js leaves a patch out of any view, a shadow's too, that misses this ball.
        geometry.boundingSphere = ball;
        const part = new Mesh(geometry, material);
        part.matrixAutoUpdate = false;
        part.name = name;
        part.renderOrder = GROUND_ORDER.wide;
        part.userData = { own: material, near, far };
        to.add(part);
      };
      // Each kind follows the one before. The coarser cut stands behind all of the finer one.
      const runs = ({ start }: { start: number }, counts: typeof kinds): Run[] =>
        counts.map((count, k) => [start + counts.slice(0, k).reduce((a, b) => a + b, 0), count]);
      const near = runs(patch, kinds);
      const far = patch.far
        ? runs({ start: mesh.indices.length + patch.far.start }, patch.far.kinds)
        : near;
      const coast = patch.freezes ? shore : mildShore;
      draw(this.terrain, 'ground', isBlocks ? blocks : dry, near[0]!, far[0]);
      draw(this.terrain, 'ground', isBlocks ? blocks : coast, near[1]!, far[1]);
      draw(this.terrain, 'open sea', surf, near[2]!, far[2]);
      draw(this.terrain, 'open sea', openSea, near[3]!, far[3]);
      // Level water throws no shadow that anybody could see.
      draw(this.terrainDepth, 'ground', terrainDepth, [patch.start, land + edge]);
    }
    this.layPages(world);
    this.buildSpray(world);
    if (!look.cloudWorld)
      this.nearGround.setGround(
        mesh,
        world.sea
          ? [this.materials.nearDryLand, this.shores.near, this.materials.nearSea]
          : this.materials.nearTerrain,
      );
    for (const town of this.towns) town.forget();
    this.rainfall.clear();
    if (this.foresees) this.getReadyFor(world);
  }

  /**
   * From now on, the page never waits for a program. All that a planet can need is made as soon as
   * it is there, and until then pictures leave out what the card cannot draw. Tools do not ask for
   * this, because each of their pictures has to be whole. With `work`, other things that take long
   * come between pictures as well.
   */
  foresee(work: Work | null = null): void {
    this.foresees = true;
    this.work = work;
    for (const town of this.towns) town.work = work;
    this.eyes.work = work;
    // three.js would ask for errors at the first use and wait for the answer. `Programs` asks when
    // the card is done.
    this.renderer.debug.checkShaderErrors = false;
    decodeWith(work);
    askForPlainest();
  }

  /** What a new context has to be told once, at the start and after the card has dropped everything. */
  private prepareContext(): void {
    const { renderer } = this;
    takeFirstCorner(renderer.getContext());
    rememberUnpacking(renderer.getContext() as WebGL2RenderingContext, renderer.state);
  }

  /** Not before something is drawn, because the page is still waiting for the worker that makes it. */
  private takeNoise(): void {
    if (this.noise.image.data) return;
    this.noise.image.data = noiseBlock();
    this.noise.needsUpdate = true;
  }

  /** Sends all programs of a world to the card, and has each of them draw once when it is done. */
  private getReadyFor(world: WorldData): void {
    // Asked for in the middle of a picture, that much room would hold it up.
    if (this.pages && world.pageMap && !this.pages.setUp()) this.keepLand(false);
    const { ahead } = this;
    if (ahead) ahead.hasWorld = true;
    else {
      this.warmsBehind = false;
      this.isNewCard = false;
    }
    this.programs.isSeen = false;
    this.programs.prepare(this.allPrograms(world));
    this.firstDraws.expect(this.firstUses(world));
    this.fitEyes();
    this.eyesAsked = false;
    this.eyes.isReady = (one) => this.canTake(one);
    this.eyes.programOf = (one) => this.programs.numberOf(one);
    this.eyes.onWish = (kind) => this.askForEyes(kind);
    // An eye that is open goes over from one world to the next.
    if (this.eyes.wished) this.askForEyes(this.eyes.wished);
    if (this.isNewCard) this.askForEyes();
  }

  /** Tells the eyes what the picture is drawn with. What a slow card is spared must not keep them shut for ever. */
  private fitEyes(): void {
    if (!this.world) return;
    const { first, now, later } = this.groundPrograms(this.world);
    const grounds = [...first, ...now, ...later].filter(
      (one) => !this.isSlowCard || !isFromOrbit(one),
    );
    this.eyes.expect([...grounds, ...this.samples, this.tornSample]);
  }

  /**
   * Whether the card takes long to build a program. It is then spared those that only save some time, and it has to
   * hear of it on every visit: a card that has built all others in an earlier one looks quick until it meets these.
   */
  get isSlowCard(): boolean {
    return this.firstDraws.isSlow;
  }
  set isSlowCard(isSlow: boolean) {
    this.firstDraws.isSlow = isSlow;
  }

  /**
   * Draws out of sight with one program that no picture has used yet. The page calls it after each
   * picture. Each of these draws holds the card for a moment, so the next one waits until the card is done
   * with the last. What the way down does without, and then the other eyes, always wait for calm, and
   * leave pauses between them.
   *
   * A card that has built the program before is done within some milliseconds. On one that has not, the whole page
   * stands still for up to half a second. Then nothing is drawn ahead under anybody's eyes any more, except what
   * they wait for.
   */
  warmUp(occasion: Occasion): void {
    this.programs.isSeen = true;
    if (this.isWarming) return;
    if (this.rest > 0) this.rest -= 1;
    const isAwaited = occasion === 'awaited' || this.isMissing || this.eyes.isWaiting;
    const isCalm = occasion === 'calm' || occasion === 'quiet';
    if (!isAwaited) {
      if (this.isNewCard ? occasion !== 'quiet' : !isCalm && this.rest > 0) return;
      if (!this.firstDraws.isCold && performance.now() < this.restsUntil) return;
      if (isCalm && this.firstDraws.isEmpty) this.askForEyes();
    }
    if (this.firstDraws.isEmpty) return;
    this.isWarming = true;
    void this.warmOne(isCalm, isAwaited).finally(() => (this.isWarming = false));
  }

  private async warmOne(all: boolean, isAwaited: boolean): Promise<void> {
    // Behind a picture that the card still works on, nobody could tell how long the draw itself takes.
    if (!isAwaited) await this.drawn(LONGEST_DRAW);
    const start = performance.now();
    if (this.firstDraws.draw(1, all) === 0) return;
    this.rest = PICTURES_OF_REST;
    await this.drawn(LONGEST_DRAW);
    const took = performance.now() - start;
    this.restsUntil = start + (1 + TIMES_OF_REST) * took;
    if (isAwaited) return;
    if (!this.front.wasSince(start)) return;
    this.firstDraws.took(took);
    this.isNewCard ||= took > STOPS;
  }

  /**
   * Does the same before the first picture of a world, while nobody sees it, and tells how far it has come on a
   * card that is new to these programs. See `FirstDraws.drawBehind`.
   *
   * Called before the world `isWhole`, it lets the card begin with what every world shares. It sends those
   * programs at once, and draws with them as soon as `free` resolves: until then, the page lacks what they
   * read, or does something that would be taken for the time of a draw.
   */
  async warmUpBehind(
    {
      isWanted,
      free,
      ...behind
    }: Pick<Behind, 'least' | 'most' | 'isWhole' | 'onIdle' | 'onBegin'> & {
      isWanted: () => boolean;
      free: Promise<unknown>;
    },
    tell: (progress: Progress) => void,
  ): Promise<void> {
    const { isWhole } = behind;
    // Another world has draws of its own, and needs a first picture before them.
    const drawn = async (): Promise<boolean> => {
      let isEarly: boolean;
      do {
        isEarly = !isWhole();
        if (await this.drawn(LONGEST_DRAW)) return isWanted();
        // While the land comes, the card may owe more than one draw. That must not cost the world its own.
      } while (isEarly && isWanted() && !this.renderer.getContext().isContextLost());
      return false;
    };
    const isBusy = (): boolean => this.programs.isBusy;
    const mine = { hasWorld: isWhole() };
    this.ahead = mine;
    this.warmsBehind = true;
    if (!mine.hasWorld) {
      this.isNewCard = false;
      const uses = Object.values(this.sharedUses()).flat();
      this.programs.prepare(uses.map(({ material }) => material));
      this.firstDraws.expect(uses);
    }
    try {
      await free;
      if (!isWanted()) return;
      this.takeNoise();
      await this.firstDraws.drawBehind({
        ...{ ...behind, drawn, isBusy, tell },
        isAlone: () => !mine.hasWorld || isWhole(),
        shown: () => this.front.shows(),
        // No picture has given the shaders a town yet, and three.js cannot send what is not there.
        onDraw: () => this.town.hold(),
        inFront: () => this.front.comes(),
        wasInFront: (since) => this.front.wasSince(since),
        onNew: () => {
          this.isNewCard = true;
          // Before that, they would be those of the world that stood here last.
          if (mine.hasWorld) this.askForEyes();
        },
      });
    } finally {
      // Whoever has chosen another world meanwhile waits for the draws of that one.
      if (this.ahead === mine) {
        this.ahead = null;
        this.warmsBehind = false;
      }
    }
  }

  /** Asks for all other eyes once nothing else is left, or right away for the one that somebody has opened. */
  private askForEyes(wished: EyeName | null = null): void {
    const { world, firstDraws, programs, eyes } = this;
    if (!world || !this.foresees) return;
    if (!wished) {
      if (this.eyesAsked) return;
      this.eyesAsked = true;
    }
    const { eye, laid, copies, screen } = (this.tiny ??= this.tinyThings());
    const uses: Use[] = [];
    const isLater = !wished;
    for (const { kind, inside, extra, over } of eyes.foreseen()) {
      if (wished && kind !== wished) continue;
      const own = [...inside, ...extra.materials, over];
      if (wished) programs.prepare(own);
      else programs.prepareLast(own);
      for (const material of inside) {
        const isThing = material.vertexShader.includes('in vec4 trait;');
        const corners = isThing ? copies : this.tinyGround(material);
        const isSpare = isFromOrbit(material);
        uses.push({
          material,
          corners,
          way: isThing ? 'many' : 'one',
          into: eye,
          isLater,
          isSpare,
        });
      }
      for (const material of extra.materials)
        uses.push({ material, corners: extra.corners!, way: 'many', into: eye, isLater });
      uses.push({ material: over, corners: screen, way: 'one', into: laid, isLater });
    }
    firstDraws.add(uses);
  }

  /** Tiny corners of the mesh that a program of the ground draws: the finer one around the eye, or the planet's. */
  private tinyGround(material: RawShaderMaterial): BufferGeometry {
    const { land, ground } = (this.tiny ??= this.tinyThings());
    return material.defines?.FINE ? ground : land;
  }

  private tinyThings() {
    const picture = { type: HalfFloatType, depthBuffer: false };
    const { nearGround, quality } = this;
    return {
      scene: new WebGLRenderTarget(8, 8, {
        type: HalfFloatType,
        samples: quality.samples,
        depthTexture: new DepthTexture(8, 8, FloatType),
      }),
      eye: this.eyes.imageForScene(8, 8),
      laid: new WebGLRenderTarget(8, 8, picture),
      composed: new WebGLRenderTarget(8, 8, { ...picture, depthBuffer: true }),
      air: new WebGLRenderTarget(8, 8, { ...picture, count: 2 }),
      page: new WebGLRenderTarget(8, 8, { count: 2, depthBuffer: false }),
      shadow: this.depthTarget(8, 8),
      land: tinyLand(),
      ground: tinyLike(nearGround.mesh.geometry),
      copies: tinyCopies(),
      pool: tinySquares({ spot: 4, light: 4 }),
      spray: tinySquares({ place: 4, chance: 4 }),
      feet: tinySquares({ spot: 4, span: 4, lies: 4 }),
      floor: this.town.floor.tinyUses(),
      screen: tinyLike(wholeScreen()),
      sky: this.skies.map((thing) => ({
        thing,
        corners: tinyLike(thing.geometry),
      })),
      layers: new Map(
        this.town.settledLayers.map((one) => [one.material as Material, tinyLike(one.geometry)]),
      ),
    };
  }

  /**
   * How each program is used that is the same for every world, by what it is for. Nothing belongs here that
   * `fitGround` changes, or that only some worlds need: the card would build it twice, or for nobody.
   */
  private sharedUses(): Record<
    'sky' | 'light' | 'floor' | 'shade' | 'things' | 'settled' | 'lens' | 'torn',
    Use[]
  > {
    const { scene, laid, composed, shadow, copies, screen, layers, ...tiny } = (this.tiny ??=
      this.tinyThings());
    const { terrainDepth, pools } = this.materials;
    return {
      sky: tiny.sky.map(({ thing, corners }) => ({
        ...alone(thing.material as Material, corners, scene),
        way: thing instanceof Points ? 'points' : 'one',
      })),
      light: [
        ...[this.shadeMaterial, this.downMaterial, this.upMaterial],
        ...[this.developMaterial, this.gatherMaterial],
      ].map((one) => alone(one, screen, laid)),
      floor: tiny.floor.map(({ material, corners }) => alone(material, corners, laid)),
      shade: [
        alone(terrainDepth, tiny.land, shadow),
        { material: this.depthSample, corners: copies, way: 'many', into: shadow },
      ],
      things: this.samples.map((material) => ({
        ...{ material, corners: copies, way: 'many' },
        into: material.defines?.BAR === 'FAR' ? composed : scene,
      })),
      settled: [
        ...[...layers].map(([material, corners]) => alone(material, corners, laid)),
        alone(pools, tiny.pool, laid),
      ],
      lens: [alone(this.lensMaterial, screen, composed)],
      torn: [
        { material: this.tornSample, corners: copies, way: 'many', into: scene, isLater: true },
      ],
    };
  }

  /**
   * How each program of a world is used, in the order in which the eye comes to it. What is `isLater` has
   * something else that stands in for it until then, or belongs to a time that has not come yet.
   */
  private firstUses(world: WorldData): Use[] {
    const { scene, laid, composed, screen, ...tiny } = (this.tiny ??= this.tinyThings());
    const shared = this.sharedUses();
    const { spray, rimSpray } = this.materials;
    const { shore, nearShore, mildShore, nearMildShore } = this.materials;
    const spare = [shore, nearShore, mildShore, nearMildShore];
    const { pages } = this;
    const { look, pageMap, sea } = world;
    const { first, now, later } = this.groundPrograms(world);
    const onGround = (one: RawShaderMaterial): Use => ({
      ...alone(one, this.tinyGround(one), scene),
      // Its stand-in does the same, and it would take as long again.
      isSpare: isFromOrbit(one),
    });
    return [
      ...first.map(onGround),
      // The first picture of all is drawn with these. Met all at once, they would stop the page for seconds.
      alone(look.cloudWorld ? this.deckMaterial : this.airMaterial, screen, tiny.air),
      alone(this.composeMaterial, screen, composed),
      ...[...shared.sky, ...shared.light],
      ...(sea ? [alone(this.mirroredSky.material, screen, laid)] : []),
      ...(world.worn ? [alone(this.wornMaterial, screen, laid)] : []),
      // The pages wait until all of these are done, and the ground does without them until then.
      ...(pages && pageMap ? [alone(pages.materialFor(pageMap), tiny.land, tiny.page)] : []),
      ...shared.floor,
      ...now.map(onGround),
      ...[...shared.shade, ...shared.things, ...shared.settled],
      ...(sea ? [spray, rimSpray].map((one) => alone(one, tiny.spray, scene)) : []),
      ...(isNewLook() ? [alone(this.materials.footShade, tiny.feet, scene)] : []),
      ...[...shared.lens, ...shared.torn],
      ...later.map((one) => ({
        ...onGround(one),
        isLater: true,
        isSpare: isFromOrbit(one) || spare.includes(one),
      })),
      // Years may pass until the first shower.
      ...(this.mayRain ? this.rainfall.uses(composed, laid, screen) : []),
    ];
  }

  /**
   * Whether the ground can show how wet a shower has made it. No page knows that, so the ground has to do
   * without them, and until its own programs have drawn once, it stays dry instead of stopping the picture.
   */
  private canGetWet({ sea }: WorldData): boolean {
    const { dryLand, nearDryLand, terrain, nearTerrain } = this.materials;
    const [ground, near] = sea ? [dryLand, nearDryLand] : [terrain, nearTerrain];
    return [ground, this.afar.get(ground)!.some, near].every((one) => this.canTake(one));
  }

  /**
   * What draws the ground of a world, from far away and from nearby: what takes the
   * card longest, what else the way down needs, and what is cheaper, or for two towns side by side, and
   * comes later. See `drawersOf`.
   */
  private groundPrograms({
    look,
    sea,
    pageMap,
  }: WorldData): Record<'first' | 'now' | 'later', RawShaderMaterial[]> {
    if (look.cloudWorld) return { first: [], now: [], later: [] };
    const { materials: own } = this;
    const isPaged = this.pages !== null && pageMap !== null;
    const [ground, near] = sea ? [own.dryLand, own.nearDryLand] : [own.terrain, own.nearTerrain];
    const [far, close] = isPaged ? [own.land, own.nearLand] : [ground, near];
    const { some, all } = this.afar.get(ground)!;
    const { town, near: nearTown, whole, nearWhole, others } = this.shores;
    const [shore, nearShore] = [this.afar.get(whole)!, this.afar.get(nearWhole)!.some];
    // The shore holds land, water, waves, and ice. The first draw of its program takes a Mac 1.5 to 2 s,
    // four times as long as any other. The one with the land from far above in it can draw all of the way
    // down, and the finer ground around the eye shares the part that takes so long. Where only other parts
    // of the planet have ice, the shore of the town has a smaller program instead, and orbit waits for its own.
    const isApart = town !== whole;
    // From orbit, `some` does for `all`, and a slow card has only that. See `drawersOf`.
    const now = [
      ...[own.blocks, some, all, ...(isPaged ? [this.afar.get(far)!.some] : []), far],
      ...(sea ? [isApart ? town : shore.all, own.surf, own.openSea] : []),
      ...[close, ...(sea ? [isApart ? nearTown : nearShore, own.nearSea] : [])],
    ];
    const smooth = (one: RawShaderMaterial): RawShaderMaterial[] => [one, this.afar.get(one)!.some];
    const later = [
      ...(sea ? [] : isPaged ? [...smooth(own.smoothLand), own.nearSmoothLand] : []),
      ...(sea
        ? [...(isApart ? [shore.all, nearShore] : [town, nearTown]), ...others]
        : [this.afar.get(own.smooth)!.all]),
      ...[ground, near],
      ...(sea ? [] : [...smooth(own.smooth), own.nearSmooth]),
    ];
    // Behind the still picture of the opening, there is time for little more than the longest of them.
    const first = sea ? [shore.some] : [];
    return { first, now, later: later.filter((one) => !now.includes(one)) };
  }

  /** How many of the programs for the first picture the card has finished. */
  get readiness(): { done: number; all: number } {
    const first = this.world ? this.firstPrograms(this.world) : [];
    return { done: first.filter((one) => this.programs.isReady(one)).length, all: first.length };
  }

  /** Resolves when the first picture of this planet can be drawn, or at once if the page waits. */
  async ready(): Promise<void> {
    const { world, weatherMap } = this;
    if (!this.foresees || !world) return;
    await this.programs.whenReady(this.firstPrograms(world));
    while (world === this.world && !weatherMap.isDrawn) {
      this.drawWeather(WEATHER_STRIPS);
      await new Promise((done) => setTimeout(done));
    }
    if (world === this.world) weatherMap.rehearse(this.inWeather);
  }

  /**
   * Resolves when the card has drawn everything that it was asked for, or after `most` milliseconds.
   * What it has not drawn yet would come into the picture late, on a page that already shows it.
   * Tells whether the card is done.
   */
  async drawn(most: number): Promise<boolean> {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!mark) {
      // Safari may give no mark on a lost card. Whoever asks again and again has to let the page live meanwhile.
      await new Promise((done) => setTimeout(done));
      return !gl.isContextLost();
    }
    gl.flush();
    let isDone = false;
    const end = performance.now() + most;
    while (!isDone && performance.now() < end && !gl.isContextLost()) {
      // Behind a still picture, each of a hundred draws would wait for the next question.
      await new Promise((done) => setTimeout(done, this.warmsBehind ? ASKS.covered : ASKS.usual));
      isDone = gl.getSyncParameter(mark, gl.SYNC_STATUS) === gl.SIGNALED;
    }
    gl.deleteSync(mark);
    return isDone;
  }

  private drawWeather(strips?: number): void {
    this.weatherMap.draw(this.inWeather, strips);
  }

  /** Draws a strip of the weather. */
  private readonly inWeather: Drawing = (material, target, half) => {
    const gl = this.renderer.getContext();
    // three.js knows no way to draw into two of four channels, and does not touch this by itself.
    if (half !== undefined) gl.colorMask(half === 0, half === 0, half === 1, half === 1);
    this.draw(material, target);
    if (half !== undefined) gl.colorMask(true, true, true, true);
  };

  /** Whether nothing on the way down to a window has to be left out any more. */
  get isComplete(): boolean {
    return (
      !this.world ||
      !this.foresees ||
      this.allPrograms(this.world).every((one) => this.canDraw(one))
    );
  }

  /** Whether each of those programs has also drawn once, so that no picture on the way waits for one. */
  get isWarm(): boolean {
    return !this.foresees || !this.firstDraws.isCold;
  }

  /** Whether the card can draw a model by now. If not, it is asked to learn that. */
  canShow(model: ObjectModel): boolean {
    const { solid, bars, lines, films } = this.materialsOf(model);
    return [solid, bars, lines, films].map((one) => this.canDraw(one)).every(Boolean);
  }

  /** Whether a picture may use a material. If not, its program is asked for, so the answer changes. */
  private canDraw(material: Material): boolean {
    if (!this.foresees || this.programs.isReady(material)) return true;
    this.programs.catchUp([material]);
    return false;
  }

  /**
   * Whether a picture may use a material in place of one that does as well. On a page, such a one has to
   * have drawn out of sight, or the picture would wait for that. Tools never warm anything up.
   */
  private canTake(material: Material): boolean {
    return this.canDraw(material) && (!this.work || !this.firstDraws.awaits(material));
  }

  /** What every picture needs, and what the maps of a town are drawn with. */
  private firstPrograms({ look, sea, clouds, worn }: WorldData): Material[] {
    const { materials: own, town, shores } = this;
    const dry = [own.terrain, own.smooth];
    return [
      ...(look.cloudWorld ? [] : sea ? [shores.town, own.dryLand, own.surf, own.openSea] : dry),
      ...(look.cloudWorld ? [] : this.twinsOf(sea ? [shores.whole, own.dryLand] : dry)),
      ...(look.cloudWorld ? [] : [own.blocks]),
      look.cloudWorld ? this.deckMaterial : this.airMaterial,
      ...(clouds ? this.weatherMap.materials : []),
      ...[this.shadeMaterial, this.composeMaterial, this.downMaterial, this.upMaterial],
      ...(worn ? [this.wornMaterial] : []),
      ...[this.lensMaterial, this.developMaterial, this.finishMaterial, this.gatherMaterial],
      this.sharpenMaterial,
      ...this.skies.map((one) => one.material as Material),
      ...(sea ? [this.mirroredSky.material] : []),
      ...[own.terrainDepth, this.depthSample, own.pools],
      ...town.programs,
    ];
  }

  /** The programs of the same ground for an eye far above it. */
  private twinsOf(materials: readonly Material[]): Material[] {
    return materials.flatMap((one) => Object.values(this.afar.get(one) ?? {}));
  }

  /** What draws the finer ground around the eye. */
  private nearPrograms({ sea }: WorldData): Material[] {
    const { nearDryLand, nearSea, nearTerrain, nearSmooth } = this.materials;
    if (!sea) return [nearTerrain, nearSmooth];
    const { near, nearWhole, others } = this.shores;
    return [this.afar.get(nearWhole)!.some, near, nearDryLand, nearSea, ...others];
  }

  /**
   * What draws the shore of this world. The larger programs know ice, and only they can draw all of a
   * world that has some: `whole`, whose twins draw it from far above. `town` and `near` draw the shore that
   * people see. `others` are for the rest of a world whose shore freezes in one part, and `whole` or its
   * twin stands in for each of them. Without ice anywhere, no program that knows it is ever made.
   */
  private get shores(): Record<'town' | 'near' | 'whole' | 'nearWhole', RawShaderMaterial> & {
    others: RawShaderMaterial[];
  } {
    const { shore, nearShore, mildShore, nearMildShore } = this.materials;
    const [icy, mild] = [
      [shore, nearShore],
      [mildShore, nearMildShore],
    ] as const;
    const [whole, nearWhole] = this.shoreIce === 'none' ? mild : icy;
    const isIcy = this.shoreIce === 'all' || (this.shoreIce === 'some' && this.freezesAtTown);
    const [town, near] = isIcy ? icy : mild;
    const others = this.shoreIce === 'some' ? [...(isIcy ? mild : icy)] : [];
    return { town, near, whole, nearWhole, others };
  }

  /** Whether ice can show on a shore within so many meters of a place on the plane of the town. */
  private canFreezeAround({ mesh, frame }: WorldData, x: number, z: number, wide: number): boolean {
    const y = Math.sqrt(Math.max(frame.distance ** 2 - x * x - z * z, 0)) - frame.distance;
    return mesh.patches.some(
      ({ freezes, center, radius }) =>
        freezes && Math.hypot(center[0] - x, center[1] - y, center[2] - z) < radius + wide,
    );
  }

  /** What stands in for a shore without ice on a world that has ice elsewhere. */
  private get icyOnes(): ReadonlyMap<Material, RawShaderMaterial> {
    const { shore, nearShore, mildShore, nearMildShore } = this.materials;
    if (this.shoreIce !== 'some') return new Map();
    return new Map([
      [mildShore, shore],
      [nearMildShore, nearShore],
    ]);
  }

  /** The same and all else that this planet can need, in the order in which the eye comes to it. */
  private allPrograms(world: WorldData): Material[] {
    const { materials: own, pages } = this;
    const { look, sea } = world;
    const { pageMap } = world;
    const isPaged = pages !== null && pageMap !== null;
    const { land, smoothLand, nearLand, nearSmoothLand } = own;
    return [
      ...this.firstPrograms(world),
      ...[...this.samples, this.tornSample],
      ...(look.cloudWorld ? [] : this.nearPrograms(world)),
      ...(sea ? [own.spray, own.rimSpray] : []),
      ...(isNewLook() ? [own.footShade] : []),
      own.sparks,
      ...(isPaged ? [pages.materialFor(pageMap), land, smoothLand] : []),
      // The first shower must not wait for anything.
      ...(this.mayRain ? this.rainfall.programs : []),
      ...(isPaged ? [nearLand, nearSmoothLand] : []),
      ...(isPaged ? this.twinsOf([land, smoothLand]) : []),
    ];
  }

  /**
   * Hides what the card cannot draw yet, asks for its programs, and tells what it has hidden. Things of the
   * town whose program has yet to draw for the first time are among that: the eye waits for them far above the
   * town, where nobody misses them. The ground has something that stands in for it.
   */
  private leaveOut(scene: Scene): Object3D[] {
    if (!this.foresees) return [];
    const wanted = new Set<Material>();
    const late: Object3D[] = [];
    const isCold = this.work !== null && this.firstDraws.isCold;
    const standsAlone = [OBJECT_VERTEX, this.materials.spray.vertexShader];
    const isThing = (one: RawShaderMaterial): boolean =>
      standsAlone.includes(one.vertexShader) && this.firstDraws.awaits(one, true);
    scene.traverseVisible((one) => {
      const { material } = one as Partial<Pick<Mesh, 'material'>>;
      if (!material) return;
      const own = [material].flat().filter(({ visible }) => visible) as RawShaderMaterial[];
      const missing = own.filter((it) => !this.programs.isReady(it));
      const isAwaited = isCold && own.some(isThing);
      if (missing.length === 0 && !isAwaited) return;
      this.isMissing ||= isAwaited;
      late.push(one);
      for (const own of missing) wanted.add(own);
    });
    for (const one of late) one.visible = false;
    if (this.isMissing) this.onChange();
    if (wanted.size > 0) this.programs.catchUp([...wanted]);
    return late;
  }

  /**
   * Keeps the skin of the land in pages, or lets each pixel work it out, as where there are none. With `isPatient`,
   * every picture waits for all of its pages. A film gives its own clock, in seconds.
   */
  keepLand(isKept: boolean, isPatient = false, now?: () => number): void {
    if (!isKept) {
      this.pages?.dispose();
      this.pages = null;
    } else {
      this.pages ??= new GroundPages(this.renderer, this.shared, this.quality.pages);
      this.pages.isPatient = isPatient;
      if (now) this.pages.now = now;
    }
    if (!this.world) return;
    this.fitGround(this.world);
    this.layPages(this.world);
  }

  /** Puts small lights on the globe, given as directions from the middle of the planet. */
  setMarks(places: readonly Vector[], frame: SiteFrame): void {
    this.placeMarks.show(places, frame);
  }

  /** How many pages of the land are kept, and how many have been drawn so far. Null without any. */
  get pageCount(): { kept: number; drawn: number } | null {
    return this.pages && { kept: this.pages.kept, drawn: this.pages.drawn };
  }

  /** Gives the pages the ground that they show. */
  private layPages(world: WorldData): void {
    this.isOnShore = standsOnShore(world.mesh);
    if (!this.pages || !world.pageMap) return;
    const { attributes, index } = (this.terrain.children[0] as Mesh).geometry;
    const geometry = new BufferGeometry();
    geometry.attributes = attributes;
    geometry.setIndex(index);
    const { look, frame, mesh, pageMap } = world;
    const planet = { radius: look.radius, distance: frame.distance };
    this.pages.setGround(mesh, pageMap, planet, geometry);
  }

  /**
   * Whether anything in the picture still reads the map of the skin around the eye, although the land has
   * its pages: soil that people have heaped on their houses, the shore, two of the other eyes, and ground whose
   * own programs are not there yet.
   */
  private readsFloor({ x, y, z }: Vector3, ground: number): boolean {
    const { land, nearLand } = this.materials;
    if (this.eyes.readsFloor) return true;
    if (![land, nearLand].every((one) => this.canTake(one))) return true;
    const reach = Floor.reach(Math.max(y - ground, 1));
    if (Math.hypot(x, z) < reach + this.town.reach) return true;
    return this.world!.mesh.patches.some(
      ({ kinds, center, radius }) =>
        (kinds?.[1] ?? 0) > 0 && Math.hypot(center[0] - x, center[2] - z) < reach + radius,
    );
  }

  /** Lets the ground read its pages, or work everything out for each pixel, and look as it does from orbit. */
  private readPages(isPaged: boolean): void {
    const { materials, nearGround } = this;
    type Drawn = RawShaderMaterial;
    const kept = new Map<Drawn, Drawn>([
      [materials.terrain, materials.land],
      [materials.smooth, materials.smoothLand],
      [materials.nearTerrain, materials.nearLand],
      [materials.nearSmooth, materials.nearSmoothLand],
      [materials.dryLand, materials.land],
      [materials.nearDryLand, materials.nearLand],
    ]);
    const cratered = new Map([
      [materials.smooth, materials.terrain],
      [materials.nearSmooth, materials.nearTerrain],
    ]);
    const { icyOnes } = this;
    const choose = (material: Material, part: AfarPart): Material => {
      const own = material as Drawn;
      const grounds = [own, cratered.get(own) ?? icyOnes.get(own) ?? []].flat();
      const paged = isPaged ? grounds.flatMap((one) => kept.get(one) ?? []) : [];
      // Nobody has made the twins of a shore without ice where those with ice can do the same.
      const drawers = drawersOf(part, paged, grounds, (one) =>
        icyOnes.has(one) ? undefined : this.afar.get(one),
      );
      return (
        drawers.find((one) => this.canTake(one)) ?? drawers.find((one) => this.canDraw(one)) ?? own
      );
    };
    const { position } = this.camera;
    const share = this.shared.uAfar!.value as number;
    const above =
      position.distanceTo(this.shared.uCenter!.value as Vector3) - this.world!.look.radius;
    for (const patch of this.terrain.children as Mesh[]) {
      const { center, radius } = patch.geometry.boundingSphere!;
      const away = position.distanceTo(center);
      const part = afarPart(share, above, away - radius, away + radius);
      patch.material = choose((patch.userData as { own: Material }).own, part);
    }
    const { nearMaterial: near } = this;
    // It lies right below the eye, where the land from far above comes last.
    const part = afarPart(share, above, 0, above);
    const chosen = [near ?? []].flat().map((own) => choose(own, part));
    if (near) nearGround.mesh.material = Array.isArray(near) ? chosen : chosen[0]!;
  }

  /** Widens the waves for an eye far from the surf, and takes its coarser cut once that shows nowhere. */
  private fitSurf(pixelsPerRadian: number): void {
    const { surfPlaces, farIndices } = this.world!.mesh;
    const { position, projectionMatrix, matrixWorldInverse } = this.camera;
    const [across, , , , , up] = projectionMatrix.elements as [number, ...number[]];
    this.widening =
      surfPlaces && farIndices
        ? surfWidening(surfPlaces, {
            eye: [position.x, position.y, position.z],
            toClip: new Matrix4().multiplyMatrices(projectionMatrix, matrixWorldInverse).elements,
            lens: [across, up!],
            pixelsPerRadian,
          })
        : 1;
    const isFarCut = this.widening >= FAR_CUT;
    if (isFarCut === this.isFarCut) return;
    this.isFarCut = isFarCut;
    for (const { geometry, userData } of this.terrain.children as Mesh[]) {
      const { near, far } = userData as Record<'near' | 'far', [start: number, count: number]>;
      geometry.setDrawRange(...(isFarCut ? far : near));
    }
  }

  /**
   * Builds into the programs of the ground only what this planet has. What is never used costs time
   * as well: the graphics card keeps room for it at every pixel.
   */
  private fitGround({ look, vents, bed, surface, sea }: WorldData): void {
    // Where the ground is damp, water stands in it on dry days as well, and all of it is drawn in one way.
    // So the first drop of a shower finds the programs that it needs.
    const wetted = Boolean(bed) || surface.footing.wet > 0;
    const isMethane = surface.footing.liquid === 'methane';
    const { smooth, nearSmooth, smoothLand, nearSmoothLand } = this.materials;
    const smoothOnes = new Set<Material>([smooth, nearSmooth, smoothLand, nearSmoothLand]);
    for (const [own, twins] of this.afar)
      if (smoothOnes.has(own)) for (const twin of Object.values(twins)) smoothOnes.add(twin);
    const all = [
      ...Object.values(this.materials),
      ...[...this.afar.values()].flatMap((twins) => Object.values(twins)),
      ...Object.values(this.pages?.materials ?? {}),
    ];
    // What they mirror goes by the same numbers.
    const { composeMaterial: compose } = this;
    if ('METHANE' in (compose.defines as object) !== isMethane) {
      compose.defines = isMethane ? { METHANE: 1 } : {};
      compose.needsUpdate = true;
    }
    for (const material of all) {
      if (![TERRAIN_VERTEX, PAGE_VERTEX].includes(material.vertexShader)) continue;
      const defines = { ...(material.defines as Record<string, number>) };
      delete defines.CRATERS;
      delete defines.VENTS;
      delete defines.WETTED;
      delete defines.BARED;
      delete defines.METHANE;
      if (craterNumbers(look).shares[0] > 0 && !smoothOnes.has(material)) defines.CRATERS = 1;
      if (vents.length > 0) defines.VENTS = 1;
      // The same program reads the pages of every planet. Beside a sea it has more to do.
      if (material.fragmentShader === LAND_FRAGMENT) {
        delete defines.DRY;
        if (sea) defines.DRY = 1;
      }
      // Only water that somebody has brought needs this. No page of the land keeps it.
      if (wetted && material.vertexShader === TERRAIN_VERTEX) defines.WETTED = 1;
      // Only the lab bares a bed, and it cost every other shore some milliseconds.
      if (bed && 'SEA' in defines) defines.BARED = 1;
      if (defines.WETTED && isMethane) defines.METHANE = 1;
      if (JSON.stringify(defines) === JSON.stringify(material.defines)) continue;
      material.defines = defines;
      // three.js keeps the program of every planet that has been here.
      material.needsUpdate = true;
    }
  }

  /** Whether a crater may reach the ground within so many meters of a place. */
  private isCratered(x: number, z: number, meters: number): boolean {
    // Far out, there is always one, and looking for it would take long.
    if (meters > FARTHEST_SMOOTH || Math.hypot(x, z) > FARTHEST_SMOOTH) return true;
    return this.craters!.reaches(directionFromSite(this.world!.frame, x, 0, z), meters);
  }

  /** Lays out where spray can fly up. */
  private buildSpray({ lay, sea }: WorldData): void {
    this.spray.geometry.dispose();
    const geometry = new InstancedBufferGeometry();
    const places = sea && lay ? sprayPlaces(lay) : null;
    if (places) {
      const corners = new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]);
      geometry.setAttribute('corner', new BufferAttribute(corners, 2));
      geometry.setIndex([0, 1, 2, 0, 2, 3]);
      geometry.setAttribute('place', new InstancedBufferAttribute(places.place, 4));
      geometry.setAttribute('chance', new InstancedBufferAttribute(places.chance, 4));
      geometry.instanceCount = places.count;
    }
    this.spray.geometry = geometry;
    this.spray.visible = places !== null && places.count > 0;
  }

  /** What an object writes into the shadow maps. `uSize` is its size. */
  private objectDepth(uSize: IUniform<Vector3>, uWalls: IUniform<Vector4>): RawShaderMaterial {
    const { uLay, uLayHalf, uAfloat, uMotions, uSettled, uSettledTown, uSettledNear, uTread } = this
      .shared as Record<string, IUniform>;
    return still(
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: OBJECT_DEPTH_VERTEX,
        // What lies on the ground follows it in the shadow maps too.
        uniforms: {
          ...{
            uSize,
            uWalls,
            uLay: uLay!,
            uLayHalf: uLayHalf!,
            uAfloat: uAfloat!,
            uMotions: uMotions!,
          },
          ...{ uSettled: uSettled!, uSettledTown: uSettledTown!, uSettledNear: uSettledNear! },
          uTread: uTread!,
        },
        fragmentShader: DEPTH_FRAGMENT,
        side: DoubleSide,
      }),
    );
  }

  /** The lamps of an object are its own, so each object needs its own materials. */
  private objectMaterials(
    model: Pick<ObjectModel, 'hosted' | 'width' | 'height' | 'depth'> | ObjectModel | SuitedModel,
  ): ModelMaterials {
    const uSize = { value: new Vector3(model.width, model.height, model.depth) };
    const uWalls = { value: new Vector4(...('levels' in model ? wallsAround(model) : [])) };
    const uniforms = {
      ...this.shared,
      ...{ uSize, uWalls },
      uSuited: { value: 'suited' in model ? (model.colored ? 2 : 1) : 0 },
      uHood: { value: 'suited' in model ? hoodOf(model) : new Vector2(-1, 0) },
      ...(!model.hosted && lampUniforms('levels' in model ? model : null)),
    };
    const material = (
      defines: Record<string, string | number>,
      more: ShaderMaterialParameters = {},
    ): RawShaderMaterial =>
      still(
        new RawShaderMaterial({
          glslVersion: GLSL3,
          vertexShader: OBJECT_VERTEX,
          fragmentShader: OBJECT_FRAGMENT,
          uniforms,
          defines: model.hosted ? { ...defines, HOSTED: 1 } : defines,
          side: DoubleSide,
          ...more,
        }),
      );
    const over = {
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    } as const;
    return {
      solid: material({}),
      torn: material({ TORN: 1 }),
      bars: material({ BAR: 'NEAR', TORN: 1 }),
      lines: material({ BAR: 'FAR', TORN: 1 }, { ...over, depthWrite: true }),
      films: material({ FILM: 1, TORN: 1 }, over),
      depth: this.objectDepth(uSize, uWalls),
      hidden: this.materials.hidden,
    };
  }

  private landMaterial(defines: Record<string, number>): RawShaderMaterial {
    return new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: TERRAIN_VERTEX,
      fragmentShader: LAND_FRAGMENT,
      uniforms: this.shared,
      defines,
    });
  }

  /**
   * For each program of the ground, two with the land from far above in them (`afar.ts`): one that mixes it
   * with the ground as it looks from nearby, and one that has nothing else. Each part of the ground gets the
   * smallest that will do. In one program for all, its size alone would cost up to 4 ms in the town.
   */
  private createAfar(): Stage['afar'] {
    const own = this.materials;
    const grounds = [
      ...[own.terrain, own.smooth, own.dryLand, own.shore, own.mildShore],
      ...[own.nearTerrain, own.nearSmooth, own.nearDryLand, own.nearShore, own.nearMildShore],
      ...[own.land, own.smoothLand, own.nearLand, own.nearSmoothLand],
    ];
    const twin = (ground: RawShaderMaterial, defines: Record<string, number>): RawShaderMaterial =>
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: ground.vertexShader,
        fragmentShader: ground.fragmentShader,
        uniforms: this.shared,
        defines: { ...(ground.defines as Record<string, number>), ...defines },
      });
    return new Map(
      grounds.map((ground) => [
        ground,
        { some: twin(ground, { AFAR: 1 }), all: twin(ground, { AFAR: 1, ALL_AFAR: 1 }) },
      ]),
    );
  }

  /** Made once. three.js never forgets a material that is dropped without being disposed. */
  private createMaterials() {
    const glslVersion = GLSL3;
    const puffs = (vertexShader: string): RawShaderMaterial =>
      new RawShaderMaterial({
        glslVersion,
        vertexShader,
        fragmentShader: SPRAY_FRAGMENT,
        uniforms: this.shared,
        transparent: true,
        depthWrite: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
      });
    return {
      terrain: new RawShaderMaterial({
        glslVersion,
        vertexShader: TERRAIN_VERTEX,
        fragmentShader: TERRAIN_FRAGMENT,
        uniforms: this.shared,
      }),
      /** Ground that no crater reaches, on a planet that has some. */
      smooth: new RawShaderMaterial({
        glslVersion,
        vertexShader: TERRAIN_VERTEX,
        fragmentShader: TERRAIN_FRAGMENT,
        uniforms: this.shared,
      }),
      nearSmooth: new RawShaderMaterial({
        glslVersion,
        vertexShader: TERRAIN_VERTEX,
        fragmentShader: TERRAIN_FRAGMENT,
        uniforms: this.shared,
        defines: { FINE: 1 },
      }),
      /** The four from above, as they read their skin from pages. */
      land: this.landMaterial({}),
      smoothLand: this.landMaterial({}),
      nearLand: this.landMaterial({ FINE: 1 }),
      nearSmoothLand: this.landMaterial({ FINE: 1 }),
      /** Fallen blocks, far from the eye. */
      blocks: new RawShaderMaterial({
        glslVersion,
        vertexShader: TERRAIN_VERTEX,
        fragmentShader: TERRAIN_FRAGMENT,
        uniforms: this.shared,
        defines: { BLOCK: 1 },
      }),
      /** Land at a sea that no wave reaches. */
      dryLand: new RawShaderMaterial({
        glslVersion,
        vertexShader: TERRAIN_VERTEX,
        fragmentShader: TERRAIN_FRAGMENT,
        uniforms: this.shared,
        defines: { DRY: 1 },
      }),
      /** Water that never shows its bed. `open-sea.ts` says what belongs to it. */
      surf: new RawShaderMaterial({
        glslVersion,
        vertexShader: OPEN_SEA_VERTEX,
        fragmentShader: OPEN_SEA_FRAGMENT,
        uniforms: this.shared,
      }),
      /** Water in which no wave feels the ground. */
      openSea: new RawShaderMaterial({
        glslVersion,
        vertexShader: OPEN_SEA_VERTEX,
        fragmentShader: OPEN_SEA_FRAGMENT,
        uniforms: this.shared,
        defines: { DEEP: 1 },
      }),
      /** Ground with a sea. Worlds without one do not pay for it. */
      shore: new RawShaderMaterial({
        glslVersion,
        vertexShader: TERRAIN_VERTEX,
        fragmentShader: TERRAIN_FRAGMENT,
        uniforms: this.shared,
        defines: { SEA: 1 },
      }),
      /** The same without anything of ice, for a shore where none can form. See `ice-border.ts`. */
      mildShore: new RawShaderMaterial({
        glslVersion,
        vertexShader: TERRAIN_VERTEX,
        fragmentShader: TERRAIN_FRAGMENT,
        uniforms: this.shared,
        defines: { SEA: 1, MILD: 1 },
      }),
      /** The same, for the finer mesh around the eye. */
      nearTerrain: new RawShaderMaterial({
        glslVersion,
        vertexShader: TERRAIN_VERTEX,
        fragmentShader: TERRAIN_FRAGMENT,
        uniforms: this.shared,
        defines: { FINE: 1 },
      }),
      nearDryLand: new RawShaderMaterial({
        glslVersion,
        vertexShader: TERRAIN_VERTEX,
        fragmentShader: TERRAIN_FRAGMENT,
        uniforms: this.shared,
        defines: { DRY: 1, FINE: 1 },
      }),
      nearSea: new RawShaderMaterial({
        glslVersion,
        vertexShader: OPEN_SEA_VERTEX,
        fragmentShader: OPEN_SEA_FRAGMENT,
        uniforms: this.shared,
        defines: { FINE: 1 },
      }),
      nearShore: new RawShaderMaterial({
        glslVersion,
        vertexShader: TERRAIN_VERTEX,
        fragmentShader: TERRAIN_FRAGMENT,
        uniforms: this.shared,
        defines: { SEA: 1, FINE: 1 },
      }),
      nearMildShore: new RawShaderMaterial({
        glslVersion,
        vertexShader: TERRAIN_VERTEX,
        fragmentShader: TERRAIN_FRAGMENT,
        uniforms: this.shared,
        defines: { SEA: 1, FINE: 1, MILD: 1 },
      }),
      terrainDepth: new RawShaderMaterial({
        glslVersion,
        vertexShader: TERRAIN_DEPTH_VERTEX,
        uniforms: this.shared,
        fragmentShader: DEPTH_FRAGMENT,
        side: DoubleSide,
      }),
      sparks: new RawShaderMaterial({
        glslVersion,
        vertexShader: SPARK_VERTEX,
        fragmentShader: SPARK_FRAGMENT,
        uniforms: this.shared,
        transparent: true,
        depthWrite: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneFactor,
        blendSrcAlpha: ZeroFactor,
        blendDstAlpha: OneFactor,
      }),
      pools: new RawShaderMaterial({
        glslVersion,
        vertexShader: POOL_VERTEX,
        fragmentShader: POOL_FRAGMENT,
        uniforms: { uPoolArea: this.shared.uPoolArea!, uAround: { value: 0 } },
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneFactor,
        blendSrcAlpha: OneFactor,
        blendDstAlpha: OneFactor,
        side: DoubleSide,
      }),
      spray: puffs(SPRAY_VERTEX),
      footShade: footShadeMaterial(this.shared),
      rimSpray: puffs(RIM_SPRAY_VERTEX),
      hidden: new RawShaderMaterial({ visible: false }),
    };
  }

  /** Points the star. The shadow maps are redrawn only when it has moved, and `shadows` asks for it. */
  setStar(direction: Vector3, shadows = true): void {
    if (direction.distanceTo(this.starDirection) < 1e-5) return;
    const now = direction.clone().normalize();
    if (now.equals(this.starDirection)) return;
    this.starDirection.copy(now);
    this.isLidKnown = false;
    this.hideStar();
    if (shadows) this.shadesFrom.copy(now);
  }

  /**
   * Finds what lights the night where the eye looks, and points the maps of shadows. By day and at dusk
   * they show what the star sees. Once nothing that they reach can have its light, they show what the
   * lamp of the night sees, so no picture pays for two sets.
   */
  private lightNight(outlook: Outlook, hand: HandPose | undefined): void {
    const { shared } = this;
    const { look, air } = this.world!;
    const beam = shared.uNightBeam!.value as Vector4;
    beam.w = 0;
    const above = hand?.above ?? outlook.position.length() - look.radius;
    this.dazzled = this.town.dazzleAt(
      outlook.position.clone().add(shared.uCenter!.value as Vector3),
    );
    if (this.company) {
      const up = hand?.up ?? new Vector3(0, 1, 0);
      const straight = (sine: number, to: Vector3): number => {
        const { direct, sky } = lightAtSite(look, air, look.floatHeight, sine);
        const through = luminance(direct) * Math.max(sine, 0.05);
        // What clouds hold back on a usual night. Where they close the way to the lamp, nothing is left
        // of its side, or it would lay a road of light on the sea below a gray sky.
        const usual = 1 - CLOUDS_HOLD * look.cloud.coverage;
        const clear = usual * lerp(this.lampShows(to), 1, shared.uFar!.value as number);
        return (clear * through) / Math.max(through + luminance(sky), 1e-9);
      };
      const glows = smoothstep(0, 0.01, look.surfaceBar);
      const land = landInSight(outlook, look.radius);
      const lamp = nightLamp(this.company, { up, land, dazzled: this.dazzled }, look.radius, {
        straight,
        glows,
      });
      this.nightLamp = lamp;
      this.nightWay = heldWay(this.nightWay, lampOver(lamp, up).to, lamp.wide);
      (shared.uNightTo!.value as Vector4).set(...lamp.to.toArray(), lamp.wide);
      const sine = look.star ? this.starDirection.dot(up) : -1;
      const sees = Math.sqrt(1 - (look.radius / (look.radius + Math.max(above, 0))) ** 2);
      const from = -Math.min(sees, SHADOWS_REACH / look.radius) - NIGHT_MAPS.past;
      beam.w = smoothstep(from, from - NIGHT_MAPS.over, sine);
    }
    for (const town of this.towns) town.setStar(beam.w > 0 ? this.nightWay : this.shadesFrom);
  }

  /** How much of the star the land leaves free, for the flat that the tide has bared. */
  private hideStar(): void {
    const { x, y, z } = this.starDirection;
    const { bed, look } = this.world ?? {};
    let free = 1;
    if (bed && look?.star) {
      const turn = ((Math.atan2(x, z) * 180) / Math.PI + 360) % 360;
      const at = Math.floor(turn);
      const ridge = lerp(bed.skyline[at % 360]!, bed.skyline[(at + 1) % 360]!, turn - at);
      const wide = look.star.angularRadius;
      free = smoothstep(-wide, wide, Math.asin(clamp(y, -1, 1)) - ridge);
    }
    this.shared.uStarFree!.value = free;
  }

  /** Sets what stands in the sky. */
  setCompany(company: Company): void {
    this.company = company;
  }

  /** Sets the air that storms bring. Until it is there, every day looks calm. */
  setStormAir(storms: StormAir): void {
    this.storms = storms;
  }

  /** Tells what the planet is like from which its weather follows. */
  setPlanet({ parameters }: Planet, facts: PlanetFacts): void {
    const { world } = this;
    if (!world) return;
    this.facts = facts;
    this.stormFront = frontOf(parameters, facts);
    this.hasEvenings = facts.star !== null && !parameters.tidallyLocked;
    this.isLidKnown = false;
    this.weatherMap.setWorld(world.clouds, facts, world.look.radius);
    // Without the fog of a storm, its cloud is dust, and that only sparks.
    this.lightning = new LightningSky(facts, this.mayRain ? world.surface.footing.liquid : null);
  }

  /** Lets the weather go on until the next picture. Tools that draw single pictures have it at once. */
  setWeather(moment: WeatherMoment): void {
    this.moment = moment;
    this.isLidKnown = false;
    if (this.foresees) this.weatherMap.follow(moment);
    else this.weatherMap.leap(moment);
  }

  /** Whether somebody wants a picture that rests, in which nothing flashes. */
  isStill = false;
  private lightning: LightningSky | null = null;

  /** All lightning at a moment of the weather, or at that of the last picture. */
  private flashesAt({ day, seed, runs }: WeatherMoment, seconds: number): Lit[] {
    const { world, weatherMap, lightning } = this;
    if (!lightning?.color || !world?.clouds || (runs === 'races' && !this.isStill)) return [];
    const { look, frame, clouds } = world;
    const isLiving = runs === 'lives';
    return lightning.at({
      ...{ seed, day, isLiving, frame },
      second: day * DAY_SECONDS + (isLiving ? 0 : seconds),
      isStill: this.isStill,
      shower: this.rainfall.showerOver(this.town),
      band: this.bandOver(this.town),
      coursesOn: (on) => weatherMap.coursesOn(on),
      clouds,
      turn: weatherMap.turn,
      radius: look.radius,
      base: look.cloud.base,
    });
  }

  /** Whether lightning is alight, or was in the last picture, so that the next one has to be drawn. */
  isFlashing(day: number | null, seconds: number): boolean {
    const lit = (this.shared.uFlashColor!.value as Vector3).y > 0;
    if (lit || (this.shared.uFrontSpark!.value as Vector4).w > 0) return true;
    if ([...this.towns].some((town) => this.sparkIn(this.airOver(town).front, seconds)))
      return true;
    return this.flashesAt({ ...this.moment, day: day ?? this.moment.day }, seconds).length > 0;
  }

  /** Lets the lightning of the moment light the clouds, and the brightest of it the land. */
  private lightUp({ position }: EyePose): void {
    const { shared, starDirection: star } = this;
    const { look } = this.world!;
    const far = shared.uFar!.value as number;
    const color = shared.uFlashColor!.value as Vector3;
    const ground = shared.uFlashLight!.value as Vector3;
    const stroke = shared.uStroke!.value as Vector4;
    color.set(0, 0, 0);
    ground.set(0, 0, 0);
    stroke.set(0, 0, 0, 0);
    const lit = this.flashesAt(this.moment, this.skySeconds);
    if (lit.length === 0) return;
    const { radius } = look;
    const dark = Math.max(shared.uCloses!.value as number, this.stormOver(this.town));
    const seen = lit
      .map((one) => {
        const [x, y, z] = one.at;
        const sine = (x * star.x + (y + radius) * star.y + z * star.z) / (radius + y);
        const power = one.power * (look.star ? besideDay(sine, dark * (1 - far)) : 1);
        const away = position.distanceTo(new Vector3(x, y, z));
        // From orbit all of them are as far away, and near the ground only the next ones count.
        return { ...one, power, shows: lerp(power / (1 + (away / 6000) ** 2), power, far) };
      })
      .sort((a, b) => b.shows - a.shows)
      .slice(0, MOST_FLASHES);
    const places = shared.uFlashes!.value as Vector4[];
    places.forEach((place, i) => {
      const one = seen[i];
      place.set(...(one?.at ?? [0, 0, 0]), one?.power ?? 0);
    });
    const spark = this.lightning!.color!;
    const open = 1 / Math.max(this.exposureNow, 1e-9);
    color.copy(vector(spark, lerp(FLASH.near, FLASH.orbit, far) * open));
    // Two towns would need two of them, and both stand under one sky.
    const main = seen.reduce((best, one) => {
      const fall = ([x, , z]: Lit['at']): number => 1 / (x * x + z * z + 2e6);
      return one.power * fall(one.at) > best.power * fall(best.at) ? one : best;
    });
    const [x, y, z] = main.at;
    const { base } = look.cloud;
    (shared.uFlash!.value as Vector4).set(x, y, z, Math.max(y - 0.5 * base, 0.3 * base));
    // What is right overhead would light the land ten times as much as all others. The eye closes for it.
    const near = 1e6 / (x * x + z * z + 1e6);
    const held = Math.min(1, FLASH.most / Math.max(FLASH.near * main.power * near, 1e-6));
    ground.copy(vector(spark, 2.4 * FLASH.near * open * main.power * held * (1 - far)));
    if (main.strikes) stroke.set(CHANNEL * main.power * (1 - far), main.shape, base, 0.3 * base);
  }

  /** Radians by which the clouds go around the planet in a second now. */
  get cloudSpeed(): number {
    return this.weatherMap.speed;
  }

  /** How much of a storm of clouds there is over a town, from 0 to 1. */
  private stormOver(town: Town): number {
    return stormCover(this.world!.look, this.airOver(town).depth);
  }

  /** How far the clouds of the moment cover the sky above the town, from 0 to 1. */
  private coveredAbove(): number {
    const { clouds, look } = this.world!;
    return clouds && look.floatHeight <= 0 ? 1 - this.openAt([0, 1, 0]) : 0;
  }

  /**
   * An eye that has got used to orange smog sees a lamp in it whiter. In all other air it takes the lamp of
   * a room for warm.
   */
  private lampsSeen(): Rgb {
    const { look, air } = this.world!;
    if (!look.star || this.smogLid <= 0) return WARM;
    const walls = lightOnWalls(look, air, WHITE_SINE);
    const usual = look.star.color.map((c, i) => c * walls[i]!) as unknown as Rgb;
    const seen = adaptedBy(usual, LID.smog.lampsForgotten * this.smogLid);
    return WARM.map((c, i) => c * seen[i]!) as unknown as Rgb;
  }

  /** Tells the weather in a direction of the sky over the town: east, up, and south. */
  private skyRank(): (toward: Vector) => number {
    const { east, up, south } = this.world!.frame;
    return ([a, b, c]) => {
      const along = (axis: 0 | 1 | 2): number => east[axis] * a + up[axis] * b + south[axis] * c;
      return this.weatherMap.rankAt([along(0), along(1), along(2)]);
    };
  }

  /** How thick the smog is that makes every day gray, from 0 to 1. */
  private get smogLid(): number {
    return this.hasGrayDays ? this.world!.look.smog : 0;
  }

  /** The deck of a gray day over the town, and how far its lamps burn. See `measureLid`. */
  private lid: Lid = NO_LID;
  /** Whether clouds are bodies for an eye below them, see `shaders/cloud-body.ts`. A trial. */
  hasCloudBodies = false;
  /** Whether dark days look dark and have lamps, see `lid.ts`. To compare pictures and their cost. */
  get hasGrayDays(): boolean {
    return this.grayDays;
  }

  set hasGrayDays(has: boolean) {
    if (has !== this.grayDays) this.isLidKnown = false;
    this.grayDays = has;
  }

  private grayDays = true;
  /** How much brighter than in a night lamps are drawn now, see `brighterOn`. */
  private brighter = 1;
  /** How one looks at the day of a world without air, see `black-sky.ts`. Null is the picture of today. */
  get blackSky(): BlackSky | null {
    return this.way;
  }

  set blackSky(way: BlackSky | null) {
    if (way === this.way) return;
    this.way = way;
    this.isLidKnown = false;
    if (way) this.drawBlackSky();
  }

  /**
   * Whether lamps light the ground from their side by night, so that each ridge and print near the eye has a
   * bright flank and a dark one. Without it, a pool of light lies on the ground like paint, as today.
   */
  get hasNearNight(): boolean {
    return this.nearNight;
  }

  set hasNearNight(has: boolean) {
    this.nearNight = has;
    if (has) this.drawBlackSky();
  }

  private nearNight = false;

  /** Nobody pays for that sky before somebody asks. Ask before the first world, and its programs are made ahead. */
  private drawBlackSky(): void {
    if (this.blackDrawn) return;
    this.blackDrawn = new BlackSkyDrawn(this.shared);
    this.blackDrawn.appear(false);
    this.scene.add(...this.blackDrawn.meshes);
  }

  /** Everything that lies behind the land and the air. */
  private get skies(): (Mesh | Points)[] {
    const { stars, galaxy, bodies, causes, blackDrawn } = this;
    return [stars, galaxy, bodies.mesh, causes.mesh, ...(blackDrawn?.meshes ?? [])];
  }

  /** See `Town.hasNearShadows`. To compare pictures and their cost. */
  set hasNearShadows(has: boolean) {
    for (const town of this.towns) town.hasNearShadows = has;
  }
  private isLidKnown = false;
  /** Whether a star rises and sets here, so that people light their lamps by the hour. */
  private hasEvenings = true;

  /**
   * How far people have switched on their lamps by day, from 0 to 1, for the clouds and the star that the
   * next picture will have.
   */
  get gloom(): number {
    this.measureLid();
    return this.lid.lamps;
  }

  /** What tools tell: depth of the deck, star beneath it, damp air, lux, lamps, and how much brighter they are. */
  get darkness(): number[] {
    this.measureLid();
    const { deep, beneath, damp, lux, lamps } = this.lid;
    return [deep, beneath, damp, lux, lamps, this.brighter].map(
      (value) => Math.round(value * 100) / 100,
    );
  }

  /** Looks up once for each picture, because the map of the weather has to be asked at some forty places. */
  private measureLid(): void {
    if (this.isLidKnown || !this.world) return;
    this.isLidKnown = true;
    const { look, clouds, surface } = this.world;
    this.lid = NO_LID;
    // No sky looks in at a window there, so a room that the star does not reach is dark at noon.
    const burns = blackDay(this.way, this.bare, 1).burns;
    if (burns > 0.5 && look.star) {
      this.lid = { ...NO_LID, lamps: burns };
      return;
    }
    if (!this.hasGrayDays) return;
    if (!look.star) {
      this.lid = { ...NO_LID, lux: 0, lamps: lampsByDay(0, 0, false) };
      return;
    }
    const { tables } = this.airOver(this.town);
    const sine = this.starDirection.y;
    const storm = this.stormOver(this.town);
    // The cloud of a storm has a depth and colors of its own.
    const isBelow = clouds && look.floatHeight <= 0;
    const deep = isBelow ? deepOver(this.skyRank(), look) * (1 - storm) : 0;
    const { x, z } = this.starDirection;
    const open = deep > 0 ? this.openAt([x, Math.max(sine, 0.02), z]) : 1;
    const bare = smoothstep(0, 0.5, open);
    const beneath = bare * smoothstep(LID.beneath.high, LID.beneath.low, sine);
    const { liquid } = surface.footing;
    const shower = this.rainfall.showerOver(this.town);
    const lets = Math.min(letsBy(deep), lerp(1, STORM_LETS, storm));
    const rains = shower ? lerp(1, Math.max(...this.letBy(shower)), shower.closes) : 1;
    const lux =
      luxOf(look, tables, sine, Math.max(deep, storm), lets) *
      rains *
      (this.company?.starShare ?? 1);
    this.lid = {
      deep,
      hides: deep * (1 - bare),
      beneath,
      damp: deep > 0 ? dampUnder(this.skyRank(), look) : 0,
      tint: tintOf(liquid ?? 'water', waterBehind(letsBy(1)), look.ground, 1 - beneath),
      lux,
      lamps: lampsByDay(lux, sine, this.hasEvenings),
    };
  }

  /** Share of light that finds its way to the town between the clouds from a direction in its sky. */
  private openAt(star: Vector): number {
    const { frame, look } = this.world!;
    const { east, up, south } = frame;
    const { coverage } = look.cloud;
    // Behind a shower, the deck of the storm may be torn.
    const { tears: torn = 0, part = 0 } = this.rainfall.showerOver(this.town) ?? {};
    const band = torn > 0 ? this.bandOver(this.town) : null;
    const rankAt = ([a, b, c]: Vector): number => {
      const along = (axis: 0 | 1 | 2): number => east[axis] * a + up[axis] * b + south[axis] * c;
      const rank = this.weatherMap.rankAt([along(0), along(1), along(2)]);
      return torn > 0 && band
        ? tornRank(rank, coverage, torn * tornOver(band, part, [a, b, c]))
        : rank;
    };
    return openToward(rankAt, look, star);
  }

  /** How far a lamp of the night sky is seen from the town, from 0 to 1, between the clouds before it. */
  private lampShows({ x, y, z }: Vector3): number {
    const { world, starDirection } = this;
    // By day nobody asks for it.
    if (!world?.clouds || world.look.floatHeight > 0 || starDirection.y > 0.1) return 1;
    return smoothstep(0, 0.5, this.openAt([x, Math.max(y, 0.02), z]));
  }

  /**
   * Share of the light of the star that reaches a town under clouds. A star that stands low shines in
   * beneath the cloud above the town, if the sky is open where its light comes from. The weather there
   * tells that, and the band of a shower of which so much has passed.
   */
  private lightBeneath(town: Town, part: number | null): number {
    const { world, starDirection: star } = this;
    if (!world?.clouds || star.y <= -0.05) return 0;
    const open = this.openAt([star.x, star.y, star.z]);
    const band = part === null ? null : this.bandOver(town);
    if (part === null || !band) return open;
    const { look } = world;
    const along = look.radius * star.y;
    const lies =
      Math.sqrt(along ** 2 + (look.radius + look.cloud.base) ** 2 - look.radius ** 2) - along;
    const { front, way } = band;
    const reach = lies / look.radius / front.reach;
    const [s, c] = [Math.sin(way), Math.cos(way)];
    const ahead = (star.x * s + star.z * c) * reach;
    const aside = front.turns * (star.x * c - star.z * s) * reach;
    return open * lightBeneath(front, part, ahead, aside);
  }

  /** The front with which the shower over a town turns: that of the low that was nearest when it began. */
  private bandOver(town: Town): { front: StormFront; way: number } | null {
    const { stormFront: front, world, weatherMap, moment } = this;
    if (!front || !world) return null;
    const { begins } = this.rainfall.showerOver(town) ?? {};
    // No shower lasts for days. Whoever skims through them sees the one of another day dissolve.
    const days = begins === undefined ? 0 : clamp(moment.day - begins / 24, 0, 2);
    const way = world.clouds ? wayOf(world.clouds.kind.winds) : world.surface.wind;
    return bandFront(weatherMap.coursesOn(moment.day), front, way, days);
  }

  /** Tells the shaders around which low the shower over a town turns, and how fast. */
  private showFront(town: Town): void {
    const { shared } = this;
    shared.uGap!.value = 1 - this.stormOver(town);
    const band = this.bandOver(town);
    if (!band) return;
    const shape = shared.uVeil!.value as Vector4;
    shape.z = band.front.turns / band.front.reach;
    shape.w = band.front.wound;
    (shared.uShower!.value as Vector4).y = band.way;
  }

  /** The air over a town. Each has its own, because two futures have different weather. */
  private airOver(town: Town): ShownAir {
    const known = this.airs.get(town);
    if (known) return known;
    const { look, air, sea } = this.world!;
    const shown: ShownAir = {
      depth: 0,
      veil: 0,
      front: null,
      tables: air,
      haze: look.haze,
      texture: tablesTexture(air),
      water: sea
        ? new Water(
            sea,
            this.world!.lay!,
            this.world!.seaRadius,
            this.seaIce,
            {
              ratio: (Math.PI * 2) / this.quality.terrainSegments,
              least: LEAST_STEP,
            },
            this.quality.terrainSegments >= FINE_SEGMENTS ? SURF_STEP : undefined,
            this.world!.ice,
          )
        : null,
    };
    shown.water?.setTime(this.seaSeconds);
    this.airs.set(town, shown);
    return shown;
  }

  /** Lets a storm of some optical depth hang over a town. 0 is calm weather. */
  setStorm(town: Town, depth: number): void {
    if (!this.world) return;
    const shown = this.airOver(town);
    shown.veil = depth;
    const { front } = shown;
    // Under the body of a front, its dust lies above the town as that of a storm does.
    const whole = front ? Math.max(depth, frontDepthOver(front) * this.underFront) : depth;
    const wanted = this.storms.length > 0 ? whole : 0;
    if (Math.abs(shown.depth - wanted) < 0.004 && (wanted > 0 || shown.depth === 0)) return;
    const { look, air } = this.world;
    shown.depth = wanted;
    shown.tables = airIn(air, this.storms, wanted);
    shown.haze = hazeIn(look, wanted);
    shown.water?.setStorm(wanted);
    fillTables(shown.texture, shown.tables);
  }

  /** How a front of dust would be on this world, or null where there is none. */
  frontLaw(kind: DustKind): FrontLaw | null {
    const { world, facts } = this;
    return world && facts ? frontLawOf(world.look, facts, world.surface, kind) : null;
  }

  /** Lets the front of a storm of dust stand, come, or go. Without one, every picture is as before. */
  setDustFront(town: Town, front: FrontMoment | null): void {
    if (!this.world) return;
    const shown = this.airOver(town);
    shown.front = front;
    this.setStorm(town, shown.veil);
  }

  /** 1 for an eye below the crest of a front, and 0 far above it, where its dust is only a body below. */
  private underFront = 1;

  /** The same air is thick for whoever stands in the front, and clear for whoever looks at it from above. */
  private riseOverFront(towns: readonly Town[], { position }: EyePose): void {
    const front = towns.map((town) => this.airOver(town).front).find((one) => one);
    const high = front?.law.height ?? 0;
    const under = front ? 1 - smoothstep(0.7 * high, 2.5 * high, position.y) : 1;
    if (Math.abs(under - this.underFront) < 0.01) return;
    this.underFront = under;
    for (const town of towns) this.setStorm(town, this.airOver(town).veil);
  }

  /** Tells the shaders where the front over a town is. */
  private standFront({ front, texture }: ShownAir): void {
    const { shared } = this;
    const numbers = front && numbersOf(front);
    writeFront(texture, numbers);
    const place = shared.uFront!.value as Vector4;
    const spark = shared.uFrontSpark!.value as Vector4;
    spark.w = 0;
    if (!front || !numbers) {
      place.w = 0;
      return;
    }
    const { place: at, size, shape, tint } = numbers;
    place.set(...at);
    (shared.uFrontSize!.value as Vector4).set(...size);
    (shared.uFrontShape!.value as Vector4).set(...shape);
    // Above it nobody has its dust overhead, and the tables of the air say so.
    const buried = buriedUnder(front) * this.underFront;
    (shared.uFrontTint!.value as Vector4).set(...tint, Math.min(buried, 1));
    const lit = this.sparkIn(front, this.skySeconds);
    if (!lit) return;
    spark.set(lit.behind, lit.across, lit.up, lit.power * at[3]);
    const open = 1 / Math.max(this.exposureNow, 1e-9);
    (shared.uFrontSparkColor!.value as Vector3).copy(
      vector(front.law.sparks.color, FRONT_SPARK * open),
    );
  }

  private sparkIn(front: FrontMoment | null, seconds: number): ReturnType<typeof sparkOn> {
    if (!front || this.moment.runs === 'races') return null;
    return sparkOn(front, seconds, this.moment.seed, this.isStill);
  }

  /** Whether a storm here is made of clouds and drops, and something liquid can fall from them. */
  get mayRain(): boolean {
    return !!this.world && this.world.look.stormFog > 0 && !!this.world.surface.footing.liquid;
  }

  /** Millimeters of rain that fall on a town in an hour, now. */
  rainOver(town: Town): number {
    return this.rainfall.showerOver(town)?.rate ?? 0;
  }

  /** Lets it rain on a town, or shows what rain has left there. With null, the town is dry. */
  setRain(town: Town, shower: Shower | null): void {
    this.rainfall.setShower(town, shower);
  }

  /** Moves the sea to a moment, in seconds. */
  setSeaTime(seconds: number): void {
    if (seconds === this.seaSeconds) return;
    this.seaSeconds = seconds;
    for (const { water } of this.airs.values()) water?.setTime(seconds);
  }

  /** Whether there is water in the picture that moves. */
  get heaves(): boolean {
    return !!this.world?.sea && this.seaIce < 0.9;
  }

  /** The sea freezes and heaves as it does where the eye looks, and not as at the town. */
  private freezeSea({ hand }: EyePose): void {
    const { look, frame, sea } = this.world!;
    if (!sea) return;
    const { x, y, z } = hand?.up ?? new Vector3(0, 1, 0);
    const along = frame.east[1] * x + frame.up[1] * y + frame.south[1] * z;
    const ice = climateAt(look.climate.ice, along);
    // Whoever only looks around near the town changes nothing, and no wave has to be worked out.
    if (Math.abs(ice - this.seaIce) < (hand ? 0.02 : 1e-6)) return;
    this.seaIce = ice;
    for (const { water } of this.airs.values()) water?.freeze(ice);
  }

  /**
   * Height of the open water near the settlement right now, in the settlement's own frame, or null
   * where there is no sea. The water as it is drawn, with its long waves and the curve of the planet.
   */
  waterLevel(x: number, z: number, town: Town = this.town): number | null {
    const { world } = this;
    if (!world?.sea) return null;
    const still = Math.sqrt(world.seaRadius ** 2 - x * x - z * z) - world.frame.distance;
    return still + this.airOver(town).water!.ride(x, z).height;
  }

  /** How far the shade of single clouds gives way to that of all of them. See `flying-star.ts`. */
  setShadeBlurred(share: number): void {
    (this.shared.uShadeLeft!.value as Vector4).y = share;
  }

  /** Moves the haze and the clouds. */
  setDrift(meters: Vector3): void {
    (this.shared.uDrift!.value as Vector3).copy(meters);
  }

  resize(width: number, height: number, pixelRatio: number): void {
    const most = Math.sqrt((this.quality.megapixels * 1e6) / Math.max(1, width * height));
    const ratio = Math.min(pixelRatio, this.quality.pixelRatio, most);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    Object.assign(this.canvasSize, {
      width: Math.max(1, Math.floor(width * ratio)),
      height: Math.max(1, Math.floor(height * ratio)),
      ratio,
    });
    this.makeRoom();
  }

  /**
   * Draws pictures of this share of the canvas's width, and lets them add up to whole ones if it
   * `gathers`. Without that, and at 1, every picture is complete by itself, as tools need it.
   */
  setScale(scale: number, gathers: boolean): void {
    if (scale === this.scale && gathers === this.gathers) return;
    this.scale = scale;
    this.gathers = gathers;
    if (!gathers) this.gathering.dispose();
    this.makeRoom();
  }

  /** Says who walks outside, so that pictures that add up can follow them. */
  setPeople(people: readonly Passerby[]): void {
    this.gathering.people = people;
  }

  /** Whether more pictures of the same moment would still make it finer. See `render`. */
  get isUnfinished(): boolean {
    return this.waitsForPages || (this.gathers && this.gathering.isUnfinished);
  }

  /** Whether the eye was on its way in the last picture, so that a change of its size would show. */
  get eyeMoves(): boolean {
    return this.gathers && this.gathering.eyeMoves;
  }

  /** Pixels of a whole picture for one point of the page. */
  get sharpness(): number {
    return this.canvasSize.ratio;
  }

  /** Makes the images of all steps, as large as the pictures are now. */
  private makeRoom(): void {
    const { canvasSize, scale } = this;
    if (this.gathers) this.gathering.resize(canvasSize.width, canvasSize.height);
    const w = Math.max(1, Math.round(canvasSize.width * scale));
    const h = Math.max(1, Math.round(canvasSize.height * scale));
    if (this.sceneTarget?.width === w && this.sceneTarget.height === h) return;
    for (const target of [
      this.sceneTarget,
      this.airTarget,
      this.composed,
      this.lensed,
      this.developed,
      ...this.downs,
      ...this.ups,
    ])
      target?.dispose();
    const depthTexture = new DepthTexture(w, h, FloatType);
    this.sceneTarget = new WebGLRenderTarget(w, h, {
      type: HalfFloatType,
      samples: this.quality.samples,
      depthTexture,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
    });
    const aw = Math.max(1, Math.round(w * this.quality.airScale));
    const ah = Math.max(1, Math.round(h * this.quality.airScale));
    this.airTarget = new WebGLRenderTarget(aw, ah, {
      count: 2,
      type: HalfFloatType,
      depthBuffer: false,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
    });
    const plain = {
      type: HalfFloatType,
      depthBuffer: false,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
    } as const;
    this.composed = new WebGLRenderTarget(w, h, { ...plain, depthBuffer: true });
    this.lensed = new WebGLRenderTarget(w, h, { ...plain, depthBuffer: true });
    this.developed = new WebGLRenderTarget(w, h, plain);
    this.downs = [];
    this.ups = [];
    let dw = w;
    let dh = h;
    for (let i = 0; i < 7 && Math.min(dw, dh) > 8; i += 1) {
      dw = Math.max(1, Math.round(dw / 2));
      dh = Math.max(1, Math.round(dh / 2));
      this.downs.push(new WebGLRenderTarget(dw, dh, plain));
      this.ups.push(new WebGLRenderTarget(dw, dh, plain));
    }
    this.shared.uPixelRatio!.value = (canvasSize.ratio * w) / canvasSize.width;
    // `tools/cost.ts` and debuggers of graphics cards tell the passes apart by these names.
    for (const [name, targets] of Object.entries({
      scene: [this.sceneTarget],
      air: [this.airTarget],
      composed: [this.composed],
      lens: [this.lensed],
      glow: [...this.downs, ...this.ups],
      developed: [this.developed],
    }))
      for (const { texture } of targets) texture.name = name;
  }

  /**
   * Opens the lens as wide as the light asks for: wide by night, narrow by day. Near things need a
   * smaller opening, or too little of them would be sharp. Returns whether anything is blurred.
   */
  private focusLens(eye: EyePose, perRadian: number): boolean {
    const lens = this.shared.uLens!.value as Vector3;
    if (this.quality.name === 'low' || eye.clearance > 400) {
      lens.set(0, 0, 0);
      return false;
    }
    const near = 1 - smoothstep(4, 30, eye.focus);
    const stop = Math.max(2 * Math.pow(4, this.daylight), 4 * near);
    const perDiopter = (FOCAL_LENGTH / stop / 2) * perRadian;
    // Nothing in the picture is much nearer than this.
    const nearest = Math.max(1.2, eye.clearance * 0.4);
    const largest = perDiopter * Math.max(1 / nearest - 1 / eye.focus, 1 / eye.focus);
    lens.set(
      perDiopter,
      1 / eye.focus,
      Math.min(largest, 14 * (this.shared.uPixelRatio!.value as number)),
    );
    return lens.z > 0.7;
  }

  private draw(material: RawShaderMaterial, target: WebGLRenderTarget | null): void {
    this.screen.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.screenScene, this.screenCamera);
  }

  /**
   * Chooses how bright the picture is, as an eye would. It depends on the light
   * at the place that it looks at, on the height of the eye, and on how far it is turned toward
   * the star, never on the picture itself, so nothing can make it flicker.
   *
   * @param height 0 for an eye that stands on the ground, 1 for one in orbit.
   * @param toDay The same, but only as far as the eye has the day in sight from there.
   */
  private adapt(
    height: number,
    toDay: number,
    inView: Vector3,
    { up, altitude, toward, aboveClouds, shade, glare }: FreeAir,
    airs: readonly ShownAir[],
    facing: Vector,
  ): void {
    const { look } = this.world!;
    const { star } = look;
    const share = this.company?.starShare ?? 1;
    const sine = this.starDirection.dot(up);
    const town = this.closedSky(airs);
    const { lets: cloudLets, beneath } = town;
    // Whoever has risen above such a cloud sees it by the full light of the star.
    const closes = town.closes * (1 - aboveClouds);
    const stands = town.stands * (1 - aboveClouds) * shade;
    let arriving = 0;
    let calm = 0;
    if (star) {
      // Walls and slopes face a low star, so the eye never adapts to level ground alone.
      const steep = Math.max(sine, 0.14 * smoothstep(-0.03, 0.03, sine));
      // With two futures in one picture, the eye settles between their skies.
      const under = (air: AirTables, coverage: number): number => {
        const { direct, sky } = lightAtSite(look, air, look.floatHeight, sine);
        const facing = steep * (1 - coverage * 0.55 * shade);
        return (
          star.irradiance *
          share *
          luminance([
            (direct[0] * facing + sky[0]) * star.color[0],
            (direct[1] * facing + sky[1]) * star.color[1],
            (direct[2] * facing + sky[2]) * star.color[2],
          ])
        );
      };
      for (const { tables } of airs) arriving += under(tables, look.cloud.coverage) / airs.length;
      calm = under(this.world!.air, look.cloud.coverage);
      const open = arriving;
      if (stands > 0) {
        const below = airs.reduce((sum, air) => sum + this.lightUnderStorm(air, sine, beneath), 0);
        const closed = (star.irradiance * share * below) / airs.length;
        // Whoever looks at a low star through a gap has that gap for a lamp, and the eye closes for it.
        // Somebody before a house that hides the star is what one looks at there, and not the glow.
        const faces = smoothstep(0.85, 1, toward) * smoothstep(0.65, 0.35, sine);
        arriving = lerp(open, Math.max(closed, 0.85 * faces * open), stands);
      }
      if (closes > 0) {
        const [r, g, b] = this.lightOnGround();
        const below = luminance([
          r * cloudLets[0] * star.color[0],
          g * cloudLets[1] * star.color[1],
          b * cloudLets[2] * star.color[2],
        ]);
        // Rain between a high eye and the ground hides what that star reaches down there.
        const { w: extinction } = this.shared.uShowerSky!.value as Vector4;
        const clear = Math.exp(-2 * extinction * Math.max(altitude, 0));
        // An eye settles for the star itself, even if only half of it finds a gap. Whoever looks away from
        // it has the dark storm in view and only a few walls in the sun, so that eye opens wider.
        const away = lerp(0.74, 0.85, smoothstep(-0.2, 0.7, toward));
        const shines = away * Math.sqrt(beneath) * clear;
        const closed = lerp(star.irradiance * share * below, open, shines);
        arriving = lerp(arriving, closed, closes);
      }
    }
    // Under a far, faint star the eye settles for less, so a day there still looks like a day.
    // Under smog as on Titan, a sixth of that light is all that a day ever has.
    const smogLets = lerp(1, 0.16, look.smog);
    const faint = star ? Math.pow(clamp((star.irradiance * smogLets) / 0.2, 0.002, 1), 0.8) : 1;
    const dark = NIGHT_LIGHT * faint;
    const giant = this.company?.giant ?? null;
    const giantLight = giant
      ? giant.light * smogLets * smoothstep(-0.02, 0.15, giant.direction.dot(up))
      : 0;
    const night = dark + giantLight;
    const total = arriving + night;
    // Dark scenes stay darker than bright ones, though far less than they really are.
    this.daylight = clamp(Math.log10(total / night) / 2.4, 0, 1);
    const { hides, lamps } = this.lid;
    const shines = shineOf(this.lid) * (1 - aboveClouds);
    const deep = this.lid.deep * (1 - aboveClouds);
    // A low star makes the sky far brighter than the land, and an eye turned toward it closes.
    // Houses then stand dark in front of the glow, and their windows shine.
    // Behind a deck without a gap there is no glow.
    const glows = smoothstep(-0.4, 0.95, toward) * (1 - hides * (1 - aboveClouds));
    const dazzled = lerp(0.62, 0.15, glows);
    const high = smoothstep(0.05, 0.38, sine);
    const lowStar = lerp(dazzled, 1, high);
    // A day under smog stays heavy. The sky is the lamp there, so the eye closes until it has a color,
    // and the land lies dark below it.
    const wide = (0.27 + 0.03 * look.cloud.coverage) * lerp(1, 0.55, look.smog);
    const key = lerp(0.05, wide * lowStar * lerp(1, 0.6, look.smog), this.daylight);
    // Clouds should look white, so the eye does not adapt to them as it does to pale ground.
    const pale = look.cloudWorld ? 0.32 : 0.5;
    const ground = 0.16 + pale * luminance(look.ground.plain) + 0.1 * look.ground.frost;
    // Above a closed deck, the clouds are the ground: far brighter than the land under them.
    const deck = smoothstep(0.35, 0.8, look.cloud.coverage) * (look.cloudWorld ? 0 : 1);
    const above = Math.max(deck, town.closes, 0.5 * town.stands) * aboveClouds;
    const white = lerp(ground, 0.46, above) * lerp(1, 1 / (1 - look.cloud.coverage * 0.36), above);
    // In thick smog everything has nearly one tone, and an eye there learns to tell the rest apart.
    const thick = smoothstep(1, 4, look.haze.extinction[1] * look.haze.scaleHeight);
    const smog = Math.max(thick, 2.4 * look.smog);
    // A storm darkens the day, and the eye follows only part of the way.
    const follows = lerp(STORM_DIMMING, RAIN_DIMMING, closes);
    const dimmed = Math.pow(Math.min(1, total / (calm + night)), follows);
    // Under a deck people see less than on a bright day, and know it. A bright line along the horizon is the
    // brightest thing in view, so the eye closes for that, unless it has closed for a low star already.
    const ahead = deep > 0 ? lineAhead(this.skyRank(), look, facing, skylineOf(this.world!)) : 0;
    const guards = LID.eye.guards * smoothstep(0.1, 0.6, ahead) * (1 - glows * (1 - high));
    const gloomy = lerp(1, LID.eye.settles * (1 - guards), deep);
    // Smog is a lid as well, and one that never opens.
    const smoggy = lerp(1, LID.smog.settles, this.smogLid);
    const near = (key * dimmed * gloomy * smoggy * Math.PI) / (white * total);
    // From orbit the lit side is in view, so the eye settles for it. Above the night there is none,
    // and the eye stays as wide as it is on the ground there.
    const orbit = star
      ? this.world!.exposureInSpace * openedFor(this.starDirection.dot(inView))
      : near;
    // From above, a layer of lit haze lies over the land. The eye closes until it sees through, and
    // tells apart what little is left of light and shade. From orbit the layer is only a thin rim.
    const { haze } = look;
    const veil =
      this.daylight *
      Math.min(0.36, glare * -Math.expm1(-Math.max(altitude, 0) / haze.scaleHeight)) *
      (1 - smoothstep(0.55, 0.95, height));
    // Thick smog glows all night with what is left of a star far behind the edge of a small planet. Seen from
    // above, that is more light than the land has, and the eye closes for it. Else a night would be a dull day.
    const smogged =
      look.smog *
      (1 - this.daylight) *
      smoothstep(50, 450, altitude) *
      (1 - smoothstep(0.55, 0.95, height));
    const black = blackDay(this.way, this.bare * (1 - toDay), this.daylight);
    this.blackNow = black;
    const exposure =
      Math.exp(lerp(Math.log(near), Math.log(orbit), toDay)) *
      Math.exp(-2.6 * veil - 0.9 * smogged) *
      2 ** (this.stops + black.stops);
    this.exposureNow = exposure;
    const develop = this.developMaterial.uniforms;
    const dusk = 0.8 * (1 - lowStar) * this.daylight;
    const given = lerp(
      1.27 + 0.3 * smog + 0.16 * look.cloud.coverage * this.daylight,
      ORBIT_CONTRAST,
      toDay,
    );
    // Smog has lent its contrast already.
    const flat = closes * RAIN_CONTRAST * (1 - Math.min(1, smog));
    const contrast = given + 2.7 * veil + flat * (1 - height) + black.contrast;
    const lowers = dusk * (1 - toDay);
    (develop.uContrast!.value as Vector2).set(contrast, lowers);
    // Contrast draws color out as well, except where a low star or smog has already given it enough.
    develop.uColorfulness!.value =
      1 +
      (contrast + lowers - 1 - 2.4 * veil) * CONTRAST_COLORS -
      (dusk * 0.4 + 0.2 * look.smog) * (1 - toDay);
    // What the eye has adapted to stays; what is brighter or darker moves away from it. Before a low
    // star it closes further than it adapts, so that all of the land sinks below the lights in it.
    const adaptedTo = lerp(0.05, wide * lerp(1, lowStar, 0.4), this.daylight);
    develop.uPivot!.value = lerp(adaptedTo * 0.62, ORBIT_PIVOT, toDay) * (1 - 1.1 * veil);
    this.shared.uExposure!.value = exposure;
    this.sideTheSky(airs, sine, height, town);
    // Drops between a lamp and the eye turn a part of its light aside, by a little and often. The
    // thicker the air, the wider and the softer the light around everything bright.
    const hazy =
      airs.reduce((sum, { haze: { extinction } }) => sum + extinction[1], 0) / airs.length +
      0.3 * look.low.spray +
      this.mistBelow(deep) * (1 - height);
    const mist = hazy * Math.exp(-Math.max(altitude, 0) / haze.scaleHeight) * (1 - height);
    const thickness = airs.reduce((sum, one) => sum + one.haze.scaleHeight, 0) / airs.length;
    (this.composeMaterial.uniforms.uMist!.value as Vector2).set(mist, 1 / thickness);
    // By day fog is brighter than any lamp in it, and by night each lamp stands in a ball of light.
    const byDay = smoothstep(0, 0.6, this.daylight);
    // On a dark one it is not, and lamps burn at noon.
    (develop.uHalo!.value as Vector3).copy(
      vector(
        WARM.map((c, i) => lerp(c, star?.color[i] ?? c, byDay * (1 - shines))) as unknown as Rgb,
        lerp(60, lerp(3, LID.halo, shines), byDay),
      ),
    );
    this.glowSpread = lerp(0.74, 0.6, Math.exp(-900 * mist));
    (develop.uShade!.value as Vector3).copy(
      star ? vector(shadeBeside(star.color, this.daylight)) : new Vector3(1, 1, 1),
    );
    // Molten rock is about as bright as sunlit ground. At night it would blind, so it is held back.
    const ember = Math.min(0.05, this.moltenShows / exposure);
    this.shared.uEmber!.value = ember;
    (this.shared.uEmberPath!.value as Vector3).y = MOLTEN_ON_SEA * ember;
    (this.shared.uCraterLight!.value as Vector3).copy(vector(HOT_STEAM, ember));
    // Lamps and the night sky are drawn relative to the adapted eye.
    const open = 260 / exposure;
    // The light of the stars and of a giant has to come down through the same air as that of the day.
    const overhead = lightAtSite(look, this.world!.air, look.floatHeight, 0.6);
    // By day under smog, the light of the night sky would drown the orange.
    const nightShare = lerp(1, night / total, look.smog);
    const glow = nightShare * 0.00055 * Math.pow(open, 0.75) * lerp(1, 0.6, toDay);
    const nightly = NIGHT_BLUE.map(
      (blue, i) =>
        (blue + (GIANT_WHITE[i]! * giantLight) / dark) *
        Math.min(1, overhead.direct[i]! * 0.6 + overhead.sky[i]!) *
        (1 - 0.45 * look.cloud.coverage),
    ) as [number, number, number];
    const level = NIGHT_LEVEL * luminance(nightly) * glow;
    // Near the ground, the eye settles for the soil around the town. From above it sees both kinds.
    const second = lerp(this.world!.soil[0], 0.5, height);
    const land = landShare(look.ground, second) * level * exposure;
    // By day nothing of this counts, and at dusk only its share. Over a sea of clouds there is no land.
    const gain = look.cloudWorld
      ? 1
      : Math.pow(
          nightGain(land / nightShare, height - toDay, this.nightLamp?.real ?? 0),
          (1 - this.daylight) * (1 - this.dazzled),
        );
    (this.shared.uNight!.value as Vector3).copy(vector(nightly, glow * gain));
    this.shareNight(Math.PI * level * gain, height);
    const lampLight = 0.0073 * Math.pow(open, 0.9) * lerp(1, 1.5, height) * black.lamps;
    // The eye settles for walls and slopes as well. This is what level ground gets, as the picture draws it.
    const { sky } = lightAtSite(look, this.world!.air, look.floatHeight, sine);
    const lets = letsBy(this.lid.deep);
    const under = share * drawnUnder(look, sky, this.lightOnGround(), lets) + night;
    const day = lerp(total, under, this.lid.deep);
    this.brighter = lerp(
      1,
      brighterOn(this.lid, day, luminance(WARM) * lampLight),
      1 - aboveClouds,
    );
    (this.shared.uWindowLight!.value as Vector3).copy(
      vector(this.lampsSeen(), lampLight * this.brighter),
    );
    // Contrast beyond that of clear air is for the land. A lamp of this strength stays as it is.
    const lampShown = luminance(WARM) * 0.0073 * Math.pow(open, 0.9) * exposure;
    (this.shared.uLampSeen!.value as Vector3).set(
      (develop.uPivot!.value as number) / lampShown,
      Math.max(0, 1 - CLEAR_CONTRAST / contrast) * (1 - toDay) * (1 - height),
      paneOf(this.brighter),
    );
    this.shared.uGlowBoost!.value = lerp(1.5, 150, height);
    if (star) {
      // From orbit nobody lives under that air, and the eye knows the star's own light.
      const { adapted, adaptedInSpace } = this.world!;
      const seen = star.color.map(
        (c, i) => c * lerp(adapted[i]!, adaptedInSpace[i]!, height),
      ) as unknown as Rgb;
      // Below a closed cloud there is one light only, and an eye takes that for white, as a camera does.
      const gray = luminance(seen);
      // Under an open sky it follows the light of a low star. A storm has a color of its own to show.
      const opens = (1 - Math.max(closes, stands)) * (1 - height);
      const low = adaptedToLowStar(look, this.world!.air, sine);
      // Whoever sits among lamps at noon takes their light for a little whiter, and the day for bluer.
      const among = adaptedBy(WARM, LID.eye.lampsForgotten * deep * lamps);
      const tint = seen.map(
        (c, i) => lerp(c, gray, closes * CLOSED_WHITE) * lerp(1, low[i]!, opens) * among[i]!,
      ) as unknown as Rgb;
      (this.shared.uStarLight!.value as Vector3).copy(vector(tint, star.irradiance * share));
    } else (this.shared.uStarLight!.value as Vector3).set(0, 0, 0);
    // Stars are as bright by day as by night. Only the eye closes, so they sink below the light of the
    // sky at dawn, and by day none of them is left.
    (this.stars.material as RawShaderMaterial).uniforms.uStars!.value =
      (7 / exposure) * Math.min(1.15, (2 * dark) / total);
    this.blacken(exposure);
  }

  /** Tells the black sky how bright it is, and how much of its light lit ground sends on into the shade. */
  private blacken(exposure: number): void {
    const { shared, blackNow: black, blackDrawn } = this;
    const { look } = this.world!;
    const shows = blackDrawn !== null && (this.way !== null || this.nearNight);
    this.stars.visible = this.galaxy.visible = !shows;
    blackDrawn?.appear(shows);
    if (!shows) return;
    const night = shared.uNight!.value as Vector3;
    // Where no way rules, stars and band are as bright as those of today would be.
    const usual = 1 - black.rules;
    const band = (night.x + night.y + night.z) * 0.36 * usual + black.band / exposure;
    const stars = (this.stars.material as RawShaderMaterial).uniforms.uStars!;
    stars.value = FINER_STARS * (stars.value as number) * usual + black.stars / exposure;
    const light = shared.uStarLight!.value as Vector3;
    light.multiply(vector(adaptedBy(WARM, black.cools)));
    blackDrawn.show({
      band,
      star: look.star && {
        radius: Math.tan(look.star.angularRadius),
        light: light.toArray() as [number, number, number],
        crown: black.crown,
        pole: this.company?.plane ?? null,
      },
    });
    if (look.star) (shared.uNightFrom!.value as Vector4).x = black.thrown;
  }

  /** Shares out the light that level ground gets by night: to what throws shadows, and to all the sky. */
  private shareNight(level: number, height: number): void {
    const { shared, nightLamp: lamp } = this;
    (shared.uNightFrom!.value as Vector4).set(
      this.world!.look.star ? 0 : 2,
      lamp?.dome ?? 1,
      lamp?.isBand ? 1 : 0,
      SILVERED * (1 - this.dazzled),
    );
    if (!lamp) return;
    const beam = shared.uNightBeam!.value as Vector4;
    // Near the ground, what comes from one side tells its shape, and what comes from everywhere hides it.
    const near = sidedNight(lamp.dome, this.nearNight ? 1 - height : 0);
    (shared.uNightFrom!.value as Vector4).y *= near.dome;
    const [r, g, b] = lamp.tint.map((c) => c * lamp.beam * level * near.beam);
    beam.set(r!, g!, b!, Math.max(beam.w, this.town.shadesNight ? 1e-6 : 0));
    (shared.uNightSide!.value as Vector3).copy(lamp.side);
  }

  /** Tells the shaders where in the air a free eye looks, and what it looks past. */
  private airOf(eye: EyePose): FreeAir {
    const { shared, starDirection, camera } = this;
    const { look, frame } = this.world!;
    const media = [look.gas, this.airOver(this.town).haze];
    const usual = fieldOfViewFor(camera.aspect);
    const air = freeAir(eye, starDirection, look, media, frame.distance, usual);
    (shared.uFree!.value as Vector4).set(air.closer, air.skipped, air.ground, air.steep);
    (shared.uFreeUp!.value as Vector3).copy(air.up);
    const altitude = altitudeOf(eye, air.skipped, look, shared.uCenter!.value as Vector3);
    shared.uFar!.value = farShare(altitude, look);
    shared.uCloudBodies!.value = this.hasCloudBodies ? 1 : 0;
    shared.uAfar!.value = afarShare(altitude);
    this.sinkAir(altitude);
    (shared.uShadeLeft!.value as Vector4).x = air.shade;
    (shared.uFair!.value as Vector4).y =
      1 - smoothstep(FAIR_ENDS[0], FAIR_ENDS[1], air.altitude + frame.distance - look.radius);
    const opening = shared.uOpening!.value as Vector4;
    if (eye.hand) opening.set(...eye.hand.focus.toArray(), air.opening);
    else opening.w = 0;
    return air;
  }

  /** For an eye outside of it, the air is thinner, and all that hangs in it comes down. See `rim.ts`. */
  private sinkAir(altitude: number): void {
    const { shared } = this;
    const { look, heights } = this.world!;
    const { gas, shells, veil } = look;
    const thinning = thinningAt(altitude, look, heights);
    this.thinning = thinning;
    (shared.uThin!.value as Vector4).set(...thinning, heights.mean);
    const sheet = 1.5 * gas.scaleHeight;
    const clouds = sunkClouds(look.cloud, thinning, heights);
    // The sheet of ice keeps its distance to the clouds that it has come from.
    const ice = shared.uVeil!.value as Vector4;
    ice.x = veil;
    ice.y = Math.max(
      sunk(look.cloud.top + sheet, thinning),
      clouds.top + (0.6 * sheet) / thinning[0],
    );
    shells.forEach(({ height, thickness, depth }, i) =>
      (shared.uShells!.value as Vector3[])[i]!.set(
        sunk(height, thinning),
        thickness / thinning[0],
        depth,
      ),
    );
  }

  /**
   * How far showers have closed the sky over the towns in the picture, what such a cloud lets through,
   * how much of the cloud of the weather stands there, and the share of the star's light that comes in
   * beneath the edge of both.
   */
  private closedSky(airs: readonly ShownAir[]): {
    closes: number;
    lets: Rgb;
    stands: number;
    beneath: number;
  } {
    let lets: Rgb = [1, 1, 1];
    let [closes, stands, beneath] = [0, 0, 0];
    const covered = this.coveredAbove();
    for (const [town, air] of this.airs) {
      if (!airs.includes(air)) continue;
      const shower = this.rainfall.showerOver(town);
      const isClosed = shower !== null && shower.closes > 0;
      if (isClosed) {
        closes += shower.closes / airs.length;
        lets = this.letBy(shower);
      }
      stands += covered / airs.length;
      if (isClosed || covered > 0)
        beneath += this.lightBeneath(town, isClosed ? shower.part : null) / airs.length;
    }
    return { closes, lets, stands, beneath };
  }

  /**
   * Brightness of level ground below the standing cloud of a storm, for a star of strength 1. The
   * shaders work it out for each place, see `weatherAt`, and the eye only has to know about how much.
   */
  private lightUnderStorm(
    { tables, depth: storm }: ShownAir,
    sine: number,
    beneath: number,
  ): number {
    const { look } = this.world!;
    const { direct, sky } = lightAtSite(look, tables, look.floatHeight, sine);
    const color = look.star!.color;
    const [ray, dome] = [direct, sky].map(([r, g, b]) =>
      luminance([r * color[0], g * color[1], b * color[2]]),
    ) as [number, number];
    const depth = look.cloud.opticalDepth / 0.62;
    const overcast = look.cloud.coverage * (1 - Math.exp(-0.35 * depth));
    const falls = ray * Math.max(sine, 0);
    const straight = ray * Math.max(sine, 0.14 * smoothstep(-0.03, 0.03, sine));
    return (
      dome * (1 - overcast) +
      (falls + dome) *
        0.28 *
        overcast *
        Math.min(lerp(1, STORM_LETS, stormCover(look, storm)), letsBy(this.lid.deep)) +
      // An eye settles for the star itself, even if only half of it finds a gap.
      straight * Math.max(Math.exp(-0.55 * depth), 0.8 * Math.sqrt(beneath))
    );
  }

  /**
   * Light that went astray in the air still remembers its star. Toward a low one the sky glows in the
   * color that the long way has left, and away from it lies the color that got lost on that way.
   */
  private sideTheSky(
    airs: readonly ShownAir[],
    sine: number,
    height: number,
    { closes, stands, beneath }: ReturnType<Stage['closedSky']>,
  ): void {
    const { look } = this.world!;
    // Nobody can tell where the star stands behind the cloud of a shower, unless it shines in beneath it.
    const low =
      (1 - Math.max(closes, 0.8 * stands) * (1 - beneath)) *
      smoothstep(0.5, 0.05, sine) *
      smoothstep(-0.32, -0.04, sine);
    const share = low * (1 - look.smog) * (1 - smoothstep(0, 0.5, height));
    const tone = [0, 1, 2].map((c) => {
      let sum = 0;
      for (const { tables } of airs)
        sum += lightAtSite(look, tables, look.floatHeight, Math.max(sine, 0.06)).direct[c]!;
      return sum / airs.length;
    }) as [number, number, number];
    const whole = Math.max(luminance(tone), 1e-6);
    const side = tone.map((value) => Math.pow(clamp(value / whole, 0.2, 3), 0.55 * share));
    (this.shared.uSkySide!.value as Vector4).set(side[0]!, side[1]!, side[2]!, 0.5 * share);
    // The deeper the star has sunk, the more of what is left comes from its side, until night falls.
    const band = tone.map((value, i) =>
      clamp(Math.pow(value / whole, 0.4) * DUSK_WARMTH[i]!, 0.6, 1.25),
    );
    const last = smoothstep(0.12, -0.04, sine) * smoothstep(-0.5, -0.3, sine);
    const near = 1 - smoothstep(0, 0.5, height);
    const clear = (1 - look.smog) * near;
    // After that the band says it all. From high above, one sees places with all heights of the star.
    this.shareTheSky(airs, sine, near * smoothstep(-0.04, 0.1, sine));
    (this.shared.uDusk!.value as Vector4).set(band[0]!, band[1]!, band[2]!, 0.75 * last * clear);
  }

  /** Says how the light of the sky by day differs between faces, or half of it for every wall where `share` is 0. */
  private shareTheSky(airs: readonly ShownAir[], sine: number, share: number): void {
    const sides = airs.map(({ tables }) => sidesOf(tables, sine));
    const mean = (of: 'halo' | 'toward' | 'away' | 'beside', even: number): Rgb =>
      [0, 1, 2].map((c) =>
        lerp(even, sides.reduce((sum, one) => sum + one[of][c]!, 0) / sides.length, share),
      ) as unknown as Rgb;
    const { coat } = this.world!.look.ground;
    const film = GLOW_ON_FILM * smoothstep(0, 0.5, coat) * (1 - smoothstep(0.1, 0.32, sine));
    (this.shared.uSkyHalo!.value as Vector4).set(...mean('halo', 0), film);
    const [toward, away, beside] = (['toward', 'away', 'beside'] as const).map((of) =>
      luminance(mean(of, 0.5)),
    );
    (this.shared.uSkyFaces!.value as Vector4).set(toward!, away!, beside!, coat);
  }

  /** Lets a town at sea ride on the waves of the moment, or stand still if it has none. */
  private float(town: Town): void {
    const { shared } = this;
    const { flotilla } = town;
    shared.uAfloat!.value = flotilla?.turn ?? ASHORE;
    shared.uDecks!.value = flotilla?.decks ?? NO_DECKS;
    shared.uLay!.value = flotilla?.shelter.texture ?? this.layTexture;
    this.rimSpray.visible = flotilla !== null;
    if (!flotilla) return;
    this.rimSpray.geometry = flotilla.spray.geometry;
    flotilla.ride(this.airOver(town).water?.moment ?? null);
    shared.uRide!.value = flotilla.planes;
    shared.uRafts!.value = flotilla.cells;
    shared.uSinking!.value = flotilla.sinking;
    this.renderer.initTexture(flotilla.shelter.texture);
  }

  /** An eye on a raft rises and falls with it. It never leans, because nobody likes that for long. */
  private aboard(eye: EyePose): EyePose {
    const { flotilla } = this.town;
    if (!flotilla || !this.world) return eye;
    flotilla.ride(this.airOver(this.town).water?.moment ?? null);
    const position = flotilla.aboard(eye);
    return { ...eye, position, target: eye.target.clone().add(position).sub(eye.position) };
  }

  /** Puts the air over a town into the shaders. */
  private breathe(town: Town): void {
    const { texture, haze, water, depth } = this.airOver(town);
    this.standFront(this.airOver(town));
    const { cloud, low } = this.world!.look;
    const wet = wetStorm(this.world!.look, depth);
    // Heights count from the mean ground. Above a deep sea that covers it, clouds would hang so low
    // that they look like boards, so they rise with the place where the town stands.
    const ground =
      this.world!.look.floatHeight > 0
        ? 0
        : -this.shared.uCenter!.value.y - this.shared.uRadius!.value;
    const lift = Math.max(0, ground - 0.25 * cloud.base);
    const layer = { base: cloud.base + lift, top: cloud.top + lift };
    const spread = (to: IUniform, { base, top }: typeof layer): void => {
      const { coverage, opticalDepth } = cloud;
      (to.value as Vector4).set(
        coverage,
        opticalDepth / Math.max((top - base) * 0.62, 1),
        base,
        top,
      );
    };
    spread(this.shared.uCloud!, sunkClouds(layer, this.thinning, this.world!.heights));
    spread(this.cloudsFromGround, layer);
    (this.shared.uCloudColor!.value as Vector4).w = cloudGrowth(cloud);
    (this.shared.uFair!.value as Vector4).x = cloud.fair;
    (this.shared.uLow!.value as Vector4).set(
      low.extinction * (1 + 0.8 * wet),
      low.scaleHeight,
      low.forward,
      low.spray * (1 + 1.6 * wet),
    );
    // Where rain falls, it hides the land by itself. Snow that the wind lifts hangs there as a fog.
    this.shared.uFogBanks!.value = this.mayRain ? 0 : wet;
    this.shared.uWellMixed!.value = smoothstep(0, 0.5, this.world!.look.ground.coat);
    // Wind of ordinary strength stirs about half of what it could.
    const stirred = clamp(8 * Math.sqrt(water?.uniforms.uRipple[0] ?? 0.004), 0.25, 1);
    this.rainfall.hold(town, this.seaSeconds, stirred);
    this.showFront(town);
    this.veilByRain(town);
    if (water) {
      for (const [name, value] of Object.entries(water.uniforms)) this.shared[name]!.value = value;
      this.surfStep.set(water.uniforms.uSurfStep.map((step) => step * this.widening));
      this.shared.uSurfStep!.value = this.surfStep;
    }
    // Things stand in the same light everywhere, and only this tells them that nothing wets their feet.
    else this.shared.uSpray!.value = NO_SEA;
    this.shared.uAirTables!.value = texture;
    // The rim that one sees from space is thin, so dust comes down with it on the way out.
    const { hazeInSpace } = this.world!.look;
    const seen = pressed(haze, lerp(1, hazeInSpace, this.shared.uFar!.value as number));
    (this.shared.uAirShape!.value as Vector4).z = seen.scaleHeight;
    (this.shared.uHaze!.value as Vector3).copy(vector(seen.extinction));
    const calm = this.world!.look.haze.extinction[1];
    this.shared.uClearShare!.value = clearShare(haze.extinction[1] / Math.max(calm, 1e-12));
    (this.shared.uHazeAlbedo!.value as Vector3).copy(vector(haze.albedo));
    (this.shared.uHazeForward!.value as Vector3).copy(vector(haze.forward));
  }

  /**
   * What level ground below a closed cloud would get if the cloud took nothing, for a star of strength
   * 1. The ground works out its own light with the same numbers, see `weatherAt` and `domeOver`. If the
   * sky of a shower were darker than that, wet sand would outshine the water beside it.
   */
  private lightOnGround(): Rgb {
    const { look, air } = this.world!;
    const { y } = this.starDirection;
    const light = lightOnClouds(look, air, y);
    const toward = 0.5 + (0.5 * (0.55 + y)) / Math.sqrt(1.3025 + 1.1 * y);
    const dome = lerp(1, 1.25 * toward * toward, 0.75 * smoothstep(-0.05, 0.1, y));
    return light.map((c) => c * dome) as unknown as Rgb;
  }

  /** What the sky sends from each side, as brightness, below a cloud that has closed so far. */
  private skyNow(closes: number, lets: Rgb): Vector3 {
    const { look, air } = this.world!;
    const open = lightAtSite(look, air, look.floatHeight, this.starDirection.y).sky;
    const below = this.lightOnGround();
    const [r, g, b] = open.map((c, i) => lerp(c, below[i]! * lets[i]!, closes)) as unknown as Rgb;
    return new Vector3(r, g, b)
      .multiply(this.shared.uStarLight!.value as Vector3)
      .divideScalar(Math.PI)
      .addScaledVector(this.shared.uNight!.value as Vector3, lerp(1, Math.max(...lets), closes));
  }

  /**
   * Light that comes out of a drop toward the eye. It bends what stands behind it into one small
   * picture, about 165 degrees wide: half of it is sky, and half of it wet ground. 6 percent are lost.
   */
  private lightInDrops(town: Town): Vector3 {
    const { plain } = this.world!.look.ground;
    const [r, g, b] = plain.map((c) => 0.94 * (0.5 + 0.5 * 0.5 * c)) as unknown as Rgb;
    const shower = this.rainfall.showerOver(town);
    return this.skyNow(shower?.closes ?? 0, this.letBy(shower)).multiply(new Vector3(r, g, b));
  }

  /** Share of the light, for each color, that the cloud of a shower lets through where it is deepest. */
  private coreLets(shower: Shower | null): Rgb {
    const { liquid } = this.world!.surface.footing;
    if (!shower || !liquid) return [1, 1, 1];
    return throughWater(liquid, shower.peak).map((c) => c * shower.cloudLets) as unknown as Rgb;
  }

  /** The same over the town now. */
  private letBy(shower: Shower | null): Rgb {
    const core = this.coreLets(shower);
    if (!shower) return core;
    const thins = thinsAt(Math.max(...core), shower.part);
    return throughPart(core, deepAt(shower.part)).map((c) => c * thins) as unknown as Rgb;
  }

  /** What the cloud of a shower leaves of the light, and where its rain has a bow. */
  private colorStorm(shower: Shower | null): void {
    const bow = this.shared.uBow!.value as Vector4;
    const second = this.shared.uSecondBow!.value as Vector4;
    const { look, surface } = this.world!;
    const { liquid } = surface.footing;
    (this.shared.uThrough!.value as Vector4).set(...this.coreLets(shower), shower?.tears ?? 0);
    bow.w = 0;
    if (!shower || !liquid || !look.star) return;
    const inDegrees = 180 / Math.PI;
    bow.set(...bowAngles(liquid, 1), 0).multiplyScalar(inDegrees).w = 1;
    const blur = bowBlur(look.star.angularRadius, shower.meanDiameter);
    second.set(...bowAngles(liquid, 2), blur).multiplyScalar(inDegrees);
  }

  /** Where the cloud of a shower is, how light it is below it, and what its rain takes from the hills. */
  private veilByRain(town: Town): void {
    const shower = this.rainfall.showerOver(town);
    const { closes = 0 } = shower ?? {};
    this.colorStorm(shower);
    // Its band gathers and dissolves far from the town. It passes in an hour or two, while all other
    // weather needs days, so for an eye in space it would only flash over the land. That eye sees the
    // cloud of the storm that the shower comes from.
    const shown = shower
      ? shower.shown * bandAt(shower.part) * (1 - (this.shared.uFar!.value as number))
      : 0;
    this.shared.uCloses!.value = closes;
    // Only water on the ground asks for this light, and water that the sea leaves on beaches and decks.
    const isWet =
      this.world!.bed || this.world!.surface.footing.wet > 0 || (WATER_ANSWERS && this.world!.sea);
    (this.shared.uRainVeil!.value as Vector3).copy(
      shower || isWet ? this.skyNow(closes, this.letBy(shower)) : new Vector3(),
    );
    const cloud = this.shared.uShower!.value as Vector4;
    const { deep, tint } = this.lid;
    const stormy = Math.min(lerp(1, STORM_LETS, this.stormOver(town)), letsBy(deep));
    this.drawLid();
    // The ground below is lit by all of the deck, and only its deepest places have all of its color.
    const [red, green] = tint.map((c) => (c / tint[2]) ** (0.8 * deep));
    const fair = this.shared.uFair!.value as Vector4;
    fair.z = red!;
    fair.w = green!;
    if (!shower || shown <= 0) {
      cloud.set(0, 0, 0, stormy);
      return;
    }
    cloud.set(turnedBy(shower.part), cloud.y, shown, stormy);
    // The shaders add its color, which differs from place to place.
    const lets = Math.max(...this.coreLets(shower));
    const below = this.skyNow(1, [lets, lets, lets]);
    (this.shared.uShowerSky!.value as Vector4).set(below.x, below.y, below.z, shower.extinction);
  }

  /** Extinction of the damp air on the ground below a deck, per meter. Dry air comes in where the deck ends. */
  private mistBelow(deep: number): number {
    return LID.mist.extinction * deep * this.lid.damp;
  }

  /** What the picture needs to draw the deck of a gray day and the air below it. */
  private drawLid(): void {
    const { shared, lid } = this;
    const { base } = this.world!.look.cloud;
    const rolls = Math.max(LID.rolls * base, 150);
    (shared.uLid!.value as Vector3).set(lid.deep, LID.lets, rolls);
    if (lid.deep <= 0) return;
    (shared.uLidSky!.value as Vector3).copy(this.skyNow(1, [1, 1, 1]));
    (shared.uLidTint!.value as Vector3).set(...lid.tint);
    (shared.uLidMist!.value as Vector3).set(
      this.mistBelow(1),
      LID.mist.lies,
      mistGlow(this.world!.look.ground),
    );
  }

  /** Tells the shaders around which stones the surf foams. */
  private findShoreStones(town: Town, { position, hand }: EyePose): void {
    const { lay, sea } = this.world!;
    const { uStone, uStones } = this.shared;
    // From farther away, that foam is narrower than a pixel.
    const near =
      sea && lay && (hand ? hand.size / this.sceneTarget!.height < 0.55 : position.length() < 1500);
    // A free eye stands far beside the stones that it looks at.
    const from = hand ? { x: hand.focus.x, y: hand.size / 2, z: hand.focus.z } : position;
    uStones!.value = near
      ? pickStones(town.shoreStones(lay), from, uStone!.value as Float32Array)
      : 0;
  }

  /** Gives the sea the map of whatever stands in it. */
  private findStanding(town: Town): void {
    const map = (this.world?.sea ? town.standing(this.world) : null) ?? this.emptyWater;
    this.shared.uStanding!.value = map;
    this.renderer.initTexture(map);
  }

  /** Height of the ground below a place near the settlement, or of its middle farther out. */
  private heightBelow({ x, z }: Vector3): number {
    const { lay } = this.world!;
    if (!lay || Math.max(Math.abs(x), Math.abs(z)) >= lay.half) return 0;
    const on = (value: number): number =>
      Math.min(Math.floor((value / lay.half) * 0.5 * lay.size + 0.5 * lay.size), lay.size - 1);
    return lay.values[(on(z) * lay.size + on(x)) * 4]!;
  }

  /** Lays the finer mesh around the eye, or takes it away where nobody would see it. */
  private layNearGround(
    { x, z, half, relief }: NearPatch,
    isNear: boolean,
    isPaged: boolean,
  ): void {
    const { nearGround, materials } = this;
    const { sea } = this.world!;
    const area = this.shared.uNearGround!.value as Vector4;
    const wide = half * NEAR_MESH;
    const { nearLand, nearDryLand, nearTerrain, nearShore, nearMildShore, nearSea } = materials;
    const { shoreIce } = this;
    const freezes =
      shoreIce === 'all' ||
      (shoreIce === 'some' && this.canFreezeAround(this.world!, x, z, wide * Math.SQRT2));
    const coast = freezes ? nearShore : nearMildShore;
    const coasts = [coast, this.icyOnes.get(coast) ?? []].flat();
    // Asking also orders a program, so nobody asks where it will not be drawn.
    const isDrawable = (): boolean =>
      [
        [isPaged ? nearLand : sea ? nearDryLand : nearTerrain],
        ...(sea ? [[...coasts, this.afar.get(coasts.at(-1)!)!.some], [nearSea]] : []),
      ].every((any) => any.some((one) => this.canTake(one)));
    if (
      !isNear ||
      relief <= 0 ||
      this.world!.look.cloudWorld ||
      !nearGround.reaches(x, z, wide) ||
      !isDrawable()
    ) {
      nearGround.hide();
      area.w = 0;
      return;
    }
    const laid = nearGround.show(x, z, wide, !this.foresees);
    // The last patch stays where it is until the next one is whole.
    if (laid) area.set(...laid, (laid[2] / (NEAR_HALF * NEAR_MESH)) * this.quality.nearStep);
    else area.w = 0;
    if (nearGround.isLaying) this.onChange();
    this.shared.uNearRelief!.value = relief;
    const fits = `${x} ${z} ${wide}`;
    if (this.nearFits === fits) return;
    this.nearFits = fits;
    if (sea) this.nearMaterial = [nearDryLand, coast, nearSea];
    else
      this.nearMaterial = this.isCratered(x, z, wide * Math.SQRT2)
        ? nearTerrain
        : materials.nearSmooth;
  }

  /** By day, the shade on the clouds shows from orbit where a floating settlement is. */
  private shadeDeck({ reach }: Town, eye: EyePose): void {
    const { shared } = this;
    const { look } = this.world!;
    const sine = this.starDirection.y;
    const shade = shared.uDeckShade!.value as Vector4;
    if (!look.cloudWorld || !look.star || reach <= 0 || sine <= 0.05) {
      shade.w = 0;
      return;
    }
    const fall = look.floatHeight / Math.max(sine, 0.2);
    const foot = eye.position.length() / (shared.uPixelsPerRadian!.value as number);
    const radius = Math.max(reach * 0.9, foot * 3.2 * (shared.uPixelRatio!.value as number));
    shade.set(
      this.starDirection.x * -fall,
      this.starDirection.y * -fall,
      this.starDirection.z * -fall,
      radius * smoothstep(0.05, 0.2, sine),
    );
  }

  /** Finds out where the clouds over a town shade the ground. Things below them read it. */
  private shadeUnder(town: Town): void {
    let shade = this.shades.get(town);
    if (!shade) this.shades.set(town, (shade = new CloudShade()));
    this.shared.uCloudShade!.value = shade.target.texture;
    shade.update(this.shared, (target) => this.draw(this.shadeMaterial, target));
  }

  /** Finds out which of the worn land the star does not reach, if it has moved on. */
  private shadeFar({ position }: EyePose): void {
    const { shared, renderer } = this;
    const height = position.distanceTo(shared.uCenter!.value as Vector3) - this.world!.look.radius;
    this.worn.update(shared, height, (target, layer) => {
      this.screen.material = this.wornMaterial;
      renderer.setRenderTarget(target, layer);
      renderer.render(this.screenScene, this.screenCamera);
    });
  }

  /**
   * Draws a frame. With a split, the settlement stands on the left of the border and the other
   * one on the right, on the same ground and under the same sky. `rests` says that nothing at all
   * has changed since the last picture, so that this one only adds to it.
   */
  render(pose: EyePose, split: Split | null = null, rests = false): void {
    if (!this.world || !this.sceneTarget) return;
    // Until the first picture can be drawn, the last one stays.
    if (!this.firstPrograms(this.world).every((one) => this.canDraw(one))) return;
    const { weatherMap } = this;
    const strips = weatherMap.isDrawn ? weatherMap.stripsNow : WEATHER_STRIPS;
    if (weatherMap.isDrawing) this.drawWeather(this.foresees ? strips : undefined);
    // Whoever draws only on demand has to come back for the rest.
    if (this.foresees && weatherMap.isChanging) this.onChange();
    // The last picture stays until the first one can be drawn.
    if (!weatherMap.isDrawn) return;
    this.shared.uCloudMap!.value = weatherMap.texture;
    const clouds = this.shared.uShadeLeft!.value as Vector4;
    clouds.z = weatherMap.turn;
    clouds.w = weatherMap.share + 2 * weatherMap.apart;
    const eye = this.aboard(pose);
    const { renderer, camera, shared } = this;
    const { look, frame } = this.world;
    const outside = eye.outside ?? 0;
    const { width, height } = this.sceneTarget;
    const perRadian = height / 2 / Math.tan((eye.fieldOfView * Math.PI) / 360);
    const pixelRatio = shared.uPixelRatio!.value as number;
    const center = new Vector3(0, -frame.distance, 0);
    const away = eye.position.distanceTo(center);
    /** Radius of the settled world, in pixels of the page. */
    const size = ((look.radius / away) * perRadian) / pixelRatio;
    const near = size > POINT.to;
    renderer.info.reset();
    this.isMissing = false;
    const parts = split
      ? [
          { town: this.town, from: 0, to: split.at },
          { town: split.other, from: split.at, to: 1 },
        ].filter(({ from, to }) => to > from)
      : [{ town: this.town, from: 0, to: 1 }];
    this.riseOverFront(
      parts.map(({ town }) => town),
      eye,
    );
    this.measureLid();
    MOTIONS.upload(renderer);
    const outlook = {
      position: eye.position.clone().sub(center),
      toward: eye.target.clone().sub(eye.position).normalize(),
      up: eye.up,
      half: { wide: width / 2 / perRadian, high: height / 2 / perRadian },
    };
    const day = dayInSight(outlook, look.star && this.starDirection, look.radius);
    this.lightNight(outlook, eye.hand);
    const ground = this.heightBelow(eye.position);
    const { pageMap } = this.world;
    // A tablet may not have the room for them.
    if (this.pages && near && pageMap && !this.pages.setUp()) this.keepLand(false);
    // Two towns on one ground would need two sets of pages.
    const isPaged =
      this.pages !== null &&
      near &&
      parts.length === 1 &&
      pageMap !== null &&
      // No page knows what a shower has brought, and it dries by itself.
      !(this.rainfall.showerOver(this.town) && this.canGetWet(this.world)) &&
      [this.pages.materialFor(pageMap), ...this.town.floor.programs].every((one) =>
        this.canTake(one),
      );
    const { floorSize, soilSize } = this.quality;
    const usual = isPaged && !this.isOnShore ? soilSize : floorSize;
    const mapSize = !isPaged || this.readsFloor(eye.position, ground) ? usual : 0;
    for (const { town } of parts) {
      town.hold();
      this.float(town);
      town.recede(this.world, eye.position, perRadian / pixelRatio);
      if (near) town.prepare(this.world, eye, ground, !this.foresees, mapSize);
      // Whoever draws only on demand has to come back for the rest.
      if (near && town.isBehind) this.onChange();
      if (near)
        this.rainfall.look(
          renderer,
          town,
          {
            eye: eye.position,
            target: eye.target,
            seconds: this.seaSeconds,
            wind: shared.uWind!.value as Vector2,
          },
          (material, into) => this.draw(material, into),
        );
    }
    this.layNearGround(nearPatch(eye, ground), near, isPaged);
    this.freezeSea(eye);
    const free = this.airOf(eye);
    const facing = eye.target.clone().sub(eye.position).normalize();
    this.adapt(
      eye.height,
      eye.height * day,
      upInView(eye, this.shared.uCenter!.value as Vector3, look.radius),
      free,
      parts.map(({ town }) => this.airOver(town)),
      [facing.x, facing.y, facing.z],
    );

    this.lightUp(eye);
    camera.position.copy(eye.position);
    camera.up.copy(eye.up);
    camera.lookAt(eye.target);
    camera.fov = eye.fieldOfView;
    // From far outside, the nearest thing is the world itself, and depth has to tell its hills apart.
    // A free eye stands farther away from the same things, so it needs more of that depth.
    camera.near = Math.max(
      clamp(eye.clearance * (eye.hand ? 0.25 : 0.06), 0.06, 4000),
      (away - 1.6 * look.radius) * 0.5,
    );
    camera.far = eye.position.length() + look.radius * 4;
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[8]! += eye.shift[0] * 2;
    camera.projectionMatrix.elements[9]! += eye.shift[1] * 2;
    camera.updateMatrixWorld();
    // The pages read it, so it comes before them.
    this.shadeFar(eye);
    this.waitsForPages = isPaged && !this.pages!.prepare(camera, perRadian / this.scale, this.town);
    this.readPages(isPaged);
    this.fitSurf(perRadian);
    const { gathering, gathers } = this;
    const sight = {
      toClip: new Matrix4()
        .extractRotation(camera.matrixWorld)
        .invert()
        .premultiply(camera.projectionMatrix),
      // On a raft, what is near rises and falls with the eye.
      eye: (this.town.flotilla ? pose : eye).position,
    };
    if (gathers) {
      const { x, y } = gathering.shift(this.scale, rests && !this.waitsForPages, sight);
      camera.projectionMatrix.elements[8]! -= (2 * x) / width;
      camera.projectionMatrix.elements[9]! -= (2 * y) / height;
    }
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

    (shared.uEye!.value as Vector3).copy(camera.position);
    const rotation = new Matrix4().extractRotation(camera.matrixWorld);
    (shared.uRay!.value as Matrix4).copy(rotation).multiply(camera.projectionMatrixInverse);
    (shared.uToClip!.value as Matrix4).copy(rotation).invert().premultiply(camera.projectionMatrix);
    (shared.uClip!.value as Vector2).set(camera.near, camera.far);
    camera.getWorldDirection(shared.uForward!.value as Vector3);
    shared.uPixelsPerRadian!.value = perRadian;
    // By day, no eye would find these paths.
    const dark = this.world.look.star ? 1 - smoothstep(-0.06, 0.14, this.starDirection.y) : 1;
    shared.uSeaLampGain!.value = NIGHT_LAMP_GAIN * dark;
    // At dusk, lamps still glow from afar. They fade once the star has risen by a hand's breadth.
    shared.uDarkness!.value = this.world.look.star
      ? 1 - smoothstep(0.04, 0.15, this.starDirection.y)
      : 1;
    if (this.world.sea && near)
      for (const { town } of parts)
        town.mirrorLamps(dark > 0, camera.position, perRadian, pixelRatio);
    const sky = new Matrix4().copy(camera.projectionMatrix).multiply(rotation.invert());
    const stars = (this.stars.material as RawShaderMaterial).uniforms;
    stars.uStars!.value = lerp(stars.uStars!.value as number, 4.5 / this.exposureNow, outside);
    (stars.uRotation!.value as Matrix4).copy(sky);
    const turnStars = (): void =>
      this.blackDrawn?.turn(stars.uRotation!.value as Matrix4, stars.uStars!.value as number);
    const { company } = this;
    (shared.uSkyTurn!.value as Matrix4).identity();
    if (company) {
      (shared.uSkyTurn!.value as Matrix4).copy(company.turn);
      (stars.uRotation!.value as Matrix4).multiply(company.turn);
      const sight: BodySight = {
        eye: eye.position.clone().sub(center),
        perRadian,
        pixelRatio,
        exposure: this.exposureNow,
        stars: stars.uStars!.value as number,
        outside,
        rotation: sky,
        star: company.star,
      };
      this.bodies.show(company.bodies, sight);
      this.point.show([company.own], sight, 1 - smoothstep(POINT.to, POINT.from, size));
    }
    turnStars();
    this.causes.show(company?.causes ?? null, center, look.radius, 0.62 / this.exposureNow);
    this.point.mesh.visible = company !== null && size < POINT.from;
    this.terrain.visible = near;
    // From far away, spray is part of the white line along the shore.
    this.spray.visible =
      this.spray.geometry.instanceCount > 0 &&
      this.spray.geometry.instanceCount < Infinity &&
      (eye.hand ? eye.hand.size / height < 1 : camera.position.length() < 2500);
    this.solids.visible = near;
    this.lines.visible = near;

    // Two towns share every image, each in its own part. The later steps look a little over the
    // border, so all parts of one image are finished before the next one begins.
    const each = (target: WebGLRenderTarget, step: (town: Town) => void): void => {
      for (const { town, from, to } of parts) {
        const left = Math.round(from * target.width);
        target.scissorTest = parts.length > 1;
        target.scissor.set(left, 0, Math.round(to * target.width) - left, target.height);
        town.hold();
        town.lampsLean = this.hasNearNight ? (1 - this.daylight) * (1 - eye.height) : 0;
        this.breathe(town);
        if (this.world?.sea) this.mirroredSky.prepare(renderer);
        this.float(town);
        this.findShoreStones(town, eye);
        if (WATER_ANSWERS) this.findStanding(town);
        this.shadeDeck(town, eye);
        this.shadeUnder(town);
        step(town);
      }
    };

    each(this.sceneTarget, () => {
      if (near)
        for (const { town } of parts)
          if (town.solids.visible) town.choose(camera, perRadian / this.scale, this.foresees);
      renderer.setRenderTarget(this.sceneTarget);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, false);
      const late = this.leaveOut(this.scene);
      renderer.render(this.scene, camera);
      for (const one of late) one.visible = true;
    });
    shared.uDepth!.value = this.sceneTarget.depthTexture;
    // Where the world is a point, its air is thinner than a pixel.
    const air = look.cloudWorld ? this.deckMaterial : this.airMaterial;
    shared.uAirFoot!.value = 1 / (perRadian * this.quality.airScale);
    air.uniforms.uScene!.value = this.sceneTarget.texture;
    // The haze of this day, which a storm may have made thicker.
    const { gas } = look;
    const aloft = Math.max(0, camera.position.distanceTo(center) - look.radius);
    const clear = clearnessAt(camera.position.length(), shared.uClearShare!.value as number);
    const thinGas = look.cloudWorld ? Math.exp(-aloft / gas.scaleHeight) : 0;
    const thinHaze = look.cloudWorld
      ? clear * Math.exp(-aloft / (shared.uAirShape!.value as Vector4).z)
      : 0;
    (shared.uNearLoss!.value as Vector3)
      .copy(shared.uHaze!.value as Vector3)
      .multiplyScalar(thinHaze)
      .add(vector(gas.extinction, thinGas));
    if (near) each(this.airTarget!, () => this.draw(air, this.airTarget));
    this.composeMaterial.uniforms.uAway!.value = near ? 0 : 1;

    const compose = this.composeMaterial.uniforms;
    compose.uScene!.value = this.sceneTarget.texture;
    shared.uAirLight!.value = this.airTarget!.textures[0]!;
    shared.uAirKept!.value = this.airTarget!.textures[1]!;
    (shared.uAirSize!.value as Vector2).set(this.airTarget!.width, this.airTarget!.height);
    each(this.composed!, () => this.draw(this.composeMaterial, this.composed));
    let image = this.composed!;
    if (this.focusLens(eye, perRadian)) {
      this.lensMaterial.uniforms.uImage!.value = image.texture;
      image = this.lensed!;
      image.scissorTest = false;
      this.draw(this.lensMaterial, image);
    }
    each(image, () => {
      renderer.setRenderTarget(image);
      renderer.clear(false, true, false);
      const late = this.leaveOut(this.barScene);
      this.placeMarks.adapt(this.exposureNow);
      renderer.render(this.barScene, camera);
      for (const one of late) one.visible = true;
    });

    // Whoever flies above the clouds sees none of what falls from them.
    const isBelow = away - look.radius < (shared.uCloud!.value as Vector4).w;
    if (near && isBelow && parts.some(({ town }) => this.rainfall.showerOver(town)))
      each(image, (town) => {
        renderer.setRenderTarget(image);
        if (!this.rainfall.programs.every((one) => this.canTake(one))) return;
        this.rainfall.draw(renderer, camera, image, {
          light: this.lightInDrops(town),
          gravity: look.gravity,
          wind: shared.uWind!.value as Vector2,
        });
      });

    if (this.unseen) {
      const other = image === this.composed ? this.lensed! : this.composed!;
      other.scissorTest = false;
      this.unseenMaterial ??= this.pass(UNSEEN_FRAGMENT, unseenUniforms());
      showUnseen(this.unseenMaterial.uniforms, this.unseen, this.world.look);
      this.unseenMaterial.uniforms.uImage!.value = image.texture;
      this.draw(this.unseenMaterial, other);
      image = other;
    }

    let source = image;
    for (const down of this.downs) {
      const u = this.downMaterial.uniforms;
      // Later passes find the lamps where the first one has put them.
      const lamps = u.uLamps!.value as Vector2;
      if (source === image) lamps.set(lerp(0.22, 1.1, this.daylight), 1.5);
      else lamps.set(0, 0);
      u.uImage!.value = source.texture;
      (u.uTexel!.value as Vector2).set(1 / source.width, 1 / source.height);
      this.draw(this.downMaterial, down);
      source = down;
    }
    let below = this.downs[this.downs.length - 1]!;
    for (let i = this.downs.length - 2; i >= 0; i -= 1) {
      const u = this.upMaterial.uniforms;
      u.uImage!.value = this.downs[i]!.texture;
      u.uBelow!.value = below.texture;
      (u.uTexel!.value as Vector2).set(1 / below.width, 1 / below.height);
      // The finest level of a small picture is coarser. It stands for those that are left out, or
      // the glow would be wider than in a whole picture.
      const levels = i === 0 ? 1 - Math.log2(this.scale) : 1;
      (u.uSpread!.value as Vector2).set(this.glowSpread ** levels, 0.8 ** levels);
      this.draw(this.upMaterial, this.ups[i]!);
      below = this.ups[i]!;
    }
    this.developMaterial.uniforms.uImage!.value = image.texture;
    this.developMaterial.uniforms.uGlowImage!.value = below.texture;
    this.draw(this.developMaterial, this.developed);
    const { eyes, scene } = this;
    let seen = this.developed!.texture;
    if (eyes.isOpen)
      seen = eyes.draw({ scene, camera, image: seen, each }, (pass, to) => this.draw(pass, to));
    if (gathers) {
      this.draw(this.gatherMaterial, gathering.prepare(seen, sight, this.scale));
      this.draw(this.sharpenMaterial, null);
      return;
    }
    this.finishMaterial.uniforms.uImage!.value = seen;
    (this.finishMaterial.uniforms.uTexel!.value as Vector2).set(1 / width, 1 / height);
    this.draw(this.finishMaterial, null);
  }
}

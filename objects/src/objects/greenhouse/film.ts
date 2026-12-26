import {
  BackSide,
  BufferAttribute,
  type BufferGeometry,
  Color,
  DoubleSide,
  Mesh,
  type MeshPhysicalMaterial,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SurfaceKit } from '../../kit/surfaces';
import { gridSurface, lerp } from '../../kit/shapes';
import { withoutLamps, withoutSpecks } from './shading';
import {
  BAY_METERS,
  HEM,
  type Hull,
  NECK_METERS,
  SHOULDER,
  type Side,
  SILL_METERS,
  WELD,
} from './form';
import { LAMP_LINE } from './lamp-line';
import { isRolledUp } from './shoulder';

/**
 * What the film material must know about a place, all in meters, so that the shader can draw crisp
 * welds at any distance: along and up the film, away from the nearest weld, and the share of mist.
 */
type FilmPlace = readonly [along: number, up: number, toWeld: number, mist: number];

/** The end wall counts its meters from here, so that the shader can tell it from the flanks. */
export const END_WALL_ALONG = 40;

export class FilmBin {
  private readonly sheets = { outer: [] as BufferGeometry[], inner: [] as BufferGeometry[] };

  add(
    layer: 'outer' | 'inner',
    rows: Vector3[][],
    places: FilmPlace[][],
    options: { closed?: boolean; flip?: boolean },
  ) {
    const geometry = gridSurface(rows, options);
    geometry.setAttribute('film', new BufferAttribute(new Float32Array(places.flat(2)), 4));
    this.sheets[layer].push(geometry);
  }

  mesh(layer: 'outer' | 'inner', material: MeshPhysicalMaterial): Mesh {
    const mesh = new Mesh(mergeGeometries(this.sheets[layer]), material);
    mesh.name = `film ${layer}`;
    // The inner layer is only drawn where one sees it from the room, so on the far side.
    mesh.renderOrder = layer === 'inner' ? 1 : 2;
    // It takes the shadows of the straps, which shows that there is a surface.
    mesh.receiveShadow = true;
    return mesh;
  }
}

/** Columns crowd toward the straps, where the film bends most. */
function columnsAlong(hull: Hull, perBay: number): number[] {
  const columns: number[] = [];
  for (let bay = 0; bay < hull.bays; bay += 1)
    for (let step = 0; step < perBay; step += 1) {
      const u = step / perBay;
      const crowded = u - (Math.sin(u * Math.PI * 2) / (Math.PI * 2)) * 0.62;
      columns.push(NECK_METERS + (bay + crowded) * BAY_METERS);
    }
  columns.push(hull.length);
  return columns;
}

function rowsUp(weld: number, count: number): number[] {
  const low = Math.round(count * weld);
  const ease = (u: number): number => u - (Math.sin(u * Math.PI * 2) / (Math.PI * 2)) * 0.45;
  return [
    ...Array.from({ length: low }, (_, i) => ease(i / low) * weld),
    ...Array.from({ length: count - low + 1 }, (_, i) => lerp(weld, 1, ease(i / (count - low)))),
  ];
}

/** Columns of the outer film in each bay. */
const COLUMNS = 4;
const BACK_ROWS = [0, 0.2, 0.45, 0.7, 1] as const;

/** Heights of the rows of the outer film, as shares of its arc where a strap crosses it. */
export function filmRows(hull: Hull, side: Side): number[] {
  if (side === 1) return rowsUp(WELD.front, 9).map((s) => s * HEM);
  const foot = (SILL_METERS - 0.04) / hull.arcMeters(side);
  return BACK_ROWS.map((s) => lerp(foot, SHOULDER.low + 0.05, s));
}

function addFlank(film: FilmBin, hull: Hull, side: Side): void {
  const weld = WELD[side === 1 ? 'front' : 'back'];
  const arc = hull.arcMeters(side);
  const place = (a: number, s: number, isOuter: boolean): FilmPlace => [
    a,
    s * arc,
    (s - weld) * arc,
    isOuter ? 1 : 0.6,
  ];
  if (side === 1) {
    // Only over the room there is a second layer. The beds are seen through a single one.
    const innerColumns = columnsAlong(hull, 2);
    const innerRows = [weld, lerp(weld, 1, 0.5), 1];
    film.add(
      'inner',
      innerRows.map((s) =>
        innerColumns.map((a) => {
          const { point, normal } = hull.base(a, s, side);
          return point.addScaledVector(normal, -0.02 - hull.swell(a, s, side) * 0.75);
        }),
      ),
      innerRows.map((s) => innerColumns.map((a) => place(a, s, false))),
      { flip: true },
    );
  }
  // Behind, the film ends in the rail. Below it there is only soil, and above lies the quilt.
  const foot = side === 1 ? 0 : (SILL_METERS - 0.04) / arc;
  const columns = columnsAlong(hull, COLUMNS);
  const rows = side === 1 ? rowsUp(weld, 9) : BACK_ROWS;
  const shareAt = (a: number, s: number): number =>
    lerp(foot, side === 1 ? hull.scallop(a) : SHOULDER.low + 0.05, s);
  film.add(
    'outer',
    rows.map((s) => columns.map((a) => hull.skin(a, shareAt(a, s), side).point)),
    rows.map((s) => columns.map((a) => place(a, shareAt(a, s), true))),
    { flip: side === 1 },
  );
  if (side === 1) return;
  // Where the quilt is rolled up, the film goes on to the ridge.
  for (let bay = 0; bay < hull.bays; bay += 1) {
    if (!isRolledUp(bay)) continue;
    const open = columns.slice(bay * COLUMNS, (bay + 1) * COLUMNS + 1);
    const upper = [0, 0.5, 1];
    const highAt = (a: number, s: number): number => lerp(SHOULDER.low + 0.05, hull.scallop(a), s);
    film.add(
      'outer',
      upper.map((s) => open.map((a) => hull.skin(a, highAt(a, s), side).point)),
      upper.map((s) => open.map((a) => place(a, highAt(a, s), true))),
      {},
    );
  }
}

export function addFlanks(film: FilmBin, hull: Hull): void {
  addFlank(film, hull, -1);
  addFlank(film, hull, 1);
}

export interface FilmLook {
  dust: number;
  /** Warm light of the lamps that welds and mist scatter at night. */
  glow: Color;
  /** By night the air behind the far film would swallow its light, so it covers what lies behind. */
  isNight: boolean;
  /** 0 to 1: how far the lamps are turned up. */
  lit: number;
  /** 0 is dry, 1 is the morning after a cold night. */
  mist: number;
  /** Differs between two greenhouses, so that they do not shine alike. */
  seed: number;
}

/**
 * Clear film is seen by what happens on it: the doubled welds, the breath of the plants low on the
 * inside, and the tracks where drops have run down. All of it is computed from meters on the film.
 */
export function createFilmMaterial(
  surfaces: SurfaceKit,
  layer: 'outer' | 'inner',
  look: FilmLook,
): MeshPhysicalMaterial {
  const material = surfaces.createGlass({
    tint: 0xe4eee6,
    opacity: layer === 'inner' ? 0.06 : 0.035,
    roughness: 0.2,
    dust: look.dust,
  });
  material.side = layer === 'inner' ? BackSide : DoubleSide;
  // The stage adds haze by depth. Without its own depth, the far film would take the haze of the
  // mountain behind it and vanish there.
  material.depthWrite = layer === 'inner' && look.isNight;
  material.specularIntensity = 0.35;
  const glass = material.onBeforeCompile.bind(material);
  const uniforms = {
    filmGlow: { value: look.glow },
    filmMist: { value: look.mist },
    filmSeed: { value: look.seed },
    filmNight: { value: look.isNight ? look.lit : 0 },
  };
  material.onBeforeCompile = (shader, renderer) => {
    glass(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        'attribute vec4 film; varying vec4 vFilm; varying vec3 vFilmAlong;\n#include <common>',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvFilm = film; vFilmAlong = normalMatrix * vec3(1.0, 0.0, 0.0);',
      );
    shader.fragmentShader = shader.fragmentShader
      // Film is thin: at a glancing view it stays clearer than a pane of glass.
      .replace('0.92, glassFresnel', 'mix(0.34, 0.17, filmNight), glassFresnel')
      .replace('#include <common>', `${FILM_HEAD}\n#include <common>`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FILM_FOLDS}`)
      .replace(
        'float glassFresnel',
        `${FILM_SEAMS}\n${layer === 'inner' ? FAR_WALL : NEAR_SKIN}\n${FILM_SHINE}\nfloat glassFresnel`,
      );
  };
  material.customProgramCacheKey = () => `greenhouse-film-${layer}`;
  return withoutSpecks(withoutLamps(material));
}

const FILM_HEAD = /* glsl */ `
  varying vec4 vFilm; varying vec3 vFilmAlong; varying vec3 vSurfaceRoom;
  uniform vec3 filmGlow; uniform float filmMist; uniform float filmSeed; uniform float filmNight;
  /* A cushion mirrors the sun as one long streak from strap to strap, not as a round spot: it bends
     sharply across the bay and hardly at all along it. */
  float sunStreak(vec3 n, vec3 toEye, vec3 upward, vec3 sunward, float shift, float narrow, float tall) {
    vec3 mirrored = reflect(-toEye, n);
    float climb = dot(mirrored, upward) - dot(sunward, upward) + shift;
    float turn = dot(normalize(mirrored - upward * dot(mirrored, upward)),
      normalize(sunward - upward * dot(sunward, upward)));
    return smoothstep(narrow, 0.9995, turn) * exp(-climb * climb * tall);
  }`;

/** Film gathers in short folds that stand square to the strap or weld that holds it. */
const FILM_FOLDS = /* glsl */ `
  float isFlank = step(vFilm.x, 30.0);
  float bay = floor((vFilm.x - ${NECK_METERS.toFixed(2)}) / ${BAY_METERS.toFixed(2)});
  float toStrap = isFlank > 0.5
    ? abs(vFilm.x - ${NECK_METERS.toFixed(2)} - ${BAY_METERS.toFixed(2)} * floor((vFilm.x - ${NECK_METERS.toFixed(2)}) / ${BAY_METERS.toFixed(2)} + 0.5))
    : 9.0;
  float toWeld = abs(vFilm.z);
  /* No two cushions are blown up alike, so each takes the light in its own way. */
  float own = fract(sin(bay * 12.9898 + filmSeed * 7.13) * 43758.5453);
  float other = fract(own * 17.31 + 0.37);
  vec3 tight = normal;
  {
    float side = step(0.0, vFilm.x - ${NECK_METERS.toFixed(2)} - (bay + 0.5) * ${BAY_METERS.toFixed(2)});
    float knot = own * 31.0 + side * 9.0;
    float rays = vFilm.y * 27.0 + 2.1 * sin(vFilm.y * 4.3 + knot) + toStrap * 7.0 * sin(vFilm.y * 2.1 + knot);
    float reachOut = 0.13 + 0.09 * sin(vFilm.y * 5.7 + knot * 1.7);
    float pull = exp(-toStrap / reachOut) * smoothstep(0.055, 0.11, toStrap)
      * (1.0 - smoothstep(0.3, 0.48, toStrap)) * isFlank;
    float gather = vFilm.x * 38.0 + 2.2 * sin(vFilm.x * 6.1 + filmSeed);
    float pinch = exp(-toWeld / 0.085) * smoothstep(0.018, 0.05, toWeld) * isFlank;
    float height = 0.021 * pull * pow(0.5 + 0.5 * sin(rays), 1.6) + 0.006 * pinch * sin(gather);
    vec3 alongX = dFdx(-vViewPosition);
    vec3 alongY = dFdy(-vViewPosition);
    vec3 r1 = cross(alongY, normal);
    vec3 r2 = cross(normal, alongX);
    float det = dot(alongX, r1) * faceDirection;
    vec3 climb = sign(det) * (dFdx(height) * r1 + dFdy(height) * r2);
    /* From afar the folds are finer than a pixel and would sparkle. */
    float isNear = 1.0 - smoothstep(0.012, 0.035, max(fwidth(vFilm.x), fwidth(vFilm.y)));
    normal = normalize(mix(normal, normalize(abs(det) * normal - climb), isNear));
  }`;

const FILM_SEAMS = /* glsl */ `
  float reach = 0.5 + 0.45 * (fractalNoise(vec3(vFilm.x * 1.3, 0.0, 3.0)) - 0.5) * 2.0;
  float low = 1.0 - smoothstep(0.3, 0.5 + reach, vFilm.y + 0.25 * fractalNoise(vec3(vFilm.xy * 5.0, 1.0)));
  /* Drops gather, run down, and leave a clear, narrow track. */
  float lane = fractalNoise(vec3(vFilm.x * 34.0, vFilm.y * 0.9, 7.0));
  float track = smoothstep(0.6, 0.66, lane) * smoothstep(0.2, 0.9, vFilm.y);
  /* Beside each strap both layers are welded into a flat hem, where the tint doubles. Its edge is
     the one place where the thickness of the film shows. */
  float seam = isFlank > 0.5 ? min(toStrap - 0.036, toWeld + 0.014) : toWeld + 0.008;
  float soft = max(fwidth(seam), 0.0012);
  float weld = 1.0 - smoothstep(0.038 - soft, 0.038 + soft, seam);
  /* By night the lamps would turn all of the breath into one milky wall before the beds. It is wiped
     from the middle of each cushion then, and stays where the film is doubled and cold. */
  float beside = exp(-max(seam - 0.038, 0.0) / 0.07);
  float mist = low * (1.0 - 0.75 * track) * saturate(vFilm.w) * filmMist
    * mix(1.0, 0.22 + 0.78 * beside, filmNight);
  float lip = 1.0 - smoothstep(0.0025, 0.0025 + soft * 1.5, abs(seam - 0.0385));
  lip += 0.45 * (1.0 - smoothstep(0.0015, 0.0015 + soft, abs(seam - 0.022)));
  lip *= saturate(0.004 / soft);
  diffuseColor.a = mix(diffuseColor.a, 0.42 - 0.2 * filmNight, mist);
  diffuseColor.a = mix(diffuseColor.a, 0.3 - 0.1 * filmNight, weld);
  /* Light of the lamps on the film: strong beside their row, gone at mid-height. */
  float lampAway = length(vSurfaceRoom.yz - vec2(${LAMP_LINE.y.toFixed(2)}, ${LAMP_LINE.z.toFixed(2)}));`;

/** The far film is the back of the room: bright under the ridge, clear behind the plants. */
const FAR_WALL = /* glsl */ `
  float wash = pow(1.0 - smoothstep(0.9, 2.75, lampAway), 1.5) * mix(0.4, 1.0, isFlank);
  float cloth = 0.8 + 0.4 * fractalNoise(vec3(vFilm.xy * vec2(1.7, 0.6), filmSeed));
  vec3 scattered = filmGlow * cloth * mix(0.6, 1.0, isFlank) * (0.6 + 2.1 * wash + 0.2 * weld);
  float veil = max(0.03 + 0.27 * wash + 0.12 * mist, 0.24 * weld);
  /* Behind the film lie the straps. They keep the night off it, and stand dark in its glow. */
  float rib = 1.0 - (isFlank > 0.5 ? smoothstep(0.033, 0.038, toStrap) : smoothstep(0.024, 0.03, toWeld));
  scattered *= 1.0 - 0.86 * rib;
  veil = mix(veil, 0.62, rib);
  outgoingLight = mix(outgoingLight, scattered, filmNight);
  diffuseColor.a = mix(diffuseColor.a, veil, filmNight);`;

const NEAR_SKIN = /* glsl */ `
  float wash = pow(1.0 - smoothstep(0.5, 2.1, lampAway), 1.5);
  outgoingLight += filmGlow * (0.4 * mist + 0.35 * weld + 0.3 * lip + 1.3 * wash + 0.03 * (1.0 - filmNight));
  diffuseColor.a = mix(diffuseColor.a, 0.08, filmNight * wash);
  diffuseColor.a = saturate(diffuseColor.a + 0.16 * lip * (1.0 - 0.6 * filmNight));`;

const FILM_SHINE = /* glsl */ `
  vec3 toEye = normalize(vViewPosition);
  /* Seen along the body, the cushions stand behind each other, and their lights would add up. */
  float square = smoothstep(0.12, 0.6, abs(dot(tight, toEye))) * step(0.99, vFilm.w);
  vec3 upward = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  /* The pale upper sky lies in every cushion, on the shaded side too. */
  float sky = smoothstep(0.35, 0.95, dot(reflect(-toEye, normal), upward)) * square;
  diffuseColor.a = mix(diffuseColor.a, 0.12, sky * (0.5 + 0.5 * other) * (1.0 - weld));
  float crease = dot(normal - tight, upward) * square;
  #if NUM_DIR_LIGHTS > 0
    vec3 sunward = directionalLights[0].direction;
    vec3 sunColor = directionalLights[0].color * (1.0 - 0.75 * filmNight);
    float shift = 0.9 * (other - 0.5);
    /* The folds only fray its edge. Taken whole, they would break it up like liquid metal. */
    vec3 calm = normalize(mix(tight, normal, 0.25));
    float streak = sunStreak(calm, toEye, upward, sunward, shift, mix(0.965, 0.994, own), mix(3.0, 14.0, other))
      * mix(0.3, 1.0, own) * square * (1.0 - 0.7 * weld)
      * mix(1.0, smoothstep(0.03, 0.2, toWeld), isFlank);
    /* The inner layer bulges the other way, so its streak stands on the other side of the bay. */
    vec3 along = normalize(vFilmAlong);
    vec3 innerNormal = normalize(tight - 1.7 * dot(tight, along) * along);
    float second = isFlank * square * (1.0 - weld) * mix(0.55, 0.2, own)
      * sunStreak(innerNormal, toEye, upward, sunward, shift * 0.4 + 0.12, 0.988, 9.0);
    outgoingLight += sunColor * (streak * 0.13 + second * 0.07 + sky * 0.018 + max(crease, 0.0) * 0.3 + lip * 0.02);
    diffuseColor.a = mix(diffuseColor.a, 0.7, streak * 0.8);
    diffuseColor.a = mix(diffuseColor.a, 0.45, second * 0.8);
    diffuseColor.a = saturate(diffuseColor.a + abs(crease) * 1.1 * (1.0 - 0.6 * filmNight));
    outgoingLight *= 1.0 - 0.5 * saturate(-crease * 3.0);
  #endif`;

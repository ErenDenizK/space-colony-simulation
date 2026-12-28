/** What a thermal camera sees: the temperature of each point, and the picture made of it. */

import { FINISH } from '../objects/model.ts';
import { DECK_FINISH } from '../objects/shape.ts';
import { AIR, CLOUDS } from '../shaders/air.ts';
import { OBJECT_FRAGMENT, OBJECT_VERTEX } from '../shaders/object.ts';
import { RAY } from '../shaders/passes.ts';
import { TERRAIN_FRAGMENT } from '../shaders/terrain.ts';
import { DEEPEST, SKIN_WORTH } from './lining.ts';
import { pruned } from './prune.ts';
import { TONES } from './range.ts';
import {
  EMISSIVITY,
  FASTEST,
  GROUND_KINDS,
  HORIZON,
  LEAST_OPEN,
  SLOWER,
  STEFAN_BOLTZMANN,
  TAKES_IN,
} from './thermal.ts';

const MAIN = 'void main() {';

const number = (value: number): string =>
  /[.e]/.test(String(value)) ? String(value) : `${value}.0`;

/**
 * The shader of a thing with another end. All that decides where the thing is, and what of it is
 * broken, torn, or carried away, stays the same, so both pictures always show the same shapes.
 */
function withMain(shader: string, main: string): string {
  const at = shader.lastIndexOf(MAIN);
  if (at < 0) throw new Error('This shader has no main function of its own.');
  return pruned(`${shader.slice(0, at)}${main}`);
}

/** Kelvin of the sky, for everything that sees it or mirrors it. */
const SKY = /* glsl */ `
uniform vec4 uAirNow; // kelvin of the air, what the wind takes from a wall and from the ground, optical depth of the sky
float fourth(float kelvin) { kelvin *= kelvin; return kelvin * kelvin; }
/** How many times more air a sight line meets than one that goes straight up. */
float airMass(float sine) { return 1.0 / sqrt(sine * sine + ${number(HORIZON ** 2)}); }
/** The clear sky, as the fourth power of a temperature. */
float skyFourth(float sine) {
  return fourth(uAirNow.x) * (1.0 - exp(-uAirNow.w * airMass(max(sine, 0.0))));
}
`;

/**
 * The balance of a point, the same as \`balanced\` in thermal.ts, and what is known about the ground.
 *
 * Written for each pixel, times how much of it is covered: kelvin over the warmth of the air, as they
 * arrive through that air, and watts per square meter that people and machines have paid for.
 */
const BALANCE = /* glsl */ `
${SKY}
uniform float uSkyDown; // what the whole sky sends down, as the fourth power of a temperature
uniform vec4 uGroundNow; // kelvin of the mean of the day, the least that anything has, more where no sky is seen, kelvin of open ground now
uniform vec3 uShade; // see \`GroundHeat.shade\`
uniform vec4 uKinds; // how slow rock is, and each meter of a stone, watts per kelvin that heavy walls hold, the hour
uniform float uStarWatts; // on something that faces the star
uniform sampler2D uGroundDay; // by hour and kind: see \`GroundHeat.table\`
uniform sampler2D uWarmGround; // watts per square meter that the ground gets from buildings
uniform float uWarmHalf;

/** gets: watts from inside and from the star. holds: watts per kelvin toward something at held. */
float balanced(float up, float open, float gets, float holds, float held) {
  float own = ${number(EMISSIVITY * STEFAN_BOLTZMANN)} * max(open, ${number(LEAST_OPEN)});
  float into = own * mix(fourth(uGroundNow.w), uSkyDown, 0.5 + 0.5 * up) + uAirNow.y * uAirNow.x + holds * held + gets;
  float even = uAirNow.y + holds;
  float t = max(uAirNow.x, 0.8 * sqrt(sqrt(max(gets, 0.0) / ${number(STEFAN_BOLTZMANN)})));
  for (int i = 0; i < 3; i++) t -= (own * fourth(t) + even * t - into) / (4.0 * own * t * t * t + even);
  return max(t, uGroundNow.y);
}

float groundAtWork(vec2 at) {
  vec2 spot = at / uWarmHalf * 0.5 + 0.5;
  if (any(lessThan(spot, vec2(0.0))) || any(greaterThan(spot, vec2(1.0)))) return 0.0;
  return texture(uWarmGround, spot).r;
}

/**
 * Ground of some kind: slow is 1 where it lies loose, less for dust and more for stone. Far around the
 * planet, the hour is another one.
 */
float groundKelvin(vec3 p, vec3 planet, vec3 n, vec3 up, float slow, float open, float lit) {
  vec2 town = normalize(uTurn[1].xz + 1e-5);
  float later = atan(dot(planet.xz, vec2(-town.y, town.x)), dot(planet.xz, town)) / (2.0 * PI);
  later *= sign(dot(vec2(-town.y, town.x), uTurn[0].xz));
  float kind = clamp(log(slow / ${number(FASTEST)}) / log(${number(SLOWER)}), 0.0, ${number(GROUND_KINDS - 1)});
  vec4 day = texture(uGroundDay, vec2(uKinds.w + later, (kind + 0.5) / ${number(GROUND_KINDS)}));
  // The answer holds for gentle slopes. A cliff gets no farther than the steepest of them.
  float leans = clamp(dot(n - up, day.yzw), -40.0, 40.0);
  float kelvin = uGroundNow.x + day.x + leans + (1.0 - open) * uGroundNow.z;
  kelvin -= (1.0 - lit) * uShade.x / (uShade.y + uShade.z * slow);
  kelvin += groundAtWork(p.xz) / uShade.y;
  return max(kelvin, uGroundNow.y);
}

/** Air between the eye and a place gives off its own warmth instead. */
vec4 written(float kelvin, float watts, float cover, vec3 p, vec3 from) {
  // The air is known at the settlement, which may lie high or low on its world.
  vec2 height = max(vec2(length(p - uCenter), length(from - uCenter)) - length(uCenter), 0.0) * uThin.x / uAirShape.y;
  float apart = height.y - height.x;
  float thin = abs(apart) > 1e-3 ? (exp(-height.x) - exp(-height.y)) / apart : exp(-height.x);
  float kept = exp(-uAirNow.w * thin * distance(p, from) * uThin.x / uAirShape.y);
  return vec4((kelvin - uAirNow.x) * kept, watts, 0.0, 1.0) * cover;
}
`;

export const warmTerrainFragment = (): string =>
  withMain(
    TERRAIN_FRAGMENT,
    /* glsl */ `
${BALANCE}
#ifndef SEA
${CLOUDS}
#endif
uniform vec4 uCloudTops; // kelvin per meter of height, kelvin of the clouds, how much of the sky below they close, their height
void main() {
  vec3 fromCenter = vPosition - uCenter;
  float r = length(fromCenter);
  vec3 up = fromCenter / r;
  float altitude = r - uRadius;
  vec3 planet = onPlanet(vPosition);
  vec3 n = normalize(vNormal);
  vec3 toEye = cameraPosition - vPosition;
  float away = length(toEye);
  vec3 eye = toEye / away;
  if (uAirShape.w > 0.5) {
    // A cloud is as warm as the air at its height, and one looks a little way into it.
    float deep = 1.0 - smoothstep(0.0, 0.9, vGround.r + 0.5 * (texture(uNoise, planet / 5200.0).b - 0.5));
    outColor = written(uAirNow.x + 1400.0 * uCloudTops.x * (deep - 0.2), 0.0, 1.0, vPosition, cameraPosition);
    return;
  }
  bool block = vCover.w > 0.5;
#ifdef CRATERS
  Craters craters = cratersAt(planet, turned(eye), turned(uStarDirection), turned(block ? up : n), away / uPixelsPerRadian, 0.0);
#else
  Craters craters = NO_CRATERS;
#endif
  vec2 at = vPosition.xz;
  float near = uLayHalf > 0.0 && !block ? smoothstep(0.95, 0.7, max(abs(vPosition.x), abs(vPosition.z)) / uLayHalf) : 0.0;
  near *= 1.0 - craters.touched;
  if (near > 0.0) {
    const vec2 E = vec2(4.0, 0.0);
    vec2 fall = vec2(layAt(at + E.xy, vPosition.y) - layAt(at - E.xy, vPosition.y),
      layAt(at + E.yx, vPosition.y) - layAt(at - E.yx, vPosition.y)) / (2.0 * E.x);
    vec3 lies = vSea > 500.0 ? vNormal - vec3(0.0, 1.0, 0.0) : vec3(0.0);
    n = normalize(mix(n, normalize(vec3(-fall.x, 1.0, -fall.y) + lies * 1.4), near));
  }
  float open = vGround.a * mix(1.0, standingShade(vPosition), 0.65) * craters.open;
  float foot = widthOf(away, eye, up);
  Settled settled = settledAt(vPosition.xz);
  settled.packed *= 1.0 - smoothstep(1.5, 6.0, foot);

  float walls = block ? 0.0 : max(smoothstep(0.9, 0.66, dot(n, up)), vGround.r * smoothstep(0.985, 0.86, dot(n, up)));
  Land land = Land(0.0, 0.1, block ? 1.0 : 0.0, 0.5, 0.5, 0.5);
  Cover cover = Cover(9.0, 0.0, 0.0, 0.0);
  if (!block)
    cover = coverAt(vPosition, planet, up, vCover, vec3(clamp(craters.rocky, 0.0, 1.0), craters.coarse, vCover.z), walls, altitude, foot, n, open, land);
  vec2 rises = settledSlope(vPosition.xz, foot);
  if (!block) n = leaned(normalize(n - vec3(rises.x, 0.0, rises.y)), up, craters.slope);

  // What lies there decides how long it keeps the day: dust, sand, gravel, trodden ground, or rock.
  // Each pattern repeats, so it fades before anybody could see it do so.
  vec4 patchy = texture(uNoise, vec3(at, 1.7) / 47.0);
  float grains = (texture(uNoise, planet / 2900.0).g - 0.5) * 0.8 + (texture(uNoise, planet / 8800.0).r - 0.5) * 0.6;
  grains += (texture(uNoise, vec3(dot(at, vec2(0.8, 0.6)), dot(at, vec2(-0.6, 0.8)), 170.0) / 610.0).a - 0.5) * 1.1 * (1.0 - smoothstep(0.4, 4.0, foot));
  grains += (patchy.r - 0.5) * 1.2 * (1.0 - smoothstep(0.05, 0.45, foot));
  grains += (texture(uNoise, vec3(at.yx, altitude) / 6.7).g - 0.5) * 0.7 * (1.0 - smoothstep(0.02, 0.1, foot));
  float close = 1.0 - smoothstep(0.004, 0.03, foot);
  if (close > 0.0)
    grains += close * ((texture(uNoise, vec3(at, altitude) / 1.3).r - 0.5) * 0.7 + (texture(uNoise, vec3(altitude, at) / 0.37).g - 0.5) * 0.5);
  float slow = exp2(1.05 * grains);
  slow *= mix(1.0, 0.82, smoothstep(0.0, 0.4, settled.lift) * (1.0 - settled.packed));
  slow = mix(slow, 1.7, 0.85 * settled.packed);
  slow *= 1.0 + 0.7 * max(cover.coarse, 0.5 * settled.coarse) + 0.6 * cover.damp;
  float bare = smoothstep(land.unsure, -land.unsure, cover.deep);
  slow = mix(slow, uKinds.x * (0.5 + 0.22 * land.hard), bare);
  if (block) slow = clamp(uKinds.y * 0.5 * vCover.y, 1.0, uKinds.x);
  // Prints and pebbles near the eye.
  vec2 dx = dFdx(vPosition.xz);
  vec2 dy = dFdy(vPosition.xz);
  float covered = uFloorTiles[2].z > 0.0 ? 1.0 - smoothstep(0.78, 0.97, max(abs(vPosition.x - uFloorTiles[2].x), abs(vPosition.z - uFloorTiles[2].y)) / uFloorTiles[2].z) : 0.0;
  covered *= (1.0 - bare) * (block ? 0.0 : 1.0);
  if (covered > 0.0) {
    vec4 here = floorAt(vPosition.xz, dx, dy);
    float around = floorAt(vPosition.xz, vec2(0.5, 0.0), vec2(0.0, 0.5)).x;
    open *= mix(1.0, clamp(1.0 + (here.x - around) * 5.0, 0.6, 1.05), covered);
    slow = mix(slow, 1.7, 0.6 * covered * here.y);
    slow = mix(slow, 2.1, 0.7 * covered * here.w);
  }
  float lit = 1.0;
  if (uStarDirection.y > 0.0 && uStarWatts > 0.0) lit = starShadow(vPosition, up) * craters.lit;
  float kelvin = groundKelvin(vPosition, planet, n, up, slow, open, lit);
  // Wet ground gives off heat with what dries.
  kelvin -= (uFeel.z * 0.4 + settled.damp * (1.0 - step(0.001, uFrost))) * smoothstep(0.35, 0.6, patchy.g) * min(0.6, uShade.x * 0.004 + 0.25);
  kelvin -= uCloudTops.x * max(r - length(uCenter), 0.0) * uAirNow.z / uShade.y;
#ifdef SEA
  float sea = coastAt(vPosition.xz, vSea).x;
  float edge = max(fwidth(sea), 0.05);
  float wet = smoothstep(edge, -edge, sea);
  if (wet > 0.0) {
    float ice = smoothstep(0.42, 0.58, climateAt(planet).g * 1.3 - 0.15);
    // Water is warm all day and night. It mirrors the cold sky where one looks along it.
    vec3 east = normalize(vec3(1.0, 0.0, 0.0) - up * up.x);
    vec3 south = cross(east, up);
    float steep = max(dot(up, eye), 0.012);
    vec2 toward = vec2(dot(eye, east), dot(eye, south));
    toward /= max(length(toward), 1e-4);
    float wide = away / uPixelsPerRadian;
    float depth = max(-sea, 0.0);
    Waves waves = wavesAt(vPosition.xz, vec2(-toward.y, toward.x) * wide, toward * wide / steep, away, depth, freeSwell(depth, coastAt(vPosition.xz, vSea)), 1.0);
    vec3 facet = normalize(up - east * waves.slope.x - south * waves.slope.y);
    float spread = sqrt(0.5 * waves.lost + 1e-5);
    float ahead = clamp(dot(facet, eye), 0.02, 1.0);
    vec3 way = reflect(-eye, normalize(facet + (eye - up * dot(eye, up)) * spread * 1.1 * (1.0 - ahead)));
    float mirrors = mirrorShare(ahead, spread);
    float water = sqrt(sqrt(mix(fourth(uGroundNow.x), skyFourth(abs(dot(way, up)) + 0.02), mirrors)));
    kelvin = mix(kelvin, mix(water, kelvin - 0.4, ice), wet);
  }
#endif
#ifdef VENTS
  {
    // Crust that still moves has cooled to a third of what the rock below it has.
    vec2 fresh = molten(planet, away);
    kelvin = mix(kelvin, kelvin + 25.0, fresh.x);
    kelvin = mix(kelvin, 1300.0, pow(fresh.y, 1.5));
  }
#endif
  if (uCloudTops.w > 0.0 && dot(cameraPosition - uCenter, cameraPosition - uCenter) > (uRadius + uCloudTops.w) * (uRadius + uCloudTops.w))
    kelvin = mix(kelvin, uCloudTops.y, uCloudTops.z * cloudField(fromCenter).x);
  outColor = written(kelvin, 0.0, 1.0, vPosition, cameraPosition);
}
`,
  );

/** What a person outside loses where: how many times the mean of the whole suit (assumed). */
export const SUIT_PARTS = {
  trunk: 0.6,
  limbs: 0.8,
  joints: 1.6,
  gloves: 2.5,
  boots: 1.4,
  helmet: 0.8,
  visor: 5,
  pack: 0.15,
} as const;
const part = (name: keyof typeof SUIT_PARTS): string => number(SUIT_PARTS[name]);

/** Kelvin of skin and clothes in a room of 292 K (from memory). */
const BODY_KELVIN = {
  [FINISH.skin]: 306,
  [FINISH.hair]: 300,
  [FINISH.top]: 299,
  [FINISH.trousers]: 298,
} as const;

/** The vertex shader forgets which part of a person a corner belongs to. Here it does not. */
export function warmVertex(vertexShader: string): string {
  if (!vertexShader.includes(FORGETS)) return vertexShader;
  return vertexShader
    .replace('out vec3 vPosition;', 'flat out float vPart;\nout vec3 vPosition;')
    .replace(MAIN, `${MAIN}\n  vPart = 0.0;`)
    .replace(FORGETS, `vPart = float(finish);\n    ${FORGETS}`);
}
const FORGETS = `finish = ${FINISH.room};`;
if (!OBJECT_VERTEX.includes(FORGETS)) throw new Error('The vertex shader has changed.');

export const warmObjectFragment = (): string =>
  withMain(
    OBJECT_FRAGMENT,
    /* glsl */ `
${BALANCE}
flat in float vPart;
uniform sampler2D uWarmth; // for each row of the plan: watts per square meter of wall, watts per kelvin that a pane lets through or 0, kelvin of the room, kelvin of a radiator or 0
uniform float uWarmRows;
uniform vec3 uSuit; // for people outside: what cloth and radiator give off, and their height. Else 0
uniform float uBothSides; // 1 for what is so thin that both of its sides are equally warm
uniform highp sampler3D uLining; // see lining.ts
uniform vec3 uLiningLow;
uniform vec3 uLiningSize;
uniform float uSpread; // turns watts per square meter of the whole into those where the lining lies 0.85 m deep
uniform float uEarthen; // 1 for a design with walls of earth or ice
uniform float uOutside; // room of the lamps outside, or -1
#ifdef HOSTED
uniform sampler2D uHosts; // row of the house around each guest
#endif

vec4 warmthOf(float row) {
  if (row > uWarmRows - 0.5) return vec4(0.0, 0.0, uAirNow.x, 0.0);
  return texelFetch(uWarmth, ivec2(0, int(row + 0.5)), 0);
}

/** Meters from here to the lining of a warm room. */
float depthOf(vec3 at) { return texture(uLining, (at - uLiningLow) / uLiningSize).r * ${number(DEEPEST)}; }
/** The same as in lining.ts. */
float letsOut(float depth) {
  return mix(0.05, 1.0 / (depth + ${number(SKIN_WORTH)}), clamp((${number(DEEPEST)} - depth) / 0.3, 0.0, 1.0));
}

/** What a body in a suit gives off at a place, by its part. */
float suitWatts(vec3 at, vec3 n, bool visor) {
  if (visor) return uSuit.x * ${part('visor')};
  float tall = uSuit.z;
  bool stands = tall > 1.5;
  // The plate on the back of the pack is where the heat goes. Whoever sits leans, and the pack too.
  float back = dot(n, normalize(vPlace[1] * (stands ? 0.0 : 0.4) - vPlace[2]));
  float plate = smoothstep(0.17, 0.13, abs(at.x)) * smoothstep(0.17, 0.13, abs(at.y - (stands ? 1.24 : 0.58 * tall)))
    * smoothstep(0.7, 0.9, back) * smoothstep(-0.12, -0.16, at.z) * step(0.3, vTrait.x);
  if (plate > 0.0 || (stands && at.z < -0.155 && at.y > 1.0 && at.y < 1.42))
    return mix(uSuit.x * ${part('pack')}, uSuit.y, plate);
  float share = at.y > 0.86 * tall ? ${part('helmet')} : at.y < 0.085 * tall ? ${part('boots')}
    : at.y < 0.55 * tall || abs(at.x) > 0.21 ? ${part('limbs')} : ${part('trunk')};
  if (stands) {
    // Cloth lies tight over knees, elbows, and shoulders.
    share *= 1.0 + 0.8 * exp(-pow((at.y - 0.49) / 0.07, 2.0));
    if (abs(at.x) > 0.19) share *= 1.0 + 0.7 * exp(-pow((at.y - 1.08) / 0.07, 2.0)) + 0.5 * exp(-pow((at.y - 1.36) / 0.08, 2.0));
    if (at.y < 0.9 && at.y > 0.7 && at.z > 0.07) share = ${part('gloves')};
  }
  if (vTrait.x > 0.3 && at.y > 0.1) share = ${part('joints')};
  // Folds stand off the body, and there the cloth keeps the warmth in.
  share *= 0.8 + 0.4 * texture(uNoise, at / 0.9).g + 0.35 * (vTrait.z - 0.6);
  return uSuit.x * share;
}

void main() {
  vec3 coat = coatOf(vState.y);
  aging = vec4(wearOf(vState.y), coat.xy);
#ifdef TORN
  if (isCarriedOff()) discard;
#endif
#if defined(BAR) && BAR == NEAR
  if (vBar.w < 1.0) discard;
#endif
  int finish = int(vKind.x + 0.5);
  float row = vState.x;
#ifdef HOSTED
  row = texelFetch(uHosts, ivec2(0, int(row + 0.5) - int(uFirstGuest)), 0).r;
#endif
  vec4 warmth = warmthOf(row);
  vec3 from = seenFrom(vPlace[3].xz, cameraPosition);
  vec3 eye = normalize(from - vPosition);
  vec3 n = unit(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
  float open = clamp(vTrait.z, 0.0, 1.0);
  float watts = 0.0;
  float cover = 1.0;
  float kelvin;
#ifdef FILM
  bool glass = vTrait.x > 0.9;
  float wreck = aging.y;
  bool burned = isBurned(vState.w);
#ifndef HOSTED
  if (glass && (wreck > 0.0 || burned) && brokenAt(burned ? 1.6 : smoothstep(0.1, 0.8, wreck), 0.02).x > 0.5) discard;
#endif
  if (!glass && (wreck > 0.0 || burned)) {
    float weak = texture(uNoise, vLocal / vec3(9.0, 23.0, 23.0) + vState.z).r * 0.7
      + texture(uNoise, vLocal / vec3(1.6, 4.0, 4.0)).g * 0.3;
    if (weak > (burned ? 0.39 : mix(0.95, 0.5, wreck))) discard;
  }
  if (dot(n, eye) < 0.0) n = -n;
  // The air in a room sinks along a cold pane, so its lower edge is colder. Bars and frames around it
  // carry heat past the glass.
  float below = 0.0;
#ifndef HOSTED
  for (int i = 0; i < 4; i++)
    if (uVents[i].w > 0.0 && length(vLocal.xz - uVents[i].xz) < uVents[i].w + 0.3) below = clamp((uVents[i].y - vLocal.y) / 1.3, 0.0, 1.0);
#endif
  float inside = warmth.z + (warmth.z - uAirNow.x) * (0.03 - 0.12 * below);
  float edge = 1.0 + 0.5 * smoothstep(0.3, 0.05, depthOf(vLocal));
  kelvin = uSuit.x > 0.0 ? balanced(n.y, 1.0, suitWatts(vLocal, n, true), 0.0, 0.0)
    : balanced(n.y, 1.0, warmth.y > 0.0 ? 0.0 : warmth.x, warmth.y * edge, inside);
  watts = warmth.y > 0.0 ? warmth.y * (warmth.z - kelvin) : warmth.x;
  // Glass stops this kind of light. It mirrors a part of the sky and of the ground, more at its edge.
  float mirrors = 0.13 + 0.87 * pow(clamp(1.0 - dot(n, eye), 0.0, 1.0), 5.0);
  vec3 way = reflect(-eye, n);
  float around = mix(fourth(uGroundNow.w), skyFourth(way.y), smoothstep(-0.06, 0.06, way.y));
  kelvin = sqrt(sqrt(mix(fourth(kelvin), around, mirrors)));
  // Thin clear film lets a part of it through.
  if (!glass) cover = 0.7;
#elif defined(HOSTED)
  kelvin = vPart < 6.5 ? warmth.z : vPart < 7.5 ? ${number(BODY_KELVIN[FINISH.skin])} : vPart < 8.5 ? ${number(BODY_KELVIN[FINISH.hair])} : vPart < 9.5 ? ${number(BODY_KELVIN[FINISH.top])} : ${number(BODY_KELVIN[FINISH.trousers])};
  // Clothes follow the room at their folds, and hands are colder than a face.
  if (vPart > 6.5) kelvin = mix(kelvin - (vPart < 7.5 ? 2.5 * smoothstep(1.3, 1.1, vLocal.y) : 0.0), warmth.z + 1.0, vPart < 7.5 ? 0.0 : 0.6 * (1.0 - open) * texture(uNoise, vLocal / 0.7).r);
#else
  bool ofRoom = (finish == ${FINISH.room} || finish == ${FINISH.membrane} || finish == ${FINISH.lamp}) && int(vKind.y + 0.5) != int(uOutside + 0.5);
#ifdef TORN
  // People cut sick beds, and new plants grow back in tufts, as in the ordinary picture.
  float plant = smoothstep(1.02, 1.2, vColor.g / max(max(vColor.r, vColor.b), 0.001));
  if (ofRoom && finish == ${FINISH.room} && aging.w > 0.0 && plant > 0.3 && texture(uNoise, vLocal / vec3(3.1, 0.9, 0.9)).r * 0.6 + 0.2 < aging.w) discard;
#endif
  bool overhead = uStarDirection.y > 0.0 && uStarWatts > 0.0;
  float facing = dot(n, uStarDirection);
  if (uBothSides > 0.5) { facing = abs(facing); n.y = 0.0; open = max(open, 0.8); }
  float lit = overhead && facing > 0.0 ? facing * starShadow(vPosition, n * sign(dot(n, uStarDirection))) : 0.0;
  float star = ${number(TAKES_IN)} * uStarWatts * lit * (uBothSides > 0.5 ? 0.5 : 1.0);
  open *= standingShade(vPosition);
  vec3 planet = onPlanet(vPosition);
  if (uSuit.x > 0.0) {
    watts = suitWatts(vLocal, n, finish == ${FINISH.room} || finish == ${FINISH.lamp});
    kelvin = balanced(n.y, max(open, 0.35), watts + star, 0.0, 0.0);
  } else if (warmth.w > 0.0) {
    // Hot water comes up in the middle, and the ribs give its heat off on their way out.
    float out_ = clamp((length(vLocal - vec3(0.0, 2.5, 0.0)) - 0.8) / 6.0, 0.0, 1.0);
    float rib = warmth.w * (0.925 + 0.15 * (1.0 - out_) * (1.0 - out_));
    kelvin = mix(balanced(n.y, open, 15.0 + star, 0.0, 0.0), rib, smoothstep(1.6, 2.6, vLocal.y));
    watts = ${number(STEFAN_BOLTZMANN)} * fourth(kelvin) * smoothstep(1.6, 2.6, vLocal.y);
  } else if (finish == ${FINISH.rock}) {
    float slow = clamp(uKinds.y * length(vPlace[0]), 1.0, uKinds.x);
    kelvin = groundKelvin(vPosition, planet, n, vec3(0.0, 1.0, 0.0), slow, open, overhead ? starShadow(vPosition, n) : 1.0);
  } else {
    // A shell can have slits that nobody meant. In one of them, the room of a home is wall, or it would
    // look as if warmth leaked there. Its panes are shut, and behind its door lies a cold lock.
    bool isInside = ofRoom && gl_FrontFacing && warmth.y <= 0.0 && (finish == ${FINISH.room} || vTrait.z < 0.12);
    float depth = ofRoom ? 0.3 : depthOf(vLocal);
    // No filling is quite even (assumed).
    float uneven = 0.7 + 0.6 * texture(uNoise, vLocal / 5.3 + vState.z).r;
    watts = warmth.x * uSpread * letsOut(depth) * uneven / dot(vPlace[0], vPlace[0]);
    if (warmth.x < 0.0) watts = 0.0;
    float crack = crackOf(vState.w);
#if !defined(BAR)
    if (finish == ${FINISH.solid} && crack > 0.5) watts *= 1.0 + 3.0 * cracked(vec3(0.0), 1.0 + 2.0 * step(2.5, crack), 0.02).r / 0.008;
#endif
    if (isInside) {
      kelvin = warmth.z + (warmth.z - uAirNow.x) * 0.012 * (vLocal.y - 1.6) - 0.1 * watts;
      watts = 0.0;
    } else {
      // Earth has lost its finish on the way here, see OBJECT_VERTEX. Its gloss tells of it.
      bool heavy = finish == ${DECK_FINISH} || finish == ${FINISH.membrane} || (vTrait.x > 0.025 && vTrait.x < 0.035);
      if (finish == ${FINISH.lamp}) watts += 25.0 * vKind.z;
      // Neither is it equally dry, and dry earth lets go of the day sooner (assumed).
      float holds = heavy ? uKinds.z * (0.55 + 0.9 * mix(texture(uNoise, vLocal / 7.1 + vState.z).g, texture(uNoise, vLocal.zyx / 1.7).r, 0.4)) : 0.0;
      // Bands around such a wall, and frames set into it, are nearly as warm. What stands in a niche
      // is not a part of it.
      float touches = max(smoothstep(0.7, 0.4, depth), smoothstep(0.7, 0.85, vTrait.z) * smoothstep(2.0, 1.8, depth));
      holds = max(holds, 0.7 * uKinds.z * uEarthen * touches);
      kelvin = balanced(n.y, open, watts + star, holds, uGroundNow.x);
      if (finish == ${FINISH.soil}) {
        // The soil against a wall is warm at the wall and as cold as the land at its foot.
        float land = groundKelvin(vPosition, planet, normalize(n + vec3(0.0, 0.6, 0.0)), vec3(0.0, 1.0, 0.0), 0.9, open, overhead ? starShadow(vPosition, n) : 1.0);
        kelvin = mix(land, max(kelvin, land), smoothstep(0.0, 1.1, vLocal.y));
        watts *= smoothstep(0.0, 1.1, vLocal.y);
      }
    }
  }
#endif
  outColor = written(kelvin, watts, cover, vPosition, from);
}
`,
  );

/** Colors from cold to warm: the bytes of real cameras in their setting "iron", see decision 0050. */
export const IRON = [
  [0, 17, 24],
  [17, 1, 102],
  [70, 0, 149],
  [117, 0, 166],
  [154, 5, 164],
  [186, 22, 148],
  [211, 42, 115],
  [230, 69, 80],
  [246, 97, 47],
  [255, 127, 16],
  [255, 156, 0],
  [255, 185, 0],
  [255, 210, 16],
  [255, 233, 62],
  [252, 249, 141],
  [244, 255, 255],
] as const;

/** What of its picture a camera makes: grays, iron, or grays with the loss of warmth laid over them. */
export const LOOKS = { white: 0, iron: 1, loss: 2 } as const;
export type HeatLook = keyof typeof LOOKS;

/** The lens, the sensor, and the screen of the camera. */
export const HEAT_FRAGMENT = pruned(/* glsl */ `
precision highp float;
${AIR}
${CLOUDS}
${RAY}
${SKY}
uniform sampler2D uBefore; // what was seen before this eye opened
uniform sampler2D uDrawn; // see BALANCE, with coarser copies
uniform float uShare; // how far this eye has opened, from 0 to 1
uniform vec2 uSensor; // its pixels across and up
uniform vec2 uRange; // kelvin at both ends of the curve
uniform sampler2D uTones; // see range.ts
uniform vec2 uGrain; // kelvin that a pixel errs by, and the temperature for which that holds
uniform float uBeat; // changes from picture to picture
uniform vec3 uClouds; // how much of the sky behind them they close, fourth power of their temperature, height
uniform int uLook;
in vec2 vUv;
layout(location = 0) out vec4 outColor;

const vec3 IRON[${IRON.length}] = vec3[](${IRON.map((color) => `vec3(${color.map((v) => (v / 255).toFixed(3)).join()})`).join()});

/** What the lens draws of a point: a soft spot. The texels of a copy lie as far apart as pixels. */
vec4 softly(int level, float sigma) {
  vec2 size = vec2(textureSize(uDrawn, level));
  vec2 spot = vUv * size - 0.5;
  ivec2 base = ivec2(floor(spot + 0.5));
  vec4 sum = vec4(0.0);
  float all = 0.0;
  for (int y = -2; y <= 2; y++)
    for (int x = -2; x <= 2; x++) {
      ivec2 at = base + ivec2(x, y);
      vec2 off = (vec2(at) - spot) / sigma;
      float w = exp(-0.5 * dot(off, off));
      sum += w * texelFetch(uDrawn, clamp(at, ivec2(0), ivec2(size) - 1), level);
      all += w;
    }
  return sum / all;
}

/** Kelvin of the sky without anything in front of it. There is no star that such a camera sees. */
float skyKelvin(vec3 ray) {
  vec3 from = uEye - uCenter;
  float r = length(from);
  float sine = dot(from, ray) / r;
  float ground = length(uCenter);
  float height = max(r - ground, 0.0);
  float air = exp(-height * uThin.x / uAirShape.y) * airMass(max(sine, 0.0));
  if (sine < 0.0) {
    // From far above, one looks through the rim of the air, down to its lowest point and up again.
    float lowest = max(r * sqrt(max(1.0 - sine * sine, 0.0)) - ground, 0.0);
    air = 2.0 * airMass(0.0) * exp(-lowest * uThin.x / uAirShape.y) - air;
  }
  float clear = fourth(uAirNow.x) * (1.0 - exp(-uAirNow.w * air));
  float base = uClouds.z + uRadius - ground;
  if (uClouds.x > 0.0 && height < base && sine > 0.0) {
    vec3 up = from / r;
    float climb = (base - height) / max(sine, 0.06);
    float there = cloudField(up * r + ray * climb).x * smoothstep(0.0, 0.05, sine);
    clear = mix(clear, max(clear, uClouds.y), there * uClouds.x);
  }
  return sqrt(sqrt(clear));
}

float toneOf(float kelvin) {
  float at = clamp((kelvin - uRange.x) / (uRange.y - uRange.x), 0.0, 1.0);
  return texture(uTones, vec2((at * ${number(TONES)} + 0.5) / ${number(TONES + 1)}, 0.5)).r;
}

float chance(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
/** About as often above 0 as below, mostly within 1. */
float error(vec2 p) { return (chance(p) + chance(p + 71.7) + chance(p + 143.1) - 1.5) * 2.0; }
/** Errors of the pixels of the sensor around this place on the screen. */
float grain(vec2 at, vec2 beat) {
  vec2 cell = floor(at - 0.5);
  vec2 f = smoothstep(0.0, 1.0, at - 0.5 - cell);
  cell += beat;
  return mix(mix(error(cell), error(cell + vec2(1.0, 0.0)), f.x),
    mix(error(cell + vec2(0.0, 1.0)), error(cell + vec2(1.0, 1.0)), f.x), f.y);
}

vec3 colored(float tone) {
  if (uLook != ${LOOKS.iron}) return vec3(tone);
  float at = tone * ${number(IRON.length - 1)};
  int i = min(int(at), ${IRON.length - 2});
  return mix(IRON[i], IRON[i + 1], at - float(i));
}

void main() {
  int level = int(floor(log2(float(textureSize(uDrawn, 0).x) / uSensor.x) + 0.5));
  vec4 sharp = softly(level, 0.85);
  vec4 broad = softly(level + 1, 1.1);
  float sky = skyKelvin(rayAt(vUv)) - uAirNow.x;
  float kelvin = uAirNow.x + sharp.r + (1.0 - sharp.a) * sky;
  float around = uAirNow.x + broad.r + (1.0 - broad.a) * sky;

  // Each pixel errs a little, anew in each picture. Rows and columns err as a whole, and always the
  // same way. Whatever is colder than the ground sends less light, so more of what arrives is error.
  vec2 at = vUv * uSensor;
  float errs = 0.85 * grain(at, vec2(17.0, 59.0) * uBeat)
    + 0.3 * grain(vec2(at.x, 0.5), vec2(3.0, 811.0)) + 0.16 * grain(vec2(0.5, at.y), vec2(977.0, 5.0))
    + 1.6 * (texture(uNoise, vec3(vUv * vec2(0.9, 0.6), 0.37)).r - 0.5);
  float weak = clamp(pow(uGrain.y / max(kelvin, 1.0), 3.0), 0.5, 2.6);
  float usual = uGrain.x * weak;
  // Where few kelvin get many grays, a camera smooths its errors, so that they stay quiet.
  float shown = toneOf(kelvin + usual) - toneOf(kelvin - usual);
  float tone = toneOf(kelvin + errs * usual * min(1.0, 0.016 / max(shown, 1e-4)));
  // The camera draws edges a little sharper than its lens does.
  tone = clamp(tone + 0.28 * (toneOf(kelvin) - toneOf(around)), 0.0, 1.0);

  vec3 color = colored(0.015 + 0.985 * tone);
  if (uLook == ${LOOKS.loss}) {
    // Watts per square meter on a scale of powers: 1 is a red-hot radiator.
    float loss = log(1.0 + max(sharp.g, 0.0) / 5.0) / log(1.0 + 1800.0 / 5.0);
    vec3 warm = mix(vec3(0.62, 0.23, 0.13), mix(vec3(0.93, 0.5, 0.17), vec3(1.0, 0.9, 0.66), smoothstep(0.5, 0.9, loss)), smoothstep(0.2, 0.5, loss));
    color = mix(color * 0.62, warm * (0.55 + 0.6 * tone), smoothstep(0.04, 0.3, loss) * 0.85);
  }
  // First the ordinary picture loses its light and its color. Then the warmest things come up.
  vec3 before = texture(uBefore, vUv).rgb;
  float closes = smoothstep(0.0, 0.6, uShare);
  before = mix(before, vec3(0.22 * dot(before, vec3(0.299, 0.587, 0.114))), closes);
  float comes = smoothstep(0.0, 0.35, (uShare - 0.06) / 0.94 * 1.35 - (1.0 - tone));
  color = mix(before, color, comes);
  outColor = vec4(color, dot(color, vec3(0.299, 0.587, 0.114)));
}
`);

/** Everything that people built, with one shader for outside and inside. */

import { SKIN } from '../../core/planet/showers.ts';
import { DUG_EDGE } from '../lookout.ts';
import { FLOOR_LEFT, LAST_UNWALLED, MARK_CHOICES, MARK_PLACES, TONE_ROOM } from '../marks.ts';
import { BED_STEPS, BED_UNIT, WRECK_STEPS } from '../neglect.ts';
import { EASE, STEPS } from '../objects/raising.ts';
import { BAR_MOST, SOILED_MOST, SPILL_MOST } from '../objects/corners.ts';
import { BROWN_LOAM, FINISH } from '../objects/model.ts';
import { DYE_STEP, DYES } from '../objects/people.ts';
import { RAISED_ROW } from '../raised.ts';
import { MAX_VENTS } from '../vents.ts';
import { DECK_FINISH } from '../objects/shape.ts';
import { AIR, LAY, LIGHT } from './air.ts';
import { MOTION } from './motion.ts';
import { FIND_KEY } from './night-light.ts';
import { NEAR_AIR, RAY } from './passes.ts';
import { RIDING } from './riding.ts';
import { ROCK } from './rock.ts';
import { DECK } from './deck.ts';
import { BLACKENED, CRACK_LINE, SETTLED_MAP } from './settled.ts';
import { GROUND } from './terrain.ts';
import { ifAnswers } from '../wet-switch.ts';

/** Reads the packed number of `src/view/neglect.ts`, and lets wrecks give way. */
const WEAR = /* glsl */ `
/** Neglect in x and wreckage in y, both from 0 to 1. */
vec2 wearOf(float packed) {
  packed = mod(packed, ${BED_UNIT.toFixed(1)});
  float steps = floor(packed * 0.5 + 1e-4);
  return vec2(packed - 2.0 * steps, steps / ${WRECK_STEPS.toFixed(1)});
}
/** Plants that are straw in x, plants that are cut in y, and frost on the walls in z, from 0 to 1. */
vec3 coatOf(float packed) {
  float steps = floor(packed / ${BED_UNIT.toFixed(1)} + 1e-4);
  vec3 digits = floor(steps / vec3(1.0, ${(BED_STEPS + 1).toFixed(1)}, ${((BED_STEPS + 1) ** 2).toFixed(1)}) + 1e-4);
  return mod(digits, ${(BED_STEPS + 1).toFixed(1)}) / ${BED_STEPS.toFixed(1)};
}
/**
 * Where a wreck sags and leans. Long shells have corners only at their ends,
 * so the sag changes evenly along z, and parts of one shell stay together.
 */
vec3 slumped(vec3 p, float wreck, float seed) {
  float high = max(p.y, 0.0);
  float side = seed * 2.0 - 1.0;
  float sag = 0.12 + 0.006 * p.z * sign(side) + 0.07 * sin(p.x * 0.55 + seed * 19.0);
  p.y -= high * wreck * clamp(sag, 0.0, 0.34);
  p.x += high * wreck * 0.12 * side;
  p.z += high * wreck * 0.05 * sin(seed * 31.0);
  return p;
}
`;

/** Place and choices of a mark, as the shader needs them. */
const mark = (name: keyof typeof MARK_PLACES): string =>
  `${MARK_PLACES[name].toFixed(1)}, ${MARK_CHOICES[name].toFixed(1)}`;

/** Reads the packed marks of `src/view/marks.ts`. */
const MARKS = /* glsl */ `
/** The tone of its paint. What the past has left on a structure lies above it. */
float toneOf(float packed) { return mod(packed, ${TONE_ROOM.toFixed(1)}); }
/** One of the marks: its place in the number, and how many choices it has. */
float markOf(float packed, float place, float choices) {
  return mod(floor(floor(packed / ${TONE_ROOM.toFixed(1)} + 1e-4) / place + 1e-4), choices);
}
bool isTakenApart(float packed) { return markOf(packed, ${mark('takenApart')}) > 0.5; }
bool isBurned(float packed) { return markOf(packed, ${mark('burned')}) > 0.5; }
/** 0 without a crack, 1 or 3 with an open one, and 2 or 4 with a closed one. From 3 on, it runs across. */
float crackOf(float packed) { return markOf(packed, ${mark('crack')}); }
/** How much of a building stands, from 0 to 1. */
float builtOf(float packed) {
  float missing = markOf(packed, ${mark('unbuilt')});
  return missing > ${LAST_UNWALLED}.5 ? 1.0 : 1.0 - missing / ${LAST_UNWALLED}.0;
}
/** How much there is of what is around the walls of a whole one, from 0 to 1. See Shown.apron. */
float apronOf(float packed) {
  float missing = markOf(packed, ${mark('unbuilt')}) - ${LAST_UNWALLED}.0;
  return 1.0 - max(missing, 0.0) / ${(MARK_CHOICES.unbuilt - 1 - LAST_UNWALLED).toFixed(1)};
}
/** People take a building apart from the top down. This high it still stands, in meters. */
float leftOf(float wreck) { return ${FLOOR_LEFT.toFixed(2)} * exp2(5.0 * (1.0 - wreck)); }
/** Soil that lay on a roof has nothing below it any more. It slides in behind the low walls, and below the floor. */
float slidIn(float high, float left) {
  return high < left ? high : max(left - 2.0 * (high - left), -1.0);
}
uniform vec3 uSize; // width, height, and depth of the whole object, in meters
`;

/** Only corners know about it. */
const GOING_UP = /* glsl */ `
uniform vec4 uWalls; // the left, back, right, and front of what cloth has to cover, in meters
/**
 * Where a corner is while work goes on around the walls. Soil rises first. What reaches out beyond
 * the walls, such as a stay, lies against them until people pull it out. What stands farther away,
 * such as a fence, goes there below the ground and rises in its place.
 */
vec3 putOut(vec3 p, bool isSoil, float apron) {
  if (isSoil) return vec3(p.x, p.y * smoothstep(0.0, 0.5, apron), p.z);
  float way = smoothstep(0.5, 1.0, apron);
  vec2 taken = clamp(p.xz, uWalls.xy, uWalls.zw);
  if (distance(taken, p.xz) < 1.5) return vec3(mix(taken, p.xz, way), p.y).xzy;
  float below = smoothstep(0.0, 0.3, way) * (1.0 - smoothstep(0.6, 1.0, way));
  return vec3(mix(taken, p.xz, smoothstep(0.3, 0.6, way)), mix(p.y, -0.5, below)).xzy;
}
in vec4 origin; // where a corner comes from that goes up in its turn, and when. The last is 1 for all others
#define EASE ${EASE}
/**
 * Where a corner is while a building goes up. The walls rise to their full height first. What lies
 * flat between them, as a roof does, waits on the floor and is lifted into its place at the end.
 * People heap soil on it last of all. Nothing jumps on the way, and no pixel has to be thrown away.
 */
vec3 goingUp(vec3 p, float flatness, bool isSoil, float built) {
  // Its part has a turn of its own, see raising.ts.
  if (origin.w < 0.0) {
    float begins = floor(-origin.w) / ${STEPS}.0;
    float share = clamp((built - begins) / fract(-origin.w), 0.0, 1.0);
    // It sets out and comes to rest softly, and moves evenly in between, as eased() does.
    float early = min(share, EASE);
    float late = max(share - 1.0 + EASE, 0.0);
    float even = clamp(share - EASE, 0.0, 1.0 - 2.0 * EASE);
    float raised = ((early * early - late * late) / (2.0 * EASE) + even + late) / (1.0 - EASE);
    // Before that, all of it is one place far below the ground, where nobody sees it.
    return share > 0.0 ? mix(origin.xyz, p, raised) : vec3(0.0, -4000.0, 0.0);
  }
  float lift = smoothstep(0.7, 1.0, built);
  if (isSoil) return vec3(p.x, p.y * lift, p.z);
  float walls = uSize.y * min(1.0, built / 0.7);
  vec2 out4 = pow(abs(p.xz) / max(uSize.xz * 0.5, vec2(0.1)), vec2(4.0));
  // The layers of a printed wall are flat on top as well, but they stand along the edge.
  float inside = 1.0 - smoothstep(0.7, 0.84, pow(out4.x + out4.y, 0.25));
  float lies = min(p.y, min(walls, 0.2 + 0.02 * p.y));
  p.y = mix(min(p.y, walls), mix(lies, p.y, lift), smoothstep(0.45, 0.6, flatness) * inside);
  return p;
}
`;

/**
 * How a lamp looks to an eye that has learned to tell the tones of thick air apart. What lies out
 * there needs that contrast. A window has enough of its own, and would burn out to one white.
 */
const SEEN = /* glsl */ `
uniform vec3 uLampSeen; // light that contrast leaves as it is, how much of the rest to take back, and the share of it that a pane shows on a dull day
/** Share that is left of light from a lamp, by how strong it is in units of \`uWindowLight\`. */
float lampSeen(float light) { return min(1.0, pow(uLampSeen.x / max(light, 1e-4), uLampSeen.y)) * uLampSeen.z; }
`;

const LAMPS = /* glsl */ `
${SEEN}
/** Slivers of a plain mesh can have corners that face opposite ways. */
vec3 unit(vec3 v) { return dot(v, v) > 1e-8 ? normalize(v) : vec3(0.0, 1.0, 0.0); }
uniform sampler2D uLit;
#ifdef HOSTED
uniform sampler2D uPlaces; // place in the world and room of each lamp around a guest
uniform float uFirstGuest;
vec4 lampAt(int i, int row) { return texelFetch(uPlaces, ivec2(i, row - int(uFirstGuest)), 0); }
#else
uniform vec4 uLamps[8]; // place, room
uniform vec4 uLampShape[8]; // color, half the length of a row
vec4 lampAt(int i, int row) { return uLamps[i]; }
#endif
/** How bright a room looks whose lamps give so much light together. */
float roomLevelOf(float sum) { return sum > 1.0 ? 1.0 + 0.35 * log(sum) : sum; }
/** The same, with all lamps that burn in it. */
float roomLevel(int room, int row) {
  float sum = 0.0;
  for (int i = 0; i < 8; i++)
    if (int(lampAt(i, row).w + 0.5) == room) sum += texelFetch(uLit, ivec2(i, row), 0).r;
  return roomLevelOf(sum);
}
`;

/**
 * Bars such as ropes and rails are drawn twice, and each pixel shows one of the two: thick ones
 * as part of the scene, and thin ones as soft lines over the finished scene and its air.
 */
const BARS = /* glsl */ `
#define NEAR 1
#define FAR 2
`;

/** People bring their own colors: skin, hair, top, and trousers, in one packed number. */
const DYE = /* glsl */ `
const vec3 DYES[${DYES.length * DYE_STEP}] = vec3[](${DYES.flatMap((list) =>
  Array.from(
    { length: DYE_STEP },
    (_, i) => `vec3(${list[i % list.length]!.map((v) => v.toFixed(4)).join()})`,
  ),
).join()});
vec3 dyeOf(int part, float packed) {
  int choice = (int(packed + 0.5) >> (part * ${Math.log2(DYE_STEP)})) & ${DYE_STEP - 1};
  return DYES[part * ${DYE_STEP} + choice];
}
`;
/** The gloss by which the fragments of a wall of earth know it. Nothing else has just this one. */
const EARTHEN = 'const float EARTHEN = 0.0305;';

/** Gloss of the dyed cloth of people, as that of any other cloth that was designed. */
const CLOTH_GLOSS = '0.096';

export const OBJECT_VERTEX = /* glsl */ `
${BARS}
precision highp float;
${EARTHEN}
uniform vec4 uAirShape; // see \`AIR\`
uniform mat4 modelViewMatrix;
uniform mat4 modelMatrix;
uniform mat4 projectionMatrix;
${LAMPS}
in vec3 position;
in vec4 normal; // direction, share of the light around that arrives
in vec4 paint; // square roots of the color, finish
in vec4 trait; // gloss, room, height up to which soil clings, square root of the radius of a bar
in mat4 instanceMatrix;
in vec4 state; // row of the light table and how high the copy stands above the ground, packed neglect, dust, tone (2 on a heap) with the marks of the past above it, or the colors of a person
out vec3 vPosition;
// Where a triangle does not reach the middle of a pixel, \`centroid\` keeps these from being made up
// beyond its edge. A far house would flash white there.
centroid out vec3 vNormal;
out vec3 vLocal;
flat out mat4x3 vPlace;
centroid out vec3 vColor;
flat out vec3 vKind; // finish, room, how bright the room is
centroid out vec4 vTrait; // gloss, height up to which soil clings, share of the light around, lamp light from outside
flat out vec4 vState;
#ifdef BAR
out vec3 vAxis; // nearest point on the middle line of a bar
out vec4 vBar; // drawn radius, size of a pixel, share that is really covered, radius in pixels
#endif
uniform vec3 cameraPosition;
uniform float uPixelsPerRadian;
uniform vec3 uLens;
uniform vec3 uPlain;
uniform float uOutside; // room of the lamps outside, or -1
uniform float uSuited; // 1 for people in suits, and 2 for those of a look whose colors are their own
uniform vec2 uHood; // number of the joint that carries the hood, and where it begins on who sits
uniform vec3 uDyes[2]; // of the suits here: the usual one, and the other
${WEAR}
${MARKS}
${GOING_UP}
${LAY}
${MOTION}
${RIDING}
${DYE}
#if !defined(BAR) && !defined(FILM) && !defined(HOSTED)
#define SOILED
${SETTLED_MAP}
#endif
/** The dye of a household. One in four prefers the other one, and its suits are faded alike. */
vec3 dyeFor(float luck) {
  float faded = fract(luck * 7.0);
  return mix(luck > 0.75 ? uDyes[1] : uDyes[0], vec3(0.6, 0.5, 0.36), 0.05 + 0.2 * faded);
}
/**
 * The cloth of a suit in its dye. Canvas is the only thing on it that is light and a little yellow.
 * \`luck\` tells who wears it.
 */
vec3 dyed(vec3 paint, float luck) {
  float yellow = paint.b / max(paint.r, 1e-3);
  float cloth = smoothstep(0.1, 0.22, paint.r) * smoothstep(0.36, 0.46, yellow) * smoothstep(0.84, 0.74, yellow);
  vec3 dye = dyeFor(luck);
  // Folds and seams keep the shade that the design gave them.
  return mix(paint, dye * paint.r / 0.81, cloth);
}
void main() {
  vec2 wear = wearOf(state.y);
#ifdef HOSTED
  const bool takenApart = false;
#else
  bool takenApart = isTakenApart(state.w);
#endif
  vec3 here = position;
  vec3 n = unit(normal.xyz);
  moved(here, n);
  vec3 at = here;
  int finish = int(paint.a * 255.0 + 0.5);
  bool earth = finish == ${FINISH.earth};
  bool deck = finish == ${DECK_FINISH};
  if (earth || deck) finish = ${FINISH.solid};
  float room = floor(trait.y * 255.0 + 0.5);
  float bar = trait.w * trait.w * ${BAR_MOST};
  if (finish == 1 && (uAirShape.w > 0.5 || uAfloat.z > 0.5)) {
    // There is no soil on a deck.
    at = vec3(0.0);
  } else if (finish == 1) {
    // Wind heaps soil higher against walls that nobody clears. A roof of soil stays on its walls.
    float lee = 0.5 + 0.5 * sin(here.x * 0.45 + here.z * 0.6 + state.z * 40.0);
    float heap = 1.0 + wear.x * (0.1 + 0.25 * lee) * (1.0 - smoothstep(1.0, 2.5, here.y));
    at.y *= heap;
    n.y /= heap;
    if (wear.y > 0.0 && takenApart) {
      float left = leftOf(wear.y);
      if (at.y > left) n = normalize(vec3(-2.0, 1.0, -2.0) * n);
      at.y = slidIn(at.y, left);
    } else if (wear.y > 0.0) {
      at = slumped(at, wear.y, state.z);
    }
  } else if (wear.y > 0.0 && !takenApart) {
    vec3 a = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 b = cross(n, a);
    at = slumped(here, wear.y, state.z);
    vec3 alongA = slumped(here + a * 0.05, wear.y, state.z) - at;
    vec3 alongB = slumped(here + b * 0.05, wear.y, state.z) - at;
    n = normalize(cross(alongA, alongB));
  }
#ifndef HOSTED
  float built = builtOf(state.w);
  float apron = apronOf(state.w);
#ifdef BAR
  if (built < 1.0) at = goingUp(at, 0.0, false, built);
  if (apron < 1.0) at = putOut(at, false, apron);
#else
  if (built < 1.0) at = goingUp(at, abs(n.y), finish == 1, built);
  if (apron < 1.0) at = putOut(at, finish == 1, apron);
#endif
#endif
#ifdef BAR
  vec3 middle = at - n * bar;
  vAxis = (instanceMatrix * vec4(middle, 1.0)).xyz;
  float away = distance(ridden(instanceMatrix[3].xz, vAxis), cameraPosition);
  float pixel = away / uPixelsPerRadian;
  vBar = vec4(bar, pixel, 1.0, bar / pixel);
#if BAR == FAR
  // A bar thinner than a pixel would break into dashes, so it stays as wide and turns faint.
  // So does one that the lens is not focused on.
  float off = uLens.x * abs(1.0 / away - uLens.y);
  float wide = max(bar, max(0.5, off) * pixel);
  vBar.x = wide + 0.5 * pixel;
  vBar.z = bar / wide;
  at = middle + n * vBar.x;
#endif
#endif
  vec4 world = instanceMatrix * vec4(at, 1.0);
  // Some stones and rising walls are pressed flat. Their sides then face farther up, not down.
  mat3 turned = mat3(instanceMatrix);
  vec3 sizes = vec3(dot(turned[0], turned[0]), dot(turned[1], turned[1]), dot(turned[2], turned[2]));
  vNormal = normalize(turned * (n / max(sizes, 1e-6)));
#ifdef SOILED
  // Their steps know the open ground. This is what wind and feet have made of it since.
  if (isAfoot()) world.y += settledLift(instanceMatrix[3].xz);
#endif
  if (finish == 1 && uLayHalf > 0.0) {
    // Soil lies on the ground as it is, uphill and downhill.
    float lies = instanceMatrix[3].y;
    world.y += layAt(world.xz, lies) - layAt(instanceMatrix[3].xz, lies);
    vec2 e = vec2(2.5, 0.0);
    vec2 fall = vec2(layAt(world.xz + e.xy, lies) - layAt(world.xz - e.xy, lies),
      layAt(world.xz + e.yx, lies) - layAt(world.xz - e.yx, lies)) / 5.0;
    vNormal -= vec3(fall.x, 0.0, fall.y) * max(vNormal.y, 0.0);
#ifdef SOILED
    // Wind and feet have shaped the ground around it since. A thin skirt disappears below that,
    // and a bank stands in it.
    float bank = smoothstep(0.1, 0.6, at.y);
    world.y += settledLift(world.xz) * (1.0 - bank) - 0.25 * (1.0 - bank);
#endif
  }
  vPosition = world.xyz;
  vLocal = position;
  vPlace = mat4x3(instanceMatrix);
  vColor = paint.rgb * paint.rgb;
#ifdef HOSTED
  if (finish >= ${FINISH.skin}) {
    vColor *= dyeOf(finish - ${FINISH.skin}, state.w);
    finish = ${FINISH.room};
  }
#endif
  float worn = 0.0;
  bool isCloth = false;
#ifndef HOSTED
  if (uSuited > 1.5 && finish >= ${FINISH.skin}) {
    // The cloth of the household, or the color that somebody brings along. Skin and hair are behind a
    // pane, so they are lit like a room.
    int part = finish - ${FINISH.skin};
    vec3 dye = part == 2 ? dyeFor(fract(state.z)) : dyeOf(min(part, 2), floor(state.z));
    // The colors of clothes were mixed for the bright lamps of a room. By day they would all be brown.
    if (part == 3) dye = max(mix(vec3(dot(dye, vec3(0.3333))), dye, 1.12) * 1.4, vec3(0.01));
    vColor *= dye;
    isCloth = part > 1;
    finish = part < 2 ? ${FINISH.room} : ${FINISH.solid};
    // The lamp of the helmet shines down on it.
    vec3 toLamp = uLamps[0].xyz - at;
    if (part > 1 && uOutside >= 0.0)
      worn = 0.2 * max(dot(n, normalize(toLamp)), 0.0) / (dot(toLamp, toLamp) + 0.06);
  }
#endif
  // The hood keeps the color of its canvas, so that a head can be told from a back.
  if (uSuited > 0.5 && uSuited < 1.5 && finish == 0 && abs(joint.x - uHood.x) > 0.5 && position.y < uHood.y) vColor = dyed(vColor, state.z);
  vKind = vec3(float(finish), room, finish == 3 || finish == 4 || finish == 6 ? roomLevel(int(room + 0.5), int(state.x + 0.5)) : 0.0);
  float spill = finish == 0 || finish == 1 ? trait.y * trait.y * ${SPILL_MOST}.0 : 0.0;
  vTrait = vec4(trait.x, trait.z * ${SOILED_MOST}, max(normal.w, 0.0),
    spill + worn > 0.0 && uOutside >= 0.0 ? (spill + worn) * roomLevel(int(uOutside + 0.5), int(state.x + 0.5)) : 0.0);
  // For what is indoors, this says how free it stands. Outside, it would make cloth shine.
  if (isCloth) vTrait.x = ${CLOTH_GLOSS};
  if (deck) vKind.x = ${DECK_FINISH}.0;
  if (earth) {
    // Whoever built this wall took the soil that lay here.
    vColor *= mix(vec3(1.0), min(uPlain / vec3(${BROWN_LOAM.join()}), vec3(4.0)), trait.x);
    vTrait.x = EARTHEN;
  }
  // It stands on dug soil, and has brought some of it along.
  if (finish == 1 && toneOf(state.w) > 1.5) vTrait.x = 1.0;
  vState = state;
  // Below 0 on people, who brush off the dust that stays on homes. Their suits tell them apart.
  if (uSuited > 0.5) vState.z = -fract(state.z) - 0.001;
#ifdef HOSTED
  // People bear no marks, and their colors are done.
  vState.w = 1.0;
#endif
  // Light and shade belong to the town at rest. Only where it is seen moves.
  world.xyz = ridden(instanceMatrix[3].xz, world.xyz);
  gl_Position = projectionMatrix * modelViewMatrix * world;
}
`;

/** What `OBJECT_FRAGMENT` needs to let water run over things and lie on them. See `wet-switch.ts`. */
const RUNNING = /* glsl */ `
float imaged = 0.0; // share of this pixel whose mirror image the picture itself adds, see WATER_MARK
#ifndef BAR
uniform vec4 uRain; // see \`RAINED\`
/**
 * Water on its way down a roof or a wall, which gathers into threads. Each of them wanders, some join,
 * and fresh water comes down in surges with a thick head. Tells how steeply a thread bulges to the side,
 * how much of the pixel it takes, and how much of that is a surge. \`steep\` is the sine of the slope,
 * \`much\` the share of the most that runs off, and \`foot\` how wide a pixel is there, in meters.
 */
vec3 threads(vec3 n, float steep, float much, float foot) {
  // Each tile lies a little differently, so a thread follows the axes of the building and not the tile.
  vec3 from = vLocal * length(vPlace[0]);
  vec3 falls_ = n * mat3(vPlace);
  bool byX = abs(falls_.x) > abs(falls_.z);
  float along = byX ? from.z : from.x;
  float down = 0.8 * (byX ? sign(falls_.x) * from.x : sign(falls_.z) * from.z) - 0.6 * from.y;
  // A thread runs at about half a meter per second down a steep roof on Earth. The seconds of \`uRain\`
  // pass faster where weight is greater, as they do for small waves.
  float speed = 0.9 * sqrt(steep);
  vec3 sum = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    float wide = k == 0 ? 0.36 : 0.17;
    float bends = textureLod(uNoise, vec3(along / 2.9, down / 4.3, 0.37 + 0.4 * float(k)), 0.0).r
      + 0.4 * textureLod(uNoise, vec3(along / 0.9, down / 1.1, 0.71), 0.0).g - 0.7;
    float at = along / wide + 2.6 * bends;
    float lane = floor(at);
    vec4 lot = fract(sin(vec4(1.0, 2.0, 3.0, 4.0) * (lane * 12.99 + 31.7 * float(k)) + vState.z * 40.0) * 4375.85);
    if (lot.x > 0.3 + 0.5 * much) continue;
    float off = (at - lane - 0.5 - 0.4 * (lot.y - 0.5)) * wide;
    float since = fract(uRain.z * speed * (0.7 + 0.6 * lot.z) / 1.9 - down / 1.9 + lot.w * 9.0);
    float surge = smoothstep(0.0, 0.05, since) * exp(-3.5 * since);
    float half_ = wide * (0.05 + 0.07 * lot.y + 0.09 * surge) * (0.6 + 0.4 * much);
    float soft = max(0.5 * foot, 0.3 * half_);
    float takes = smoothstep(half_ + soft, half_ - soft, abs(off)) * min(1.0, 2.0 * half_ / foot);
    takes *= (0.45 + 0.55 * surge) * smoothstep(0.0, 0.3, much);
    if (takes > sum.y) sum = vec3(clamp(off / half_, -1.0, 1.0) * takes, takes, surge);
  }
  return sum;
}
/** How deep water stands on a level thing where it lies, from 0 to 1. No deck and no roof is quite even. */
float shallowsAt(vec3 p, float full) {
  // The noise repeats like tiles, but a cut through it at a slant does not.
  vec3 at = vec3(p.x, p.y + 0.618 * p.x - 0.414 * p.z, p.z);
  float low = 0.55 * texture(uNoise, at / 7.9).r + 0.3 * texture(uNoise, at.zyx / 2.7).g + 0.15 * texture(uNoise, at / 0.83).b;
  return smoothstep(0.6, 0.67, low + 0.17 * full);
}
#endif
`;
/** The way that rain comes from is longer than 1 by how much runs off the roofs, see `Rainfall.hold`. */
const ROOFS = /* glsl */ `  float runsOff = length(uRainUp.xyz) - 1.0;
  vec3 rainUp = uRainUp.xyz / (1.0 + runsOff);
  // The first of it lies in the soil, see \`waterAfter\`. Roofs and decks hold nothing in themselves.
  if (finish != 1) lain = max(lain - ${SKIN.toFixed(1)}, 0.0);
  // Whatever slopes is dry again long before the ground.
  if (finish != 1) lain *= mix(1.0, mix(0.25, 1.0, smoothstep(0.0, 0.2, runsOff)), smoothstep(0.995, 0.94, level));
`;
const SHEDS = /* glsl */ `#ifndef BAR
    float steep = sqrt(max(1.0 - level * level, 0.0));
    // The sides of a raft and its kerb get water from all of the deck, and no threads.
    if (runsOff > 0.01 && steep > 0.1 && level > -0.05 && away < 90.0 && finish != 3 && finish != 4
      && (uAfloat.z < 0.5 || aboveGround(vPosition) > 0.6)) {
      vec3 runs_ = threads(n, steep, runsOff, away / uPixelsPerRadian);
      // Little of it reaches a wall, and nothing what stands below a roof.
      runs_.yz *= smoothstep(0.35, 0.7, vTrait.z) * mix(0.55, 1.0, smoothstep(0.1, 0.4, level));
      // Water that runs is rough and catches light from all sides.
      color = mix(color * (1.0 - 0.25 * runs_.y), vec3(0.6, 0.62, 0.63), runs_.y * (0.12 + 0.5 * runs_.z));
      gloss = max(gloss, runs_.y);
      n = normalize(n + vec3(-n.z, 0.0, n.x) / max(length(n.xz), 1e-4) * 0.55 * runs_.x);
    }
#endif
`;
const MIRRORS = /* glsl */ `#ifndef BAR
  // What lies level holds water: a skin of it where it runs off, and more in the lowest places.
  // \`COMPOSE_FRAGMENT\` adds what it mirrors, out of the picture itself.
  if (level > 0.995 && finish != 1 && finish != 5 && (lain > 0.0 || soaks > 0.0)) {
    float full = smoothstep(0.3, 5.0, lain);
    float stands = shallowsAt(vPosition, max(full, 0.8 * soaks));
    float open_ = max(smoothstep(0.42, 0.75, vTrait.z) * (1.0 - exp(-lain / 0.5)), soaks);
    // While it rains, the skin covers nearly all of it, and only what stands out of the grain breaks it.
    float skin_ = mix(0.3, 0.72, max(full, smoothstep(0.0, 0.3, runsOff))) * (0.75 + 0.5 * texture(uNoise, vPosition / 0.43).g);
    skin_ = min(skin_, 0.8);
    imaged = smoothstep(0.995, 0.999, level) * open_ * max(skin_, 0.97 * stands);
    color *= 1.0 - 0.3 * open_ * stands;
  }
#endif
`;
const MARKED = `
  if (imaged > 0.01) outColor.a = 1.0 + WATER_MARK + min(imaged, 1.0);`;

export const OBJECT_FRAGMENT = /* glsl */ `
// Heaped soil is wet as the ground is.
#define WETTED
precision highp float;
precision highp sampler2DShadow;
${EARTHEN}
${AIR}
${LIGHT}
${GROUND}
${ROCK}
${BARS}
#if defined(BAR) && BAR == FAR
${RAY}
${NEAR_AIR}
uniform sampler2D uDepth;
uniform vec3 uForward;
#endif
${LAMPS}
${RIDING}
uniform float uPixelsPerRadian;
uniform vec4 uTrain; // the sea as in \`SURF\`, all 0 without one
uniform vec4 uRun;
uniform vec4 uSpray;
uniform vec4 uIce;
uniform vec4 uSoil; // share of the second soil at the settlement, and its slope per meter; meters that the sea has fallen
uniform vec4 uRainUp; // way that rain comes from, and the water that it has left, in mm, and 1000 more for each 63rd by which its cloud has closed the sky
in vec3 vPosition;
centroid in vec3 vNormal;
in vec3 vLocal;
flat in mat4x3 vPlace;
centroid in vec3 vColor;
flat in vec3 vKind;
centroid in vec4 vTrait;
flat in vec4 vState;
#ifdef BAR
in vec3 vAxis;
in vec4 vBar;
#endif
layout(location = 0) out vec4 outColor;

${MARKS}
${WEAR}
// Read from the state again, because a card has to store all that passes from a corner to a pixel.
vec4 aging; // neglect, wreckage, straw, cut plants
float hoar; // frost on the walls

float grayOf(vec3 color) { return dot(color, vec3(0.3, 0.55, 0.15)); }

/** How high the foot of this copy stands above the ground, in meters. See raised.ts. */
float standsAt() { return (vState.x - floor(vState.x + 0.5)) * ${RAISED_ROW.toFixed(1)}; }

/** Whether people have carried this part of a building away. The walls go sheet by sheet. */
bool isCarriedOff() {
  if (aging.y <= 0.0 || int(vKind.x + 0.5) == 1 || !isTakenApart(vState.w)) return false;
  float luck = fract(sin(dot(floor(vLocal.xz / 1.4 + vState.z * 7.0), vec2(12.99, 78.23))) * 4375.85);
  return vLocal.y > leftOf(aging.y) * (0.95 + 0.25 * luck);
}

${BLACKENED}
#ifndef HOSTED
uniform vec4 uVents[${MAX_VENTS}]; // x, top, z, and half the width of each opening, 0 without one
#endif
float luckOf(float i, float seed) { return fract(sin(i * 12.99 + seed * 78.23) * 4375.85); }
#if defined(FILM) && !defined(HOSTED)
/**
 * How a pane has broken: whether nothing is left here, and how much a crack shows. Something hit it
 * at one point. From there, cracks run out in straight lines. Between them, splinters hold on to the
 * frame and point back to where it was hit.
 */
vec2 brokenAt(float much, float pixel) {
  vec4 row = vec4(0.0);
  float nearest = 1e3;
  for (int i = 0; i < ${MAX_VENTS}; i++) {
    float off = uVents[i].w > 0.0 ? length(vLocal.xz - uVents[i].xz) - uVents[i].w : 1e3;
    if (off < nearest) { nearest = off; row = uVents[i]; }
  }
  if (row.w <= 0.0) return vec2(0.0);
  // A long row of panes was hit more than once.
  float hits = max(1.0, floor(row.w / 1.7));
  float wide = 2.0 * row.w / hits;
  float along = vLocal.x + vLocal.z - row.x - row.z + row.w;
  float cell = clamp(floor(along / wide), 0.0, hits - 1.0);
  float seed = vState.z + 0.37 * cell;
  vec2 to = vec2(along - wide * (cell + 0.2 + 0.6 * luckOf(1.0, seed)), vLocal.y - row.y + 0.35 + 0.5 * luckOf(2.0, seed));
  float r = length(to);
  // Eleven cracks at uneven angles. The place lies between two of them.
  float turn = 11.0 * (atan(to.y, to.x) / (2.0 * PI) + 0.5);
  float close = floor(turn + 0.5);
  float line = close + 0.7 * (luckOf(mod(close, 11.0), seed + 0.1) - 0.5);
  float beyond = turn < line ? close - 1.0 : close + 1.0;
  float other = beyond + 0.7 * (luckOf(mod(beyond, 11.0), seed + 0.1) - 0.5);
  float share = (turn - line) / (other - line);
  float first = mod(min(close, beyond), 11.0);
  // The tip of the splinter between them, and how far the pane is gone along both cracks.
  float at = 0.25 + 0.5 * luckOf(first, seed + 0.2);
  if (turn < line) at = 1.0 - at;
  float size = much * (0.6 + 0.6 * luckOf(3.0, seed));
  float tip = size * (0.1 + 0.55 * luckOf(first, seed + 0.3));
  float gone = size * (0.45 + 0.9 * luckOf(mod(share < at ? close : beyond, 11.0), seed + 0.4));
  float edge = share < at ? share / at : (1.0 - share) / (1.0 - at);
  // The inverse of a distance changes evenly along a straight line.
  float rim = 1.0 / mix(1.0 / gone, 1.0 / max(tip, 0.02), edge);
  float off = r * min(abs(share), abs(1.0 - share)) * abs(other - line) * 2.0 * PI / 11.0;
  float run = size * (0.9 + 1.6 * luckOf(mod(share < 0.5 ? close : beyond, 11.0), seed + 0.5));
  float width = max(0.003, 0.7 * pixel);
  float crack = smoothstep(width, 0.3 * width, off) * smoothstep(run, 0.7 * run, r) * min(1.0, 0.004 / width);
  // Broken edges catch the light.
  float glint = smoothstep(2.5 * width, 0.0, r - rim) * min(1.0, 0.008 / width);
  return vec2(step(r, rim), max(crack, glint));
}
#endif
#if !defined(BAR) && !defined(FILM) && !defined(HOSTED)
/**
 * What a fire has left on the walls. Black smoke flew out of every opening to all sides. The cloth
 * between the ribs is burned away, and behind it, it is dark.
 */
vec3 sooted(vec3 color, float nook) {
  vec4 rough = texture(uNoise, vLocal / vec3(2.7, 4.6, 2.7));
  vec4 lumps = texture(uNoise, vLocal / 6.1 + vState.z);
  float black = 0.0;
  for (int i = 0; i < ${MAX_VENTS}; i++) {
    vec4 vent = uVents[i];
    if (vent.w <= 0.0) continue;
    float above = max(vLocal.y - vent.y, 0.0);
    float aside = max(length(vLocal.xz - vent.xz) - vent.w, 0.0);
    black = max(black, smoothstep(1.0, 0.12, length(vec2(aside, above)) / (1.6 + 3.0 * rough.g)));
  }
  color = blackened(color, black);
  // Ribs and frames stand. Close to them, the cloth has shrunk and holds on.
  float cloth = smoothstep(0.24, 0.32, grayOf(vColor));
  float eaten = 1.5 * (lumps.r - 0.5) + 0.5 * (rough.r - 0.5) + 0.8 * (0.24 - nook) + 0.3 * black;
  color = mix(color, color * vec3(0.16, 0.11, 0.08), cloth * smoothstep(-0.12, 0.03, eaten));
  return mix(color, vec3(0.006), cloth * smoothstep(0.03, 0.06, eaten));
}
${CRACK_LINE}
/** The crack of a quake in a wall or a roof, or the dark seam with which people have closed it. */
vec3 cracked(vec3 color, float crack, float pixel) {
  vec2 on = crack > 2.5 ? vec2(-vLocal.z, vLocal.x) : vLocal.xz;
  // It wanders on its way up the wall, and begins where the ground has torn.
  float climbs = 2.4 * (textureLod(uNoise, vec3(vLocal.y / 9.0, 0.4, vState.z), 0.0).r
    - textureLod(uNoise, vec3(0.0, 0.4, vState.z), 0.0).r);
  // The crack is a sheet through the house, and shows where it cuts a wall. A wall that lies along the
  // sheet does not tear: there the cut would spread out into rings and blots.
  vec3 out_ = normalize(cross(dFdx(vLocal), dFdy(vLocal)));
  float cuts = sqrt(max(1.0 - pow(crack > 2.5 ? out_.z : out_.x, 2.0), 0.0));
  float off = abs(on.x - crackLine(on.y, vState.z) - climbs) / max(cuts, 0.2);
  bool closed = mod(crack, 2.0) < 0.5;
  float uneven = textureLod(uNoise, vLocal / 1.9, 0.0).g;
  float half_ = closed ? 0.11 + 0.1 * uneven : 0.015 + 0.1 * uneven;
  float edge = max(pixel, 0.02);
  float line = (1.0 - smoothstep(half_ - edge, half_ + edge, off)) * min(1.0, half_ / edge + 0.25)
    * smoothstep(0.45, 0.7, cuts);
  return mix(color, closed ? vec3(0.085, 0.08, 0.075) : vec3(0.008), line);
}
#endif

/** What settles on things here: dust, snow, or, in the clouds, the residue of acid haze. */
vec3 settling() {
  // At sea it is salt.
  if (uAfloat.z > 0.5) return vec3(0.42, 0.42, 0.405);
  return uAirShape.w > 0.5 ? vec3(0.27, 0.225, 0.155) : mix(uPlain, uFrostColor, uFrost);
}

/** How much of a surface that faces up so far is hidden by the frost of a cold building. */
float hoarOn(float level) {
  float patches = texture(uNoise, vPosition / 2.3).r * 0.6 + texture(uNoise, vPosition / 0.7).g * 0.4;
  float layer = hoar * 1.5 - 0.5 + 0.3 * smoothstep(-0.2, 0.7, level);
  return 0.9 * smoothstep(0.0, 0.35, layer + (patches - 0.5) * 0.9 * hoar);
}

/** Paint that years of light and grit have worn toward the tone of the ground. */
vec3 fadedPaint(vec3 color, vec3 tone) {
  float gray = grayOf(color);
  return mix(vec3(gray), tone * (gray * 0.8 + 0.06) / max(grayOf(tone), 0.02), 0.55);
}

/** Light from all lamps that burn in a room, for a surface that stands so free. */
vec3 lampsOf(int room, vec3 p, vec3 n, float free) {
  // First the lamp that throws shadows, if one here does, and then all others.
  vec4 first = vec4(0.0);
  vec4 others = vec4(0.0);
  for (int i = 0; i < 8; i++) {
    int row = int(vState.x + 0.5);
    vec4 at = lampAt(i, row);
    if (int(at.w + 0.5) != room) continue;
    float lit = texelFetch(uLit, ivec2(i, row), 0).r;
    if (lit <= 0.0) continue;
#ifdef HOSTED
    vec3 lamp = at.xyz;
    vec3 tint = vec3(1.0);
    vec3 to = lamp - p;
#else
    vec3 lamp = vPlace * vec4(at.xyz, 1.0);
    vec3 tint = uLampShape[i].rgb;
    vec3 to = lamp - p;
    // A row of lamps shines from its nearest place.
    vec3 along = normalize(vPlace[0]);
    to -= along * clamp(dot(to, along), -uLampShape[i].w, uLampShape[i].w);
#endif
    float d2 = dot(to, to);
    bool isFirst = distance(lamp, uLampPosition.xyz) < 0.05 && uLampPosition.w > 0.0;
    float reach = isFirst ? lampInside(p, n) : 1.0;
    // Pale walls all around throw much of the light back, so surfaces that face away are not black.
    float facing = clamp(dot(n, to) / sqrt(d2 + 1e-4) * 0.62 + 0.38, 0.0, 1.0);
    float direct = pow(facing, 1.5) / (0.4 + 0.36 * d2) * mix(0.3, 1.0, reach) * mix(0.3, 1.0, free);
    vec4 given = vec4(tint * lit * (direct * 1.7 + 0.2 * free * free), lit);
    if (isFirst) first += given;
    else others += given;
  }
  // Light without shadows would fill those of the first lamp, so the others only go along with it.
  vec4 all = first + others * (first.w > 0.0 ? 0.35 : 1.0);
  // A room with five lamps on is a little brighter than with one, because an eye gets used to it.
  vec3 sum = all.rgb * roomLevelOf(first.w + others.w) / max(all.w, 1e-4);
  // Right beside a lamp nothing gets brighter any more, or walls and floors there would be white.
  float gray = grayOf(sum);
  float held = min(gray, 2.9);
  sum *= held / max(gray, 1e-4) * 0.9 / (1.0 + held * (0.55 + 0.12 * held));
  return sum * lampSeen(grayOf(sum));
}

#ifndef HOSTED
/** Walls that a lamp reaches from farther off are more red than it is. */
const vec3 AMBER = vec3(1.0, 0.74, 0.46);
/**
 * A window that is too far away for a room behind it is one flat pane. It still shows where its
 * lamp hangs: the closer the way of sight passes by the lamp, the brighter the pane is there.
 */
vec3 paneOf(int room, vec3 p, vec3 onward) {
  float near = 0.0;
  float most = 0.0;
  int row = int(vState.x + 0.5);
  for (int i = 0; i < 8; i++) {
    vec4 at = lampAt(i, row);
    if (int(at.w + 0.5) != room) continue;
    float lit = texelFetch(uLit, ivec2(i, row), 0).r;
    if (lit <= 0.0) continue;
    vec3 to = vPlace * vec4(at.xyz, 1.0) - p;
    vec3 along = normalize(vPlace[0]);
    to -= along * clamp(dot(to, along), -uLampShape[i].w, uLampShape[i].w);
    vec3 beside = to - onward * max(dot(to, onward), 0.0);
    near += lit / (1.0 + dot(beside, beside) / 0.3);
    most = max(most, lit);
  }
  if (most <= 0.0) return vec3(1.0);
  float form = min(near / most, 1.2);
  return mix(AMBER * 0.5, vec3(1.25), form);
}
#endif

/**
 * A raft stays in the water that it lies in. So its pipes are dark and wet up to where waves reach,
 * and above that, what they leave dries to a white crust and runs down in streaks.
 */
void saltedAt(float stands, float exposed, float grown, inout vec3 color, inout float gloss) {
  float reaches = 0.32 + 0.5 * exposed * uTrain.y;
  if (stands > reaches * 1.6 + 2.0) return;
  float splashed = texture(uNoise, vPosition / 2.3).g - 0.5;
  // A cut at a slant through the noise, which would otherwise repeat every 0.7 meters.
  float streaks = texture(uNoise, vec3(vPosition.x / 0.7, vPosition.y / 4.6 + 0.283 * vPosition.x - 0.191 * vPosition.z, vPosition.z / 0.7)).r;
  float line = stands / reaches + 0.6 * splashed;
  float wet = smoothstep(1.2, 0.8, line);
  float crust = smoothstep(0.85, 1.25, line) * smoothstep(1.7 + 0.9 / reaches, 1.1, line) * smoothstep(0.35, 0.7, streaks);
  color = mix(color, vec3(0.6, 0.6, 0.58), 0.62 * crust);
  // Weed needs years, and it holds on where the water comes and goes.
  float growth = grown * smoothstep(0.55 + 0.4 * exposed, 0.05, stands - 0.5 * splashed) * smoothstep(0.25, 0.5, streaks + 0.3 * grown);
  color = mix(color, mix(vec3(0.045, 0.062, 0.018), vec3(0.075, 0.052, 0.024), splashed + 0.5), 0.88 * growth);
  color *= 1.0 - 0.55 * wet * (1.0 - 0.6 * growth);
  gloss = mix(gloss * (1.0 - 0.8 * crust), max(gloss, 0.62), wet);
}

${DECK}

#if !defined(BAR) && !defined(FILM) && !defined(HOSTED)
/**
 * A wall printed or rammed from the soil of its place. Each day's work came from another load, so it
 * lies in courses of slightly different tone. Whoever built the next home dug somewhere else, and what
 * has cracked since was filled with whatever lay at the door that year. One number tells homes apart.
 */
vec3 coursed(vec3 color, float pixel) {
  float home = vState.z;
  float bent = 0.09 * sin(vLocal.x * 0.7 + home * 40.0) + 0.07 * sin(vLocal.z * 0.9 + home * 70.0);
  float high = (vLocal.y + bent) / 0.31;
  float day = floor(high / 3.0 + 3.0 * home);
  vec2 lots = vec2(luckOf(floor(high), home), luckOf(day + 17.0, home)) - 0.5;
  float seen = 1.0 - smoothstep(0.1, 0.3, pixel);
  // Between two courses runs a joint, where the upper one has not quite covered the lower.
  float joint = smoothstep(0.16 + pixel / 0.31, 0.02, min(fract(high), 1.0 - fract(high)));
  color *= 1.0 + (0.24 * lots.x - 0.2 * joint) * seen + 0.3 * lots.y;
  float around = atan(vLocal.z, vLocal.x);
  vec2 at = vec2(around * 1.6 + 9.0 * home + 0.35 * sin(vLocal.y * 1.7 + home * 9.0), vLocal.y / 1.3 + home * 5.0);
  vec2 cell = floor(at);
  float mended = luckOf(cell.x + 7.0 * cell.y, home + 0.37);
  if (mended > 0.86) {
    // A hand smears the filling out, so it ends nowhere in a line, also not where the angle begins anew.
    vec2 inside = min(at - cell, 1.0 - (at - cell));
    float wide = length(vLocal.xz);
    float edge = min(min(inside.x * wide / 1.6, (PI - abs(around)) * wide), inside.y * 1.3);
    float smeared = smoothstep(0.02, 0.5, edge + 0.4 * (texture(uNoise, vLocal / 1.7).g - 0.5));
    color *= mix(1.0, mended > 0.93 ? 1.35 : 0.7, smeared);
  }
  float gray = dot(color, vec3(0.3, 0.6, 0.1));
  color = mix(color, vec3(gray) * vec3(1.12, 1.0, 0.86), 0.65 * luckOf(3.0, home));
  return color * mix(0.6, 1.4, luckOf(5.0, home));
}
#endif

${ifAnswers(RUNNING)}vec3 shaded() {
  isThing = true;
  facet = cross(dFdx(vPosition), dFdy(vPosition));
  int finish = int(vKind.x + 0.5);
  bool deck = finish == ${DECK_FINISH};
  float age = 0.0;
  if (deck) {
    // A raft bears no plants, so its age lies in their place. See \`packAge\`.
    age = (aging.z * ${BED_STEPS}.0 * ${BED_STEPS + 1}.0 + hoar * ${BED_STEPS}.0) / ${(BED_STEPS + 1) ** 2 - 1}.0;
    finish = 0;
    hoar = 0.0;
  }
  int room = int(vKind.y + 0.5);
  vec3 n = unit(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
  vec3 toEye = seenFrom(vPlace[3].xz, cameraPosition) - vPosition;
  float away = length(toEye);
  vec3 eye = toEye / away;
  float neglect = aging.x;
  float wreck = aging.y;

  if (finish == 2) {
    float free = vTrait.x;
    // Under one warm lamp, an eye sees colors paler than they are.
    vec3 color = mix(vec3(grayOf(vColor)), vColor, 0.72);
    if (neglect + wreck + aging.z + aging.w > 0.0) {
      // Nothing else in a room is as green as leaves.
      float leaf = smoothstep(1.25, 1.6, color.g / max(max(color.r, color.b), 0.001));
      // A disease turns them to straw, also those that were hardly green.
      float plant = smoothstep(1.02, 1.2, color.g / max(max(color.r, color.b), 0.001));
#ifdef TORN
      // People cut the beds, and new plants grow back in tufts.
      if (aging.w > 0.0 && plant > 0.3 && texture(uNoise, vLocal / vec3(3.1, 0.9, 0.9)).r * 0.6 + 0.2 < aging.w) discard;
#endif
      color = mix(color, mix(vec3(0.2, 0.135, 0.045), vec3(0.62, 0.45, 0.19), smoothstep(0.03, 0.3, color.g)), plant * aging.z);
      // Without care, plants dry out within two or three years, and without a roof at once.
      vec3 dry = mix(vec3(0.17, 0.1, 0.045), vec3(0.27, 0.19, 0.09), smoothstep(0.05, 0.25, color.g));
      color = mix(color, dry, leaf * smoothstep(0.02, 0.2, neglect + wreck));
      // Dust lies on shelves, and colors go pale under it.
      float lies = neglect * (0.35 + 0.5 * smoothstep(0.5, 0.9, n.y));
      color = mix(color, mix(vec3(grayOf(color)), settling(), 0.35) * 0.9, lies);
    }
    if (isBurned(vState.w)) color = blackened(color, 0.93);
    // What comes in through the window falls on what faces it. The star reaches in as well, but
    // only the finest shadow map can tell where, so far from a window it does not count.
    starFrom = vTrait.z > 0.02 ? 0.0 : 2.0;
    Light light = lightAt(vPosition, n, vTrait.z, uPlain);
    light.star *= smoothstep(0.02, 0.12, vTrait.z) * (light.pale > 0.0 ? uNightBeam.w : 1.0);
    // Walls and floor pass some of it on.
    light.sky += (uNight * PI + uStarLight * skyAt(0.0, uStarDirection.y)) * 0.05 * free;
    vec3 lamps = lampsOf(room, vPosition, n, free);
    return reflected(color, light) + color * uWindowLight * lamps;
  }

  float lain = mod(uRainUp.w, 1000.0);
  float closes = floor(uRainUp.w * 0.001) / 63.0;
  vec3 up = normalize(vPosition - uCenter);
  float level = dot(n, up);
${ifAnswers(ROOFS)}  float gloss = finish == 4 ? 0.1 : finish == 1 ? 0.0 : vTrait.x;
  vec3 color = vColor;
  float base = vLocal.y + standsAt();
  float soilOpen = 1.0;
#ifndef BAR
  Skin skin;
  skin.film = skin.snow = skin.powder = skin.crust = 0.0;
  skin.lit = skin.lamp = skin.day = 1.0;
  skin.foot = 1.0;
#endif

  if (finish == 1) {
    // Soil from here, so it has to look the same as the ground that it runs out on.
    vec3 planet = onPlanet(vPosition);
    float worn = settledAt(vPosition.xz).packed;
    float mixed = clamp(uSoil.x + dot(uSoil.yz, vPosition.xz), 0.0, 1.0);
    float altitude = length(vPosition - uCenter) - uRadius;
    bool isLoad = toneOf(vState.w) > 1.5; // what stands on the heap brings some of its soil along
    float dug = vTrait.x > 0.5 ? 1.0 : 0.0;
    // Wind and rain have long made the foot of the heap a part of the plain again.
    if (dug > 0.5 && !isLoad)
      dug = smoothstep(0.2, 2.2, vLocal.y * length(vPlace[0]) + 2.6 * (texture(uNoise, vPosition / 37.0).r - 0.5));
    vec3 soil = vec3(0.0);
    vec3 dugNormal = n;
    if (dug > 0.0) {
      // The object has its origin in the middle of the ramp, and its size changes.
      vec3 edge = isLoad ? vec3(-9.0, 0.0, 12.0) : vec3(0.0, 0.0, ${DUG_EDGE.toFixed(1)});
      soil = dugSoil(vPosition, planet, (vLocal - edge) * length(vPlace[0]), altitude, level, away, dugNormal);
    }
    if (dug < 1.0) {
      color = coveredGround(vPosition, planet, altitude, level, 0.0, 1.0,
        mixed, 0.0, worn, n, soilOpen);
#ifndef BAR
      // At its foot, a heap is still a part of the plain.
      float heaped = smoothstep(0.05, 0.5, aboveGround(vPosition));
      told = lain * smoothstep(0.25, 0.65, standingShade(vPosition));
      closed = closes;
      ruled = 1.0;
      skin = skinOf(vPosition, up, n, snowAt(color), worn, 0.0, heaped, color, n, soilOpen);
      // Nothing stands on a heap, and no pass adds an image to it.
      wetness.under = wetness.gloss = skin.film = 0.0;
      color = mix(color, min(color, moistened(color / max(skin.dark, 0.05), wetness.moist, 0.0)), ruled);
#endif
#if !defined(BAR) && !defined(FILM) && !defined(HOSTED)
      color = blackened(color, settledAt(vPosition.xz).dark);
#endif
    }
    if (dug > 0.0) {
      color = mix(color, soil, dug);
      n = normalize(mix(n, dugNormal, dug));
      soilOpen = mix(soilOpen, 1.0, dug);
#ifndef BAR
      skin.film *= 1.0 - dug;
      skin.snow *= 1.0 - dug;
      skin.powder *= 1.0 - dug;
      skin.crust *= 1.0 - dug;
      skin.lit = mix(skin.lit, 1.0, dug);
      skin.lamp = mix(skin.lamp, 1.0, dug);
#endif
    }
  } else if (finish == 5) {
    float size = length(vPlace[0]);
    color = rockColor(vPosition, vLocal * size, up, size, vPosition.y - vPlace[3].y - 0.12 * size, vState.z, away, n);
  } else {
    bool cloud = uAirShape.w > 0.5;
    vec3 grime = settling();
    vec4 speckled = texture(uNoise, vPosition / 7.0);
    float speck = speckled.g;
    bool aging = neglect + wreck > 0.0;
    vec4 grain = aging ? texture(uNoise, vPosition / 0.43) : vec4(0.5);
    vec4 streaks = aging ? texture(uNoise, vLocal * vec3(1.9, 0.17, 1.9)) : vec4(0.5);
    // In folds, beside straps, and below frames, less of the sky is seen.
    float nook = 1.0 - vTrait.z;
    float tone = toneOf(vState.w);
    if (finish == 0) color *= cloud || tone > 1.5 ? 1.0 : tone;
    bool earthen = finish == 0 && abs(vTrait.x - EARTHEN) < 0.0005 && vState.z >= 0.0;
#if !defined(BAR) && !defined(FILM) && !defined(HOSTED)
    if (earthen) color = coursed(color, away / uPixelsPerRadian);
#endif

    if (wreck > 0.0 && finish == 0 && !isTakenApart(vState.w)) {
      // The cloth gives way where it was sewn: along a strap or a frame, where a fold takes the light.
      // Wind starts at a weak spot, so tears come in groups.
      float weak = smoothstep(0.3, 0.7, speckled.r) * smoothstep(0.2, 0.9, wreck);
      float torn = 1.15 * nook + 0.55 * (streaks.g - 0.5) + 0.05 * (grain.g - 0.5) - mix(0.85, 0.22, weak);
      // Doors and frames are darker than the skin and stay in place.
      // So does the cloth of the gas envelopes, far above the decks.
      float skin = smoothstep(0.24, 0.32, grayOf(color)) * step(vLocal.y, 30.0);
      // The edge has curled up and catches the light, and what lies behind it is in its shadow.
      float rim = smoothstep(-0.07, -0.015, torn) * smoothstep(0.012, -0.004, torn);
      float gone = smoothstep(-0.004, 0.012, torn);
      vec3 behind = color * vec3(0.4, 0.35, 0.31) * (0.6 + 0.8 * grain.r) * mix(0.35, 1.0, smoothstep(0.0, 0.14, torn));
      color = mix(color * (1.0 + 0.14 * rim * skin), behind, gone * skin);
      gloss *= 1.0 - wreck;
    }
#if !defined(BAR) && !defined(FILM) && !defined(HOSTED)
    float crack = crackOf(vState.w);
    if (finish == 0 && crack > 0.5 && !isTakenApart(vState.w)) color = cracked(color, crack, away / uPixelsPerRadian);
#endif
    color = mix(color, fadedPaint(color, grime), neglect * 0.72);
    if (finish == 3) color = mix(color, grime * 0.55, neglect * 0.85);

    if (cloud) {
      // Acid haze runs down in streaks, wide ones on large skins and narrow ones on walls.
      float upright = 1.0 - smoothstep(0.2, 0.75, abs(level));
      float narrow = texture(uNoise, vPosition / vec3(1.1, 21.0, 1.1)).r - 0.5;
      vec2 around = normalize(vLocal.xz + vec2(0.01));
      float wide = texture(uNoise, vec3(around * 0.42, vLocal.y / 190.0 + vState.z)).r - 0.5;
      float stain = smoothstep(-0.3, 0.35, wide + narrow * 0.7 * upright + (speck - 0.5) * 0.1);
      color *= mix(vec3(1.0), mix(vec3(0.86, 0.8, 0.68), vec3(0.5, 0.42, 0.31), stain), neglect);
      color = mix(color, grime, neglect * smoothstep(0.35, 0.95, level) * 0.6);
      gloss *= 1.0 - 0.9 * neglect;
    } else {
      // Soil gathers low on walls and on level surfaces. That ties an object to its ground.
      vec3 dust = uAfloat.z > 0.5 ? grime : mix(uPlain, uFrostColor, uFrost * max(smoothstep(0.3, 0.8, level), neglect));
      float climb = vTrait.y + neglect * (0.7 + 1.5 * speckled.b);
      float low = climb > 0.0 ? 1.0 - smoothstep(climb * 0.6 * neglect, climb, base + (speck - 0.5) * 0.9 + (grain.g - 0.5) * 0.3) : 0.0;
      float lying = smoothstep(0.35, 0.95, level) * (0.25 + 0.35 * abs(vState.z) + 0.3 * uFrost);
      // Little stays on what is as smooth as solar film, and people wipe it.
      lying *= 1.0 - 0.75 * smoothstep(0.42, 0.5, vTrait.x);
      float covered = clamp(low * mix(0.75, 0.95, neglect) + lying * (0.6 + 0.8 * speck), 0.0, 0.92);
      // Without anyone to sweep, dust gathers on the upper side of every fold, in every nook, and
      // where the wind blows it against a wall. From there it runs down in streaks and thins out.
      float upright = 1.0 - smoothstep(0.2, 0.75, abs(level));
      float blown = uTread.w * max(dot(n.xz, -uWind), 0.0);
      float runs = smoothstep(0.44, 0.74, streaks.r) * (0.4 + nook);
      float film = 0.08 + 0.85 * smoothstep(-0.04, 0.55, level) + 0.5 * smoothstep(0.08, 0.5, nook)
        + upright * (0.6 * runs + 0.25 * blown);
      film += (grain.r - 0.5) * 1.1 * film * max(1.25 - film, 0.0);
      float aged = max(covered, clamp(neglect * film, 0.0, 0.95));
      if (finish != 0) aged *= neglect;
      if (uSkyFaces.w > 0.0 && vState.z >= 0.0 && finish != 3 && finish != 4) {
        // Storms leave it on every side, most on what faces up, in folds, and where the wind comes from.
        // Wipers and hands reach a part of it, and no two homes were cleaned on the same day.
        float clings = 0.5 + 0.5 * smoothstep(-0.1, 0.7, level) + 0.5 * nook + 0.3 * max(dot(n.xz, -uWind), 0.0)
          + 0.5 * (speckled.r - 0.5) + 0.3 * (speck - 0.5) + 0.7 * (vState.z - 0.5);
        float coat = clamp(uSkyFaces.w * clings * (earthen ? 0.55 : 0.85), 0.0, 0.8) * (1.0 - 0.8 * smoothstep(0.42, 0.5, vTrait.x));
        // People painted frames, doors, and masts so that one finds them in all that dust. They wipe those,
        // and a color unlike that of the dust shows through a thin film. Undyed cloth is not that unlike.
        float painted = smoothstep(0.5, 0.6, distance(normalize(color + 1e-4), normalize(dust)));
        aged = max(aged, coat * (1.0 - painted * mix(0.8, 0.45, smoothstep(0.35, 0.95, level))));
      }
      color = mix(color, dust, aged);
      gloss *= 1.0 - aged;
      if (hoar > 0.0) {
        // Frozen air settles on what is cold: first on what faces the sky, then on every wall.
        float white = hoarOn(level);
        color = mix(color, uFrostColor, white);
        gloss *= 1.0 - white;
      }
    }
#if !defined(BAR) && !defined(FILM) && !defined(HOSTED)
    if (isBurned(vState.w)) {
      color = finish == 0 ? sooted(color, 1.0 - vTrait.z) : blackened(color, 0.92);
      gloss *= 0.1;
    }
#endif
  }

  // Up to where waves reach, stone and wood are dark and shine. Without a sea, the radius is 0.
  if (uAfloat.z > 0.5) {
    if (deck) weathered(vPosition, n.y, away, age, aging.w, color, gloss);
    // A raft at rest is level, while the sea bends away with the planet.
    vec2 middle = cellAt(vPlace[3].xz).zw;
    float still = sqrt(max(uSpray.w * uSpray.w - dot(middle, middle), 0.0)) + uCenter.y;
    float stands = vPosition.y - still;
    // The top of a deck has its own salt, in \`weathered\`.
    if (!deck || (n.y < 0.75 && !isInside(vPosition, stands))) {
      saltedAt(stands, exposureAt(middle), deck ? 0.3 + 0.7 * age : 0.0, color, gloss);
      if (deck && away < 700.0) surged(vPosition, n.y, stands, color, gloss);
    }
  }
  else if (uSpray.w > 0.0) {
    float stands = length(vPosition - uCenter) - uSpray.w;
    if (stands < 4.0) {
      float reaches = uRun.x + 1.1 * uRun.y + 0.25 * uTrain.y + 0.05;
      float splashed = texture(uNoise, vPosition / 2.3).g - 0.5;
      float wet = 0.9 * smoothstep(1.25, 0.8, stands / reaches + 0.5 * splashed) * (1.0 - uIce.x);
      color *= 1.0 - 0.52 * wet;
      gloss = max(gloss, 0.5 * wet);
    }
    float below = uSoil.w - stands;
    if (uSoil.w > 0.0 && below > -1.6) {
      // What every tide covers keeps a dark coat of the finest mud and of rust, up to one line. Above
      // it, spray has dried to salt (both invented, as strong as on the piers of a harbor).
      float uneven = 0.22 * (texture(uNoise, vPosition / 1.7).g - 0.5) + 0.1 * (texture(uNoise, vPosition / 0.31).r - 0.5);
      float coat = smoothstep(-0.05, 0.12, below + uneven);
      color = mix(color, color * vec3(0.5, 0.44, 0.36), coat);
      float salt = smoothstep(-0.55, -0.12, below + 1.5 * uneven) * (1.0 - coat) * smoothstep(0.35, 0.7, texture(uNoise, vPosition / 0.9).b);
      color = mix(color, vec3(0.5, 0.48, 0.45), 0.55 * salt);
    }
  }

  if (lain > 0.0 && finish != 2 && finish != 1) {
    // No map is left here for a second one, so the share of the sky that a corner sees has to tell
    // what stands below something.
    float left = 1.0 - exp(-lain / 1.2);
    vec4 spots = texture(uNoise, vPosition / 1.7);
    // Rain wets what looks toward it.
    float wet = 1.0 - exp(-6.0 * left * max(dot(n, ${ifAnswers('rainUp', 'uRainUp.xyz')}), 0.0) * smoothstep(0.42, 0.75, vTrait.z));
    // On a wall it runs down in streaks, most of all where the wind drives it on. They join as more comes.
    float full = smoothstep(1.0, 8.0, lain);
    float upright = 1.0 - smoothstep(0.2, 0.6, abs(level));
    float driven = 0.65 + 0.35 * smoothstep(-0.2, 0.5, dot(n.xz, ${ifAnswers('rainUp.xz', 'uRainUp.xz')}) * 3.0);
    float runs = texture(uNoise, vPosition * vec3(0.83, 0.045, 0.83)).r * 0.6 + texture(uNoise, vPosition * vec3(2.9, 0.11, 2.9)).g * 0.4;
    wet = max(wet, upright * driven * left * smoothstep(0.62 + 0.3 * full, 0.4 + 0.3 * full, runs) * smoothstep(0.25, 0.6, vTrait.z));
    // Drops that hit the ground throw water about half a meter up at whatever stands there.
    wet = max(wet, left * smoothstep(0.5, 0.12, base + 0.5 * (spots.r - 0.5)) * smoothstep(0.1, 0.35, vTrait.z));
    // It dries in patches.
    wet *= smoothstep(0.0, 0.25, wet - 0.3 * (1.0 - closes) * spots.g);
    color *= 1.0 - 0.52 * wet * (1.0 - gloss);
    gloss = max(gloss, 0.8 * wet);
${ifAnswers(SHEDS)}  }
${ifAnswers(MIRRORS)}
  // Which part of the view its own object takes is known for each corner. Heaped soil lies in the open.
  float open = finish == 1 ? standingShade(vPosition) * soilOpen : vTrait.z;
  // Houses stand on a deck as they do on the ground, and take some of its sky away.
  if (uAfloat.z > 0.5 && n.y > 0.6 && aboveGround(vPosition) < 0.2) open *= standingShade(vPosition);
  if (finish != 1) starFrom = 0.0;
  Light light = lightAt(vPosition, n, open, uPlain);
#ifndef BAR
  if (finish == 1)
    return answered(skin, color, vPosition, n, up, eye, light);
#endif
  vec3 result = reflected(color, light);

  // Smooth paint and glass mirror the sky and the star.
  if (gloss > 0.0) {
    vec3 mirrored = reflect(-eye, n);
    float fresnel = 0.03 + 0.97 * pow(clamp(1.0 - dot(n, eye), 0.0, 1.0), 5.0);
    float height = length(vPosition - uCenter) - uRadius;
    float sine = dot(up, uStarDirection);
    vec3 sky = uStarLight * skyAt(height, sine) / PI + uNight;
    // Clouds are darkest along the horizon. See \`AIR_FRAGMENT\`.
    if (closes > 0.0) sky = mix(sky, light.sky / (PI * max(open, 0.2)) * 3.0 / 7.0 * (1.0 + 2.0 * max(dot(mirrored, up), 0.0)), closes);
    sky = (sky + flashMirrored(vPosition, mirrored)) * smoothstep(-0.25, 0.25, dot(mirrored, up));
    float power = exp2(3.0 + gloss * 7.0);
    float shine = pow(max(dot(normalize(eye + key.to), n), 0.0), power) * (power + 8.0) / 25.0 * nightSharp();
    float facing = max(dot(n, key.to), 0.0);
    vec3 star = facing > 0.0 ? light.star / max(facing, 0.05) * 0.04 * shine : vec3(0.0);
    result += gloss * (fresnel * sky * open${ifAnswers(' * (1.0 - imaged)')} + star);
  }

  result += color * uWindowLight * vTrait.w * 0.04;
  if (finish == 3 || finish == 4) {
    vec3 lamp = finish == 3 ? vColor * 1.6 : vec3(1.0, 0.78, 0.5) * vTrait.x * 1.15;
    lamp *= vKind.z;
#ifndef HOSTED
    if (finish == 3) lamp *= paneOf(room, vPosition, -eye);
#endif
    result += uWindowLight * lamp * lampSeen(grayOf(lamp));
  }
  return result;
}

#if defined(BAR) && BAR == FAR
/** How much of this pixel the bar covers, with soft edges. */
float covered(vec3 ray) {
  vec3 along = dFdx(vAxis);
  vec3 other = dFdy(vAxis);
  if (dot(other, other) > dot(along, along)) along = other;
  vec3 side = cross(along, ray);
  float off = abs(dot(vPosition - vAxis, side)) / max(length(side), 1e-9);
  return clamp((vBar.x - off) / vBar.y, 0.0, 1.0) * vBar.z;
}

/** Puts the air between the eye and the bar in front of it. */
vec3 throughAir(vec3 color, vec3 ray) {
  float away = length(ray);
  float goal = max(away - airless(ray / away), 0.0) * 0.25;
  vec2 spot = gl_FragCoord.xy / vec2(textureSize(uDepth, 0)) * uAirSize - 0.5;
  float best = 1e9;
  ivec2 at = ivec2(0);
  for (int i = 0; i < 4; i++) {
    ivec2 one = ivec2(clamp(floor(spot) + vec2(i & 1, i >> 1), vec2(0.0), uAirSize - 1.0));
    float far = abs(texelFetch(uAirLight, one, 0).a - goal);
    if (far < best) { best = far; at = one; }
  }
  vec4 light = texelFetch(uAirLight, at, 0);
  vec3 kept = texelFetch(uAirKept, at, 0).rgb;
  shorten(light.rgb, kept, light.a, goal);
  return color * kept + light.rgb;
}
#endif

#ifdef FILM
/** Clear film and glass: what they mirror, what dust on them scatters, and nothing else. */
vec4 filmed() {
  isThing = true;
  facet = cross(dFdx(vPosition), dFdy(vPosition));
  vec3 n = unit(vNormal);
  vec3 eye = normalize(seenFrom(vPlace[3].xz, cameraPosition) - vPosition);
  if (dot(n, eye) < 0.0) n = -n;
  bool glass = vTrait.x > 0.9;
  float neglect = aging.x;
  float wreck = aging.y;
  bool burned = isBurned(vState.w);
  float splits = 0.0;
  if (glass && (wreck > 0.0 || burned)) {
#ifndef HOSTED
    vec2 broken = brokenAt(burned ? 1.6 : smoothstep(0.1, 0.8, wreck), length(cameraPosition - vPosition) / uPixelsPerRadian);
    if (broken.x > 0.5) discard;
    splits = broken.y;
#endif
  } else if (wreck > 0.0 || burned) {
    // The skin of a ruined greenhouse hangs in rags. Fire leaves little of it.
    float weak = texture(uNoise, vLocal / vec3(9.0, 23.0, 23.0) + vState.z).r * 0.7
      + texture(uNoise, vLocal / vec3(1.6, 4.0, 4.0)).g * 0.3;
    if (weak > (burned ? 0.39 : mix(0.95, 0.5, wreck))) discard;
  }
  vec3 up = normalize(vPosition - uCenter);
  float height = length(vPosition - uCenter) - uRadius;
  float sine = dot(up, uStarDirection);
  vec3 mirrored = reflect(-eye, n);
  float fresnel = 0.04 + 0.96 * pow(clamp(1.0 - dot(n, eye), 0.0, 1.0), 5.0);
  starFrom = 0.0;
  Light light = lightAt(vPosition, n, 1.0, uPlain);
  vec3 above = uStarLight * skyAt(height, sine) / PI + uNight;
  vec3 below = uPlain * (above + uStarLight * starlightAt(0.0, sine) * max(sine, 0.0) / PI);
  vec3 seen = mix(below, above, smoothstep(-0.05, 0.08, dot(mirrored, up)));
  float power = glass ? 900.0 : 160.0;
  float shine = pow(max(dot(normalize(eye + key.to), n), 0.0), power) * (power + 8.0) / 25.0 * nightSharp();
  float facing = max(dot(n, key.to), 0.0);
  vec3 star = facing > 0.0 ? light.star / max(facing, 0.05) * 0.04 * shine : vec3(0.0);
  // Dust lies on what faces up, and rain or wind has drawn it down in streaks.
  float fine = texture(uNoise, vPosition / 1.3).g * 0.6 + texture(uNoise, vPosition * vec3(1.7, 0.35, 1.7)).r * 0.4;
  float dust = glass ? 0.015 : 0.035 + 0.1 * smoothstep(0.35, 0.8, fine) + 0.12 * max(dot(n, up), 0.0);
  // Behind a pane that nobody wipes, most of it lies on the sill and in the lower corners.
  float sill = glass ? smoothstep(1.0, 0.0, (vLocal.y - 1.05) / (0.4 + 1.3 * fine)) : 0.0;
  dust = mix(dust, glass ? 0.1 + 0.32 * fine + 0.62 * sill * sill : clamp(0.25 + 0.75 * fine, 0.0, 0.8), neglect);
  dust = max(dust, 0.75 * splits);
  vec3 lying = reflected(mix(settling(), vec3(0.6), glass ? 0.0 : 0.4), light);
  if (hoar > 0.0) dust = max(dust, hoarOn(dot(n, up)));
  // Lamps behind a film make it shine a little by night.
  if (!glass) {
    // The light has met the leaves before: it is green, or the color of straw, or that of bare beds.
    vec3 met = mix(mix(vec3(0.76, 0.92, 0.4), vec3(1.0, 0.7, 0.32), aging.z), vec3(0.66, 0.56, 0.44), aging.w);
    lying += uWindowLight * met * vKind.z * 0.55;
  }
  if (burned) {
    // Shreds that are left have melted and are black.
    lying *= 0.05;
    dust = 0.93;
    fresnel *= 0.1;
    star *= 0.1;
  }
  float share = clamp(fresnel + dust, 0.0, 1.0);
  return vec4(seen * fresnel + star + lying * dust, share);
}
#endif

void main() {
  ${FIND_KEY}
  vec3 coat = coatOf(vState.y);
  aging = vec4(wearOf(vState.y), coat.xy);
  hoar = coat.z;
  // Many cards find out what lies behind something before they paint it, but only for a program
  // that can leave no holes. So whatever is whole has a program of its own.
#ifdef TORN
  if (isCarriedOff()) discard;
#endif
#ifdef FILM
  outColor = filmed();
#elif !defined(BAR)
  // Slivers of a mesh can give a pixel no direction at all. The lens would spread it as a black spot.
  outColor = vec4(clamp(shaded(), 0.0, 6e4), 1.0);${ifAnswers(MARKED)}
#elif BAR == NEAR
  if (vBar.w < 1.0) discard;
  outColor = vec4(shaded(), 1.0);
#else
  vec3 ray = vPosition - seenFrom(vPlace[3].xz, cameraPosition);
  float cover = covered(normalize(ray));
  float ahead = uAfloat.z > 0.5 ? axisDistance(gl_FragCoord.z) : dot(ray, uForward);
  float behind = axisDistance(texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r);
  // A bar is drawn wider than it is, so its own front counts, and not the one that is drawn. What it
  // lies on may slope within a pixel. More room than that, and stakes would show through a fence
  // that is woven around them.
  ahead += dot(vAxis - vPosition, uForward) - vBar.w * vBar.y;
  if (vBar.w >= 1.0 || cover < 0.02 || ahead > behind + 0.7 * vBar.y + 0.004) discard;
  outColor = vec4(throughAir(shaded(), ray), 1.0) * cover;
#endif
}
`;

export const OBJECT_DEPTH_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
in vec3 position;
in vec4 paint;
in vec4 state;
in mat4 instanceMatrix;
uniform vec4 uAirShape; // see \`AIR\`
uniform vec3 uAfloat;
in vec4 normal;
int finishOf() { return int(paint.a * 255.0 + 0.5); }
${WEAR}
${MARKS}
${GOING_UP}
${LAY}
${MOTION}
${SETTLED_MAP}
void main() {
  // Heaped soil keeps its first height here. Its shadow hardly differs.
  float wreck = wearOf(state.y).y;
  vec3 here = position;
  vec3 n = vec3(0.0, 1.0, 0.0);
  moved(here, n);
  vec3 at = finishOf() == 1 && (uAirShape.w > 0.5 || uAfloat.z > 0.5) ? vec3(0.0) : slumped(here, wreck, state.z);
  if (wreck > 0.0 && isTakenApart(state.w)) {
    // Walls end where the picture cuts them, and the roof throws no shadow on the floor any more.
    float left = leftOf(wreck);
    at = here;
    if (finishOf() == 1) at.y = slidIn(here.y, left);
    else if (here.y > left) at.y = abs(normal.y) > 0.4 * length(normal.xyz) ? 0.0 : left;
  }
  float built = builtOf(state.w);
  if (built < 1.0) at = goingUp(at, abs(normal.y) / max(length(normal.xyz), 1e-4), finishOf() == 1, built);
  float apron = apronOf(state.w);
  if (apron < 1.0) at = putOut(at, finishOf() == 1, apron);
  vec4 world = instanceMatrix * vec4(at, 1.0);
  if (isAfoot()) world.y += settledLift(instanceMatrix[3].xz);
  float lies = instanceMatrix[3].y;
  // A thin skirt of soil lies below the ground that wind and feet have shaped since.
  if (finishOf() == 1) world.y += layAt(world.xz, lies) - layAt(instanceMatrix[3].xz, lies) - 0.7 * (1.0 - smoothstep(0.1, 0.6, at.y));
  gl_Position = projectionMatrix * modelViewMatrix * world;
}
`;

/** Points of light for windows that are too small to draw. */
export const SPARK_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;
uniform float uPixelsPerRadian;
uniform float uPixelRatio;
uniform float uFar; // 1 for an eye in orbit
uniform vec4 uAirShape; // see \`AIR\`
uniform float uDarkness; // 1 by night, 0 by day
uniform vec3 uHaze;
in vec3 position;
in vec4 facing; // direction the window looks, area in square meters
in vec3 tint;
out vec3 vTint;
${RIDING}
void main() {
  vec3 stands = ridden(position.xz, position);
  vec3 toEye = cameraPosition - stands;
  float away = length(toEye);
  float side = sqrt(facing.w) * uPixelsPerRadian / away; // width of the window in pixels
  // The drawn window takes over where it is large enough to see. By night that is later, so that a
  // town can be found from afar. By day a point would lie on the window as a flat yellow spot.
  float need = 1.0 - smoothstep(mix(2.0, 3.0, uDarkness), mix(5.0, 9.0, uDarkness), side / uPixelRatio);
  float ahead = dot(facing.xyz, toEye / away);
  float seen = mix(smoothstep(-0.25, 0.5, ahead), 1.0, smoothstep(600.0, 9000.0, away) * 0.85);
  float size = 2.6 * uPixelRatio;
  // Far away, light spreads over a fixed spot and dims. By night it does so slowly, so that it can be
  // found. By day it dims as fast as light really does, or a town would glow brighter than its roofs in
  // the sun. Under thick smog nobody finds it from orbit either.
  float hidden = uFar * (1.0 - uAirShape.w) * smoothstep(1.0, 3.0, uHaze.g * uAirShape.z);
  float share = min(side * side / (size * size), 1.0);
  float level = mix(share, pow(share, mix(0.17, 1.0, hidden)), uDarkness);
  vTint = tint * level * need * seen;
  gl_PointSize = size * 1.6;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(stands, 1.0);
  if (dot(vTint, vec3(1.0)) <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;
export const SPARK_FRAGMENT = /* glsl */ `
precision highp float;
uniform vec3 uWindowLight;
in vec3 vTint;
layout(location = 0) out vec4 outColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d2 = dot(p, p);
  float spot = exp(-d2 * 3.2) * (1.0 - smoothstep(0.7, 1.0, d2));
  outColor = vec4(uWindowLight * vTint * spot * 1.15, 0.0);
}
`;

export const STAR_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 uRotation;
uniform float uPixelRatio;
uniform mat4 uSkyTurn;
uniform float uFar;
uniform vec3 uEye;
uniform vec3 uCenter;
uniform float uRadius;
uniform vec3 uHaze;
uniform vec4 uAirShape; // see \`AIR\`
uniform vec4 uThin; // see \`airHeight\`
in vec3 position;
in vec4 tint;
out vec3 vTint;

/** Haze between an eye in space and a star, as an optical depth. */
float hazeBefore(vec3 way) {
  vec3 from = uEye - uCenter;
  float ahead = -dot(from, way);
  if (ahead <= 0.0) return 0.0;
  float lowest = max(length(from + way * ahead) - uRadius, 0.0);
  float high = max(lowest * uThin.x - uThin.y, 0.0);
  return uHaze.g * exp(-high / uAirShape.z) * sqrt(6.283 * uRadius * uAirShape.z * uThin.x);
}

void main() {
  // The eye loses a point of light in lit haze long before the haze has swallowed it.
  vTint = tint.rgb * (uFar > 0.0 ? exp(-2.0 * uFar * hazeBefore(mat3(uSkyTurn) * position)) : 1.0);
  gl_PointSize = tint.a * uPixelRatio;
  vec4 p = uRotation * vec4(position, 0.0);
  gl_Position = p.xyww;
}
`;
export const STAR_FRAGMENT = /* glsl */ `
precision highp float;
uniform float uStars;
in vec3 vTint;
layout(location = 0) out vec4 outColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  outColor = vec4(vTint * uStars * exp(-dot(p, p) * 3.0), 0.0);
}
`;

/** Paints pools of window light and the shade of standing things, seen from above. */
export const POOL_VERTEX = /* glsl */ `
precision highp float;
uniform vec4 uPoolArea;
in vec2 corner;
in vec4 spot; // x, z, heading, reach
in vec4 light; // color, height of the window; or width, depth, share of open sky, -1 for shade; or color, -2 for a beacon and -2.5 for what is around a home, or below -3 by its height for a lamp that shines down
out vec2 vAt;
flat out vec4 vLight;
flat out float vReach;
void main() {
  float s = sin(spot.z);
  float c = cos(spot.z);
  vec2 p = corner * spot.w;
  // Across the window is x, and away from it is z.
  vec2 world = spot.xy + vec2(c * p.x + s * p.y, -s * p.x + c * p.y);
  vAt = p;
  vLight = light;
  vReach = spot.w;
  gl_Position = vec4((world - uPoolArea.xy) / uPoolArea.z, 0.0, 1.0);
}
`;
export const POOL_FRAGMENT = /* glsl */ `
precision highp float;
uniform float uAround; // how much of the light around homes the eye sees
in vec2 vAt;
flat in vec4 vLight;
flat in float vReach;
layout(location = 0) out vec4 outColor;
void main() {
  if (vLight.a < -3.0) {
    float high = -3.0 - vLight.a;
    float way = dot(vAt, vAt) + high * high;
    outColor = vec4(vLight.rgb * high / pow(way, 1.5) * (1.0 - smoothstep(0.6, 1.0, length(vAt) / vReach)), 0.0);
    return;
  }
  if (vLight.a < -1.5) {
    // A beacon shines to all sides. Its light is softened, so that no hard spot lies under it. That of a
    // home stays closer, so that the night is dark again between one and the next.
    bool isHome = vLight.a < -2.2;
    float all = dot(vAt, vAt);
    float rim = 1.0 - smoothstep(0.6, 1.0, sqrt(all) / vReach);
    float seen = isHome ? uAround : 1.0;
    outColor = vec4(vLight.rgb * seen * rim / pow(1.0 + all / (isHome ? 130.0 : 500.0), 1.5), 0.0);
    return;
  }
  if (vLight.a < 0.0) {
    vec2 q = abs(vAt) - vLight.xy * 0.5;
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    outColor = vec4(0.0, 0.0, 0.0, 0.6 * (1.0 - vLight.z) * smoothstep(4.0, -1.5, d));
    return;
  }
  // A lit rectangle at height h lights the ground at distance v in proportion to h v / d^4.
  float h = vLight.a;
  float v = max(vAt.y, 0.0);
  float d2 = dot(vAt, vAt) + h * h;
  float edge = 1.0 - smoothstep(0.7, 1.0, length(vAt) / vReach);
  outColor = vec4(vLight.rgb * h * v / (d2 * d2) * edge, 0.0);
}
`;

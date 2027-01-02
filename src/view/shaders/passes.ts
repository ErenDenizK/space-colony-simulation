/** Full-screen passes: air, composition, glow, and the final image. */

import { TEAR } from '../../core/planet/weather-systems.ts';
import { GRAZED, SHEET_BELOW } from '../rim.ts';
import { AIR, CLOUDS, LAY, SKY_SIDE, STAR_SHADOW } from './air.ts';
import { CLOUD_BODY } from './cloud-body.ts';
import { CLOUD_DECK } from './cloud-deck.ts';
import { FRONT_BODY, FRONT_SHADE_OF_AIR } from './dust-front.ts';
import { RAINED } from './rained.ts';
import { GLINT, TREMBLE } from './wet.ts';
import { ifAnswers } from '../wet-switch.ts';

export const SCREEN_VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const RAY = /* glsl */ `
uniform vec3 uEye;
uniform vec4 uFree; // for a free eye: how much closer its lens makes things look, meters of air left out before it, height of the ground there, and how steeply it looks down, above 0
uniform vec3 uFreeUp; // way up at the place that the eye looks at
uniform mat4 uRay; // from clip space to a direction, without the camera's position
uniform vec2 uClip; // near, far
vec3 rayAt(vec2 uv) {
  vec4 far = uRay * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  return normalize(far.xyz / far.w);
}
/**
 * Meters before a free eye whose air is left out. They end at one height all over the picture, or
 * its upper edge would drown in haze while its lower one had none.
 */
float airless(vec3 ray) { return uFree.y * clamp(uFree.w / max(-dot(ray, uFreeUp), 0.001), 0.6, 1.6); }
/** Distance along the view axis for a stored depth. */
float axisDistance(float depth) {
  float z = depth * 2.0 - 1.0;
  return 2.0 * uClip.x * uClip.y / (uClip.y + uClip.x - z * (uClip.y - uClip.x));
}
`;

/** Lies behind everything, also behind the stars and the bodies between them. */
export const GALAXY_VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

/**
 * The disc of our galaxy, on the same great circle as the crowd of its stars. Lanes of dust lie in
 * front of it. Whatever has no light of its own shows as a dark shape against it.
 */
export const GALAXY_FRAGMENT = /* glsl */ `
precision highp float;
${RAY}
uniform mat4 uSkyTurn; // how the sky of fixed stars has turned
uniform vec3 uNight;
uniform highp sampler3D uNoise;
in vec2 vUv;
layout(location = 0) out vec4 outColor;
vec3 galaxy(vec3 ray) {
  const vec3 POLE = vec3(-0.657, 0.5026, 0.5619);
  const vec3 CORE = vec3(-0.628, 0.05, -0.777);
  float off = dot(ray, POLE);
  vec4 wide = textureLod(uNoise, ray * 1.3, 0.0) * 0.55 + textureLod(uNoise, ray * 3.1 + 0.4, 0.0) * 0.45;
  vec4 fine = textureLod(uNoise, ray * 7.3 + 0.3, 0.0) * 0.6 + textureLod(uNoise, ray * 17.0, 0.0) * 0.4;
  float bent = off + (wide.r - 0.5) * 0.05;
  float toCore = 0.5 + 0.5 * dot(ray, CORE);
  float disc = exp(-bent * bent / mix(0.012, 0.05, toCore * toCore));
  float dust = smoothstep(0.05, 0.0, abs(bent + (fine.g - 0.5) * 0.07 - 0.01)) * smoothstep(0.25, 0.75, wide.g * 0.5 + fine.r * 0.5);
  float clumps = 0.7 + 0.9 * (fine.r * 0.6 + wide.b * 0.4 - 0.4);
  vec3 tint = mix(vec3(0.75, 0.85, 1.1), vec3(1.25, 1.0, 0.8), toCore * toCore * disc);
  return dot(uNight, vec3(0.333)) * tint * disc * clumps * (1.0 - 0.8 * dust) * (0.35 + 1.5 * toCore * toCore);
}
void main() {
  outColor = vec4(galaxy(transpose(mat3(uSkyTurn)) * rayAt(vUv)) * 0.55, 0.0);
}
`;

/** A number for a shader. */
const number = (value: number): string => value.toFixed(3);
const GRAZE = {
  at: number(GRAZED.at),
  wide: number(GRAZED.wide),
  steep: number(GRAZED.steep),
  ends: number(GRAZED.ends),
  below: number(SHEET_BELOW),
};

/** Marches through the air once per pixel. Writes light gained and light kept. */
export const AIR_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
uniform vec3 uLots; // where this world begins in the block of noise, in widths of it
${AIR}
${CLOUDS}
${SKY_SIDE}
${RAY}
#define STEPS __STEPS__
#define CLOUD_STEPS __CLOUD_STEPS__
#define GLOWS 6
uniform sampler2D uDepth;
uniform vec3 uForward;
${STAR_SHADOW}
uniform vec4 uLow; // extinction at the ground, height, how far it scatters forward, extinction of spray
uniform vec3 uLowColor;
uniform float uAirFoot; // width of a pixel of this picture at a distance of one meter
uniform float uBrightBelow; // share of the planet that is not open sea
uniform sampler2D uScene; // see SEA_MARK
uniform float uWellMixed; // how much of the haze is dust that never settles, from 0 to 1
uniform float uFogBanks; // how much of the haze is fog of a storm, from 0 to 1
uniform vec3 uRainVeil; // light of the sky around the town
uniform vec4 uShowerSky; // light that comes down through the cloud of a shower from overhead and all sides, divided by pi, and what its rain takes per meter where it falls hardest
uniform float uCloses; // how far such a cloud has closed the sky, from 0 to 1
uniform vec3 uLid; // the deck of a gray day, see \`lid.ts\`: how deep it stands over the town (0 for no such deck), what its deepest part lets through, and meters from roll to roll
uniform vec3 uLidSky; // light that comes down through an ordinary cloud, divided by pi
uniform vec3 uLidTint; // color that a deep one gives it
uniform vec3 uLidMist; // damp air on the ground: loss per meter, meters over which it falls to a third, and its light as a share of what the deck sends down
uniform vec4 uBow; // angles of the bow around the point opposite to the star, for red, green, and blue, in degrees, and 1 where there is one
uniform vec4 uSecondBow; // the same after two mirrors inside of a drop, and half the width of an edge
#define FLASHES 5
uniform vec4 uFlashes[FLASHES]; // lightning in the clouds: where it is, in meters as the town sees it, and how bright
uniform vec3 uFlashColor;
uniform vec4 uStroke; // of one that comes down to the ground: how bright, luck for its shape, height at which it leaves the cloud, and its way to the side
uniform vec3 uShells[2]; // height, thickness, optical depth
uniform vec4 uLampPosition; // xyz, strength
uniform mat4 uLampMatrix;
uniform highp sampler2DShadow uLampShadow; // see LIGHT
uniform sampler2D uPools;
uniform vec4 uPoolArea;
uniform vec3 uWindowLight;
uniform vec2 uWind;
uniform vec4 uGlow[GLOWS]; // position, softness
uniform vec3 uGlowLight[GLOWS];
uniform float uExposure;
/** Brightness, as the eye sees it, that lit haze only approaches: near the ground and from orbit. */
const vec2 GLOW_LIMIT = vec2(0.006, 0.05);
uniform float uGlowBoost;
${LAY}
uniform vec4 uCrater; // middle of the lava lake that the town sees, and its radius, or 0
uniform vec3 uCraterLean; // way that its steam drifts for each meter it rises
uniform vec3 uCraterLight; // what the lake gives off
uniform float uGap; // how far they make way for an eye that comes down: 1, or 0 in a storm
uniform vec4 uOpening; // where a free eye looks through the clouds, and how wide they open for it, or 0
in vec2 vUv;
layout(location = 0) out vec4 outLight;
layout(location = 1) out vec4 outKept;

/**
 * Where the way through the air begins. A narrow lens stands far away and makes things look close.
 * The air before the place where the usual lens would stand is left out, or it would lie over the
 * picture as a veil.
 */
vec3 airEye;

/** Enter and exit distances of a sphere around the planet's center. */
vec2 sphere(vec3 from, vec3 ray, float radius) {
  float b = dot(from, ray);
  // Written this way, it stays exact for large radii.
  vec3 nearest = from - ray * b;
  float inside = radius * radius - dot(nearest, nearest);
  if (inside < 0.0) return vec2(1.0, -1.0);
  float root = sqrt(inside);
  return vec2(-b - root, -b + root);
}

/** \`high\` is a height as \`airHeight\` gives it, and \`share\` what haze takes from the light on this step. */
float hazePattern(vec3 p, float high, float share) {
  // Haze gathers in slow banks near the ground and evens out higher up.
  float low = max(exp(-high / (uAirShape.z * 1.4)) * 1.02 - 0.02, 0.0) * smoothstep(0.0002, 0.0008, share);
  if (low <= 0.0) return 1.0;
  float bank = texture(uNoise, (p + uDrift) / vec3(5200.0, 2600.0, 5200.0)).g;
  if (uFogBanks > 0.0) {
    // Fog lies in flat banks, one above the other, with clearer air between them.
    float layers = texture(uNoise, (p + uDrift * 2.0) / vec3(2300.0, 390.0, 2300.0)).r;
    bank = mix(bank, smoothstep(0.28, 0.72, layers), 0.75 * uFogBanks);
  }
  // Dust has hung there for months, and wind has long since mixed it.
  return mix(1.0, mix(0.35 + 1.3 * bank, 0.85 + 0.3 * bank, uWellMixed), low);
}

/**
 * Rain comes down from the cloud of a shower in shafts. They drift with it, and the page lets a kilometer
 * pass in a second, so they are long the way that the wind blows. Else the sky would flicker.
 */
float shaftsAt(vec3 site, float part, float t) {
  vec2 way = showerWay();
  // The town goes by the gusts in \`showers.ts\`, and what lies far away has its own.
  float along = part * showerLength() + site.y * 0.8;
  float dense = texture(uNoise, vec3(along / 9000.0, 0.83, dot(site.xz, vec2(-way.y, way.x)) / 2600.0)).g;
  return mix(1.0, 0.45 + 1.1 * smoothstep(0.25, 0.75, dense), smoothstep(200.0, 2500.0, t));
}

/**
 * Share of the star's light that gets past the clouds to a place below them, seen from the center of the
 * planet. As \`openToward\` in \`clouds.ts\`, which tells the eye.
 */
float openFor(vec3 p) {
  float along = dot(p, uStarDirection);
  float over = uRadius + 0.5 * (uCloud.z + uCloud.w);
  float way = sqrt(max(along * along + over * over - dot(p, p), 0.0)) - along;
  float n = cloudWeather(p + uStarDirection * way, 700.0).x;
  return 1.0 - smoothstep(0.0, 0.7, (n - 1.0 + uCloud.x + 0.06) / 0.46);
}

float farShadow(vec3 p) {
  if (uShadowOn < 0.5 || uNightBeam.w > 0.0) return 1.0;
  vec3 at = (uShadowMatrix[3] * vec4(p, 1.0)).xyz;
  vec2 border = abs(at.xy - 0.5) * 2.0;
  float inside = 1.0 - smoothstep(0.8, 0.98, max(border.x, border.y));
  if (inside <= 0.0 || at.z >= 1.0 || at.z <= 0.0) return 1.0;
  // A star has a width, so the shade of a far rim has no sharp end in the haze. One look at the map would show
  // its points as stairs there.
  float wide = 4.0 / float(textureSize(uShadow, 0).x);
  float lit = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 way = vec2(float(i & 1) * 2.0 - 1.0, float(i >> 1) * 2.0 - 1.0);
    lit += starTap(3, at.xy + (way + 0.5 * vec2(way.y, -way.x)) * wide, at.z);
  }
  return mix(1.0, 0.25 * lit, inside);
}

/**
 * Share of the haze that a shower takes out of the air. Rain of 30 mm in an hour takes a few parts in ten
 * thousand each second, so two thirds are gone after an hour (estimate; drops take large grains first).
 */
const float WASHED = 0.7;

/**
 * How much of the light that a low star sends through rain drops turn toward the eye. Real rain throws most
 * of it on so nearly straight that the star only gets a wider rim. So this is a small part of it.
 */
const float RAIN_GLOWS = 0.025;

/**
 * Light that drops turn back, for each unit that they take from the beam. The numbers follow rays through a
 * ball of water with the laws of Snell and Fresnel, to about a tenth, and an edge is as soft as the disc of
 * the star and small drops make it. Half of what a drop takes is bent around it and goes on. A third is
 * left here instead, chosen by looking: an eye that has settled for a storm would see a glaring disc.
 */
vec3 bowOf(float cosine) {
  float a = acos(clamp(-cosine, -1.0, 1.0)) * 57.29578;
  float wide = uSecondBow.w;
  vec3 x = uBow.rgb - a;
  vec3 y = a - uSecondBow.rgb;
  vec3 first = 0.0042 + 0.068 * exp(-max(x, 0.0) / 9.0) / sqrt(max(x, 0.0) + 0.35 * wide);
  vec3 second = 0.018 * exp(-max(y, 0.0) / 8.0) / sqrt(max(y, 0.0) + 1.4 * wide);
  return uBow.w * 0.33 * smoothstep(150.0, 90.0, a)
    * (0.0017 + first * smoothstep(-wide, 0.65 * wide, x) + second * smoothstep(-1.2 * wide, wide, y));
}

/** Meters over which the light of a flash falls to a third inside of a cloud, near the ground and from orbit. */
const vec2 FLASH_REACH = vec2(1000.0, 1900.0);
/**
 * Light of all lightning at a place in the clouds, from within. It wanders from drop to drop, so it gets
 * less with every meter and not only with the square of the way. \`lumps\` is how thin the cloud is there:
 * towers that hang before the light stay dark.
 */
vec3 flashWithin(vec3 site, float lumps) {
  if (uFlashColor.g <= 0.0) return vec3(0.0);
  float reach = mix(FLASH_REACH.x, FLASH_REACH.y, uFar);
  float sum = 0.0;
  for (int i = 0; i < FLASHES; i++) {
    if (uFlashes[i].w <= 0.0) break;
    float away = length(uFlashes[i].xyz - site) / reach;
    sum += uFlashes[i].w * exp(-away) / (0.35 + away);
  }
  return uFlashColor * sum * (0.12 + 2.3 * pow(smoothstep(0.25, 0.75, lumps), 1.7));
}

/** Way to the side of a channel of lightning at a height, as a share of how far it goes at most. */
float wanders(float y, float key) {
  float sum = 0.0;
  float size = 0.5;
  float grid = 4.0;
  for (int i = 0; i < 7; i++) {
    float at = y * grid;
    float k = floor(at);
    vec2 lot = fract(sin(vec2(k, k + 1.0) * 127.1 + key * 311.7 + uStroke.y * 97.3 + float(i) * 74.7) * 43758.5453) - 0.5;
    sum += size * mix(lot.x, lot.y, at - k);
    size *= 0.56;
    grid *= 2.03;
  }
  return sum;
}
float mainAt(float y) { return wanders(y, 1.0) * smoothstep(1.05, 0.7, y); }
#define BRANCHES 9
/**
 * Share of a pixel that the channel and its branches fill, for a ray that passes it at a height and so
 * far to its side. It is far thinner than a pixel, so it counts by its light and is drawn as wide as one.
 */
float channelAt(float y, float side, float pixel) {
  float h = y / uStroke.z;
  if (h < -0.4 || h > 1.02 || abs(side) > 1.3 * uStroke.z) return 0.0;
  float slope = (mainAt(h + 0.002) - mainAt(h - 0.002)) * uStroke.w / (0.004 * uStroke.z);
  float middle = mainAt(h) * uStroke.w;
  float wide = max(1.2, 0.55 * pixel);
  float all = exp(-pow((side - middle) / (wide * sqrt(1.0 + slope * slope)), 2.0));
  for (int i = 0; i < BRANCHES; i++) {
    float key = float(i) + 2.0 + 9.0 * uStroke.y;
    vec4 lot = fract(sin(key * vec4(12.99, 78.23, 37.72, 54.31)) * 43758.5453);
    float leaves = 0.97 - 0.085 * float(i) - 0.06 * lot.x;
    float ends = 0.08 + 0.36 * lot.y * lot.y;
    float down = leaves - h;
    if (down < 0.0 || down > ends) continue;
    float lean = (lot.w < 0.5 ? -1.0 : 1.0) * (0.3 + 0.9 * lot.z);
    float own = 0.9 * uStroke.w;
    float at = mainAt(leaves) * uStroke.w + (wanders(h, key) - wanders(leaves, key)) * own + lean * down * uStroke.z;
    float bends = (wanders(h + 0.002, key) - wanders(h - 0.002, key)) * own / (0.004 * uStroke.z) - lean;
    all += 0.2 * pow(max(1.0 - down / ends, 0.0), 1.2) * exp(-pow((side - at) / (0.8 * wide * sqrt(1.0 + bends * bends)), 2.0));
  }
  // It comes out of the cloud, which hides its top.
  return all * (1.0 - smoothstep(0.86, 1.0, h));
}

/** From this share of the height of the air on, haze thins out to nothing for an eye outside of it. */
const float HAZE_ENDS = 0.45;

/** 0 near the ground and 1 in orbit, where small lumps of cloud would look like wool. */
float highAbove() { return smoothstep(4000.0, 22000.0, length(airEye - uCenter) - uRadius); }

/**
 * Whether this ray looks down on the clouds, from 0 to 1. Whoever does sees them like a map: how a
 * strong bend would fold their pattern over itself, and every size of their weather. It depends on
 * the ray and not on the height of the eye, or clouds would change their shape while it sinks.
 */
float lookingDown = 0.0;
/** Share of each step of this ray that goes along the ground. */
float across = 1.0;
/**
 * How much longer than wide the patch of clouds is that a pixel covers from orbit. Toward the edge of
 * the planet it is drawn out toward the eye, and what is smaller than it would turn into dots there.
 */
float drawnOut = 1.0;
void lookAtClouds(vec3 ray, vec3 up) {
  float down = -dot(ray, up);
  lookingDown = max(uFar, smoothstep(0.0, 0.12, down));
  across = sqrt(max(1.0 - down * down, 0.0));
  drawnOut = mix(1.0, pow(max(0.5 / max(abs(down), 0.06), 1.0), 1.3), uFar);
}

/** Width of a pixel at a place in the clouds, in meters. */
float pixelAt(vec3 from) { return max(length(from + uCenter - uEye) * uAirFoot, 1.0); }
/**
 * Meters between samples of a pattern at a place in the clouds. Near the ground, a pattern as fine as
 * a step of the march would flicker while the eye moves. Seen from above, a step mostly goes down,
 * through a pattern that hardly changes on the way, so the width of a pixel counts. From orbit the eye
 * hardly moves, and what is lost with a step is all that tells a cloud from cotton.
 */
float grainAt(vec3 from, float grain) {
  return mix(grain, min(grain * drawnOut, max(pixelAt(from) * drawnOut, 0.8 * grain * across * (1.0 - uFar))), lookingDown);
}

/** Level of the noise that bends the clouds. See \`SMOOTH_BEND\`. */
float bendLevel() { return SMOOTH_BEND * lookingDown; }
/**
 * How far the pattern of the clouds is bent at a place, in meters, so that they end in tatters.
 * \`lumps\` is the noise there, at 3,900 m. Right above the town, the map keeps its word about the gap
 * there: bent by more than its own size, a small cloud close by would fold into ripples.
 */
vec3 bentBy(vec3 lumps, vec3 from) {
  float free = smoothstep(1200.0, 6000.0, length(from + uCenter));
  return vec3(lumps.r - 0.5, 0.5 - lumps.g, lumps.g - lumps.r) * mix(2600.0, 800.0, lookingDown) * free;
}

/** How far heaps rise above a cloud and hollows sink into it, as a share of the layer. */
float heaped(float uneven) { return 0.13 * lookingDown * clamp(uneven, -2.0, 2.0); }

/**
 * How strongly lumps tear the border of a cloud for an eye above it. Below it, and in the light that
 * comes from orbit, borders have their own ways to look rough.
 */
float tearing() { return lookingDown * (1.0 - uFar); }
/** Way of the border between the deepest gap and the highest lump, on the scale of \`cloudBorder\`. */
const float TORN = 0.9;
/** Share of that way by which lumps take more from a cloud than they add. */
const float TORN_AWAY = 0.1;
/** Lumps are smaller than a step of the march. A step with cloud in it is cut in so many parts. */
#define CLOUD_PARTS 4
/** Meters between samples around a border, once steps are cut in parts. */
float grainOfParts(float grain) {
  // Curls that the first look has not counted on must not come in.
  return mix(grain, max(grain / float(CLOUD_PARTS), min(grain, CURLS.y)), tearing());
}

/** Height of a deck's upper side, as a share of the layer, for someone who asks every \`grain\` meters. */
float deckTop(vec3 from, float high, float grain) {
  float over = smoothstep(0.4, 0.8, uCloud.x);
  vec3 q = adrift(from);
  vec3 wide = textureLod(uNoise, q / 3900.0, bendLevel()).rgb;
  float lumps = (wide.b - 0.5) * 0.5 * mix(1.0, 0.16, high)
    + (textureLod(uNoise, q / 1050.0, 0.0).g - 0.5) * 0.2 * (1.0 - high);
  // Light and shade have to fall on the shape that is drawn.
  vec3 onSphere = normalize(from + bentBy(wide, from)) * uRadius;
  vec2 weather = cloudWeather(onSphere, grain);
  return cloudBorder(onSphere, grain, weather.x).y + heaped(weather.y) + lumps * mix(0.3, 1.0, over);
}

/** A place in the layer of clouds, and what two reads say about it. */
struct Spot {
  vec3 from;
  vec3 onSphere; // where to ask for its border
  float height; // 0 at the bottom of the layer, 1 at its top
  float grain; // meters between samples around the border
  vec2 weather; // see \`cloudWeather\`
  float large; // size of the lumps here
  vec2 most; // border and top as \`cloudSides\` gives them, or more, but never less
};

/** From above, a veil shows from the very edge of the weather on, and borders lie this much further out. */
const float VEILED = 0.18;
/** Scale on which \`cloudSides\` tells how far a place lies inside. \`detail\` is 1 for the fullest lumps. */
vec3 cloudScale(vec3 sides, float detail) {
  // Lines that follow a smoothstep closely between 0.2 and 0.8.
  sides = 0.5 + (sides - 0.5) * 1.45;
  sides.x += VEILED * lookingDown;
  return (sides * 1.2 - (1.0 - detail) * 0.42 - 0.02) / 0.73;
}

/**
 * First look at a place. Most places hold no cloud, and mostly the map of the weather already says
 * so. \`grain\` is the distance between samples. Detail finer than that would only flicker.
 */
Spot cloudSpot(vec3 from, float grain) {
  Spot spot;
  spot.from = from;
  spot.height = (length(from) - uRadius - uCloud.z) / (uCloud.w - uCloud.z);
  float sharp = grainAt(from, grain);
  // Waves as short as two steps would come and go from step to step and draw a comb.
  vec4 lumps = noiseLevel(adrift(from) / 3900.0, max(log2(sharp / 30.0), bendLevel()));
  spot.large = lumps.b;
  float free = smoothstep(1200.0, 6000.0, length(from + uCenter));
  spot.onSphere = normalize(from + bentBy(lumps.rgb, from)) * uRadius;
  // Bent like this, the pattern changes faster along the ray than it does on the map.
  // Straight up, a step hardly moves over the map, so clouds overhead show all that it knows. On a slanted
  // ray, a border finer than a step would come apart in layers.
  float steep = max(grain * smoothstep(0.1, 0.65, across), min(grain, 40.0));
  spot.grain = mix(steep * mix(1.0, 3.0, free), sharp, lookingDown);
  spot.weather = cloudWeather(spot.onSphere, spot.grain);
  // Curls and lumps move the border by no more than this. See \`cloudBorder\` and \`cloudSides\`.
  float n = spot.weather.x + (spot.grain < CURLS.y ? 0.5 * CURLS.z : 0.0);
  float edge = 1.0 - uCloud.x;
  float border = (n - edge + 0.06) / 0.46;
  if (uFair.x * uFair.y > 0.0) border = max(border, uFair.y - 0.28 - 2.0 * smoothstep(900.0, 5200.0, length(spot.onSphere + uCenter)));
  border += (0.5 - TORN_AWAY) * TORN * tearing();
  if (uCloud.x > 0.98) border = 1.0;
  float over = smoothstep(0.4, 0.8, uCloud.x);
  float top = min(mix(0.3 + 0.7 * smoothstep(0.0, 1.0, border), 1.0, over) + max(heaped(spot.weather.y), 0.0), 1.0);
  spot.most = cloudScale(vec3(border, (1.0 - spot.height / top) / mix(0.55, 0.3, over), 0.0), 1.0).xy;
  return spot;
}

/** A place on the straight way between two others. It takes from them what changes slowly. */
Spot spotBetween(Spot one, Spot other, float share, vec3 from) {
  Spot spot = one;
  spot.from = from;
  spot.onSphere = mix(one.onSphere, other.onSphere, share);
  spot.height = (length(from) - uRadius - uCloud.z) / (uCloud.w - uCloud.z);
  spot.weather = mix(one.weather, other.weather, share);
  spot.large = mix(one.large, other.large, share);
  spot.grain = mix(one.grain, other.grain, share);
  return spot;
}

/**
 * Share of the clouds that is left before a free eye. They open around the line to the place that it
 * looks at. Only the picture opens: the ground keeps its shade, because there the weather goes on.
 */
float stillClosed(vec3 from) {
  if (uOpening.w <= 0.0) return 1.0;
  vec3 beside = from + uCenter - uOpening.xyz;
  beside -= uForward * dot(beside, uForward);
  return smoothstep(0.55, 1.5, length(beside) / uOpening.w);
}

/**
 * How far a place lies inside of a cloud, measured from its border, its base, and its top: 0 and less
 * is outside, 1 and more where it is densest. The least of the three counts.
 */
vec3 cloudSides(Spot spot, float grain) {
  float h = spot.height;
  vec2 field = cloudBorder(spot.onSphere, spot.grain, spot.weather.x);
  float closed = stillClosed(spot.from);
  field.x *= closed;
  float large = spot.large;
  float tears = tearing();
  float heap = 1.0;
  if (tears > 0.0) {
    // The map gives a cloud its outline, the same at every height. Seen from above, that looks like
    // a shape cut out of a board. These lumps differ with the height as well, so its sides bulge.
    float wide = max(pixelAt(spot.from), 0.35 * grain);
    vec3 at = adrift(spot.from);
    float lumps = 0.62 * noiseLevel(at / 830.0, log2(wide / 6.5)).a + 0.38 * noiseLevel(at / 310.0, log2(wide / 2.4)).a;
    float moved = TORN * (lumps - 0.5 - TORN_AWAY);
    // Deep inside they take less, or they would punch round holes. Far outside they add nothing, or
    // crumbs would lie around every cloud.
    moved *= moved < 0.0 ? 1.0 - 0.35 * smoothstep(0.2, 0.7, field.x) : smoothstep(-0.3, 0.1, field.x);
    field.x += tears * closed * moved;
    heap = 0.12 + 0.88 * smoothstep(-0.01, 0.2, fairHeap + 0.1 * (lumps - 0.5));
  }
  // Thick clouds tower and thin ones stay low, which gives a deck its hills.
  float over = smoothstep(0.4, 0.8, uCloud.x);
  float tall = clamp(field.y + heaped(spot.weather.y) + (large - 0.5) * 0.5 * over * mix(1.0, mix(0.16, 0.45, uFar), highAbove()), 0.12, 1.0);
  // Where a cloud is narrow, it is low as well. Otherwise its edge would be a cliff.
  tall *= mix(1.0, heap * (0.1 + 0.9 * smoothstep(-0.05, 0.75, field.x)), tears);
  // Measured in heights of a cloud that hardly rises, its top would be far away at once, and the straight
  // line between two samples would end it too early.
  float scale = max(tall, 0.12);
  float base = 0.16 * (1.0 - large) * over;
  float small = noiseLevel(adrift(spot.from) / 1050.0, log2(grainAt(spot.from, grain) / 8.0)).g;
  float detail = mix(large, small, mix(0.5, 0.75, uFar));
  // On the way up, small lumps would look like wool. The large shapes stay, until clouds are lit as
  // a photograph from orbit shows them, and then the small ones tell how rough they are.
  detail = mix(detail, 0.62, 0.72 * (1.0 - uFar) * smoothstep(5000.0, 24000.0, length(airEye - uCenter) - uRadius));
  return cloudScale(vec3(field.x, (h - base) / 0.16, (tall - h) / (scale * mix(0.55, 0.3, over))), detail);
}

float least(vec3 v) { return min(v.x, min(v.y, v.z)); }

/** Adds up smoothstep(0.0, 1.0, u) from far below up to u. */
float cloudShare(float u) {
  return u <= 0.0 ? 0.0 : u < 1.0 ? u * u * u * (1.0 - 0.5 * u) : u - 0.5;
}
/** Mean of smoothstep(0.0, 1.0, u) on a straight way from one value to another. */
float cloudMean(float u, float v) {
  float slope = v - u;
  return abs(slope) < 0.01 ? smoothstep(0.0, 1.0, 0.5 * (u + v)) : (cloudShare(v) - cloudShare(u)) / slope;
}

/** Share of the lamps' light that a cloud sends on toward the eye. */
const float TOWN_IN_CLOUD = 0.9;

struct Cloud {
  float at;
  vec3 light;
  float kept;
};

vec3 townAt;
vec3 townLight = vec3(0.0);
/** Adds up all lamps of the colony. From inside a cloud they are one soft light. */
void gatherTown() {
  float sum = 0.0;
  townAt = vec3(0.0);
  townLight = vec3(0.0);
  for (int g = 0; g < GLOWS; g++) {
    float weight = dot(uGlowLight[g], vec3(0.333));
    townAt += (uGlow[g].xyz - uCenter) * weight;
    townLight += uGlowLight[g];
    sum += weight;
  }
  if (sum > 0.0) townAt /= sum;
}

#define PUFFS 9
/**
 * Steam over a lava lake. It stands over the mountain by day, and by night the lake lights it from
 * below. Each puff is a soft ball, whose share on a ray has a closed form.
 */
Cloud plumeOf(vec3 ray, float t1) {
  Cloud plume;
  plume.at = 1e9;
  plume.light = vec3(0.0);
  plume.kept = 1.0;
  vec3 to = uCrater.xyz - airEye;
  float lake = uCrater.w;
  float ahead = dot(to, ray);
  // Most rays pass far beside it.
  if (lake <= 0.0 || length(to - ray * ahead) > lake * 14.0) return plume;
  vec3 up = normalize(uCrater.xyz - uCenter);
  float room = max(uCloud.w - length(uCrater.xyz - uCenter) + uRadius, lake);
  // Below a closed deck, steam is gray. In full light it would stand there like a lamp.
  float opens = 1.0;
  if (uCloud.x > 0.0) opens = mix(min(openFor(uCrater.xyz - uCenter), 1.0 - starShut(uCrater.xyz)), 1.0, uFar);
  float gray = mix(max(uShower.w, 0.0), 1.0, opens);
  float thick = 0.0;
  vec3 light = vec3(0.0);
  for (int k = 0; k < PUFFS; k++) {
    float share = (float(k) + 0.4) / float(PUFFS);
    float rise = lake * (0.1 + 6.4 * share);
    // Seen from space, the clouds have come down, and steam that rose above them would stick out of the
    // air. It stops where they do, and from there on the wind carries it away.
    float stops = room * (1.0 - exp(-rise / room));
    float turns = (rise - stops) * uThin.z;
    vec3 middle = to + up * (rise - turns) + uCraterLean * (rise * (0.25 + share) + turns);
    float size = lake * (0.5 + 1.7 * share);
    float along = dot(middle, ray);
    vec3 beside = ray * along - middle;
    float near = exp(-dot(beside, beside) / (size * size)) * smoothstep(-0.7, 0.7, (t1 - along) / size);
    if (near < 0.002 || along < 0.0) continue;
    vec3 q = airEye + ray * along + uDrift * 2.0;
    float rough = texture(uNoise, q / (lake * 5.2)).g * 0.65 + texture(uNoise, q / (lake * 1.7)).a * 0.35;
    vec3 p = airEye + ray * along - uCenter;
    float height = length(p) - uRadius;
    float part = 2.4 * near * (1.0 - share) * smoothstep(0.16, 0.86, rough + 0.34 * near - 0.12 * share);
    // It thins out before the limit above, and under a deck it runs into the clouds instead of ending at
    // them in a straight line.
    part *= 1.0 - smoothstep(9.0, 14.0, length(to - ray * ahead) / lake);
    part *= 1.0 - (1.0 - uFar) * smoothstep(0.2, 0.6, uCloud.x) * smoothstep(0.55, 1.0, height / uCloud.z) * (1.0 - highAbove());
    float sine = dot(p, uStarDirection) / length(p);
    // The side toward the star is brighter.
    float side = 0.5 + 0.5 * dot(normalize(beside * sqrt(near) - ray * size * 0.5), uStarDirection);
    vec3 day = uStarLight * (starlightAt(height, sine) * 0.26 * (0.3 + side) * opens + skyAt(height, sine) / PI * 0.8 * gray);
    float gap = rise / (lake * 1.5);
    light += part * (day + uNight * 0.7 + uCraterLight / (1.0 + gap * gap));
    thick += part;
  }
  if (thick <= 0.0) return plume;
  plume.at = ahead;
  plume.kept = exp(-thick);
  plume.light = light / thick * (1.0 - plume.kept);
  return plume;
}

/**
 * What the shape of a deck and the sheet of ice above it make of the star's light on a ray. The second
 * number is how steeply the clouds rise away from the star there, which means that they face it.
 */
vec2 cloudSlopes(vec3 from, vec3 ray, float t0, float t1) {
  // The steps are too coarse to see the slopes of a deck, so they come from its shape directly.
  float slopes = 1.0;
  float facing = 0.0;
  float high = highAbove();
  float over = smoothstep(0.35, 0.7, uCloud.x);
  // Among the clouds, nobody sees a deck. Its slopes fade before the eye gets there, or all clouds
  // would turn from gray to white at once.
  float seen = smoothstep(0.0, 0.8 * (uCloud.w - uCloud.z), length(airEye - uCenter) - uRadius - uCloud.w);
  if (seen > 0.0) {
    // Where a ray no longer meets the base of the clouds, its way through them suddenly doubles. A share
    // of all of it would draw that border as a line along the horizon.
    vec3 q = from + ray * (t0 + min(0.25 * (t1 - t0), 1000.0));
    vec3 up = normalize(q);
    float sine = dot(up, uStarDirection);
    vec3 side = uStarDirection - up * sine;
    float leaning = length(side);
    float fine = pixelAt(q) * drawnOut;
    // Beyond the edge of the day, the star still reaches the tops of the clouds for a while.
    float dusk = -sqrt(2.0 * uCloud.w / uRadius);
    float lit = smoothstep(dusk, dusk + 0.12, sine);
    if (leaning > 0.02 && (lit > 0.0 || uFar > 0.0)) {
      side /= leaning;
      // From orbit, the map of the weather knows the heaps on a cloud, and each has its own bright side.
      float e = mix(mix(170.0, 900.0, high), max(220.0, 1.5 * fine), uFar);
      float rise = (deckTop(q + side * e, high, e * 0.5) - deckTop(q - side * e, high, e * 0.5)) / (2.0 * e);
      e = mix(mix(544.0, 2880.0, high), max(1440.0, e), uFar);
      float wide = (deckTop(q + side * e, high, e * 0.3) - deckTop(q - side * e, high, e * 0.3)) / (2.0 * e);
      float tall = mix(1000.0, 3400.0, high);
      float tilt = -(rise * mix(0.6, 0.3, uFar) + wide) * tall;
      // Under a low star nearly every slope would reach a hard limit, and each cloud would fall into
      // a lit and a dark half with a line between them. So the limits, 0.47 and 2.1, are never met.
      float slant = tilt * leaning / max(sine, 0.6);
      float near = exp(0.75 * slant / (1.0 + abs(slant)));
      slopes = mix(1.0, near, max(high, over) * lit * (1.0 - uFar));
      // Cut off like that, half of a cloud would be one even gray from orbit, with an edge along
      // which it begins. No side of a cloud is steeper than a roof.
      facing = 2.0 * tilt / (1.0 + 2.0 * abs(tilt));
    }
    // The low parts of a deck lie deeper in the air and in the shade of the rest.
    slopes *= mix(1.0, 0.66 + 0.42 * smoothstep(0.2, 0.95, deckTop(q, high, uFar * fine)), over);
    slopes *= 1.0 + over * high * clamp(cloudRelief(q, uFar * fine) * 1.9, -0.45, 0.3);
    slopes = mix(1.0, slopes, seen);
  }
  // The sheet of ice above throws its own soft shade on the deck.
  vec3 middle = from + ray * mix(t0, t1, 0.3);
  float below = max(dot(normalize(middle), uStarDirection), 0.12);
  slopes *= exp(-veilAt(middle + uStarDirection * (uVeil.y - uCloud.w) / below) * 0.85);
  return vec2(slopes, facing);
}

/** Meters after which the lumps of far clouds repeat. */
const float LUMPS = 2900.0;

/**
 * A cloud turns opaque within a few dozen meters, and a step is several times as long. If each step
 * had the density of one place, the near side of the cloud would lie on a few flat slices, and its
 * edges would look like combs. So between two samples, border, base, and top count as straight lines.
 * The part of the step that lies inside of all three is known exactly, and light is asked for where
 * the eye really meets the cloud. Straight up or down, a few steps are enough.
 */
Cloud marchCloud(vec3 from, vec3 ray, float t0, float t1, float cosine) {
  Cloud cloud;
  cloud.at = t0;
  cloud.light = vec3(0.0);
  cloud.kept = 1.0;
  if (t1 <= t0) return cloud;
  float dt = max((t1 - t0) / float(CLOUD_STEPS), (uCloud.w - uCloud.z) * 0.34);
  float sum = 0.0;
  float weight = 0.0;
  float phase = mix(lobe(0.72, cosine), lobe(-0.2, cosine), 0.35);
  float soft = mix(lobe(0.3, cosine), 1.0 / (4.0 * PI), 0.5);
  vec2 slopes = vec2(-1.0, 0.0);
  float shade = 0.0;
  float comesIn = 1.0;
  int shaded = -1; // the step that both of them belong to
  float high = highAbove();
  // Optical depth of the whole layer, as \`Stage.breathe\` spreads it over its height.
  float whole = uCloud.y * (uCloud.w - uCloud.z) * 0.62;
  // Light that bounced around for long makes up most of what a thick cloud sends back to space.
  float bounced = mix(0.9, 1.9, high);
  // Whoever comes down looks for the town. Clouds make way between it and an eye above them.
  // A storm stays shut, for a hole in it would tell of the eye and not of the weather.
  vec3 home = -uCenter - from;
  float above = smoothstep(uCloud.z, uCloud.w, length(from) - uRadius) * (1.0 - high);
  float gap = above * uGap * step(0.0, dot(home, ray));
  vec3 p = from + ray * t0;
  if (gap > 0.0) {
    // The rim of that hole is as torn as any other.
    float rim = textureLod(uNoise, adrift(p) / 1900.0, 1.0).r - 0.5;
    gap *= 1.3 * (1.0 - smoothstep(100.0, 800.0, length(cross(home, ray)) + rim * 900.0));
  }
  lookAtClouds(ray, normalize(p));
  // How far the lumps of far clouds give way to the heaps of the weather. A cloud in a broken sky shows
  // its side even to an eye above it, so it keeps some of them. A closed sky shows only its top.
  float topped = lookingDown * mix(0.4, 1.0, smoothstep(0.4, 0.8, uCloud.x));
  int parts = tearing() > 0.0 ? CLOUD_PARTS : 1;
  float grain = mix(dt, dt / float(CLOUD_PARTS), tearing());
  Spot next = cloudSpot(p, dt);
  next.grain = grainOfParts(next.grain);
  vec3 after;
  bool known = false;
  for (int i = 0; i < CLOUD_STEPS; i++) {
    float start = t0 + float(i) * dt;
    float span = min(dt, t1 - start);
    if (span <= 0.0) break;
    Spot last = next;
    next = cloudSpot(from + ray * (start + span), dt);
    next.grain = grainOfParts(next.grain);
    bool passed = known;
    known = false;
    vec2 most = max(last.most, next.most);
    if (min(most.x - gap, most.y) <= 0.0) continue;
    vec3 before = passed ? after : cloudSides(last, grain) - vec3(gap, 0.0, 0.0);
    known = true;
    float part = span / float(parts);
    Spot far = last;
    for (int j = 0; j < parts; j++) {
      float begin = start + float(j) * part;
      Spot near = far;
      far = next;
      if (j < parts - 1)
        far = spotBetween(last, next, float(j + 1) / float(parts), from + ray * (begin + part));
      if (j > 0) before = after;
      after = cloudSides(far, grain) - vec3(gap, 0.0, 0.0);
      if (least(max(before, after)) <= 0.0) continue;
      vec3 slope = after - before;
      float enter = 0.0;
      float leave = 1.0;
      for (int k = 0; k < 3; k++) {
        if (before[k] < 0.0) enter = max(enter, -before[k] / slope[k]);
        else if (after[k] < 0.0) leave = min(leave, -before[k] / slope[k]);
      }
      if (leave <= enter) continue;
      float middle = least(before + slope * 0.5 * (enter + leave));
      float share = 0.5 * (leave - enter)
        * (cloudMean(least(before + slope * enter), middle) + cloudMean(middle, least(before + slope * leave)));
      // A cloud right before the eye would hide everything at once, so it thins out there.
      float t = begin + 0.5 * (enter + leave) * part;
      float thick = share * uCloud.y * part * smoothstep(0.0, 500.0, t);
      // How deep the cloud is here, the map says, and the tatters at this very spot.
      vec2 weather = mix(near.weather, far.weather, 0.5 * (enter + leave));
      float deep = 0.0;
      if (uFar > 0.0) {
        float place = (weather.x - 1.0 + uCloud.x) / uCloud.x;
        vec3 at = before + slope * mix(enter, leave, 0.6);
        float inside = least(at);
        // The map says nothing about the small clouds of a fair day over the town. Their own border
        // does, read backward from \`cloudScale\` and \`cloudBorder\`.
        float gone = 1.0 - smoothstep(900.0, 5200.0, length(near.onSphere + uCenter));
        if (uFair.x > 0.0 && gone > 0.0) {
          float border = ((at.x * 0.73 + 0.18) / 1.2 - VEILED * lookingDown - 0.5) / 1.45 + 0.5;
          place = max(place, gone * (border * 0.46 - 0.06) / uCloud.x);
        }
        // However thick a cloud is, it begins with a veil, or it would end like torn paper.
        deep = cloudDepth(min(mix(clamp(place, 0.0, 1.0), clamp(inside, 0.0, 1.0), TATTERED), 0.8 * inside));
        deep = unevenDepth(deep, weather.y);
        thick *= mix(1.0, BEAM * deep / whole, uFar);
      }
      // Heaps and hollows of the weather, for an eye above the clouds that is too low for \`uFar\`.
      float grown = exp(UNEVEN * weather.y * lookingDown * (1.0 - uFar));
      thick *= grown;
      if (thick <= 1e-5) continue;
      t = begin + mix(enter, leave, 1.0 / (2.0 + thick)) * part;
      // Tatters are smaller than a step. They are asked for once, where the eye meets the cloud.
      p = from + ray * t;
      float r = length(p);
      vec3 up = p / r;
      // At a flat angle they lie closer together than pixels do.
      float flat_ = max(abs(dot(ray, up)), 0.04);
      vec4 tatters = textureLod(uNoise, adrift(p) / 690.0, log2(max(t / (2900.0 * flat_), 1.0)));
      // Lumps with creases between them suit a cloud beside or over the eye. Seen from above, the
      // creases would run together to a net of cracks.
      // Even roughness all over would look like felt, so heaps are rough and hollows are smooth.
      float torn = tatters.b;
      if (lookingDown > 0.0) {
        float finer = textureLod(uNoise, adrift(p) / 190.0, log2(max(t / (800.0 * flat_), 1.0))).a;
        float rough = 0.15 + 0.85 * smoothstep(-0.8, 1.4, weather.y);
        finer = 0.6 * tatters.a + 0.4 * finer;
        torn = mix(torn, 0.5 + rough * (finer - 0.5), lookingDown);
        // They also gnaw at its thin rim, which is far wider than they are.
        thick *= mix(1.0, smoothstep(-0.3, 0.3, middle - 0.7 * (1.0 - finer)), lookingDown * (1.0 - uFar));
      }
      // From afar and near the horizon nothing is left of them. The eye sees the side of the cloud there,
      // so larger lumps take their place. They tear its rim and give it a lit side.
      float distant = smoothstep(4000.0, 14000.0, t);
      // Right overhead those creases would look like strokes of a brush. There, soft lumps take their place.
      torn = mix(torn, 0.5 + 0.8 * (tatters.g - 0.5), (1.0 - lookingDown) * smoothstep(0.12, 0.45, flat_));
      torn = mix(0.5, torn, max(1.0 - distant, uFar));
      // Its rim frays there. A smooth one would look cut out of paper.
      float frays = (1.0 - lookingDown) * (1.0 - distant) * smoothstep(0.1, 0.4, flat_);
      if (frays > 0.0) {
        float finer = 0.6 * tatters.a + 0.4 * noiseLevel(adrift(p) / 210.0, log2(max(t / (900.0 * flat_), 1.0))).g;
        thick *= mix(1.0, smoothstep(-0.12, 0.34, middle - 0.75 * (1.0 - finer) + 0.22), frays);
      }
      float aside = max(distant, 1.0 - smoothstep(0.15, 0.45, flat_)) * (1.0 - high);
      // A closed deck shows no sides, and lumps would lie on it like scales.
      aside *= 1.0 - 0.75 * (1.0 - topped) * (1.0 - uShower.w) * 1.5 * smoothstep(0.05, 0.3, weather.x - 1.0 + uCloud.x);
      vec3 lump = adrift(p) / LUMPS;
      float fine = log2(max(t / (LUMPS * 2.5), 1.0));
      // Seen from above, lumps of one size with creases between them would lie side by side like crumbs.
      // There, a pattern of several sizes without creases takes their place, strong on heaps and weak in
      // hollows.
      vec2 kinds = aside > 0.0 ? textureLod(uNoise, lump, fine).bg : vec2(0.5);
      float lumps = mix(kinds.x, kinds.y, topped);
      float heap = mix(0.3, 1.0, smoothstep(-0.8, 1.4, weather.y));
      thick *= mix(1.0, mix(smoothstep(0.36, 0.6, lumps) * 1.6, exp(1.6 * heap * (lumps - 0.5)), topped), aside);
      thick *= 0.25 + 1.5 * torn;
      float kept = exp(-thick);
      // From below, one sees the base of a cloud. What is thick above it takes light away, and its thin
      // rim shines. The cloud of a storm hangs down in folds.
      float based = (1.0 - lookingDown) * (1.0 - distant);
      float base = 1.0;
      float folds = torn;
      if (based > 0.0) {
        float level = log2(max(t / (4200.0 * flat_), 1.0));
        vec3 at = adrift(p);
        folds = 0.55 * noiseLevel(at / 5200.0, level - 1.5).r + 0.3 * noiseLevel(at / 1900.0, level).g + 0.15 * tatters.g;
        float core = smoothstep(0.15, 1.3, (before + slope * 0.5 * (enter + leave)).x) * smoothstep(-2.2, 1.0, weather.y);
        float deepens = 1.0 - uShower.w;
        base = mix(1.25, 0.55, core) * mix(1.0, 0.45 + 1.1 * smoothstep(0.25, 0.75, folds), 0.35 + 0.55 * deepens) * mix(uShower.w, 1.0, uLid.x * (1.0 - core) * 0.7);
        base = mix(1.0, base, based);
      } else base = mix(1.0, uShower.w, (1.0 - lookingDown));
      float height = r - uRadius;
      float sine = dot(up, uStarDirection);
      if (slopes.x < 0.0) slopes = cloudSlopes(from, ray, t0, t1);
      // How much cloud lies between here and the star. What is hardly seen takes it from its neighbor,
      // and so do further parts of a step. But an eye above a closed sky looks at one even top, and
      // there the border between the two would be a line. So each part has its own shade for it. The first
      // one has no neighbor. Were it left in full light, a bright line would follow the rim of each cloud.
      float shows = cloud.kept * (1.0 - kept);
      bool seen = shows > 0.03 / float(parts) || (shaded < 0 && shows > 0.003);
      if (seen && (shaded != i || lookingDown > 0.0)) {
        shaded = i;
        shade = 0.0;
        float reach = (uCloud.w - uCloud.z) * 0.35;
        for (int k = 1; k <= 3; k++) {
          // A shade is soft, so the finest lumps are left out.
          Spot spot = cloudSpot(p + uStarDirection * reach * float(k) * 0.8, reach * 3.0);
          if (spot.height > 1.0) break;
          if (min(spot.most.x, spot.most.y) > 0.0) shade += smoothstep(0.0, 1.0, least(cloudSides(spot, reach * 3.0)));
        }
        shade *= uCloud.y * reach * 0.8;
        // A star that stands low, or has just set, shines on a cloud from below and through a gap far away.
        // Under a sky that is closed as far as that, no evening glows.
        if (sine < 0.35 && uFar < 1.0 && high < 1.0) {
          float away = smoothstep(1000.0, 5000.0, sine > 0.0 ? 300.0 / max(sine, 0.03) : 10000.0 - 2.0 * sine * r);
          comesIn = mix(1.0, mix(0.12, 1.0, openFor(p)), away * smoothstep(0.35, 0.2, sine) * (1.0 - high));
        }
      }
      vec3 direct = uStarLight * starlightAt(height, sine);
      float body = 1.0;
      if (aside > 0.0 && seen) {
        kinds = textureLod(uNoise, lump + uStarDirection * 0.06, fine).bg;
        float starward = mix(kinds.x, kinds.y, topped);
        body = clamp(1.0 + 3.0 * (lumps - starward) + 1.2 * (lumps - 0.5), 0.45, 1.45);
        body = mix(1.0, body, aside * mix(1.0, 0.6 * heap, topped));
      }
      // Two terms stand for light that crossed the cloud once and light that bounced around in it.
      vec3 lit = direct * mix(comesIn, 1.0, uFar) * slopes.x * body * pow(grown, 0.3) * (0.8 + 0.4 * torn) * (phase * exp(-shade) + soft * bounced * exp(-shade * 0.22));
      float h = clamp((height - uCloud.z) / (uCloud.w - uCloud.z), 0.0, 1.0);
      vec3 sky = uStarLight * skyAt(height, sine) / PI;
      vec3 around = (body * sky * (0.45 + 0.75 * h) + uNight * (0.5 + 0.7 * h)) * 0.55;
      if (uFar > 0.0) {
        // From orbit a cloud sends back the share of its light that its depth asks for. The march adds
        // that up over the share of the ground that it hides, so a veil does not come out darker than
        // the land below it. Relief and tatters only spread that light: some spots get more than their
        // part and others less.
        // A side that faces the star gets its light as a wall does. So under a low star, clouds are
        // far brighter there than on top, and what turns away lies in the shade.
        float falls = litShare(sine, slopes.y);
        float hides = max(1.0 - exp(-BEAM * deep), 1e-4);
        vec3 sent = direct * falls * (1.0 - cloudThrough(deep, falls)) / (PI * hides)
          * slopes.x * (0.75 + 0.5 * torn) * (0.65 + 0.35 * exp(-0.35 * shade)) * 1.1;
        lit = mix(lit, sent, uFar);
        around = mix(around, sky * (1.0 - cloudThrough(deep, 0.6)) / hides + uNight * (0.5 + 0.7 * h) * 0.55, uFar);
      }
      // Lamps shine into the clouds above the town, so it can be found under a closed deck. Whoever
      // stands below sees little of that, or a brown ceiling would take the place of the blue night.
      vec3 gap = p - townAt;
      vec3 below = townLight * (TOWN_IN_CLOUD * uGlowBoost * mix(0.12, 1.0, high)) / (dot(gap, gap) + 250000.0);
      // From orbit the eye gets used to a bright town, as it does with the glow in the air.
      below /= 1.0 + uFar * dot(below, vec3(0.333)) * uExposure / GLOW_LIMIT.y;
      vec3 flash = vec3(0.0);
      if (uFlashColor.g > 0.0) {
        // From orbit, towers as wide as a town stand before the light.
        vec3 at = adrift(p);
        float towers = 0.5 * noiseLevel(at / 21000.0, 0.0).g + 0.5 * noiseLevel(at / 6500.0, 1.0).b;
        // An eye above the deck sees heaps as wide as they are high. Smaller ones would lie there like spots.
        float heaps = 0.24 + 0.3 * towers + 0.17 * noiseLevel(at / 2900.0, 0.0).g + 0.06 * tatters.g;
        flash = flashWithin(p + uCenter, mix(mix(0.5 * (torn + folds), heaps, lookingDown), towers, uFar));
      }
      vec3 gained = uCloudColor.rgb * ((lit + around) * base + below + flash) * (1.0 - kept) * cloud.kept;
      cloud.light += gained;
      sum += t * cloud.kept * (1.0 - kept);
      weight += cloud.kept * (1.0 - kept);
      cloud.kept *= kept;
      if (cloud.kept < 0.01) break;
    }
    if (cloud.kept < 0.01) break;
  }
  if (weight > 0.0) cloud.at = sum / weight;
  return cloud;
}

${CLOUD_BODY}
${FRONT_SHADE_OF_AIR}
${FRONT_BODY}

#ifdef CLOUD_DECK
${CLOUD_DECK}
#endif

/** Whether the star is seen from a place near the town, past houses and hills. */
float nearShadow(vec3 p) {
  if (uShadowOn < 0.5 || uNightBeam.w > 0.0) return 1.0;
  for (int i = 1; i < 3; i++) {
    vec3 at = (uShadowMatrix[i] * vec4(p, 1.0)).xyz;
    if (max(abs(at.x - 0.5), abs(at.y - 0.5)) > 0.47 || at.z <= 0.0 || at.z >= 1.0) continue;
    return starTap(i, at.xy, at.z);
  }
  return farShadow(p);
}

const int LOW_STEPS = 16;
/** Height of the mist that surf beats out of the sea, in meters. */
const float SPRAY_HEIGHT = 24.0;
/** How far hills in the picture may rise above the place that a free eye looks at, in meters. */
const float HILLS = 60.0;
/**
 * How far mist and spray belong to the water at a place, and how far to the land. Off the shore they hang
 * above the water, but the map of the land knows the bed of the sea and not the water, and it ends in the
 * middle of the sea. So they change over slowly toward the rim of the map. A hard border would be a line
 * with steps in the sea.
 */
float offShore(vec3 p) { return smoothstep(0.55, 1.0, max(abs(p.x), abs(p.z)) / uLayHalf); }
/** How much spray hangs at a place, \`height\` above the land and \`over\` above the water. */
float sprayAt(vec3 p, float over, float height) {
  float open = exp(-over / SPRAY_HEIGHT) * mix(0.06, 1.0, smoothstep(0.9, 2.4, max(abs(p.x), abs(p.z)) / uLayHalf));
  return mix(exp(-height / SPRAY_HEIGHT), open, offShore(p));
}
/**
 * What hangs over the ground near the eye: blown sand or snow, fog, and crystals of ice. Houses
 * cut their shade out of it, so low light arrives in shafts. \`foot\` is how high the ground lies
 * above the town's level where no map tells it.
 */
void throughLow(vec3 ray, float t1, float foot, float cosine, inout vec3 light, inout vec3 kept) {
  float level = uFree.w > 0.0 ? length(airEye - uCenter) + uCenter.y : uEye.y;
  if (uLow.x <= 0.0 || level > 900.0) return;
  float deep = max(uLow.y, uLow.w > 0.0 ? SPRAY_HEIGHT : 0.0) * 6.0;
  // A free eye rests high above all of this, and its steps begin where the mist does.
  float begins = uFree.w > 0.0 ? max(sphere(airEye - uCenter, ray, foot - uCenter.y + deep + HILLS).x, 0.0) : 0.0;
  // Spray hangs thin and deep, so it takes a long way to see it.
  float far = min(t1, begins + (uLow.w > 0.0 ? 2600.0 : 620.0)) - begins;
  if (far <= 0.0) return;
  float share = uFree.w > 0.0 ? smoothstep(900.0, 500.0, level) : 1.0;
  float crowd = uLow.w > 0.0 ? 2.4 : 1.8;
  vec3 up = normalize(airEye - uCenter);
  float sine = dot(up, uStarDirection);
  vec3 star = uStarLight * starlightAt(max(length(airEye - uCenter) - uRadius, 0.0), sine) * (0.85 * lobe(uLow.z, cosine) + 0.15 * lobe(-0.2, cosine));
  if (uCloud.x > 0.0) {
    vec2 field = cloudField(normalize(airEye - uCenter + uStarDirection * uCloud.z / max(sine, 0.12)) * uRadius);
    star *= exp(-field.x * uCloud.y * (uCloud.w - uCloud.z) * 0.55);
  }
  // The other clouds have gaps, but that of a shower lies before all of them.
  if (uCloses > 0.0) star *= 1.0 - uCloses * starShut(airEye);
  // Over bright land or water, as much light comes from below as from the sky.
  vec3 above = skyAt(0.0, sine);
  // Mist is as bright as the sky around it, or it would stand before it as a dark strip.
  vec3 around = uStarLight * skySide(cosine) * (above * (uLow.w > 0.0 ? 0.95 : 0.6) + (above + starlightAt(0.0, sine) * max(sine, 0.0)) * 0.16) / PI + uNight;
  // Under the deck of a storm that sky is dark and gray, and the clear one would make the mist shine.
  if (uCloud.x > 0.0 && uShower.w < 1.0) {
    float under = smoothstep(-0.06, 0.2, cloudWeather(airEye - uCenter, 700.0).x - 1.0 + uCloud.x);
    around = mix(around, vec3(dot(around, vec3(0.33, 0.45, 0.22))) * 0.8 * uShower.w, under);
  }
  around = mix(around, uRainVeil * 3.0 / 7.0, uCloses);
  // In the front of a storm of dust it gets no more light than that dust, and lies behind it.
  float buried = uFront.w > 0.0 ? uFrontTint.a : 0.0;
  if (uFront.w > 0.0) {
    float past = pastFront(airEye);
    star *= past * (1.0 - buried);
    around *= mix(0.5, 1.0, past) * mix(1.0, 0.25, buried);
  }
  float dusty = buried * uFrontSize.w * (1.0 - uFrontShape.z);
  float before = 0.0;
  float gone = 0.0;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < LOW_STEPS; i++) {
    float after = pow(float(i + 1) / float(LOW_STEPS), crowd);
    float t = begins + mix(before, after, 0.5) * far;
    float dt = (after - before) * far;
    before = after;
    vec3 p = airEye + ray * t;
    // Beyond the known land, the ground or the sea falls away with the curve of the planet.
    float risen = length(p - uCenter) + uCenter.y - foot;
    // The map lies below the town, and not on the other side of the globe.
    float bowed = uFree.w > 0.0 ? p.y - risen : -0.5 * dot(p.xz, p.xz) / uRadius;
    float height = max(p.y > -300.0 || uFree.w <= 0.0 ? p.y - layAt(p.xz, bowed) : risen, 0.0);
    float over = max(p.y - bowed, 0.0);
    float misty = uLow.w > 0.0 ? mix(height, min(height, over), offShore(p)) : height;
    if (misty > deep) {
      // No hill rises as steeply as this, so the ray will not come back down to the mist.
      if (uFree.w <= 0.0 && ray.y > 0.7) break;
      continue;
    }
    // It drifts in sheets that the wind draws out, at the pace of the wind. So near to the eye, the haste
    // of the clouds would make the whole street flicker.
    float sheet = texture(uNoise, vec3(dot(p.xz + uDrift.xz / 9.0, uWind), (uFree.w > 0.0 ? height : p.y) * 6.0, dot(p.xz, vec2(-uWind.y, uWind.x)) * 3.5) / 190.0).g;
    float loss = (uLow.x * exp(-misty / uLow.y) * (0.35 + 1.3 * sheet) + uLow.w * sprayAt(p, over, height)) * share * dt;
    vec2 at = (p.xz - uPoolArea.xy) / max(uPoolArea.z, 1.0);
    vec3 lamps = vec3(0.0);
    if (max(abs(at.x), abs(at.y)) < 1.0) {
      // Light that falls out of a door fills the fog above the ground that it reaches.
      lamps = uWindowLight * textureLod(uPools, at * 0.5 + 0.5, 0.0).rgb * exp(-height * mix(0.45, 0.24, uFogBanks))
        * (1.0 + 5.0 * uFogBanks) / PI;
    }
    vec3 here = star * nearShadow(p) + around + lamps;
    sum += here * exp(-gone - dusty * t) * (1.0 - exp(-loss));
    gone += loss;
  }
  light = uLowColor * sum + light * exp(-gone);
  kept *= exp(-gone);
}

/** Radius of the lamp in the room, as a share of the map of what it sees. */
const float LAMP_SIZE = 0.035;
/** Light of the room behind the target window, on its way through the air outside. */
vec3 shaftOfWindow(vec3 ray, float t1) {
  if (uLampPosition.w <= 0.0) return vec3(0.0);
  vec3 to = uLampPosition.xyz - airEye;
  float b = dot(to, ray);
  float h2 = max(dot(to, to) - b * b, 0.02);
  if (h2 > 700.0) return vec3(0.0);
  // Samples crowd where the ray comes closest to the lamp, each for the same share of its light.
  float h = sqrt(h2 + 1.0);
  float a0 = atan(-b / h);
  float a1 = atan((t1 - b) / h);
  const int N = 26;
  float sum = 0.0;
  for (int i = 0; i < N; i++) {
    float t = b + h * tan(mix(a0, a1, (float(i) + 0.5) / float(N)));
    vec3 p = airEye + ray * t;
    vec4 at = uLampMatrix * vec4(p, 1.0);
    if (at.w <= 0.0) continue;
    vec3 q = at.xyz / at.w;
    if (min(q.x, q.y) < 0.0 || max(q.x, q.y) > 1.0 || q.z > 1.0) continue;
    vec3 away = p - uLampPosition.xyz;
    // The lamp has a size, and each sample asks another part of it. For a lamp that is a point, a
    // bar in the window would throw a black sheet into the air, seen as a line from its own plane.
    float turn = float(i) * 2.3999632;
    q.xy += vec2(cos(turn), sin(turn)) * LAMP_SIZE * sqrt(fract(float(i) * 0.618 + 0.5)) * smoothstep(1.4, 4.0, length(away));
    float lit = texture(uLampShadow, vec3(clamp(q.x, 0.001, 0.999) * 0.5, q.y, q.z));
    float height = max(p.y - layAt(p.xz, 0.0), 0.0);
    // The room itself has clean air.
    lit *= smoothstep(1.4, 3.2, length(away));
    sum += lit * exp(-height / 6.0) * (0.55 + 0.45 * lobe(0.5, dot(normalize(away), -ray)) * 4.0 * PI * 0.4);
  }
  float scatter = uLow.x * 2.4 + 6.0 * dot(uGas + uHaze * uHazeAlbedo, vec3(0.333));
  return uWindowLight * uLampPosition.w * sum * (a1 - a0) / float(N) / h * scatter / (4.0 * PI);
}

/**
 * How often a ray goes through a sheet around the planet, where 1 is straight down through all of it.
 * The sheet is densest at \`radius\` and has no edge: within \`soft\` meters, it falls to a third. A ray
 * that only grazes it stays in it for long, and that has to begin and to end as softly, or the sheet
 * would stand around the planet as a line. See \`sheetGrazed\` in \`rim.ts\`.
 */
float throughSheet(vec3 from, vec3 ray, float radius, float soft, float t1) {
  float b = dot(from, ray);
  float nearest = length(from - ray * b);
  float x = (radius - nearest) / soft;
  float graze = x - ${GRAZE.at};
  float half_ = radius / sqrt((radius + nearest) * soft) / sqrt(sqrt(graze * graze + ${GRAZE.wide}))
    / (1.0 + exp(min(-${GRAZE.steep} * (x + ${GRAZE.ends}), 60.0)));
  // Share of the sheet below the nearest point, below the eye, and below the end of the ray.
  vec2 at = vec2(b, b + t1);
  vec3 below = vec3(nearest, sqrt(nearest * nearest + at * at));
  below = 1.0 / (1.0 + exp(clamp(${GRAZE.below} * (radius - below) / soft, -60.0, 60.0)));
  vec2 passed = sign(at) * (below.yz - below.x) / max(1.0 - below.x, 1e-4);
  return half_ * max(passed.y - passed.x, 0.0);
}

/** Light of the high sheets of haze. */
vec3 shellLight(vec3 from, vec3 ray, float t1, float cosine) {
  vec3 sum = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    if (uShells[k].z <= 0.0) continue;
    float low = uShells[k].x;
    float path = throughSheet(from, ray, uRadius + low, uShells[k].y, t1);
    float b = dot(from, ray);
    float t = clamp(max(-b, 0.0), 0.0, t1);
    vec2 face = sphere(from, ray, uRadius + low);
    if (face.x < face.y && face.x > 0.0) t = face.x;
    vec3 p = from + ray * t;
    float r = length(p);
    // Winds up there wrap it around the planet in bands.
    vec3 d = uTurn[0] * p.x + uTurn[1] * p.y + uTurn[2] * p.z;
    float bands = textureLod(uNoise, d / vec3(90000.0, 21000.0, 90000.0) + float(k) * 0.37, 0.0).r * 0.7
      + textureLod(uNoise, d / vec3(52000.0, 8000.0, 52000.0), 0.0).g * 0.3;
    // Seen from above, a ray that only grazes the sheet crosses many bands, and none stands out.
    float across = length(from - ray * b) / (uRadius + low);
    float apart = smoothstep(0.1, 0.55, sqrt(max(1.0 - across * across, 0.0)));
    path *= mix(1.0, 0.25 + 1.5 * smoothstep(0.2, 0.8, bands), mix(1.0, apart, smoothstep(0.0, uShells[k].y, length(from) - uRadius - low)));
    float sine = dot(p, uStarDirection) / r;
    vec3 lit = starlightAt(r - uRadius, sine) * smoothstep(-0.35, 0.1, sine);
    // Its grains are smaller than those below, so it turns blue light aside first.
    sum += (1.0 - exp(-path * uShells[k].z * vec3(0.55, 0.8, 1.15))) * lit * (0.6 * lobe(0.45, cosine) + 0.4 * lobe(-0.25, cosine));
  }
  return uStarLight * sum;
}

/** The sheet of ice crystals above all other clouds: the light it sends on, and what it lets by. */
vec4 veilLight(vec3 from, vec3 ray, float t1, float cosine) {
  vec2 at = sphere(from, ray, uRadius + uVeil.y);
  float t = at.x > 0.0 ? at.x : at.y;
  if (uVeil.x <= 0.0 || at.x >= at.y || t <= 0.0 || t >= t1) return vec4(0.0, 0.0, 0.0, 1.0);
  vec3 p = from + ray * t;
  vec3 up = normalize(p);
  float depth = veilAt(p) * stillClosed(p);
  // It is a sheet without thickness. An eye that passes through it must not lose it at once.
  // From the ground, it is always far enough.
  float beyond = length(from) - uRadius - uVeil.y;
  depth *= smoothstep(0.0, (beyond > 0.0 ? 0.8 : 0.5) * uVeil.y, abs(beyond));
  // Far away and seen flat, it would only be a white line along the horizon.
  float flat_ = abs(dot(ray, up));
  depth *= smoothstep(0.03, mix(0.2, 0.34, highAbove()), flat_);
  // Seen from far above it, a ray that misses the ground would show it as a shell around the planet.
  if (beyond > 0.0) {
    float over = uVeil.y - uThin.w;
    float lowest = length(from - ray * dot(from, ray)) - uRadius - uThin.w;
    depth *= 1.0 - smoothstep(0.0, 1.5, beyond / over) * smoothstep(-0.4 * over, 0.3 * over, lowest);
  }
  float kept = exp(-depth / max(flat_, 0.22));
  float sine = dot(up, uStarDirection);
  // Ice throws most light straight on, so the sheet burns where the star stands behind it.
  float phase = 0.8 * lobe(0.78, cosine) + 0.075;
  vec3 light = uStarLight * (starlightAt(uVeil.y, sine) * phase + skyAt(uVeil.y, sine) / PI * 0.6) + uNight * 0.6;
  return vec4(light * (1.0 - kept), kept);
}

/** Reads along a ray at the edge of the planet, and rays that share them, to smooth the edge of the clouds. */
#define LIMB_READS 6
/**
 * The clouds beside the edge of the planet. From orbit the whole layer is hardly thicker there than a
 * pixel, and the march would break it into dashes. A ray crosses many clouds one after the other. So
 * the map says at a few places how high they tower, how deep they are, and how much of the ray they
 * fill, and three rays within the pixel share its answers.
 */
Cloud cloudsAtLimb(vec3 from, vec3 ray, float t1) {
  Cloud band;
  band.at = max(-dot(from, ray), 0.0);
  band.light = vec3(0.0);
  band.kept = 1.0;
  float layer = uCloud.w - uCloud.z;
  // The gap between clouds and ground is far too narrow to see from space. Here it is not, and would
  // run along inside the edge of the planet as a dark line.
  float base = mix(uCloud.z, min(uThin.w, uCloud.z), uThin.z);
  float edge = 0.2 * layer;
  float pixel = pixelAt(from + ray * band.at);
  vec2 way = sphere(from, ray, uRadius + uCloud.w + edge + 0.4 * pixel);
  float a0 = max(way.x, 0.0);
  float dt = (min(way.y, t1) - a0) / float(LIMB_READS);
  if (way.x >= way.y || dt <= 0.0) return band;
  float grain = max(1.5 * pixel, 0.5 * dt);
  vec3 kept = vec3(1.0);
  float sum = 0.0;
  float weight = 0.0;
  for (int i = 0; i < LIMB_READS; i++) {
    float t = a0 + (float(i) + 0.5) * dt;
    vec3 p = from + ray * t;
    float r = length(p);
    float height = r - uRadius;
    vec2 weather = cloudWeather(p, grain);
    vec2 border = cloudBorder(p, max(grain, CURLS.y), weather.x);
    float top = uCloud.z + layer * clamp(border.y + heaped(weather.y), 0.12, 1.0);
    vec3 rays = height + pixel * vec3(-0.33, 0.0, 0.33);
    vec3 fill = smoothstep(base - edge, base + edge, rays) * (1.0 - smoothstep(top - edge, top + edge, rays));
    float deep = unevenDepth(cloudDepth((weather.x - 1.0 + uCloud.x) / uCloud.x), weather.y);
    vec3 hides = fill * smoothstep(0.0, 1.0, border.x) * (1.0 - exp(-BEAM * deep * dt / layer));
    float seen = dot(kept * hides, vec3(1.0 / 3.0));
    if (seen <= 1e-5) continue;
    // The same light as everywhere on clouds, see \`marchCloud\`.
    float sine = dot(p, uStarDirection) / r;
    float falls = litShare(sine, 0.0);
    vec3 lit = uStarLight * (starlightAt(height, sine) * falls * (1.0 - cloudThrough(deep, falls))
      + skyAt(height, sine) * (1.0 - cloudThrough(deep, 0.6))) / (PI * max(1.0 - exp(-BEAM * deep), 1e-4)) + uNight * 0.45;
    band.light += uCloudColor.rgb * (lit + flashWithin(p + uCenter, 0.55)) * seen;
    sum += t * seen;
    weight += seen;
    kept *= 1.0 - hides;
  }
  if (weight > 0.0) band.at = sum / weight;
  band.kept = dot(kept, vec3(1.0 / 3.0));
  return band;
}

/**
 * What a cloud lets through is only in part light that goes straight on. The rest of it arrives from
 * the ground below on many ways. Without it, thin cloud over bright ice would be darker than the ice,
 * and every cloud there would have a dark rim, as if it were made of clay.
 */
void lightFromBelow(inout Cloud cloud, vec3 below) {
  if (cloud.kept >= 0.999) return;
  float deep = -log(max(cloud.kept, 1e-4)) / BEAM;
  cloud.light += below * uCloudColor.rgb * max(cloudThrough(deep, 0.6) - cloud.kept, 0.0);
}

/**
 * The cloud of a shower from below. It is far deeper than all others, so only its underside is seen: a
 * ragged edge that comes over the horizon, a dark roll right behind it, and lighter and darker folds
 * where more or less of the light above finds a way.
 */
Cloud underShower(vec3 from, vec3 ray, float t1) {
  Cloud cloud;
  cloud.at = 1e8;
  cloud.light = vec3(0.0);
  cloud.kept = 1.0;
  float high = length(from) - uRadius;
  // Whoever rises into the clouds meets the usual ones, which are as closed there.
  float seen = 1.0 - smoothstep(0.7, 1.0, high / uCloud.z);
  if (uShower.z <= 0.0 || seen <= 0.0) return cloud;
  vec2 base = sphere(from, ray, uRadius + uCloud.z);
  if (base.y <= 0.0 || base.y > t1) return cloud;
  vec3 site = from + ray * base.y + uCenter;
  vec2 low = fromLow(site);
  if (showerNear(low) <= 0.0) return cloud;
  // It drifts with its shower and not with the other clouds. Folds lie across the wind.
  vec2 way = showerWay();
  float along = -armPart(low) * showerLength();
  float beside = dot(site.xz, vec2(-way.y, way.x));
  float level = log2(max(pixelAt(from + ray * base.y) * base.y / (uCloud.z * 30.0), 1.0));
  vec4 wide = noiseLevel(vec3(along / 5600.0, 0.37, beside / 7400.0), level - 2.4);
  // Folds hang down, so those before the eye hide what is behind them.
  vec3 near = site - ray * (wide.r - 0.5) * 900.0;
  along += (wide.r - 0.5) * 900.0 * dot(ray.xz, way);
  vec4 folds = noiseLevel(vec3(along / 1900.0, 0.61, dot(near.xz, vec2(-way.y, way.x)) / 2300.0), level - 0.6);
  vec4 fine = noiseLevel(vec3(along / 520.0, 0.13, beside / 700.0), level + 0.9);
  float part = -along / showerLength();
  float torn = 0.16 * (wide.g - 0.5) + 0.11 * (folds.g - 0.5) + 0.06 * (fine.b - 0.5);
  float cover = smoothstep(-0.17, -0.05, part + torn) * (1.0 - smoothstep(0.99, 1.12, part + torn));
  cover *= showerNear(low) * seen;
  if (cover <= 0.0) return cloud;
  float dome = 3.0 / 7.0 * (1.0 + 2.0 * max(dot(ray, normalize(from)), 0.0));
  float lumps = 0.5 * wide.b + 0.33 * folds.r + 0.17 * fine.g;
  float lets = 0.62 + 0.76 * smoothstep(0.32, 0.68, lumps);
  // Behind the edge the cloud is deepest and air streams up into it. The rain farther in lets it sink.
  lets *= mix(0.72, 1.0, smoothstep(-0.06, 0.22, part));
  // Below the deck of a storm it gets only what that deck has left.
  lets *= mix(0.6, 1.0, uShower.w);
  // At the very edge it is thin, and light from outside shines through.
  float rim = smoothstep(-0.05, -0.14, part + torn) + smoothstep(1.02, 1.09, part + torn);
  // Its color follows from the water on the way, so its edge is gray, and folds that hang deeper have more.
  float deep = deepAt(part + 0.5 * torn);
  cloud.light = uShowerSky.rgb * thinsAt(part) * tintOf(deep * (1.0 + 0.7 * max(1.0 - lets, 0.0))) * dome * lets * (1.0 + 1.5 * rim * uShower.w) * cover;
  // A star that has come below its edge lights the folds that hang down, and leaves the hollows blue.
  float sine = dot(normalize(site - uCenter), uStarDirection);
  if (sine < 0.35) {
    float open = (1.0 - starShut(site)) * smoothstep(0.35, 0.2, sine) * openFor(site - uCenter);
    cloud.light += uStarLight * starlightAt(uCloud.z, sine) * open * cover * 0.06 * smoothstep(0.62, 0.36, lumps);
  }
  cloud.light += flashWithin(site, lumps + 0.3 * (fine.r - 0.5)) * cover;
  cloud.at = base.y;
  cloud.kept = 1.0 - cover;
  return cloud;
}

/**
 * How far the ground is, for a pixel of this smaller picture, whose middle lies between texels of the
 * depth. Which of them a lookup takes there is a matter of rounding. From space, a texel more or less
 * is kilometers, and drew a grid of fine lines on every sea. So on one smooth surface, all four count.
 */
float axisAmong(vec2 spot, float depth) {
  vec2 size = vec2(textureSize(uDepth, 0));
  vec2 q = spot * size - 0.5;
  vec2 base = floor(q);
  vec2 f = q - base;
  float sum = 0.0;
  float least = 1e9;
  float most = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i & 1, i >> 1);
    float one = texelFetch(uDepth, ivec2(clamp(base + o, vec2(0.0), size - 1.0)), 0).r;
    float away = one >= 1.0 ? 1e9 : axisDistance(one);
    sum += away * mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y);
    least = min(least, away);
    most = max(most, away);
  }
  return most - least < 0.05 * least ? sum : axisDistance(depth);
}

/** How far inside of the deck a place lies, 0 at its border. */
float lidInside(vec3 p, float grain) { return (cloudWeather(p, grain).x - 1.0 + uCloud.x + 0.06) / 0.46; }
/**
 * The deck of a gray day from below. Wind that changes with height draws its foot into long rolls, as a
 * wind draws sand, and what hangs deeper is darker. Its light is what comes through from above, what the
 * ground sends up, and what comes in from the side where it ends.
 */
void underLid(vec3 from, vec3 ray, float t1, inout Cloud first) {
  float high = length(from) - uRadius;
  float seen = uLid.x * (1.0 - smoothstep(0.75, 0.98, high / uCloud.z)) * (1.0 - uFar);
  if (seen <= 0.0) return;
  float at = sphere(from, ray, uRadius + uCloud.z).y;
  if (at <= 0.0 || at > t1) return;
  vec3 p = from + ray * at;
  vec3 up = normalize(p);
  float upward = max(dot(ray, up), 0.01);
  float foot = at * uAirFoot / upward;
  vec3 q = adrift(p);
  float size = uLid.z;
  // The deck does not lie at one height: folds hang down, and near ones hide what is behind them.
  vec2 way = normalize(uWind + vec2(1e-4, 0.0));
  vec3 across = adrift(vec3(way.x, 0.0, way.y));
  // Long along the wind's crests and short across them.
  float along = dot(q, across);
  vec3 rest = q - across * along;
  vec4 wide = noiseLevel(q / (size * 11.0), log2(max(foot / (size * 0.17), 1.0)));
  vec3 sheared = rest / 2.6 + across * (along + (wide.r - 0.5) * size * 1.1);
  vec4 rolls = noiseLevel(sheared / (size * 3.1) + 0.27, log2(max(foot / (size * 0.05), 1.0)));
  vec4 lumps = noiseLevel((rest / 1.7 + across * along) / (size * 1.25) + 0.61, log2(max(foot / (size * 0.02), 1.0)));
  vec4 fine = noiseLevel(q / (size * 0.42) + 0.13, log2(max(foot / (size * 0.0066), 1.0)));
  float inside = lidInside(p, 900.0) + 0.35 * (rolls.r - 0.5) + 0.25 * (lumps.g - 0.5) + 0.1 * (fine.g - 0.5);
  float cover = smoothstep(0.12, 0.62, inside) * seen;
  if (cover <= 0.0) return;
  float hangs = 0.5 * rolls.g + 0.32 * lumps.r + 0.18 * fine.b;
  // Which way a fold faces, from the same pattern a little farther on.
  float next = 0.6 * noiseLevel((sheared + across * size * 0.3) / (size * 3.1) + 0.27, 1.0).g + 0.4 * noiseLevel((rest / 1.7 + across * (along + size * 0.16)) / (size * 1.25) + 0.61, 0.5).r;
  float slope = clamp((0.6 * rolls.g + 0.4 * lumps.r - next) * 6.0, -1.0, 1.0);
  float folds = smoothstep(0.3, 0.7, hangs);
  float deep = smoothstep(0.1, 1.3, inside) * mix(0.62, 1.22, folds) * mix(0.85, 1.12, smoothstep(0.3, 0.7, wide.b));
  float lets = pow(uLid.y, clamp(deep, 0.0, 1.35));
  float dome = 3.0 / 7.0 * (1.0 + 2.0 * max(dot(ray, normalize(from)), 0.0));
  vec3 light = uLidSky * pow(uLidTint, vec3(clamp(deep, 0.0, 1.2))) * lets * mix(1.0, dome, 0.8);
  // Where the deck ends somewhere near, open day shines in under it, on the side of each fold that faces it.
  float e = 7.0 * uCloud.z;
  vec3 east = normalize(cross(up, vec3(0.0, 0.0, 1.0)));
  vec3 south = cross(east, up);
  float x1 = lidInside(p + east * e, 3500.0);
  float x0 = lidInside(p - east * e, 3500.0);
  float z1 = lidInside(p + south * e, 3500.0);
  float z0 = lidInside(p - south * e, 3500.0);
  vec2 opens = vec2(smoothstep(0.6, 0.0, x1) - smoothstep(0.6, 0.0, x0), smoothstep(0.6, 0.0, z1) - smoothstep(0.6, 0.0, z0));
  float near = clamp(length(opens), 0.0, 1.0);
  if (near > 0.0) {
    float faces = 0.5 + 0.5 * slope * dot(normalize(opens), way);
    float sine = dot(up, uStarDirection);
    vec3 day = uStarLight * (skyAt(0.0, sine) + 0.35 * starlightAt(0.0, sine) * max(sine, 0.0)) / PI;
    light += day * near * 0.2 * faces * faces * mix(0.35, 1.2, folds);
  }
  light += uNight * 0.4;
  float full = 1.0 - (1.0 - cover) * first.kept;
  vec3 own = first.kept < 1.0 ? first.light / (1.0 - first.kept) : light;
  first.light = mix(own, light, cover / max(full, 1e-4)) * full;
  first.at = first.kept < 1.0 ? mix(first.at, at, cover) : at;
  first.kept = 1.0 - full;
}

void main() {
  vec3 ray = rayAt(vUv);
  float depth = texture(uDepth, vUv).r;
  bool open = depth >= 1.0;
  float skipped = airless(ray);
  airEye = uEye + ray * skipped;
  // From here on, all distances count from there, also those that are stored.
  float reach = open ? 1e7 : max((uFar > 0.0 ? axisAmong(vUv, depth) : axisDistance(depth)) / dot(ray, uForward) - skipped, 0.0);
  vec3 from = airEye - uCenter;
  vec2 shell = sphere(from, ray, uRadius + shownHeight(uAirShape.x));
  float t0 = max(shell.x, 0.0);
  float t1 = min(shell.y, reach);
  vec3 light = vec3(0.0);
  vec3 kept = vec3(1.0);
  // Distances are stored in units of 4 m, so that they fit into 16 bits.
  float stored = open ? 65000.0 : min(reach * 0.25, 60000.0);
  outLight = vec4(0.0, 0.0, 0.0, stored);
  outKept = vec4(1.0);
  if (t1 <= t0) return;

  float cosine = dot(ray, uStarDirection);
  vec3 phaseHaze = hazePhase(cosine);
  float phaseGas = 3.0 / (16.0 * PI) * (1.0 + cosine * cosine);

  // The ray can cross the cloud layer twice: near the eye and again beyond the horizon.
  float ends = 0.0; // where the ray would end without the deck of a gray day, for what shines above it
  Cloud first;
  Cloud second;
  first.at = 1e8; first.light = vec3(0.0); first.kept = 1.0;
  second = first;
  Cloud shower = underShower(from, ray, t1);
  // Behind it nobody sees any other cloud, and steps through the air end there too.
  if (shower.kept < 1.0) t1 = mix(min(t1, shower.at + 300.0), t1, shower.kept);
  if (uCloud.x > 0.0 && shower.kept > 0.01) {
    gatherTown();
    // Seen edge-on from orbit, the layer is thinner than a pixel and would break into dashes. An even
    // band takes its place there.
    float across = dot(from, ray);
    float lowest = sqrt(max(dot(from, from) - across * across, 0.0)) - uRadius - uThin.w;
    float over = uCloud.z - uThin.w;
    float limb = across < 0.0 ? smoothstep(0.3 * over, 0.95 * over, lowest)
      * smoothstep(4000.0, 16000.0, length(from) - uRadius) : 0.0;
    vec2 outer = sphere(from, ray, uRadius + uCloud.w);
    vec2 inner = sphere(from, ray, uRadius + uCloud.z);
    if (limb < 1.0 && outer.y > 0.0 && outer.x < outer.y) {
      float a0 = max(outer.x, 0.0);
      float a1 = min(inner.x < inner.y && inner.x > 0.0 ? inner.x : (inner.x < inner.y && inner.y > 0.0 ? -1.0 : outer.y), t1);
      a1 = min(a1, a0 + 26000.0);
      if (a1 > a0) first = marchCloud(from, ray, a0, a1, cosine);
      if (inner.x < inner.y && inner.y > 0.0) {
        float b0 = inner.y;
        float b1 = min(min(outer.y, t1), b0 + 26000.0);
        // Only an eye below the clouds has their base behind it.
        if (b0 < t1 && inner.x < 0.0) second = cloudsOver(from, ray, b0, b1, t1, cosine);
        else if (b1 > b0) second = marchCloud(from, ray, b0, b1, cosine);
      }
      // From below, the ray meets the deck on its way out, and that is the second of the two.
      if (uLid.x > 0.0) {
        if (first.kept >= 1.0) { first = second; second.at = 1e8; second.light = vec3(0.0); second.kept = 1.0; }
        underLid(from, ray, t1, first);
        ends = t1;
        // Nothing shows behind it, so the steps through the air end there, over land and sky alike.
        if (first.kept < 1.0) t1 = mix(min(t1, first.at + 5.0), t1, first.kept);
      }
      if (uFar > 0.0 && !open) lightFromBelow(first, uFar * texture(uScene, vUv).rgb);
    }
    if (limb > 0.0) {
      Cloud band = cloudsAtLimb(from, ray, t1);
      float hides = (1.0 - limb) * (1.0 - first.kept);
      float more = limb * (1.0 - band.kept);
      first.at = hides + more > 0.0 ? (hides * first.at + more * band.at) / (hides + more) : 1e8;
      first.light = mix(first.light, band.light, limb);
      first.kept = mix(first.kept, band.kept, limb);
      second.light *= 1.0 - limb;
      second.kept = mix(second.kept, 1.0, limb);
    }
  }

  float stormy = uCloud.x > 0.0 ? (1.0 - uFar) * min((1.0 - uShower.w) * 1.6, 1.0) : 0.0;
  // The cloud of a storm is far deeper than the map can say, so no star shows as a disc behind it.
  float reveals = 1.0;
  if (open && stormy > 0.0) {
    float b = dot(from, ray);
    float shell = uRadius + 0.5 * (uCloud.z + uCloud.w);
    float way = sqrt(max(b * b - dot(from, from) + shell * shell, 0.0)) - b;
    reveals = 1.0 - stormy * smoothstep(-0.04, 0.12, cloudWeather(from + ray * max(way, 0.0), 700.0).x - 1.0 + uCloud.x);
  }

  if (shower.kept < 1.0) {
    // The two hang at the same height, so they are one cloud with the light of both.
    float rest = shower.kept * (1.0 - first.kept);
    first.at = mix(shower.at, first.at, rest / max(rest + 1.0 - shower.kept, 1e-4));
    first.light = shower.light + shower.kept * first.light;
    first.kept *= shower.kept;
  }

  if (uFront.w > 0.0) {
    // Whatever stands nearer hides the other, and both are one cloud from here on.
    Cloud front = marchFront(from, ray, t0, t1, cosine);
    if (front.kept < 1.0) {
      bool isNearer = front.at < first.at;
      float behind = isNearer ? front.kept * (1.0 - first.kept) : first.kept * (1.0 - front.kept);
      float nearer = 1.0 - (isNearer ? front.kept : first.kept);
      vec2 places = isNearer ? vec2(front.at, first.at) : vec2(first.at, front.at);
      first.at = (nearer * places.x + behind * places.y) / max(nearer + behind, 1e-4);
      first.light = isNearer ? front.light + front.kept * first.light : first.light + first.kept * front.light;
      first.kept *= front.kept;
      t1 = mix(min(t1, first.at + 300.0), t1, first.kept);
    }
  }

#ifdef CLOUD_DECK
  gatherTown();
  first = marchDeck(from, ray, t0, t1, cosine);
  // Nothing is seen behind a closed deck, so the steps through the air end where it does.
  if (first.kept < 1.0) t1 = mix(min(t1, first.at + 400.0), t1, first.kept);
#endif

  // Where smog lies thicker, light has met more of its grains and taken on more of their color.
  vec3 filtered = vec3(1.0);
  float smog = smoothstep(1.0, 3.0, uHaze.g * uAirShape.z);
  if (smog > 0.0) {
    vec2 face = sphere(from, ray, uRadius + shownHeight(uAirShape.z));
    vec3 at = from + ray * (face.x < face.y ? max(face.x, 0.0) : max(-dot(from, ray), 0.0));
    vec3 d = uTurn[0] * at.x + uTurn[1] * at.y + uTurn[2] * at.z;
    vec3 swirl = textureLod(uNoise, d / 61000.0, 0.0).rgb - 0.5;
    d += swirl * 4500.0;
    float thick = textureLod(uNoise, d / vec3(83000.0, 26000.0, 83000.0), 0.0).r * 0.6
      + textureLod(uNoise, d / vec3(47000.0, 7300.0, 47000.0), 0.0).g * 0.4;
    filtered = pow(uHazeAlbedo, vec3(smog * 0.9 * smoothstep(0.1, 0.9, thick)));
  }
  float veiled = uFar * smoothstep(0.3, 1.1, uHaze.g * uAirShape.z);
  if (veiled > 0.0) {
    vec2 face = sphere(from, ray, uRadius + shownHeight(uAirShape.z));
    vec3 at = from + ray * (face.x < face.y ? max(face.x, 0.0) : max(-dot(from, ray), 0.0));
    vec3 d = turned(at);
    // A ray that only grazes the sheet crosses all of its belts at once.
    veiled *= smoothstep(0.08, 0.5, -dot(ray, normalize(at)));
    d += uLots * 110000.0;
    vec3 swirl = textureLod(uNoise, d / 61000.0, 0.0).rgb - 0.5;
    // From outside one sees the whole sheet at once. Winds run faster at some latitudes than at others, and draw
    // it out into belts with curled borders. What hangs there longer is darker and redder. The last
    // number takes away what such a spread adds on average: half the square of the deviation of the belts.
    float along = d.y + swirl.r * 7000.0 + (textureLod(uNoise, d / vec3(64000.0, 30000.0, 64000.0), 0.0).g - 0.5) * 2600.0;
    float belts = textureLod(uNoise, vec3(0.31, along / 78000.0, 0.77), 0.0).r * 0.5 + textureLod(uNoise, vec3(0.63, along / 24000.0, 0.17), 0.0).g * 0.3
      + textureLod(uNoise, d / vec3(110000.0, 11000.0, 110000.0), 0.0).a * 0.2;
    vec3 strength = veiled * (3.0 * log(max(uHazeAlbedo, 0.01)) - 0.55);
    filtered *= exp(strength * (belts - 0.5) - 0.0165 * strength * strength);
  }
  filtered *= skySide(cosine);
  Cloud plume = plumeOf(ray, t1);
  if (plume.kept < 1.0 && first.kept < 1.0) {
    // The plume is far thicker than one distance can say. Where a cloud hangs about as far away, part of
    // the plume stands before it and the rest behind, or their border would be a line full of grains.
    float before = smoothstep(-1.0, 1.0, (first.at - plume.at) / max(3.0 * uCrater.w, 0.3 * plume.at));
    float keeps = 1.0 - (1.0 - plume.kept) * before;
    vec3 glows = plume.light / max(1.0 - plume.kept, 1e-3);
    float rest = plume.kept / max(keeps, 1e-4);
    first.light += first.kept * glows * (1.0 - rest);
    first.kept *= rest;
    plume.light = glows * (1.0 - keeps);
    plume.kept = keeps;
    plume.at = min(plume.at, first.at - 1.0);
  }

  // Air over the open sea gets nearly no light from below, and that makes the sea dark. Where a ray
  // ends in clouds or in space, the whole planet lies below it.
  float bright = 1.0;
  if (uFar > 0.0) {
    float mark = open ? 0.0 : texture(uScene, vUv).a - 1.0;
    float sea = mark > 0.004 ? 0.0 : clamp(mark / SEA_MARK, 0.0, 1.0);
    // A flat ray crosses the air above many kilometers of ground, and its end says little about them.
    float steep = open ? 0.0 : smoothstep(0.05, 0.45, abs(dot(ray, normalize(from + ray * reach))));
    bright = mix(1.0, mix(uBrightBelow, 1.0 - sea, steep * first.kept * second.kept), uFar);
  }

  // Behind the horizon, thick haze hides everything. If only rays that miss the ground went on there,
  // their steps would be twice as long, and that would draw the horizon as a line through the haze.
  if (uFar > 0.0 && smog > 0.0) {
    float turning = max(-dot(from, ray), 0.0);
    float lowest = airHeight(length(from + ray * turning) - uRadius);
    float half_ = sqrt(0.5 * PI * uRadius * uThin.x);
    vec3 way = uGas * exp(-lowest / uAirShape.y) * sqrt(uAirShape.y) + uHaze * exp(-lowest / uAirShape.z) * sqrt(uAirShape.z);
    float hidden = uFar * smoothstep(3.0, 6.0, half_ * min(way.r, min(way.g, way.b)));
    t1 = min(t1, mix(t1, max(turning, t0), hidden));
  }

  // Steps crowd near an eye inside the air and spread evenly for an eye outside it.
  float height0 = length(from) - uRadius;
  // Where the air has sunk toward the ground, as much of it as before lies on fewer meters.
  vec3 gasBelow = uGas * uThin.x;
  vec3 hazeBelow = uHaze * uThin.x;
  float crowd = mix(2.1, 1.0, smoothstep(0.15, 1.0, height0 / uAirShape.x));
  // A ray that ends at a wall nearby crosses little air, and a few steps tell all about it.
  float crossed = max(uGas.b + uHaze.g, uGas.r + uHaze.r) * exp(-min(height0, uAirShape.x) / max(uAirShape.y, uAirShape.z)) * (t1 - t0);
  if (height0 > 0.15 * uAirShape.x || uShower.z > 0.0) crossed = 1.0;
  int steps = int(ceil(mix(min(6.0, float(STEPS)), float(STEPS), smoothstep(0.0, 0.35, crossed))));
  // Below a closed cloud, the sky overhead is three times as bright as along the horizon (Moon and
  // Spencer 1942). These numbers keep what arrives on level ground as it is.
  float dome = 3.0 / 7.0 * (1.0 + 2.0 * max(dot(ray, normalize(from)), 0.0));
  vec3 bow = uBow.w > 0.0 ? bowOf(cosine) : vec3(0.0);
  // What clouds leave of a light behind them. The march below forgets where they were.
  vec4 hang = vec4(first.at, first.kept, second.at, second.kept);
  float before = 0.0;
  float pastHere = 1.0;
  float pastNext = 1.0;
  vec3 along[STEPS + 1];
  along[0] = kept;
  for (int i = 0; i < steps; i++) {
    float after = pow(float(i + 1) / float(steps), crowd);
    float ta = t0 + (t1 - t0) * before;
    float tb = t0 + (t1 - t0) * after;
    before = after;
    float t = 0.5 * (ta + tb);
    float dt = tb - ta;
    vec3 p = from + ray * t;
    float r = length(p);
    float height = max(r - uRadius, 0.0);
    float sine = dot(p, uStarDirection) / r;
    vec3 site = p + uCenter;
    float high = airHeight(height);
    vec3 gas = gasBelow * exp(-high / uAirShape.y);
    vec3 haze = hazeBelow * exp(-high / uAirShape.z);
    haze *= hazePattern(site, high, haze.g * dt);
    // Seen from outside, thick haze must not end at the height where the steps do.
    float thins = 1.0 - smoothstep(0.0, 0.35, uFar) * smoothstep(HAZE_ENDS, 1.0, high / uAirShape.x);
    haze *= thins;
#ifdef CLOUD_DECK
    haze *= clearness(length(site));
#endif
    float part = -1.0;
    float near = 0.0;
    if (uShower.z > 0.0) {
      vec2 low = fromLow(site);
      vec2 over = armOver(low);
      part = over.x;
      near = showerNear(low);
      // Rain washes the air, so behind a shower one sees far, and a low star lights hardly any haze. The
      // haze is back before the next front comes around, as the torn deck behind it is.
      haze *= 1.0 - WASHED * near * smoothstep(0.15, 0.8, part) * (1.0 - smoothstep(${TEAR.closing.toFixed(2)}, ${TEAR.shut.toFixed(2)}, over.y));
    }
    // All air under a deck gets its light from that deck and from the ground below. Without it, clear air would
    // only take blue from what lies far away and give none back, and each gray sky would turn to brass.
    float roofs = uLid.x * (1.0 - uFar) * (1.0 - smoothstep(0.75, 0.98, height / max(uCloud.z, 1.0)));
    vec3 underDeck = vec3(0.0);
    float damp = 0.0;
    if (roofs > 0.0) {
      underDeck = uLidSky * pow(uLidTint, vec3(0.6)) * pow(uLid.y, 0.8) * uLidMist.z;
      // Damp air lies on the land. It is far thinner than a step is long. A single look in the middle of each
      // step would find more or less of it depending on where the ray ends, and every far ridge would get a
      // dark rim. So this is the mean over the step, and banks shorter than it count only as their mean.
      float banks = noiseLevel((p + uDrift) / vec3(900.0, 260.0, 900.0), log2(max(dt * float(textureSize(uNoise, 0).x) / 900.0, 1.0))).r - 0.5;
      float thinner = (1.0 - 0.9 * banks) / uLidMist.y;
      float ha = max(length(from + ray * ta) - length(uCenter), 0.0) * thinner;
      float hb = max(length(from + ray * tb) - length(uCenter), 0.0) * thinner;
      float lies = abs(hb - ha) < 1e-2 ? exp(-0.5 * (ha + hb)) : (exp(-ha) - exp(-hb)) / (hb - ha);
      damp = uLid.x * uLidMist.x * lies * max(1.0 + 1.6 * banks, 0.1);
    }
    vec3 lost = max(gas + haze, vec3(1e-9));
    vec3 dust = haze * uHazeAlbedo;
    // Air below a deep cloud is as dark as the ground there, but for a star that stands lower than the edge
    // of that cloud. Rain is gray and nearly white, and it falls in curtains, each of which shades what is
    // behind it. Where that star reaches them, they glow.
    vec3 dims = vec3(1.0);
    float shut = 0.0;
    vec3 tint = vec3(1.0);
    float falls = 0.0;
    float hides = 0.0;
    if (uShower.z > 0.0) {
      float under = 1.0 - smoothstep(0.9, 1.3, height / uCloud.z);
      near *= under;
      tint = tintAt(part);
      shut = near * closesAt(part);
      falls = uShowerSky.w * near * rainsAt(part) * shaftsAt(site, part, t);
      if (under > 0.0) {
        hides = starShut(site);
        // Rain glows only where a gap in the rest of the storm lets the star in.
        if (hides < 1.0 && uCloud.x > 0.0) hides = max(hides, 1.0 - openFor(p));
        hides *= under;
      }
    }
    // Below the deck of a storm, the star lights no air either, and what comes down through that deck is
    // gray. In full light, that air would hang before the deck as a pale blue veil.
    float roofed = stormy * (1.0 - smoothstep(0.7, 1.2, height / max(uCloud.z, 1.0)));
    float grays = 0.0;
    if (roofed > 0.0) {
      hides = max(hides, roofed * (1.0 - openFor(p)));
      grays = roofed * smoothstep(-0.06, 0.2, cloudWeather(p, 700.0).x - 1.0 + uCloud.x);
      dims *= mix(1.0, uShower.w, grays);
    }
    float past = 1.0;
    if (uFront.w > 0.0) {
      // Its shade is wide and soft, so a look at every fourth step says enough.
      if (i % 4 == 0) {
        pastHere = i == 0 ? pastFront(from + ray * t0 + uCenter) : pastNext;
        float ahead = pow(min(float(i + 4) / float(steps), 1.0), crowd);
        pastNext = pastFront(from + ray * (t0 + (t1 - t0) * ahead) + uCenter);
      }
      past = mix(pastHere, pastNext, (float(i % 4) + 0.5) / 4.0);
    }
    // So large a body takes half of the sky as well.
    dims *= mix(0.5, 1.0, past);
    vec3 direct = starlightAt(height, sine) * farShadow(site) * (1.0 - hides) * past;
    vec3 many = scatteredAt(height, sine, bright) * filtered * dims;
    many = mix(many, vec3(dot(many, vec3(0.33, 0.45, 0.22))), 0.8 * grays);
    // What haze throws straight on is neither scattered nor lost.
    vec3 straight = dust * 0.75 * uHazeForward;
    vec3 source = uStarLight * (direct * (gas * phaseGas + dust * phaseHaze)
      + many * (1.0 - roofs) * (1.0 - shut) * (gas + dust - straight) / max(lost - straight, vec3(1e-12)) * lost);
    source += underDeck * roofs * (1.0 - shut) * (gas + dust);
    source += uNight * (gas + haze * dot(uHazeAlbedo, vec3(0.333))) * 0.42 * dims * (1.0 - shut);
    // Below a closed cloud all light comes out of that cloud, and half of what air there meets comes from
    // the dark ground.
    if (shut > 0.0) source += uShowerSky.rgb * tint * 0.58 * mix(0.6, 1.0, uShower.w) * shut * (gas + dust);
    if (uFlashLight.g > 0.0) {
      // Rain and mist around it shine as well.
      vec3 way;
      vec3 flash = flashAt(site, way);
      source += flash * (0.2 * falls + 0.6 * dot(haze + gas, vec3(0.333))) * mix(lobe(0.45, dot(ray, way)), 0.08, 0.4);
    }
    if (falls > 0.0) {
      source += (uShowerSky.rgb * tint * dome + uStarLight * direct * (RAIN_GLOWS * lobe(0.5, cosine) + bow)) * falls;
      lost += falls;
    }
    if (damp > 0.0) {
      source += underDeck * damp;
      lost += damp;
    }
    vec3 stay = exp(-lost * dt);
    vec3 gained = source * (1.0 - stay) / lost;

    // A cloud inside this step splits it in two.
    if (plume.at < min(tb, min(first.at, second.at))) {
      // It may share this step with the cloud behind it, which must not hide it.
      float share = clamp((plume.at - ta) / max(dt, 1e-3), 0.0, 1.0);
      light += kept * (gained * share * (1.0 - plume.kept) + pow(stay, vec3(share)) * plume.light);
      kept *= plume.kept;
      plume.at = 1e9;
    }
    if (first.at < tb) {
      float share = clamp((first.at - ta) / max(dt, 1e-3), 0.0, 1.0);
      light += kept * gained * share;
      vec3 at = kept * pow(stay, vec3(share));
      light += at * first.light;
      light += kept * gained * (1.0 - share) * first.kept;
      kept *= stay * first.kept;
      first.at = 1e9;
    } else if (second.at < tb) {
      float share = clamp((second.at - ta) / max(dt, 1e-3), 0.0, 1.0);
      light += kept * gained * share;
      light += kept * pow(stay, vec3(share)) * second.light;
      light += kept * gained * (1.0 - share) * second.kept;
      kept *= stay * second.kept;
      second.at = 1e9;
    } else if (plume.at < tb) {
      float share = clamp((plume.at - ta) / max(dt, 1e-3), 0.0, 1.0);
      light += kept * gained * share;
      light += kept * pow(stay, vec3(share)) * plume.light;
      light += kept * gained * (1.0 - share) * plume.kept;
      kept *= stay * plume.kept;
      plume.at = 1e9;
    } else {
      light += kept * gained;
      kept *= stay;
    }
    along[i + 1] = kept;
  }

  if (uStroke.x > 0.0) {
    vec2 toward = normalize(uFlash.xz - airEye.xz);
    float flat_ = dot(ray.xz, toward);
    float t = dot(uFlash.xz - airEye.xz, toward) / max(flat_, 1e-3);
    if (flat_ > 0.0 && t > t0 && t < t1) {
      vec3 meets = airEye + ray * t;
      // The ground there lies lower, because the planet is round.
      float fallen = 0.5 * dot(uFlash.xz, uFlash.xz) / uRadius;
      float there = channelAt(meets.y + fallen, dot(meets.xz - uFlash.xz, vec2(-toward.y, toward.x)), uAirFoot * t);
      float place = pow(clamp((t - t0) / max(t1 - t0, 1.0), 0.0, 1.0), 1.0 / crowd) * float(steps);
      int k = int(place);
      // It is so bright that rain and haze hardly dim it for the eye. A deck hides it like all else.
      float left = dot(mix(along[min(k, steps)], along[min(k + 1, steps)], fract(place)), vec3(0.333));
      float clouds = (hang.x < t ? hang.y : 1.0) * (hang.z < t ? hang.w : 1.0);
      light += uFlashColor * uStroke.x * there * max(clouds - 0.06, 0.0) * pow(min(left / max(clouds, 1e-3), 1.0), 0.35);
    }
  }

  // The colony lights the air around it. For one lamp the sum along a ray has a closed form.
  vec3 glow = vec3(0.0);
  vec3 limited = vec3(0.0);
  for (int g = 0; g < GLOWS; g++) {
    if (dot(uGlowLight[g], vec3(1.0)) <= 0.0) continue;
    vec3 to = uGlow[g].xyz - airEye;
    float b = dot(to, ray);
    float h = sqrt(max(dot(to, to) - b * b, 0.0) + uGlow[g].w * uGlow[g].w);
    float sum = (atan((t1 - b) / h) - atan((t0 - b) / h)) / h;
    float height = max(length(uGlow[g].xyz - uCenter) - uRadius, 0.0);
    // A halo is as wide as the town and not as the air is deep, so it stays as it was.
    height = airHeight(height);
    // Seen from space, a ray can pass above the town through the last of the air. The halo is gone where
    // that ends. Rays that come down to the ground, low or high, keep all of it, and so do those just
    // over a horizon, or it would stand out as an edge.
    float lowest = airHeight(length(from + ray * clamp(-dot(from, ray), t0, t1)) - uRadius);
    sum *= 1.0 - uFar * smoothstep(0.25, 1.0, lowest / uAirShape.x);
    vec3 scatter = uGas * exp(-height / uAirShape.y) + uHaze * uHazeAlbedo * exp(-height / uAirShape.z);
    // Even clear air gets a trace, so that a settlement never looks cut out.
    scatter = max(scatter, vec3(2.5e-5) * smoothstep(0.0, 6e-6, dot(scatter, vec3(0.333))));
    float place = pow(clamp((b - t0) / max(t1 - t0, 1.0), 0.0, 1.0), 1.0 / crowd) * float(steps);
    int k = int(place);
    vec3 way = mix(along[min(k, steps)], along[min(k + 1, steps)], fract(place));
    // Dust and gas swallow what is thrown far, so the night beyond the town stays blue.
    float far = h / (150.0 + 0.13 * length(to));
    vec3 sent = uGlowLight[g] * scatter * sum / (4.0 * PI) * uGlowBoost / (1.0 + far * far);
    glow += sent * way;
    // From orbit, the eye gets used to the town and not to what haze and clouds leave of it, or a town
    // under thick smog would burn through as if there were none.
    limited += sent * mix(way, vec3(1.0), uFar);
  }
  // The eye gets used to a bright town. Without this, a large one would drown in its own haze.
  // Down in the haze, a halo as bright as from orbit would turn the whole blue night brown.
  // From orbit the town is a point of light, and its halo stays small.
  float above = length(airEye - uCenter) - uRadius;
  float limit = mix(GLOW_LIMIT.x, GLOW_LIMIT.y, smoothstep(800.0, 7000.0, above));
  limit = mix(limit, 0.018, smoothstep(6e4, 6e5, above));
  light += glow / (1.0 + dot(limited, vec3(0.333)) * uExposure / limit);
  vec4 veil = veilLight(from, ray, max(t1, ends), cosine);
  if (height0 > uVeil.y) light = veil.rgb + light * veil.a;
  else light += kept * veil.rgb;
  kept *= veil.a;
  light += shellLight(from, ray, max(t1, ends), cosine) * kept;
#ifndef CLOUD_DECK
  // Mist creeps over the ground. Below a town that floats, there is none.
  // Where no map tells how high the ground is, a free eye takes it from what it sees there. But the
  // ground before a far mountain does not lie as high as its slope, or all of the way would be mist.
  float foot = open || uFree.w <= 0.0 ? uFree.z : min(uFree.z, length(from + ray * reach) + uCenter.y);
  throughLow(ray, t1, foot, cosine, light, kept);
#endif
  light += shaftOfWindow(ray, t1);
  kept *= reveals;
  // By night, a thin cloud that glows leaves no star behind it to the eye, though it lets some light pass.
  if (open && uCloud.x > 0.0) {
    float clouds = clamp(hang.y * hang.w, 0.0, 1.0);
    kept *= mix(1.0, smoothstep(0.25, 0.95, clouds), smoothstep(0.02, -0.06, dot(normalize(from), uStarDirection)) * (1.0 - uFar));
  }

  outLight = vec4(light, stored);
  outKept = vec4(kept, 1.0);
}
`;

/** The image of the air, and how to read it for something that stands in the middle of it. */
export const NEAR_AIR = /* glsl */ `
uniform sampler2D uAirLight;
uniform sampler2D uAirKept;
uniform vec2 uAirSize;
uniform vec3 uNearLoss; // over a deck of clouds: light that the air around the eye takes per meter
/** What the air in front of something close adds and lets through, guessed from a longer path. */
void shorten(inout vec3 light, inout vec3 kept, float far, float near) {
  if (far > 50000.0 && uNearLoss.g > 0.0) {
    // The long path ends in clouds, so nothing of what it lets through is known. All of the light
    // there has gone through the same haze and has its color.
    kept = exp(-uNearLoss * near * 4.0);
    light *= 1.0 - kept;
    return;
  }
  float length = min(far, 2000.0); // 8 km, in units of 4 m
  if (near >= length * 0.85) return;
  vec3 all = clamp(kept, 1e-4, 0.9999);
  vec3 some = pow(all, vec3(near / length));
  light *= (1.0 - some) / (1.0 - all);
  kept = some;
}
`;

/**
 * In the rain, a skin of water follows each grain and each plank below it, so what it mirrors is drawn
 * out from the foot of a house to one's own feet. Only where water stands does it show an image.
 */
const DRAWN_OUT = /* glsl */ `  rough = max(rough, mix(0.13, 0.1, smoothstep(0.05, 0.75, share)) * (1.0 - still) * smoothstep(0.0, 0.5, uRain.x));
`;

/** Needs `RAINED`, and the veil of the rain. */
const LAMPS_MIRRORED = /* glsl */ `/**
 * At its edge, a pixel holds something wet and something dry, and the mean of their last numbers would
 * pass for clear ice. Then one beside it has the mark of water.
 */
bool isEdgeOfWet() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  ivec2 last = textureSize(uScene, 0) - 1;
  float most = 0.0;
  for (int i = 0; i < 4; i++) {
    ivec2 off = i < 2 ? ivec2(2 * i - 1, 0) : ivec2(0, 2 * i - 5);
    most = max(most, texelFetch(uScene, clamp(at + off, ivec2(0), last), 0).a);
  }
  return most > WATER_MARK;
}
/**
 * Light as a wet place mirrors it. A lit window is drawn hardly brighter than white paper, or one would
 * see nothing in it, while by night it outshines a wet floor a thousand times. So its image gets \`more\`
 * light (invented, by eye). Only what far outshines the sky is a lamp, so by day nothing changes.
 */
vec3 lampsOf(vec3 light, float more) {
  const vec3 GRAY = vec3(0.25, 0.6, 0.15);
  float sky = dot(uRainVeil, GRAY);
  if (sky <= 0.0) return light;
  float shines = dot(light, GRAY);
  return light * (1.0 + more * smoothstep(4.0, 30.0, shines / sky) * smoothstep(0.1, 0.5, shines * uExposure));
}
`;

/** Joins the scene and the air. */
export const COMPOSE_FRAGMENT = /* glsl */ `
precision highp float;
${RAY}
uniform sampler2D uScene;
uniform sampler2D uDepth;
uniform vec3 uForward;
uniform mat4 uToClip; // from a place relative to the eye
uniform vec3 uCenter;
uniform float uExposure;
uniform highp sampler3D uNoise;
uniform float uAway; // 1 where the eye is so far out that no air is drawn
uniform vec2 uMist; // extinction of the air around the eye, per meter, and how fast it falls with height
uniform float uPixelsPerRadian;
uniform vec3 uRainVeil; // light of the sky around where water lies
${RAINED}
${GLINT}
${TREMBLE}
in vec2 vUv;
layout(location = 0) out vec4 outColor;

${NEAR_AIR}
const float WATER_MARK = 2.0; // as in AIR
/** Where a place stands in the picture, and how far along the view axis. */
vec3 seenAt(vec3 p) {
  vec4 clip = uToClip * vec4(p - uEye, 1.0);
  return vec3(clip.xy / clip.w * 0.5 + 0.5, clip.w);
}

/**
 * Clear ice shows what stands behind it: houses, lit windows, and the clouds. It is looked up in the
 * picture itself. What the picture does not hold keeps the plain sky that the ground drew. For water,
 * see \`waterMirror\`.
 */
vec3 mirrored(vec3 light, float share, vec3 ray, float away) {
  vec3 p = uEye + ray * away;
  vec3 up = normalize(p - uCenter);
  // It is never quite even.
  vec2 ripple = textureLod(uNoise, vec3(p.xz * vec2(1.1, 1.7), 0.5), 0.0).rg - 0.5;
  ripple *= 0.02 * (1.0 - smoothstep(20.0, 160.0, away * uFree.x));
  vec3 n = normalize(up + vec3(ripple.x, 0.0, ripple.y));
  vec3 way = reflect(ray, n);
  float cosine = clamp(dot(-ray, n), 0.0, 1.0);
  float fresnel = 0.02 + 0.98 * pow(max(1.0 - cosine, 0.0), 5.0);
  float grow = 1.16;
  float t = 0.12;
  float last = 0.0;
  for (int i = 0; i < 46; i++) {
    vec3 at = seenAt(p + way * t);
    if (at.z <= uClip.x || any(greaterThan(abs(at.xy - 0.5), vec2(0.5)))) break;
    float there = axisDistance(texture(uDepth, at.xy).r);
    if (at.z > there + 0.02 && at.z < there + max(3.0, (t - last) * 2.0)) {
      float a = last;
      float b = t;
      for (int k = 0; k < 6; k++) {
        float middle = 0.5 * (a + b);
        vec3 half_ = seenAt(p + way * middle);
        if (half_.z > axisDistance(texture(uDepth, half_.xy).r)) b = middle;
        else a = middle;
      }
      vec4 found = texture(uScene, seenAt(p + way * b).xy);
      return light * (1.0 - share) + min(found.rgb, vec3(60.0 / uExposure)) * fresnel * min(found.a, 1.0) * smoothstep(0.0, 0.3, share);
    }
    last = t;
    t = t * grow + 0.05;
  }
  // Nothing near stands in the way. Far land and clouds are seen where the picture holds them. Each
  // look says how far the land is, and so where the next one has to be.
  float far = 1000.0;
  vec3 at = seenAt(p + way * far);
  if (at.z <= 0.0) return light;
  float depth = 1.0;
  vec2 spot = at.xy;
  bool hidden = false;
  for (int i = 0; i < 16; i++) {
    spot = clamp(at.xy, 0.004, 0.996);
    depth = texture(uDepth, spot).r;
    if (depth >= 1.0) break;
    float there = axisDistance(depth);
    // A house before the eye can hide that place. What shows above it is much the same.
    if (there < 0.7 * t) { at.y += 0.007; hidden = true; continue; }
    float next = there / max(dot(way, uForward), 0.05);
    if (hidden || i > 3 || abs(next - far) < 0.05 * far) break;
    far = next;
    at.xy = seenAt(p + way * far).xy;
  }
  bool isLand = depth < 1.0 && axisDistance(depth) >= 0.7 * t;
  // Beyond the edge of the picture, land and sky go on much as they do there.
  vec2 inside = smoothstep(vec2(-0.5), vec2(-0.1), 0.5 - abs(at.xy - 0.5));
  float held = inside.x * inside.y;
  ivec2 air = ivec2(spot * uAirSize);
  vec4 behind = texelFetch(uAirLight, air, 0);
  if (isLand) behind.rgb += texture(uScene, spot).rgb * texelFetch(uAirKept, air, 0).rgb;
  else if (depth < 1.0 || behind.a <= 50000.0) return light;
  return mix(light, light * (1.0 - share) + behind.rgb * fresnel * smoothstep(0.0, 0.3, share), held);
}

/** The picture at a place, with the air before it. */
vec3 pictured(vec2 spot) {
  spot = clamp(spot, 0.004, 0.996);
  float depth = texture(uDepth, spot).r;
  float own = depth >= 1.0 ? 60000.0 : axisDistance(depth) * 0.25;
  vec2 q = spot * uAirSize - 0.5;
  vec2 base = floor(q);
  vec2 f = q - base;
  vec3 light = vec3(0.0);
  vec3 kept = vec3(0.0);
  float sum = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i & 1, i >> 1);
    ivec2 at = ivec2(clamp(base + o, vec2(0.0), uAirSize - 1.0));
    vec4 air = texelFetch(uAirLight, at, 0);
    float w = (mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) + 0.002) / (0.02 + abs(min(air.a, 60000.0) - own) / own);
    light += air.rgb * w;
    kept += texelFetch(uAirKept, at, 0).rgb * w;
    sum += w;
  }
  // A burnt-out window would draw a white streak over all of the water.
  return (light + min(texture(uScene, spot).rgb, vec3(8.0 / uExposure)) * kept) / sum;
}
/** Sky that nobody has drawn, on the way up from the horizon. See \`skyOnWet\` of the ground. */
vec3 skyUnseen(float climb) {
  return uRainVeil * mix(0.8 + 0.9 * pow(max(1.0 - climb, 0.0), 3.0), 3.0 / 7.0 * (1.0 + 2.0 * climb), cloudCloses());
}
/**
 * The picture at a place, or past its edge. Nobody knows what stands there, but it is much like what
 * stands near the edge. So the picture is turned back there, and gets softer the farther it is. Only
 * what is far away goes on like that, so a roof beside the eye counts for nothing.
 * Whoever asks for many places close together needs fewer spots for each, and begins with another one.
 */
vec3 picturedPast(vec2 at, float climb, int first, int spots) {
  vec2 over = max(abs(at - 0.5) - 0.5, 0.0);
  if (over.x + over.y <= 0.0) return pictured(at);
  vec2 spot = 0.5 + sign(at - 0.5) * (min(abs(at - 0.5), vec2(0.496)) - min(0.4 * over, vec2(0.2)));
  float wide = 0.3 * min(over.x + over.y, 0.5);
  vec3 sum = 0.05 * skyUnseen(climb);
  float all = 0.05;
  for (int i = first; i < first + spots; i++) {
    float turn = float(i) * 1.047 + 0.4;
    vec2 one = clamp(spot + vec2(cos(turn), 0.45 * sin(turn)) * wide * (i % 2 == 0 ? 1.0 : 0.5), 0.004, 0.996);
    float depth = texture(uDepth, one).r;
    if (depth < 1.0 && axisDistance(depth) < 300.0) continue;
    sum += pictured(one);
    all += 1.0;
  }
  // Near things end at the edge, but never at a sharp line.
  return mix(pictured(at), sum / all, smoothstep(0.0, 0.04, over.x + over.y));
}
/** Whether a place in the picture shows the sky, or land so far away that it stands before the sky. */
bool isFar(vec2 at) {
  float depth = texture(uDepth, clamp(at, 0.004, 0.996)).r;
  return depth >= 1.0 || axisDistance(depth) > 1200.0;
}
/** Where the picture holds what a mirror at a place shows in one direction. That can lie past its edge. */
vec2 metAlong(vec3 p, vec3 way, float stride) {
  float t = 0.15;
  float last = 0.0;
  vec2 from = seenAt(p).xy;
  // These steps go on for 1.6 km, and for less where things are near.
  for (int i = 0; i < 90 && t < 1600.0; i++) {
    vec3 at = seenAt(p + way * t);
    if (at.z <= uClip.x || any(greaterThan(abs(at.xy - 0.5), vec2(0.5)))) break;
    float there = axisDistance(texture(uDepth, at.xy).r);
    // Nothing says how thick a thing is. People are thin, and what stands far off are houses and hills.
    float thick = max(0.3, (t - last) * 2.0);
    if (t < 2.0 && at.z > there + thick && at.z < there + 2.5) {
      // Right at the water stand decks, houses, and rocks. They are wide, so they go on to both sides.
      vec2 wide = vec2(axisDistance(texture(uDepth, at.xy - vec2(0.05, 0.0)).r), axisDistance(texture(uDepth, at.xy + vec2(0.05, 0.0)).r));
      if (max(wide.x, wide.y) < at.z) thick = 2.5;
    }
    if (at.z > there + thick) {
      // A post hides what is behind it, but on one of its sides the same wall goes on.
      for (float side = -1.0; side < 2.0; side += 2.0) {
        vec2 beside = clamp(at.xy + vec2(0.016 * side, 0.0), 0.004, 0.996);
        float wall = axisDistance(texture(uDepth, beside).r);
        float past = at.z - wall;
        // Another part of the same thing is no wall, or people would lose their heads in the water.
        if (past > 0.02 && past < thick && wall > there + 1.0) return beside;
      }
    } else if (at.z > there + 0.02) {
      float a = last;
      float b = t;
      for (int k = 0; k < 6; k++) {
        float middle = 0.5 * (a + b);
        vec3 half_ = seenAt(p + way * middle);
        if (half_.z > axisDistance(texture(uDepth, half_.xy).r)) b = middle;
        else a = middle;
      }
      vec3 met = seenAt(p + way * b);
      // A ray that comes in behind a thing has not met its front. Without this, a head would end square.
      if (thick > 2.0 || met.z < axisDistance(texture(uDepth, met.xy).r) + 0.08 + 0.01 * met.z) return met.xy;
    }
    // A long step close by would pass over a head or a lamp, so none crosses more than a fiftieth of the picture, or a
    // little more where a rough mirror blurs it.
    float next = stride * t + 0.05;
    next = clamp(0.125 * stride * (t - last) / max(length(at.xy - from), 1e-5), 0.2 * next, next);
    from = at.xy;
    last = t;
    t += next;
  }
  vec3 at = seenAt(p + way * 30000.0);
  if (at.z <= 0.0) return vec2(vUv.x, 1.5);
  // Something before the eye can hide that place. What shows above it is much the same. A gap below a
  // roof is no sky, though, so what is above it has to be free as well. Where nothing is, a house
  // hides it all, and its own wall is the best guess.
  vec2 spot = at.xy;
  float rises = 0.007 * stride / 0.16;
  for (int i = 0; i < 20 && spot.y < at.y + 0.14; i++) {
    if (isFar(spot) && isFar(spot + vec2(0.0, 0.035))) {
      if (i == 0) return spot;
      // Halfway back a few times, or the edge of a hill would climb in steps.
      float down = 0.5 * rises;
      for (int k = 0; k < 3; k++) {
        vec2 lower = spot - vec2(0.0, down);
        if (isFar(lower) && isFar(lower + vec2(0.0, 0.035))) spot = lower;
        down *= 0.5;
      }
      return spot;
    }
    spot.y += rises;
  }
  return at.xy;
}
${ifAnswers(LAMPS_MIRRORED)}/**
 * Adds what water on the ground mirrors, whoever has brought it, see WATER_MARK. Standing water shows an
 * image, and ground that is full of water a soft one, drawn out toward the eye. \`share\` is how much
 * of the pixel mirrors at all. The less of it does, the more grains reach out of the water, and the
 * rougher the mirror is. Rain that falls on it leaves rings, and farther away slopes that point all
 * ways within a pixel, which draws a lamp out to a streak.
 */
vec3 waterMirror(vec3 light, float share, vec3 ray, float away) {
  vec3 p = uEye + ray * away;
  vec3 up = normalize(p - uCenter);
  float beaten = beatenShare();
  float reached = beaten > 0.0 ? rainAt(p + up * 0.1) : 0.0;
  float foot = away / uPixelsPerRadian;
  float long_ = foot / max(-dot(ray, up), 0.02);
  vec2 tilt = trembleAt(p.xz, long_, uRain.z) * windyShare();
  if (reached > 0.0) {
    // Drops together keep waves of a hand's width going.
    vec2 sways = textureLod(uNoise, vec3(p.xz * 0.31, uRain.z * 0.9), log2(max(long_ * 20.0, 1.0))).ba - 0.5;
    if (share > 0.08) tilt += reached * ringsAt(p.xz, -ray, foot);
    tilt += reached * (0.05 * beaten * sways);
  }
  vec3 calm = normalize(up + vec3(tilt.x, 0.0, tilt.y));
  float still = smoothstep(0.86, 0.99, share);
  float rough = mix(mix(0.05, 0.014, smoothstep(0.05, 0.75, share)), 0.0015, still);
${ifAnswers(DRAWN_OUT)}  // Far out, a pixel holds many small waves, and shows a little of what each of them does.
  rough = max(rough, max(0.02 * beaten * reached, 0.008 * smoothstep(0.02, 0.12, long_)));
  float fresnel = mirrorOf(WATER_LEAST, clamp(dot(-ray, calm), 0.0, 1.0), ${ifAnswers('min(2.0 * rough, 0.1)', '2.0 * rough')});
  vec3 ahead = normalize(ray - up * dot(ray, up));
  // Each look finds where the picture holds what it meets, and all that lies between two of them is
  // mirrored as well. So a lamp becomes a streak, and not a row of dots.
  // Where one looks down into it, water mirrors a fiftieth of the light, and nobody sees more than one look.
  int looks = rough < 0.003 || fresnel * share < ${ifAnswers('(rough > 0.05 ? 0.006 : 0.015)', '0.015')} ? 1 : ${ifAnswers('rough > 0.05 ? 5 : 3', '3')};
${ifAnswers('  float reach = 0.65 * max(0.5 * float(looks - 1), 1.0); // looks for each step of the lean\n')}  float chance = looks == 1 ? 0.5 : textureLod(uNoise, vec3(p.xz * vec2(4.7, 6.1), 0.2), log2(max(long_ * 300.0, 1.0))).b;
  vec3 image = vec3(0.0);
  float sum = 0.0;
  vec2 before = vec2(0.0);
  float climbed = 0.0;
  for (int i = 0; i < looks; i++) {
    float lean = looks == 1 ? 0.0 : ${ifAnswers('(float(i) - 0.5 * float(looks - 1)) / reach', '(float(i) - 1.0) / 0.65')};
    vec3 way = reflect(ray, normalize(calm - ahead * lean * rough));
    // Light that would come up through the water comes over the next wave instead.
    float climb = dot(way, up);
    way = normalize(way + up * (max(climb, 0.0) + 0.003 - climb));
    vec2 met = metAlong(p, way, looks == 1 ? 0.16 : ${ifAnswers('looks == 5 ? 0.5 : 0.3', '0.3')});
    climb = dot(way, up);
    if (looks == 1) return light + ${ifAnswers('lampsOf(')}picturedPast(met, climb, 0, 6)${ifAnswers(', 2.5)')} * fresnel * share;
    if (i > 0)
${ifAnswers(
  `      // Five soft looks may cost no more than three sharp ones. So each takes longer steps, and half as many spots.
      for (int k = 0; k < (looks == 5 ? 2 : 4); k++) {
        float at = (float(k) + chance) / (looks == 5 ? 2.0 : 4.0);
`,
  `      for (int k = 0; k < 4; k++) {
        float at = (float(k) + chance) / 4.0;
`,
)}        float leans = lean - (1.0 - at) / ${ifAnswers('reach', '0.65')};
        float weight = exp(-0.5 * leans * leans);
        image += weight * ${ifAnswers('lampsOf(')}picturedPast(mix(before, met, at), mix(climbed, climb, at), (4 * i + k) * 5, 2)${ifAnswers(', 10.0)')};
        sum += weight;
      }
    before = met;
    climbed = climb;
  }
  return light + image / sum * fresnel * share;
}

uniform float uCloudBodies; // see cloud-body.ts
/**
 * Clouds with a body begin their steps at another place in each of four air samples side by side, see
 * \`marchBody\`. These weights give each of the four the same share, so nothing is left of that pattern.
 */
void smoothSky(vec2 base, vec2 f, float farthest, inout vec4 light, inout vec3 kept) {
  vec4 across = vec4(1.0 - f.x, 2.0 - f.x, 1.0 + f.x, f.x);
  vec4 down = vec4(1.0 - f.y, 2.0 - f.y, 1.0 + f.y, f.y);
  ivec2 last = ivec2(uAirSize) - 1;
  vec4 sum = vec4(0.0);
  vec3 through = vec3(0.0);
  float all = 0.0;
  for (int y = 0; y < 4; y++)
    for (int x = 0; x < 4; x++) {
      ivec2 at = clamp(ivec2(base) + ivec2(x, y) - 1, ivec2(0), last);
      vec4 one = texelFetch(uAirLight, at, 0);
      if (one.a < farthest * 0.999) continue;
      float w = across[x] * down[y];
      sum += one * w;
      through += texelFetch(uAirKept, at, 0).rgb * w;
      all += w;
    }
  if (all <= 0.0) return;
  light = sum / all;
  kept = through / all;
}

void main() {
  vec4 scene = texture(uScene, vUv);
  if (uAway > 0.5) { outColor = vec4(scene.rgb, 1.0); return; }
  vec3 ray = rayAt(vUv);
  float depth = texture(uDepth, vUv).r;
  if (depth >= 1.0 && scene.a > 0.0) {
    // Something thin covers a part of this pixel. Its depth may only stand next to it.
    ivec2 at = ivec2(gl_FragCoord.xy);
    ivec2 last = textureSize(uDepth, 0) - 1;
    for (int y = -1; y <= 1; y++)
      for (int x = -1; x <= 1; x++)
        depth = min(depth, texelFetch(uDepth, clamp(at + ivec2(x, y), ivec2(0), last), 0).r);
  }
  float own = depth >= 1.0 ? 65000.0 : min(max(axisDistance(depth) / dot(ray, uForward) - airless(ray), 0.0) * 0.25, 60000.0);

  // Four air samples lie around this pixel. Solid parts use those at a like distance, and
  // open sky uses those that saw the sky. At an outline, both are mixed by how much of the
  // pixel each one covers.
  vec2 spot = vUv * uAirSize - 0.5;
  vec2 base = floor(spot);
  vec2 f = spot - base;
  vec3 solidLight = vec3(0.0);
  vec4 skyLight = vec4(0.0);
  vec3 solidKept = vec3(0.0);
  vec3 skyKept = vec3(0.0);
  float skySum = 0.0;
  float nearest = own;
  float distances[4];
  vec4 lights[4];
  vec3 kepts[4];
  float weights[4];
  float farthest = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i & 1, i >> 1);
    ivec2 at = ivec2(clamp(base + o, vec2(0.0), uAirSize - 1.0));
    lights[i] = texelFetch(uAirLight, at, 0);
    kepts[i] = texelFetch(uAirKept, at, 0).rgb;
    distances[i] = lights[i].a;
    weights[i] = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) + 0.002;
    nearest = min(nearest, distances[i]);
    farthest = max(farthest, distances[i]);
  }
  if (scene.a < 0.999 && farthest < 50000.0) {
    // Two ropes side by side can hide the sky from all four samples. Look around them for it.
    ivec2 last = ivec2(uAirSize) - 1;
    for (int k = 0; k < 24 && farthest < 50000.0; k++) {
      ivec2 way = ivec2(k % 3, (k / 3) % 3) - 1;
      ivec2 at = clamp(ivec2(floor(spot + 0.5)) + way * (2 + k / 9), ivec2(0), last);
      vec4 light = texelFetch(uAirLight, at, 0);
      if (light.a <= farthest) continue;
      farthest = light.a;
      skyLight = light;
      skyKept = texelFetch(uAirKept, at, 0).rgb;
      skySum = 1.0;
    }
  }
  float goal = depth >= 1.0 ? nearest : own;
  float solidSum = 0.0;
  float solid = clamp(scene.a, 0.0, 1.0);
  for (int i = 0; i < 4; i++) {
    float like = 1.0 / (0.02 + abs(distances[i] - goal) / max(goal, 0.25));
    float w = weights[i] * like;
    vec3 light = lights[i].rgb;
    vec3 kept = kepts[i];
    shorten(light, kept, distances[i], goal);
    solidLight += light * w;
    solidKept += kept * w;
    solidSum += w;
    float s = weights[i] * (distances[i] >= farthest * 0.999 ? 1.0 : 1e-4);
    skyLight += lights[i] * s;
    skyKept += kepts[i] * s;
    skySum += s;
  }
  solidLight /= solidSum;
  solidKept /= solidSum;
  skyLight /= skySum;
  skyKept /= skySum;
  if (uCloudBodies > 0.5 && solid < 1.0 && farthest > 16000.0) smoothSky(base, f, farthest, skyLight, skyKept);

  float lies = own * 4.0 + airless(ray);
  if (scene.a > WATER_MARK + 0.002 && depth < 1.0) {
    // Between water and something before it, a pixel holds both. Then the number says less.
    float share = scene.a < WATER_MARK + 1.0 ? 0.3 * (scene.a - WATER_MARK) : scene.a - WATER_MARK - 1.0;
    if (share > 0.004) scene.rgb = waterMirror(scene.rgb, min(share, 1.0), ray, lies);
  } else if (scene.a > 1.004 && depth < 1.0 && own < 1500.0${ifAnswers(' && !isEdgeOfWet()')}) scene.rgb = mirrored(scene.rgb, min(scene.a - 1.0, 1.0), ray, lies);
  vec3 color = scene.rgb * mix(skyKept, solidKept, solid);
  color += solidLight * solid + skyLight.rgb * (1.0 - solid);
  // How clearly the eye sees what is here. Light spreads where the air is thick. The sky gets a minus,
  // because fog draws halos around lamps and not around the stars.
  float away = min(own * 4.0, 1500.0);
  float climb = dot(ray, uFreeUp) * uMist.y;
  float through = abs(climb * away) < 1e-3 ? away : (1.0 - exp(-climb * away)) / climb;
  outColor = vec4(color, exp(-uMist.x * min(through, 3000.0)) * (depth >= 1.0 ? -1.0 : 1.0));
}
`;

/**
 * What a real lens does to things that it is not focused on. Each point of them spreads over a
 * disc, whose size follows from the opening of the lens and from the two distances.
 */
export const LENS_FRAGMENT = /* glsl */ `
precision highp float;
${RAY}
uniform sampler2D uImage;
uniform sampler2D uDepth;
uniform vec3 uLens; // radius of the disc per difference of inverse distances, inverse distance in focus, largest radius
in vec2 vUv;
layout(location = 0) out vec4 outColor; // with how clearly the eye sees it, see COMPOSE_FRAGMENT

/** Radius of the disc in pixels, and the distance of what is there. */
vec2 discAt(vec2 uv) {
  float depth = textureLod(uDepth, uv, 0.0).r;
  float away = depth >= 1.0 ? 1e9 : axisDistance(depth);
  return vec2(min(uLens.x * abs(1.0 / away - uLens.y), uLens.z), away);
}
void main() {
  vec4 here = texture(uImage, vUv);
  vec3 sharp = here.rgb;
  vec2 own = discAt(vUv);
  vec2 texel = 1.0 / vec2(textureSize(uImage, 0));
  // Most of a picture is in focus. There, only something near that spreads this far matters.
  float widest = own.x;
  for (int i = 0; i < 8; i++) {
    float turn = float(i) * 2.3999632;
    widest = max(widest, discAt(vUv + vec2(cos(turn), sin(turn)) * texel * uLens.z * (0.35 + 0.65 * float(i) / 7.0)).x);
  }
  if (widest < 0.7) { outColor = here; return; }
  vec3 sum = sharp;
  float count = 1.0;
  for (int i = 0; i < 40; i++) {
    float reach = sqrt((float(i) + 0.5) / 40.0) * widest;
    float turn = float(i) * 2.3999632;
    vec2 at = vUv + vec2(cos(turn), sin(turn)) * texel * reach;
    vec2 disc = discAt(at);
    // What lies behind a sharp edge cannot spread over it.
    float size = disc.y > own.y * 1.02 ? min(disc.x, own.x) : disc.x;
    float arrives = smoothstep(reach - 0.5, reach + 0.5, size);
    sum += mix(sum / count, texture(uImage, at).rgb, arrives);
    count += 1.0;
  }
  outColor = vec4(sum / count, here.a);
}
`;

/**
 * Halves an image with a wide, stable filter. The fourth value carries only what far outshines all
 * that the eye has adapted to: lamps, fire, and the star. Fog draws halos around that.
 *
 * All that spreads is kept as bright as the eye sees it. By night, light itself is so faint that a
 * number of 16 bits has only a few steps for it, and a soft halo would be a handful of disks.
 */
export const DOWN_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uImage;
uniform vec2 uTexel;
uniform float uExposure;
uniform float uLimit; // brightest that a pixel may be
uniform vec2 uLamps; // brightness from which on something is a lamp, and the most that a pixel of it counts. Zero after the first pass
in vec2 vUv;
layout(location = 0) out vec4 outColor;
vec4 at(float x, float y) {
  vec4 here = texture(uImage, vUv + vec2(x, y) * uTexel);
  if (uLamps.y == 0.0) return here;
  // Only the first of these passes has the picture before it, and there the fourth value tells how
  // clearly the eye sees the place. So the lamps of a town count, and the night sky does not.
  // Lightning is far bluer than any lamp, and it has no warm halo.
  here.a *= 1.0 - smoothstep(1.2, 1.4, here.b / max(here.r, 1e-9));
  here.rgb = min(here.rgb * uExposure, vec3(uLimit));
  here.a = max(here.a, 0.0) * max(here.a, 0.0) * clamp(dot(here.rgb, vec3(0.25, 0.6, 0.15)) - uLamps.x, 0.0, uLamps.y);
  return here;
}
void main() {
  vec4 center = at(0.0, 0.0);
  vec4 inner = at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0);
  vec4 cross_ = at(-2.0, 0.0) + at(2.0, 0.0) + at(0.0, -2.0) + at(0.0, 2.0);
  vec4 corner = at(-2.0, -2.0) + at(2.0, -2.0) + at(-2.0, 2.0) + at(2.0, 2.0);
  outColor = center * 0.125 + inner * 0.125 + cross_ * 0.0625 + corner * 0.03125;
}
`;

export const UP_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uImage;
uniform sampler2D uBelow;
uniform vec2 uTexel;
uniform vec2 uSpread; // share of what comes from below: of the light, and of the lamps
in vec2 vUv;
layout(location = 0) out vec4 outColor;
vec4 at(float x, float y) { return texture(uBelow, vUv + vec2(x, y) * uTexel); }
void main() {
  vec4 wide = at(0.0, 0.0) * 4.0
    + (at(-1.0, 0.0) + at(1.0, 0.0) + at(0.0, -1.0) + at(0.0, 1.0)) * 2.0
    + at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0);
  outColor = mix(texture(uImage, vUv), wide / 16.0, uSpread.xxxy);
}
`;

/** Brings the light into the range of a screen. */
export const DEVELOP_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uImage;
uniform sampler2D uGlowImage;
uniform float uExposure;
uniform float uGlowShare;
uniform vec2 uContrast; // more from orbit, where no air lies in between; and by how much a low star lowers the land, and the sky with it
uniform float uColorfulness; // 1 leaves colors as they are
uniform float uPivot; // brightness that the contrast leaves as it is
uniform vec3 uHalo; // light that fog adds around a lamp, where it hides everything
uniform vec3 uShade; // color that dark places take on beside colored light
in vec2 vUv;
layout(location = 0) out vec4 outColor;

/** Share of the light that has spread where fog hides everything. */
const float GLOW_IN_FOG = 0.4;

/** A soft shoulder that keeps hue, with highlights that lose color only near white. */
vec3 develop(vec3 c) {
  float peak = max(max(c.r, c.g), max(c.b, 1e-6));
  // Rises ever more slowly, so that even the sky around a star keeps its shades.
  float mapped = peak < 0.5 ? peak : 0.5 + 0.5 * (peak - 0.5) / (peak + 0.05);
  vec3 kept = c * (mapped / peak);
  vec3 each = mix(c, 1.0 - exp(-c * 1.15), smoothstep(0.35, 0.9, c));
  float over = smoothstep(0.55, 6.0, peak);
  return mix(kept, vec3(mapped), over * 0.42) * 0.75 + min(each, vec3(1.0)) * 0.25;
}
vec3 encode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  vec4 image = texture(uImage, vUv);
  image.a = abs(image.a);
  vec4 spread = texture(uGlowImage, vUv);
  vec3 color = mix(image.rgb * uExposure, spread.rgb, mix(GLOW_IN_FOG, uGlowShare, image.a));
  // A lamp shines in all directions, and fog sends some of that light here as well.
  color += uHalo * (spread.a * (1.0 - image.a));
  float light = dot(color, vec3(0.25, 0.6, 0.15));
  // Under smog blue is so faint that this would push it below black, and orange would turn to mustard.
  color = max(mix(vec3(light), color, uColorfulness), color * 0.55);
  float stops = log2(max(light, 1e-5) / uPivot);
  // Before a low star the land sinks, and the sky there is held back as an eye does it, which sees both a
  // person in the shade and the glow behind. The bend at the middle is round, or it would draw a line.
  float away = sqrt(stops * stops + 0.04) - 0.2;
  color *= exp2(stops * (uContrast.x - 1.0) - away / (stops > 0.0 ? 1.0 + away : 1.0) * uContrast.y);
  color *= mix(uShade, vec3(1.0), smoothstep(-1.2, 1.4, stops));
  vec3 shown = encode(develop(color));
  outColor = vec4(shown, dot(shown, vec3(0.299, 0.587, 0.114)));
}
`;

/** Smooths remaining stairs along edges (after Lottes, FXAA 3.11), then avoids banding. */
export const FINISH_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uImage;
uniform vec2 uTexel;
uniform float uSmooth;
in vec2 vUv;
layout(location = 0) out vec4 outColor;
float luma(vec2 at) { return texture(uImage, at).a; }
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
void main() {
  vec3 color = texture(uImage, vUv).rgb;
  float m = luma(vUv);
  float nw = luma(vUv + vec2(-1.0, -1.0) * uTexel);
  float ne = luma(vUv + vec2(1.0, -1.0) * uTexel);
  float sw = luma(vUv + vec2(-1.0, 1.0) * uTexel);
  float se = luma(vUv + vec2(1.0, 1.0) * uTexel);
  float low = min(m, min(min(nw, ne), min(sw, se)));
  float high = max(m, max(max(nw, ne), max(sw, se)));
  if (uSmooth > 0.5 && high - low > max(0.035, high * 0.11)) {
    vec2 dir = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
    float reduce = max((nw + ne + sw + se) * 0.03125, 0.0078125);
    float shrink = 1.0 / (min(abs(dir.x), abs(dir.y)) + reduce);
    dir = clamp(dir * shrink, vec2(-6.0), vec2(6.0)) * uTexel;
    vec3 a = 0.5 * (texture(uImage, vUv + dir * (1.0 / 3.0 - 0.5)).rgb
      + texture(uImage, vUv + dir * (2.0 / 3.0 - 0.5)).rgb);
    vec3 b = a * 0.5 + 0.25 * (texture(uImage, vUv + dir * -0.5).rgb + texture(uImage, vUv + dir * 0.5).rgb);
    float lb = dot(b, vec3(0.299, 0.587, 0.114));
    color = lb < low || lb > high ? a : b;
  }
  // Half a step of noise hides the steps of an 8-bit screen. It is too faint to see.
  float noise = hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 17.3) - 1.0;
  outColor = vec4(color + noise / 255.0, 1.0);
}
`;

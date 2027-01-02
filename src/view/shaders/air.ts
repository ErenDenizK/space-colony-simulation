/** Shared shader code: reading the air tables, and the light at any point. */

import { CLOSES, OPENS } from '../../core/planet/showers.ts';
import { ARM, TEAR } from '../../core/planet/weather-systems.ts';
import { AIR_TABLES } from '../air.ts';
import {
  BEAM,
  HALFWAY,
  ROUGHNESS,
  TATTERED,
  THICKEST,
  TORN,
  UNEVEN,
  UNEVEN_STEEPER,
} from '../clouds.ts';
import { DEEPENING, DEEPENS } from '../storm-light.ts';
import { FRONT_SHADE } from './dust-front.ts';
import { BY_NIGHT, NIGHT, NIGHT_SHADOW } from './night-light.ts';
import { DEEP_REACH } from './weather-map.ts';

/** Size of a table, and the first column and row that belong to it. */
const place = (name: keyof typeof AIR_TABLES.places): string => {
  const { width, height, row, column } = AIR_TABLES.places[name];
  return `vec4(${width}.0, ${height}.0, ${column}.0, ${row}.0)`;
};

/** Four maps of what the star sees, each wider than the one before, in one picture. */
export const STAR_SHADOW = /* glsl */ `
uniform highp sampler2DShadow uShadow;
uniform mat4 uShadowMatrix[4];
uniform float uShadowOn;
float starTap(int map, vec2 at, float depth) {
  return texture(uShadow, vec3((at + vec2(map & 1, map >> 1)) * 0.5, depth));
}
`;

const float = (value: number): string => value.toFixed(4);

/**
 * The bands of rain of a storm. The cloud that rains on the town is a piece of a band that turns around
 * the low beside it, and one sees the same band from space. So it comes over the horizon, takes the
 * light from one hill after the other, and leaves in the same way. See `core/planet/weather-systems.ts`
 * for its shape, `showers.ts` for when it passes, and `stage.ts` for the numbers. All places are told
 * as the town sees them.
 */
export const SHOWER = /* glsl */ `
uniform vec4 uShower; // angle around the low by which a band of rain has turned past the town, the angle around y toward which it moves there, how much of it is shown, and the share of light that a deep cloud of a standing storm lets through against a usual one
uniform vec4 uVeil; // share of the sky under high clouds of ice, and their height; and of a front, reaches in a radius of the planet, below 0 where weather turns to the right, and how tightly its arm winds
uniform vec4 uThrough; // share of light that comes through the cloud of that band where it is deepest, which keeps red; and how far the deck of the storm is torn behind it
uniform vec4 uFlash; // the lightning that lights the ground most, in meters as the town sees it, and the height from which its light comes down
uniform vec3 uFlashLight; // its light one kilometer away, or 0
/** Direction toward which it moves. */
vec2 showerWay() { return vec2(sin(uShower.y), cos(uShower.y)); }
/** Meters of a band that pass over the town, from the first drop to the last. */
float showerLength() { return ${float(ARM.band)} / max(abs(uVeil.z), 1e-3) * uRadius; }
/** Where a direction from the center of the planet lies from the low, in reaches: along the way of the front, and away from the town. */
vec2 lowOf(vec3 up) {
  vec2 at = up.xz * sqrt(2.0 / max(1.0 + up.y, 0.05)) * abs(uVeil.z);
  vec2 way = showerWay();
  return vec2(dot(at, way), sign(uVeil.z) * dot(at, vec2(way.y, -way.x)) - 1.0);
}
vec2 fromLow(vec3 site) { return lowOf(normalize(site - uCenter)); }
/** Part of the band that has passed over a place, and the angle by which its edge has. As \`armOver\` in \`weather-systems.ts\`. */
vec2 armOver(vec2 low) {
  float r = max(length(low), ${float(ARM.core)});
  float inward = max(-log(r), 0.0);
  float outward = max(r - 1.0, 0.0);
  float edge = uVeil.w * ((${float(ARM.lags)} + ${float(ARM.winds)} * inward) * inward - (${float(ARM.lags)} + ${float(ARM.bends)} * outward) * outward);
  float behind = mod(uShower.x + edge - atan(low.x, -low.y) + ${float(ARM.before)}, 2.0 * 3.14159265) - ${float(ARM.before)};
  float width = ${float(ARM.band)} * (r < 1.0 ? pow(r, ${float(ARM.narrows)}) : 1.0 - ${float(ARM.tapers.share)} * smoothstep(${float(ARM.tapers.from)}, ${float(ARM.tapers.to)}, r));
  return vec2(behind * r / width, behind);
}
float armPart(vec2 low) { return armOver(low).x; }
/** Part of the shower that has passed over a place. */
float showerPart(vec3 site) { return armPart(fromLow(site)); }
/** How much of it is there at all, for a place that lies so from the low. */
float showerNear(vec2 low) { return uShower.z * (1.0 - smoothstep(${float(ARM.ends.from)}, ${float(ARM.ends.to)}, length(low))); }
/** How far it has closed the sky at a part of it, from 0 to 1. The town goes by \`closesAt\` in \`showers.ts\`. */
float closesAt(float part) {
  return smoothstep(${CLOSES[0].toFixed(3)}, ${CLOSES[1].toFixed(3)}, part) * (1.0 - smoothstep(${OPENS[0].toFixed(3)}, ${OPENS[1].toFixed(3)}, part));
}
/** The same over a place. */
float closedOver(vec3 site) {
  if (uShower.z <= 0.0) return 0.0;
  vec2 low = fromLow(site);
  return showerNear(low) * closesAt(armPart(low));
}
/** How deep its cloud is at a part of it. As \`deepAt\` in \`storm-light.ts\`. */
float deepAt(float part) {
  return smoothstep(${float(DEEPENS.from)}, ${float(DEEPENS.to)}, part) * (1.0 - smoothstep(${float(DEEPENS.thins)}, ${float(DEEPENS.ends)}, part));
}
/** Share of its brightest color that a cloud lets through which is so deep, against its core. */
vec3 tintOf(float deep) {
  vec3 core = uThrough.rgb / max(uThrough.r, max(uThrough.g, uThrough.b));
  return pow(core, vec3(pow(deep, ${DEEPENING.toFixed(2)})));
}
/** How many times as much light as in its core gets through, where it gets thin behind. As \`thinsAt\` in \`storm-light.ts\`. */
float thinsAt(float part) {
  float core = max(uThrough.r, max(uThrough.g, uThrough.b));
  return 1.0 / mix(1.0, max(core, 0.01), smoothstep(${float(DEEPENS.thins)}, ${float(DEEPENS.ends)}, part));
}
/** Share of the light that comes through it at a part of it, against the brightest color in its core. */
vec3 tintAt(float part) { return thinsAt(part) * tintOf(deepAt(part)); }
/** Share of the light that comes through it there. */
vec3 throughAt(float part) { return max(uThrough.r, max(uThrough.g, uThrough.b)) * tintAt(part); }
/**
 * How far it hides the star from a place below it. Once the star stands so low that one sees it beneath
 * the edge of that cloud, its light comes in below, while the sky above is still closed.
 */
float starShut(vec3 site) {
  if (uShower.z <= 0.0) return 0.0;
  vec3 out_ = site - uCenter;
  float along = dot(out_, uStarDirection);
  float base = uRadius + uCloud.z;
  float rest = along * along + base * base - dot(out_, out_);
  vec2 low = fromLow(site + uStarDirection * max(sqrt(max(rest, 0.0)) - along, 0.0));
  float part = armPart(low);
  return showerNear(low) * smoothstep(-0.16, -0.06, part) * (1.0 - smoothstep(0.98, 1.1, part));
}
/** Light of lightning at a place, for a surface that faces it, and the way to it. */
vec3 flashAt(vec3 site, out vec3 way) {
  way = vec3(uFlash.x, uFlash.w, uFlash.z) - site;
  float away = dot(way, way);
  way /= sqrt(away);
  return uFlashLight * 1e6 / (away + 2e5);
}
/** What of it a smooth surface mirrors in one direction: the cloud glows around it. */
vec3 flashMirrored(vec3 site, vec3 ray) {
  if (uFlashLight.g <= 0.0) return vec3(0.0);
  vec3 way;
  vec3 light = flashAt(site, way);
  float near = max(dot(ray, way), 0.0);
  return light * (0.06 + 0.5 * pow(near, 8.0) + 1.6 * pow(near, 90.0));
}
/** How hard it rains at a part of it, against the hardest of this shower. As \`shapeAt\` in \`showers.ts\`, without gusts. */
float rainsAt(float part) { return smoothstep(0.0, 0.3, part) * (1.0 - smoothstep(0.5, 1.0, part)); }
`;

/** Uniforms and lookups for air. Matches the tables in `src/view/air.ts`. */
export const AIR = /* glsl */ `
uniform vec3 uCenter;
uniform float uRadius;
uniform vec4 uAirShape; // heights in meters: of the top of the air, and over which gas and haze thin out; and 1 where a deck of clouds is all that one sees of the planet, or 0
uniform vec4 uThin; // see \`airHeight\`: how many times thinner the air looks, meters, how far it has come, and the mean height of land and sea
uniform vec3 uGas;
uniform vec3 uHaze;
uniform vec3 uHazeAlbedo;
uniform vec3 uHazeForward;
uniform vec3 uStarDirection;
uniform vec3 uStarLight;
uniform vec3 uNight;
uniform vec3 uNightSide; // toward the side of the night sky that is brighter than the rest, and shorter than 1 where no side is
uniform vec4 uNightTo; // direction to what throws the shadows of the night, and the sine of half its width
uniform vec4 uNightBeam; // its light on a surface that faces it, and share of its shadows that the maps know, or 0 while they are those of the star
uniform vec4 uNightFrom; // 2 where it is always night, and else the share of the star's light on level ground that lit land sends on into a shade, share of the night's light that still comes from everywhere, 1 where the lamp is the band of stars, and how silver the light of the sky is on land
uniform sampler2D uAirTables; // see AIR_TABLES
uniform highp sampler3D uNoise;
uniform vec3 uDrift;
uniform vec4 uCloud; // coverage, optical depth per meter, base, top
uniform vec4 uCloudColor; // and how clouds grow from edge to core, see \`cloudGrowth\` in \`clouds.ts\`
uniform vec4 uShadeLeft; // share of the shade of the clouds that reaches the ground, less than 1 where they have opened for a free eye, and 1 while the star flies over the sky, so that nobody could follow a shadow; and how far the clouds have turned around the planet; and the share of the second of the two moments that the map holds with 2 more for every eighth by which they differ, see \`WeatherMap.apart\`
uniform float uFar; // 0 near the ground, and 1 for an eye that sees all of the air from outside
uniform vec4 uSkyHalo; // glow around the star, as a share of its beam, and how many times as much again film takes from the sky, see \`GLOW_ON_FILM\`
uniform vec4 uSkyFaces; // light of the clear sky on an upright face that looks toward the star, away from it, and neither, as shares of that on level ground; and how much of everything that stands outside hides under dust, which has no place of its own left in the programs for things
uniform vec4 uDusk; // color of the band above a star that has set, and its share of the light
uniform vec4 uFair; // share of the ground near the town that small clouds shade, on a fair day, and how much is left of them for an eye high above, where they would lie in the gap as a round patch; and the red and the green that the deck of a gray day leaves on the ground, against its blue
uniform vec3 uTurn[3]; // the planet's own axes, so that patterns stay with the planet

const float PI = 3.14159265;
/**
 * What open sea adds to the last number of its color, which is 1 for solid things, so that the pass
 * that draws the air knows it. The image holds only 1024 steps from 1 to 2. Above 1.004, that number
 * says how much of the light is a mirror image.
 */
const float SEA_MARK = 4.0 / 1024.0;
// Above 1 plus this, the rest tells how much of a pixel is a mirror whose image is not drawn yet.
const float WATER_MARK = 2.0;

/** A direction of the picture along the planet's own axes. */
vec3 turned(vec3 q) {
  return uTurn[0] * q.x + uTurn[1] * q.y + uTurn[2] * q.z;
}
const float LOWEST_SINE = -0.5;

/**
 * Height in the air of the ground for a height in the picture. For an eye in space, all air has sunk
 * closer to the ground, see \`rim.ts\`. The tables and the scale heights belong to the air as it is
 * from the ground, so everybody who asks them goes through this.
 */
float airHeight(float height) { return max(height * uThin.x - uThin.y, 0.0); }
/** The way back. */
float shownHeight(float height) { return (height + uThin.y) / uThin.x; }

/** Reads one of the tables. Its texels never mix with those of its neighbors. */
vec3 airTable(vec2 uv, vec4 table) {
  uv = clamp(uv, 0.0, 1.0) * (table.xy - 1.0) + 0.5;
  return texture(uAirTables, (uv + table.zw) / vec2(${AIR_TABLES.width}.0, ${AIR_TABLES.height}.0)).rgb;
}

/** Share of starlight that reaches a height, for a star at a given sine above the horizon. */
vec3 starlightAt(float height, float sine) {
  float r = uRadius + min(airHeight(height), uAirShape.x - 1.0);
  float top = uRadius + uAirShape.x;
  float horizon = sqrt(max(top * top - uRadius * uRadius, 0.0));
  float rho = sqrt(max(0.0, r * r - uRadius * uRadius));
  float edge = -rho / r;
  float clear = clamp((sine - edge) / 0.02 + 0.5, 0.0, 1.0);
  float mu = max(sine, edge);
  float d = -r * mu + sqrt(max(0.0, r * r * (mu * mu - 1.0) + top * top));
  float nearest = top - r;
  float farthest = rho + horizon;
  vec2 uv = vec2((d - nearest) / max(farthest - nearest, 1e-3), rho / horizon);
  return airTable(uv, ${place('transmittance')}) * clear;
}

/**
 * Light that has been turned aside more than once, per unit of starlight. \`bright\` is how much of
 * the surface below is land and not open sea, because a good part of this light has come from there.
 */
vec3 scatteredAt(float height, float sine, float bright) {
  vec2 uv = vec2((sine - LOWEST_SINE) / (1.0 - LOWEST_SINE), sqrt(min(airHeight(height) / uAirShape.x, 1.0)));
  vec3 overLand = airTable(uv, ${place('scatter')});
  return bright >= 1.0 ? overLand : mix(airTable(uv, ${place('scatterOverDark')}), overLand, bright);
}

/** Light of the whole sky on level ground, per unit of starlight. */
vec3 skyAt(float height, float sine) {
  vec2 uv = vec2(
    (sine - LOWEST_SINE) / (1.0 - LOWEST_SINE),
    sqrt(min(airHeight(height) / (uAirShape.x * 0.6), 1.0))
  );
  return airTable(uv, ${place('sky')});
}

${SHOWER}

/** Drops throw most light nearly straight on, so only this share of their depth stops a beam. */
const float BEAM = ${BEAM};
/** How much the depth of a cloud differs between heaps and hollows. See \`clouds.ts\`. */
const float UNEVEN = ${UNEVEN.toFixed(3)};
/** How much the tatters at a spot say about its depth, beside its place on the map. */
const float TATTERED = ${TATTERED};

/** Light that the surface of a cloud gets. See \`litShare\` in \`clouds.ts\`. */
float litShare(float sine, float facing) {
  float falls = (sine + facing * sqrt(max(1.0 - sine * sine, 0.0))) / sqrt(1.0 + facing * facing);
  return 0.5 * (falls + sqrt(falls * falls + ${ROUGHNESS}));
}

/** Optical depth at a place within the clouds. See \`cloudDepthAt\` in \`clouds.ts\`. */
float cloudDepth(float place) {
  float back = ${THICKEST} * pow(clamp(place, 0.0, 1.0), uCloudColor.a);
  return ${HALFWAY.toFixed(4)} * back / (1.0 - back);
}
/**
 * The same depth in a sky of heaps and hollows. \`uneven\` comes from the map of the weather, as a
 * normal value. See \`unevenDepth\` in \`clouds.ts\`.
 */
float unevenDepth(float depth, float uneven) {
  return ${HALFWAY.toFixed(4)} * pow(depth / ${HALFWAY.toFixed(4)}, ${UNEVEN_STEEPER.toFixed(4)}) * exp(UNEVEN * uneven);
}


float lobe(float g, float cosine) {
  return (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * cosine, 1.5));
}
/**
 * How the last light differs between surfaces, 1 on level ground. After the star has set, most of what is
 * left comes from a wide band above the place where it went down. Even a slope of a few degrees then
 * glows or turns blue, so the shape of the land stays readable though nothing throws a shadow.
 * \`clear\` is the share of the sky without clouds.
 */
vec3 duskOver(vec3 n, vec3 up, float clear) {
  float share = uDusk.a * clear;
  if (share <= 0.0) return vec3(1.0);
  vec3 band = normalize(normalize(uStarDirection - up * dot(uStarDirection, up)) + up * 0.12);
  // The band is wide, so its light ends softly on slopes that turn away.
  vec2 faced = vec2(dot(n, band), dot(up, band));
  vec2 given = (faced + sqrt(faced * faced + 0.02)) / (1.0 + faced * faced);
  // What the band has in warmth, the rest of the sky has in blue, and level ground gets both.
  vec3 rest = max(1.0 - share * uDusk.rgb, 0.05);
  return rest + share * uDusk.rgb * given.x / given.y;
}
vec3 hazePhase(float cosine) {
  float back = 0.18 * lobe(-0.25, cosine);
  return vec3(
    0.82 * lobe(uHazeForward.r, cosine) + back,
    0.82 * lobe(uHazeForward.g, cosine) + back,
    0.82 * lobe(uHazeForward.b, cosine) + back
  );
}
`;

/** Where clouds are, for programs that draw them or mirror them. Needs `AIR`. */
export const CLOUDS = /* glsl */ `
uniform sampler2D uCloudMap;
vec2 cloudPlace(vec3 onSphere) {
  vec3 d = normalize(onSphere);
  d = uTurn[0] * d.x + uTurn[1] * d.y + uTurn[2] * d.z;
  return vec2((atan(d.z, d.x) + uShadeLeft.z) / (2.0 * PI) + 0.5, asin(clamp(d.y, -1.0, 1.0)) / PI + 0.5);
}

/**
 * A place that goes along with the clouds, seen from the center of the planet. All that is too small for
 * the map of the weather is asked for here, so it moves by the same wind and stands when the clock does.
 */
vec3 adrift(vec3 p) {
  p = uTurn[0] * p.x + uTurn[1] * p.y + uTurn[2] * p.z;
  float s = sin(uShadeLeft.z);
  float c = cos(uShadeLeft.z);
  return vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
}

/** Width of a texel of that map, in meters. */
float cloudTexel() { return 2.0 * PI * uRadius / float(textureSize(uCloudMap, 0).x); }
/**
 * What the map says about the weather. It holds two moments, and the picture goes from one to the other.
 * Means of two that have little to do with each other crowd in the middle, so they are spread evenly
 * again, or all clouds of a planet would thin out halfway. Matches \`meltedRank\`.
 */
vec2 cloudRead(vec2 uv, float level) {
  vec4 both = textureLod(uCloudMap, uv, level);
  float eighths = floor(0.5 * uShadeLeft.w);
  float share = uShadeLeft.w - 2.0 * eighths;
  vec2 mean = mix(both.rg, both.ba, share);
  mean.y = ${2 * DEEP_REACH}.0 * (mean.y - 0.5);
  if (eighths <= 0.0) return mean;
  float less = min(share, 1.0 - share);
  float more = 1.0 - less;
  float rank = mean.x < less ? mean.x * mean.x / (2.0 * less * more)
    : mean.x > more ? 1.0 - (1.0 - mean.x) * (1.0 - mean.x) / (2.0 * less * more)
    : (mean.x - 0.5 * less) / more;
  return mix(mean, vec2(rank, mean.y / length(vec2(less, more))), 0.125 * eighths);
}
/**
 * The same with the band of rain that sweeps over the town. It lifts the weather above the border of the
 * clouds, and slowly along its sides, so heaps that were nearly clouds join it first and its border frays.
 */
vec2 withBand(vec2 weather, vec3 up) {
  if (uShower.z <= 0.0) return weather;
  vec2 low = lowOf(up);
  float near = showerNear(low);
  if (near <= 0.0) return weather;
  vec2 over = armOver(low);
  float part = over.x + 0.5 * (weather.x - 0.5);
  float fills = near * smoothstep(-0.38, 0.08, part) * (1.0 - smoothstep(0.92, 1.38, part));
  // Behind it, air sinks, and the deck of a storm tears.
  float torn = near * uThrough.w * smoothstep(${TEAR.from.toFixed(2)}, ${TEAR.open.toFixed(2)}, part) * (1.0 - smoothstep(${TEAR.closing.toFixed(2)}, ${TEAR.shut.toFixed(2)}, over.y));
  weather.x = mix(weather.x, (1.0 - uCloud.x) * (${float(TORN.share)} + ${float(TORN.left)} * (weather.x - 0.5)), torn);
  return vec2(mix(weather.x, 1.0 - (1.0 - weather.x) * 0.45 * min(uCloud.x, 0.6), fills), weather.y + 0.5 * fills);
}
/** The same for a place in the picture, where only what is larger than so many meters counts. */
float cloudSmooth(vec2 uv, float meters) {
  return cloudRead(uv, log2(max(meters / cloudTexel(), 1.0))).x;
}
/** The same, and beside it how much deeper than usual the clouds are there, as a normal value. */
vec2 cloudWeather(vec3 onSphere, float meters) {
  vec3 up = normalize(onSphere);
  return withBand(cloudRead(cloudPlace(up), log2(max(meters / cloudTexel(), 1.0))), up);
}

/**
 * How far a place on a deck rises above the clouds around it, about -0.4 to 0.4. What is smaller than
 * \`grain\` is left out.
 */
float cloudRelief(vec3 onSphere, float grain) {
  vec2 uv = cloudPlace(onSphere);
  float here = cloudSmooth(uv, grain);
  return (here - cloudSmooth(uv, max(grain, 2100.0))) + 0.7 * (here - cloudSmooth(uv, 8500.0));
}

/** From this level on, the noise is flat. Every channel has a mean of one half. */
const float NOISE_FLAT = 5.0;
/**
 * For an eye above the clouds, which sees every wave of the noise, only its long waves bend the
 * pattern of the clouds. Short ones would fold it over itself, and thin clouds would look like marbled paper.
 */
const float SMOOTH_BEND = 3.5;
const float VEIL_BEND = 2.0; // the same for the sheet of ice crystals, near the ground
/** Noise at a level of detail. Where nothing is left of the pattern, nothing is read. */
vec4 noiseLevel(vec3 at, float level) {
  return level >= NOISE_FLAT ? vec4(0.5) : textureLod(uNoise, at, max(level, 0.0));
}

/** Share of light that a cloud lets through: \`lightThrough\` of \`physics.ts\`, for a sky without haze. */
float cloudThrough(float depth, float sine) {
  float s = clamp(sine, 0.02, 1.0);
  float d = 0.15 * depth;
  return (2.0 / 3.0 + s + (2.0 / 3.0 - s) * exp(-min(d / s, 60.0))) / (4.0 / 3.0 + d);
}
/**
 * Between so many meters from sample to sample, the finest curls of a border end. Then their size.
 * Rays that look down ask for the width of a pixel and see them. From the ground, samples lie farther
 * apart than this, so nobody there does.
 */
const vec3 CURLS = vec3(60.0, 140.0, 0.2);
vec2 cloudBorder(vec3 onSphere, float grain, float weather);
/**
 * How far inside of a small cloud of a fair day the place lies that \`cloudBorder\` was last asked for: about
 * 0 at its rim and 0.2 in its middle, and 1 where there are no such clouds. Their border stops to grow at
 * 0.09 on this scale, too early to tell the middle from the rim.
 */
float fairHeap = 1.0;

/**
 * Where clouds end to the side over a point on the ground, seen from the planet's center: 0 at the
 * border, 1 where the cover is whole. It goes on below 0 and above 1, so a line between two samples
 * crosses the border where the cloud does. The second number says how high clouds tower there, from
 * 0 to 1. \`grain\` is the distance between samples in meters: what is smaller is left out.
 */
vec2 cloudBorder(vec3 onSphere, float grain) {
  if (uCloud.x <= 0.0) return vec2(-1.0, 0.0);
  return cloudBorder(onSphere, grain, cloudWeather(onSphere, grain).x);
}
/** The same for someone who has already asked the map. */
vec2 cloudBorder(vec3 onSphere, float grain, float weather) {
  float n = weather;
  float edge = 1.0 - uCloud.x;
  // The map ends at about a hundred meters. Whoever looks down from near enough sees borders curl in
  // one smaller step.
  vec3 q = normalize(onSphere) * uRadius;
  float free = smoothstep(900.0, 5200.0, length(q + uCenter));
  float fine = log2(max(grain, 1.0));
  float fair = -1.0;
  fairHeap = 1.0;
  if (uFair.x * uFair.y > 0.0 && free < 1.0) {
    // Small clouds of a fair day drift through the gaps, and their shade wanders over the land.
    vec3 along = adrift(q);
    float puffs = noiseLevel(along / 3100.0, fine - 5.6).r * 0.65 + noiseLevel(along / 1150.0, fine - 4.2).g * 0.35;
    float inside = puffs - 0.63 + 0.15 * uFair.x;
    fair = min(inside / 0.13, 0.72) - free * 2.0 - (1.0 - uFair.y);
    // Where the weather has a cloud of its own, that one counts.
    fairHeap = max(inside, 0.5 * (n - edge + 0.06)) + 0.4 * free;
  }
  float curls = 1.0 - smoothstep(CURLS.x, CURLS.y, grain);
  if (curls > 0.0) {
    float curl = (noiseLevel(adrift(q) / 1500.0, fine - 4.5).a - 0.5) * CURLS.z;
    n += curls * curl * (1.0 - 0.8 * smoothstep(edge + 0.1, edge + 0.45, n));
  }
  // The map is spread evenly between 0 and 1, so the cover matches the parameter.
  // Thin veils surround thick cores.
  float border = max((n - edge + 0.06) / 0.46, fair);
  // The thickest clouds close the last gaps. Left open, they would end like torn paper.
  float closed = smoothstep(0.98, 0.998, uCloud.x);
  border = mix(border, 1.0, closed);
  // A closed deck covers everything, so only its hills and valleys tell where the weather is.
  float over = smoothstep(0.4, 0.8, uCloud.x);
  float top = mix(0.3 + 0.7 * smoothstep(0.0, 1.0, border), 0.22 + 0.78 * smoothstep(edge * 0.8, 1.0, n), over);
  return vec2(border, mix(top, 0.8 + 0.2 * top, closed));
}

/** Cloud cover over a point on the ground and how high the clouds tower there, both from 0 to 1. */
vec2 cloudField(vec3 onSphere, float grain) {
  vec2 field = cloudBorder(onSphere, grain);
  return vec2(smoothstep(0.0, 1.0, field.x), field.y);
}
vec2 cloudField(vec3 onSphere) { return cloudField(onSphere, 0.0); }

/**
 * Optical depth, straight up, of the sheet of ice crystals high above all other clouds. \`level\` is
 * that of the noise in its sheets.
 */
float veilAt(vec3 onSphere, float level) {
  if (uVeil.x <= 0.0) return 0.0;
  vec3 d = normalize(onSphere);
  vec2 uv = cloudPlace(d);
  // It belongs to the same weather, though the wind up there has carried it on.
  float weather = cloudSmooth(vec2(uv.x + 0.035, uv.y + 0.02), 1050.0);
  float ahead = cloudSmooth(vec2(uv.x + 0.06, uv.y - 0.03), 2100.0);
  d = uTurn[0] * d.x + uTurn[1] * d.y + uTurn[2] * d.z;
  vec3 q = d * uRadius + vec3(ahead, weather * 0.35, -ahead) * 6000.0;
  vec4 wide = textureLod(uNoise, q / vec3(31000.0, 15000.0, 31000.0), level);
  float sheets = wide.r;
  // Falling crystals draw out into fibers. They are short and bend a little, for long straight ones
  // would all run to one point in the sky, like a picture of something fast.
  q += (wide.gba - 0.5) * 5000.0;
  float fibers = textureLod(uNoise, q / vec3(11000.0, 4600.0, 11000.0), 0.6).g * 0.6
    + textureLod(uNoise, q / vec3(4300.0, 2100.0, 4300.0), 0.6).r * 0.4;
  float there = smoothstep(1.02 - uVeil.x, 1.5 - uVeil.x, weather * 0.5 + sheets * 0.55);
  return there * (0.35 + 0.95 * fibers) * 0.55;
}
float veilAt(vec3 onSphere) { return veilAt(onSphere, mix(VEIL_BEND, SMOOTH_BEND, uFar)); }
`;

/** The lay of the land around the settlement, for things that have to follow it. */
export const LAY = /* glsl */ `
#define LAID
uniform highp sampler2D uLay; // height of the ground; for coastAt: height above the sea, when waves arrive, how much of them
uniform float uLayHalf; // half the width that it covers, or 0
float layAt(vec2 at, float otherwise) {
  if (uLayHalf <= 0.0 || max(abs(at.x), abs(at.y)) >= uLayHalf) return otherwise;
  return texture(uLay, at / uLayHalf * 0.5 + 0.5).r;
}
`;

/**
 * How clouds shade the ground, in one small map of the whole planet that `cloud-shade.ts` draws. The
 * town is in its middle, where it is finest. It keeps areas on the way out, and the far side of the
 * planet is its rim.
 */
export const SHADE_MAP = /* glsl */ `
const float SHADE_CENTER = 0.2; // the smaller, the more of the map belongs to the land around the town
/** Where the map holds a direction from the planet's center. */
vec2 onShade(vec3 way) {
  float flat_ = length(way.xz);
  float a = way.y > -0.9 ? flat_ / sqrt(2.0 * (1.0 + way.y)) : sqrt(0.5 - 0.5 * way.y);
  return 0.5 + 0.5 * way.xz / max(flat_, 1e-6) * a * (1.0 + SHADE_CENTER) / (a + SHADE_CENTER);
}
/** The direction that a place on the map stands for. */
vec3 fromShade(vec2 uv) {
  vec2 to = uv * 2.0 - 1.0;
  float s = min(length(to), 1.0);
  float a = SHADE_CENTER * s / (1.0 + SHADE_CENTER - s);
  return vec3(to / max(length(to), 1e-6) * 2.0 * a * sqrt(max(1.0 - a * a, 0.0)), 1.0 - 2.0 * a * a).xzy;
}
`;

/** Light on its way to a place, before anything there turns it back. Needs `AIR`. */
export const WEATHER = /* glsl */ `
${SHADE_MAP}
${FRONT_SHADE}
uniform sampler2D uCloudShade; // cover of the clouds, the same times their height, and the veil far above them
/**
 * Light that arrives at a place, before anything there turns it back. It changes over hundreds of
 * meters, so whatever has small triangles can work it out at their corners.
 */
struct Weather {
  vec3 direct; // share of the star's light that air and clouds let through
  vec3 sky; // light of the sky by day on level ground, per unit of starlight
  float overcast;
};
const int SHADE_TAPS = 16;
/**
 * What the clouds around a place let through on average, as somebody sees it for whom a day passes
 * within seconds: light of the star, cover times height, and light below the veil. It does not know
 * where the star is, so nothing in it can race over the ground.
 */
vec3 meanShade(vec3 out_, float reach, float depth) {
  vec3 up = normalize(out_);
  vec3 east = normalize(cross(up, vec3(0.0, 0.0, 1.0)));
  vec3 south = cross(east, up);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < SHADE_TAPS; i++) {
    // Evenly spread over a disk.
    float far = sqrt((float(i) + 0.5) / float(SHADE_TAPS)) * reach;
    float turn = float(i) * 2.39996;
    vec3 at = normalize(out_ + (east * cos(turn) + south * sin(turn)) * far);
    vec3 field = textureLod(uCloudShade, onShade(at), 0.0).xyz;
    sum += vec3(exp(-field.x * depth * 0.55 * uShadeLeft.x), field.y, exp(-field.z * 0.8));
  }
  return sum / float(SHADE_TAPS);
}
Weather shutBy(Weather weather, float shut, vec3 through, vec3 p) {
  // The star is hidden before the sky closes, so its shade does not wait for that and has no edge.
  float hides = starShut(p);
  return Weather(weather.direct * (1.0 - hides) * pastFront(p), mix(weather.sky, through, shut), mix(weather.overcast, 1.0, shut));
}
/** \`sine\` is that of the star above the horizon there. */
Weather weatherAt(vec3 p, float sine) {
  vec3 out_ = p - uCenter;
  float height = length(out_) - uRadius;
  Weather weather = Weather(starlightAt(height, sine), skyAt(height, sine), 0.0);
  float shut = closedOver(p);
  // Below the cloud of a shower there is one light only. See \`lightOnGround\` in \`stage.ts\`.
  vec3 through = shut > 0.0 ? (starlightAt(uCloud.w, sine) * max(sine, 0.0) + skyAt(uCloud.w, sine)) * throughAt(showerPart(p)) : vec3(0.0);
  if (uCloud.x <= 0.0) return shutBy(weather, shut, through, p);
  float thin = 0.0;
  // Clouds that have sunk toward the land leave its highest places free. Those rise out of them
  // bit by bit, or a line would run around every summit.
  float below = clamp(1.0 + (uCloud.z - height) / max(uThin.z * (uCloud.w - uCloud.z), 0.01), 0.0, 1.0);
  if (below > 0.0) {
    // Where the star's ray crosses the cloud layer decides whether this spot lies in shade.
    float climb = max(0.5 * (uCloud.z + uCloud.w) - height, 0.0) / max(sine, 0.12);
    // Beneath the edge of a storm a low star comes in from far away. The air asks there as well, see
    // \`openFor\`. Were the ground to ask nearer, it would burn below a sky that is still dark.
    float comes = uShower.z * (1.0 - uFar);
    if (comes > 0.0) {
      float along = dot(out_, uStarDirection);
      float shell = uRadius + 0.5 * (uCloud.z + uCloud.w);
      climb = mix(climb, sqrt(max(along * along + shell * shell - dot(out_, out_), 0.0)) - along, comes);
    }
    vec2 field = textureLod(uCloudShade, onShade(normalize(out_ + uStarDirection * climb)), 0.0).xy;
    float depth = uCloud.y * (uCloud.w - uCloud.z);
    float open = exp(-field.x * depth * 0.55 * uShadeLeft.x);
    if (uFar > 0.0) {
      // From orbit, clouds show how deep they are. The map holds a smoothstep of their border, and
      // read backward it gives the place within the cloud. See \`cloudBorder\`. Near its border a
      // cloud is low as well, and the same number says how much of the layer it fills.
      float border = 0.5 - sin(asin(clamp(1.0 - 2.0 * field.x, -1.0, 1.0)) / 3.0);
      float place = clamp((border * 0.46 - 0.06) / uCloud.x, 0.0, 1.0);
      // The same as in \`marchCloud\`, with \`cloudScale\` for lumps of the usual size. In a sky with hardly a cloud, all of them are only veils.
      float inside = clamp(2.38 * border - 0.32, 0.0, 1.0);
      float deep = cloudDepth(min(mix(place, inside, TATTERED), 0.8 * inside));
      open = mix(open, exp(-BEAM * deep * field.x / max(sine, 0.12) * uShadeLeft.x), uFar);
    }
    float veiled = 1.0;
    if (uVeil.x > 0.0) {
      float rise = (uVeil.y - height) / max(sine, 0.12);
      veiled = exp(-textureLod(uCloudShade, onShade(normalize(out_ + uStarDirection * rise)), 0.0).z * 0.8);
    }
    if (uShadeLeft.y > 0.0) {
      vec3 mean = meanShade(out_, 3.0 * uCloud.w, depth);
      open = mix(open, mean.x, uShadeLeft.y);
      field.y = mix(field.y, mean.y, uShadeLeft.y);
      if (uVeil.x > 0.0) veiled = mix(veiled, mean.z, uShadeLeft.y);
    }
    // Where clouds have opened, the sky above the ground is the same everywhere, or it would leave the
    // stains that their shade has left behind. This is its mean: the map is spread evenly, and a cloud
    // begins 0.17 inside of its share.
    field.y = mix(0.9 * max(uCloud.x - 0.17, 0.0), field.y, uShadeLeft.x);
    weather.direct *= mix(1.0, open * veiled, below);
    weather.overcast = below * uCloud.x * (1.0 - exp(-depth * 0.35));
    thin = 1.0 - field.y;
  }
  // Clouds trade direct light for a soft gray light from everywhere.
  vec3 above = starlightAt(uCloud.w, sine) * max(sine, 0.0) + weather.sky;
  // The cloud of a storm is many times as deep as any other, and its gaps are few.
  float stormy = mix(uShower.w, 1.0, uFar);
  weather.sky = mix(weather.sky, above * 0.45 * (0.5 + 1.15 * thin) * stormy * vec3(uFair.zw, 1.0), weather.overcast);
  return shutBy(weather, shut, through, p);
}

/** Share of the sky that a surface faces. */
float domeOver(vec3 n, vec3 up, float sine, float overcast) {
  // A deck glows most where the star stands behind it, which gives things a bright side.
  float toward = max(0.5 + 0.5 * dot(n, normalize(up * 0.55 + uStarDirection)), 0.0);
  return mix(0.5 + 0.5 * dot(n, up), 1.25 * toward * toward, 0.75 * overcast * smoothstep(-0.05, 0.1, sine));
}

/**
 * How much of the clear sky's light a surface gets, 1 on level ground. By day the sky toward a low star
 * is many times brighter than behind it, and the numbers for it are integrals of the sky that is drawn.
 * See \`sideTable\` in \`air.ts\`. Between the four faces that it knows, this agrees with the
 * integral to about a tenth.
 */
float skyOver(vec3 n, vec3 up, float sine, float overcast) {
  float rise = dot(n, up);
  float ahead = (dot(n, uStarDirection) - rise * sine) / sqrt(max(1.0 - sine * sine, 1e-3));
  float beside = uSkyFaces.z;
  float even = 0.5 * (uSkyFaces.x + uSkyFaces.y) - beside;
  float clear = beside + rise * (0.5 + (0.5 - beside) * rise) + ahead * (0.5 * (uSkyFaces.x - uSkyFaces.y) * (1.0 + rise) + even * ahead);
  return mix(max(clear, 0.0), domeOver(n, up, sine, 1.0), overcast);
}

${NIGHT}
`;

/** How the light that went astray in the air differs between the side of a low star and the other. */
export const SKY_SIDE = /* glsl */ `
uniform vec4 uSkySide; // color toward a low star, and how much brighter that side is
vec3 skySide(float cosine) {
  return pow(uSkySide.rgb, vec3(cosine)) * (1.0 + uSkySide.a * cosine);
}
`;

/** Everything that lights a surface: star, sky, night, and the colony itself. See `night-light.ts`. */
export const LIGHT = /* glsl */ `
${WEATHER}
${STAR_SHADOW}
uniform vec4 uShadowTexel; // size of one shadow texel in meters, per map
/** The same as a share of a map. Four of them share the picture. */
float shadowStep() { return 2.0 / float(textureSize(uShadow, 0).x); }
uniform sampler2D uPools;
uniform vec4 uPoolArea; // center x, center z, half width, and how far the light of lamps comes from a side, see lampSide
uniform vec3 uWindowLight; // light that a lit window gives off
uniform vec4 uLampPosition; // xyz, strength
uniform mat4 uLampMatrix;
uniform mat4 uLampBackMatrix; // the same lamp, looking into its room
uniform highp sampler2DShadow uLampShadow; // both, side by side: out of the window, and back
${LAY}
uniform vec2 uDecks; // height of the decks of a town at sea and how it falls with the square of the way, or far below every ground
/** Height above the ground near the settlement, or above the decks. Nothing lies below a deck in the clouds. */
float aboveGround(vec3 p) {
  return uLayHalf > 0.0 ? max(p.y - max(layAt(p.xz, p.y), uDecks.x - uDecks.y * dot(p.xz, p.xz)), 0.0) : p.y < -30.0 ? 60.0 : max(p.y, 0.0);
}

/** Across the triangle that is drawn, where a program knows it. No map holds the bumps of its skin. */
vec3 facet = vec3(0.0);
/**
 * Set for what people built. The mesh that throws its shadow is coarser than the one that is seen, and
 * may lie almost a texel outside of it. The ground is closer to what throws its shadow, except in tracks.
 */
bool isThing = false;
/**
 * The mean of nine taps in a square, one texel apart. The card mixes four texels in each tap, so
 * four taps between the right ones give the same sum of the sixteen texels as nine would. Each asks at
 * the depth that the surface's own plane has there, by its slope in the map. So the surface can lie
 * close to what shades it, and short shadows begin at the wall. Grooves of a wall are finer than texels,
 * so the plane of one side of a groove says nothing about the next texel. There, no tap asks deeper than
 * at the surface itself, or the wall would shade itself in specks.
 */
float tapPlane(int map, vec3 at, float texel, vec2 slope) {
  vec2 on = at.xy / texel - 0.5;
  vec2 f = fract(on);
  vec2 low = 2.0 - f;
  vec2 high = 1.0 + f;
  // Along each axis, four texels count 1 - f, 1, 1, and f.
  vec2 a = (floor(on) - 0.5 + 1.0 / low) * texel;
  vec2 b = (floor(on) + 1.5 + f / high) * texel;
  vec2 da = (a - at.xy) * slope;
  vec2 db = (b - at.xy) * slope;
  vec4 depth = vec4(da.x + da.y, db.x + da.y, da.x + db.y, db.x + db.y);
  depth = at.z + (isThing ? min(depth, 0.0) : depth);
  return (low.y * (low.x * starTap(map, a, depth.x) + high.x * starTap(map, vec2(b.x, a.y), depth.y))
    + high.y * (low.x * starTap(map, vec2(a.x, b.y), depth.z) + high.x * starTap(map, b, depth.w))) / 9.0;
}
/** How the depth of a plane with this normal changes across a map, per share of its width and height. */
vec2 slopeIn(mat4 m, vec3 n) {
  vec3 x = vec3(m[0].x, m[1].x, m[2].x);
  vec3 y = vec3(m[0].y, m[1].y, m[2].y);
  vec3 z = vec3(m[0].z, m[1].z, m[2].z);
  float down = min(dot(n, z), -0.2 * length(z));
  return -vec2(dot(n, x) / dot(x, x), dot(n, y) / dot(y, y)) * dot(z, z) / down;
}

/**
 * The same over a wider area and at one depth, for the map that the eye comes closest to. Most places
 * lie wholly in the light or wholly in a shadow. Nine taps find that out, because each of them mixes
 * four texels and no gap is left between them. Only at an edge the other sixteen follow.
 */
float tapWide(int map, vec3 at, float texel) {
  float sum = 0.0;
  for (int y = -2; y <= 2; y += 2)
    for (int x = -2; x <= 2; x += 2) sum += starTap(map, at.xy + vec2(x, y) * texel * 1.15, at.z);
  if (sum <= 0.0) return 0.0;
  if (sum >= 8.999) return 1.0;
  for (int y = -2; y <= 2; y++)
    for (int x = -2; x <= 2; x++)
      if (((x | y) & 1) != 0) sum += starTap(map, at.xy + vec2(x, y) * texel * 1.15, at.z);
  return sum / 25.0;
}

/** Whether the lamp reaches a place that it sees at \`at\`. Side 0 looks out, and side 1 back. */
float lampTap(float side, vec2 at, float depth) {
  return texture(uLampShadow, vec3((clamp(at.x, 0.001, 0.999) + side) * 0.5, at.y, depth));
}

/** Share of the star's light that far hills leave, where no map of shadows reaches. The ground knows it. */
float farLit = 1.0;

/** From a place in a crater up to where the ground was before. The widest map knows no craters. */
vec3 filled = vec3(0.0);

/**
 * What faces the star no more than this gets none of its light, and its shadow is not looked up,
 * which is costly. The ground needs the light also from behind, for snow and wet soil.
 */
float starFrom = -1.0;

/**
 * Share of a sharp light that reaches a point from the direction that the maps look from. They lie on
 * a fixed grid of texels, so no shadow crawls as the eye moves.
 */
float mapShadow(vec3 p, vec3 n, vec3 from) {
  float lit = 0.0;
  float open = 1.0;
  float facing = clamp(dot(n, from), 0.0, 1.0);
  float slant = sqrt(1.0 - facing * facing);
  vec3 plane = dot(facet, facet) > 0.0 ? normalize(facet) : n;
  if (dot(plane, n) < 0.0) plane = -plane;
  // From close up, a texel of the finest map is wider than a pixel. Where the map has grown with the
  // picture, it is not. In between, one filter goes over into the other, so that no edge jumps.
  float close = 1.0 - smoothstep(31.0, 60.0, uShadowTexel[0] / shadowStep());
  for (int i = 0; i < 4; i++) {
    float size = uShadowTexel[i];
    float wide = i == 0 ? close : 0.0;
    vec3 base = i == 3 ? p + filled : p;
    // Lifted so far that no tap of the filter can reach the surface's own depth.
    vec3 at = (uShadowMatrix[i] * vec4(base + n * size * (isThing ? 1.4 + 1.2 * slant : 1.0 + 0.8 * slant), 1.0)).xyz;
    vec2 border = abs(at.xy - 0.5) * 2.0;
    float inside = 1.0 - smoothstep(0.82, 0.97, max(border.x, border.y));
    if (inside <= 0.0 || at.z <= 0.0 || at.z >= 1.0) continue;
    float got = 0.0;
    // The filter is far wider than the soft edge that a star gives, so most of that is taken back.
    if (wide < 1.0) got = smoothstep(0.2, 0.8, tapPlane(i, at, shadowStep(), slopeIn(uShadowMatrix[i], plane)));
    if (wide > 0.0) {
      vec3 far = (uShadowMatrix[i] * vec4(base + n * size * (0.6 + 3.1 * slant), 1.0)).xyz;
      got = mix(got, tapWide(i, far, shadowStep()), wide);
    }
    lit += got * inside * open;
    open *= 1.0 - inside;
    if (open < 0.01) break;
  }
  // Beyond all maps, only the ground itself knows what stands in the way.
  return lit + open * farLit;
}

/** Share of direct starlight at a point. Deep in the night the maps serve another lamp. */
float starShadow(vec3 p, vec3 n) {
  if (uNightBeam.w > 0.0) return 1.0;
  return uShadowOn < 0.5 ? farLit : mapShadow(p, n, uStarDirection);
}
${NIGHT_SHADOW}

/** Share of the target room's lamp that reaches a place inside the room. */
float lampInside(vec3 p, vec3 n) {
  vec3 away = uLampPosition.xyz - p;
  vec3 at = p + n * 0.045;
  vec4 ahead = uLampMatrix * vec4(at, 1.0);
  vec4 behind = uLampBackMatrix * vec4(at, 1.0);
  bool front = ahead.w > behind.w;
  vec4 on = front ? ahead : behind;
  if (on.w <= 0.0) return 1.0;
  vec3 q = on.xyz / on.w;
  if (min(q.x, q.y) < 0.0 || max(q.x, q.y) > 1.0) return 1.0;
  float spread = 0.0022 + 0.0022 * length(away);
  float sum = 0.0;
  for (int y = -2; y <= 2; y++)
    for (int x = -2; x <= 2; x++) {
      vec2 tapAt = q.xy + mat2(1.0, 0.2, -0.2, 1.0) * vec2(x, y) * spread;
      sum += lampTap(front ? 0.0 : 1.0, tapAt, q.z - 0.003);
    }
  return sum / 25.0;
}

/** The room is held back so that nobody has to squint at it. The light that it throws out is not. */
const float LAMP_ON_GROUND = 1.5;
/** Light of the target room's lamp that falls out through its window. */
float lampReach(vec3 p, vec3 n) {
  if (uLampPosition.w <= 0.0) return 0.0;
  vec3 away = uLampPosition.xyz - p;
  float d2 = dot(away, away);
  if (d2 > 3600.0 || dot(n, away) <= 0.0) return 0.0;
  vec4 at = uLampMatrix * vec4(p + n * 0.02, 1.0);
  if (at.w <= 0.0) return 0.0;
  vec3 q = at.xyz / at.w;
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return 0.0;
  // The lamp has a size, so shadows soften with distance.
  float spread = 0.0011 + 0.0006 * sqrt(d2) * 0.5;
  float sum = 0.0;
  for (int y = -2; y <= 2; y++)
    for (int x = -2; x <= 2; x++)
      // Turned by a fifth, so that no two taps meet a straight edge at once and leave stripes.
      sum += lampTap(0.0, q.xy + mat2(1.0, 0.2, -0.2, 1.0) * vec2(x, y) * spread, q.z);
  float facing = dot(n, away) / sqrt(d2);
  float fade = 1.0 - smoothstep(900.0, 3600.0, d2);
  return sum / 25.0 * facing * fade / (d2 + 1.0);
}

struct Light {
  vec3 star; // or, deep in the night, light of what throws its shadows
  vec3 beam; // the same before it meets the surface at an angle, or 0 for less than starFrom
  vec3 sky; // with the light of the night
  vec3 night; // the part of it that comes from the night
  vec3 colony;
  vec3 level; // light of the night's lamp on level ground, or 0 while the star counts
  float pale; // share of their color that things lose in the light of the first two
};

/** Light that a dull surface sends to the eye. Eyes see little color at night, and mostly blue. */
vec3 reflected(vec3 color, Light light) {
  float gray = dot(color, vec3(0.25, 0.5, 0.25));
  return (mix(color, vec3(gray), light.pale) * light.star + color * (max(light.sky - light.night, 0.0) + light.colony)
    + mix(color, vec3(gray), NIGHT_PALE) * light.night) / PI;
}

${BY_NIGHT}
/**
 * How much more a slope gets of a pool of light than level ground, because the light comes from its lamp. The
 * picture of the pools only says how much light arrives, but it grows toward the lamp, and the farther away
 * that is, the slower. So its slope tells the way to the lamp, and how low above the ground it stands. Where
 * two lamps reach a place alike, neither side wins.
 */
float lampSide(vec2 at, float pool, vec3 n, float upward) {
  const float STRIDE = 0.9;
  vec2 o = vec2(STRIDE / (2.0 * uPoolArea.z), 0.0);
  vec2 uv = at * 0.5 + 0.5;
  const vec3 GRAY = vec3(0.3, 0.55, 0.15);
  vec2 more = vec2(
    dot(textureLod(uPools, uv + o.xy, 0.0).rgb - textureLod(uPools, uv - o.xy, 0.0).rgb, GRAY),
    dot(textureLod(uPools, uv + o.yx, 0.0).rgb - textureLod(uPools, uv - o.yx, 0.0).rgb, GRAY)
  ) / (2.0 * STRIDE * max(pool, 1e-7));
  float steep = length(more);
  // With a lamp at a usual height, light grows by 3 d / (d * d + h * h) per meter at the distance d. Where it
  // grows slower than it ever could that way, the lamp is far, or else right above, which is where it is bright.
  const float LAMP_HIGH = 2.2;
  float reach = 1.5 / max(steep, 1e-4);
  float far = reach + sqrt(max(reach * reach - LAMP_HIGH * LAMP_HIGH, 0.0));
  float high = max(mix(LAMP_HIGH / sqrt(far * far + LAMP_HIGH * LAMP_HIGH), 0.95, smoothstep(0.08, 0.5, pool)), 0.2);
  // Right below a window its light still grows away from the wall, and steeper than any lamp could do it.
  float sure = smoothstep(0.008, 0.03, steep) * (1.0 - smoothstep(0.65, 1.0, steep));
  vec3 to = vec3(more / max(steep, 1e-6) * sqrt(1.0 - high * high), high).xzy;
  // Level ground keeps its light. A ball of light and lit walls around it still reach into what turns away.
  float gets = 0.16 + 0.84 * max(dot(n, to), 0.0) / high;
  return mix(1.0, min(gets, mix(1.7, 3.5, max(upward, 0.0))), sure);
}
/**
 * How much farther a lamp is seen to carry than the picture of the pools has it. An eye sees light by powers,
 * and a screen does not. An eye for the night also lets a lamp dazzle. So all of its light is more, and far
 * out the last of it still touches ridges.
 */
float lampCarries(float pool) { return 2.4 * clamp(pow(0.06 / max(pool, 1e-6), 0.45), 1.0, 9.0); }
/** Light from the windows and lamps of the colony. */
vec3 colonyAt(vec3 p, vec3 n, float upward) {
  vec3 light = vec3(0.0);
  vec2 at = (p.xz - uPoolArea.xy) / uPoolArea.z;
  if (max(abs(at.x), abs(at.y)) < 1.0 && uPoolArea.z > 0.0) {
    vec4 pool = texture(uPools, at * 0.5 + 0.5);
    float low = exp(-aboveGround(p) * 0.45);
    light = uWindowLight * pool.rgb * low * max(0.45 + 0.55 * upward, 0.0);
    if (uPoolArea.w > 0.0 && pool.g > 1e-6) light *= uPoolArea.w * lampCarries(dot(pool.rgb, vec3(0.3, 0.55, 0.15))) + 1.0 - uPoolArea.w;
    if (uPoolArea.w > 0.0 && pool.g > 1e-6) light *= mix(1.0, lampSide(at, dot(pool.rgb, vec3(0.3, 0.55, 0.15)), n, upward), uPoolArea.w);
  }
  return light + uWindowLight * (LAMP_ON_GROUND * (1.0 + 1.2 * uPoolArea.w) * lampReach(p, n) * uLampPosition.w);
}

/** What a surface gets of the light that arrives. \`open\` is how much of the sky the point sees. */
Light lightIn(Weather weather, vec3 p, vec3 n, float open, vec3 ground) {
  vec3 up = normalize(p - uCenter);
  float sine = dot(up, uStarDirection);
  Light light;
  light.level = vec3(0.0);
  light.pale = 0.0;
  findKey(p);
  if (key.night <= 0.0) {
    float facing = max(dot(n, uStarDirection), 0.0);
    float shade = facing > starFrom ? starShadow(p, facing > 0.0 ? n : up) : 0.0;
    // What stands before the star also hides the glow around it. So a shadow is deeper than the beam alone
    // would leave it, and a rim that faces the star is brighter.
    vec3 halo = weather.direct * uSkyHalo.rgb;
    weather.sky = max(weather.sky - halo * max(sine, 0.0), 0.0);
    light.beam = uStarLight * (weather.direct + halo) * shade;
    // Film sees less of the shade than an eye. Every surface loses that light, and those that the star
    // reaches get just as much back, so nothing in the sun is brighter than it really is.
    vec3 unseen = min(halo * uSkyHalo.a * max(sine, 0.0), weather.sky);
    weather.sky -= unseen;
    light.star = light.beam * facing
      + uStarLight * unseen * skyOver(n, up, sine, weather.overcast) * shade * min(facing / max(sine, 0.01), 1.0);
  } else byNight(light, p, n, up, open);

  vec3 last = duskOver(n, up, 1.0 - weather.overcast);
  vec3 sky = weather.sky * last;
  float upward = dot(n, up);
  float dome = domeOver(n, up, sine, weather.overcast);
  // Under a low star, whatever looks away from it looks down on its own long shadow.
  float behind = smoothstep(0.35, 0.1, sine) * smoothstep(0.1, -0.5, dot(n, uStarDirection) - upward * sine);
  vec3 bounce = (weather.direct * (1.0 + uSkyHalo.rgb * (1.0 + uSkyHalo.a)) * max(sine, 0.0) * (1.0 - behind) + sky) * ground * (0.5 - 0.5 * upward);
  // The night sky is brightest low above the horizon, and a hole loses that part first.
  light.night = nightOver(n, up, dome) * evenShare() * last * open * mix(open, 1.0, 0.5);
  // Snow and pale dust send some of the night back up.
  light.night += (light.level + nightSky() * PI * evenShare() * key.night) * ground * (0.4 - 0.4 * upward) * open;
  light.sky = uStarLight * (sky * skyOver(n, up, sine, weather.overcast) + bounce * 0.8) * open + light.night;
  // Slopes and walls face a low star, so they still send something. It comes from all sides.
  if (uNightFrom.x > 0.0 && uNightFrom.x < 1.0)
    light.sky += uStarLight * weather.direct * ground * (uNightFrom.x * max(sine, 0.12 * smoothstep(-0.02, 0.05, sine)) * open);
  if (uFlashLight.g > 0.0) {
    // One part comes straight from the bright place in the cloud, and the other from all of the cloud.
    vec3 way;
    vec3 flash = flashAt(p, way);
    light.sky += flash * (0.75 * max(dot(n, way), 0.0) + 0.3 * dome) * open;
  }
  light.colony = colonyAt(p, n, upward);
  return light;
}

Light lightAt(vec3 p, vec3 n, float open, vec3 ground) {
  return lightIn(weatherAt(p, dot(normalize(p - uCenter), uStarDirection)), p, n, open, ground);
}

/** Softens contact: what stands on the ground takes sky light away from it. */
float standingShade(vec3 p) {
  vec2 at = (p.xz - uPoolArea.xy) / uPoolArea.z;
  if (max(abs(at.x), abs(at.y)) >= 1.0 || uPoolArea.z <= 0.0) return 1.0;
  float shade = texture(uPools, at * 0.5 + 0.5).a;
  return 1.0 - clamp(shade, 0.0, 0.85) * exp(-aboveGround(p) * 0.5);
}
`;

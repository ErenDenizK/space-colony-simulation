/** Shared shader code: reading the air tables, and the light at any point. */

import { AIR_TABLES } from '../air.ts';

/** Size of a table, and the first row that belongs to it. */
const place = (name: keyof typeof AIR_TABLES.places): string => {
  const { width, height, row } = AIR_TABLES.places[name];
  return `vec3(${width}.0, ${height}.0, ${row}.0)`;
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

/** Uniforms and lookups for air. Matches the tables in `src/view/air.ts`. */
export const AIR = /* glsl */ `
uniform vec3 uCenter;
uniform float uRadius;
uniform float uAirTop;
uniform float uGasHeight;
uniform float uHazeHeight;
uniform vec3 uGas;
uniform vec3 uHaze;
uniform vec3 uHazeAlbedo;
uniform vec3 uHazeForward;
uniform vec3 uStarDirection;
uniform vec3 uStarLight;
uniform vec3 uNight;
uniform vec3 uNightSide; // the side of the night sky that is brighter than the rest
uniform sampler2D uAirTables; // see AIR_TABLES
uniform highp sampler3D uNoise;
uniform vec3 uDrift;
uniform vec4 uCloud; // coverage, optical depth per meter, base, top
uniform vec3 uCloudColor;
uniform float uShadeKept; // share of the shade of the clouds that reaches the ground, less than 1 where they have opened for a free eye
uniform float uShadeBlurred; // 1 while the star flies over the sky, so that nobody could follow a shadow
uniform float uCloudWorld;
uniform float uCloudTurn;
uniform vec4 uSkySide; // color toward a low star, and how much brighter that side is
uniform vec4 uDusk; // color of the band above a star that has set, and its share of the light
uniform float uFairClouds; // share of the ground near the town that small clouds shade, on a fair day
uniform vec2 uVeil; // share of the sky under high clouds of ice, and their height
uniform vec3 uTurn[3]; // the planet's own axes, so that patterns stay with the planet

const float PI = 3.14159265;

/** A direction of the picture along the planet's own axes. */
vec3 turned(vec3 q) {
  return uTurn[0] * q.x + uTurn[1] * q.y + uTurn[2] * q.z;
}
const float LOWEST_SINE = -0.5;

/** Reads one of the tables. Its texels never mix with those of its neighbors. */
vec3 airTable(vec2 uv, vec3 table) {
  uv = clamp(uv, 0.0, 1.0) * (table.xy - 1.0) + 0.5;
  return texture(uAirTables, (uv + vec2(0.0, table.z)) / vec2(${AIR_TABLES.width}.0, ${AIR_TABLES.height}.0)).rgb;
}

/** Share of starlight that reaches a height, for a star at a given sine above the horizon. */
vec3 starlightAt(float height, float sine) {
  float r = uRadius + clamp(height, 0.0, uAirTop - 1.0);
  float top = uRadius + uAirTop;
  float horizon = sqrt(top * top - uRadius * uRadius);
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

vec3 scatteredAt(float height, float sine) {
  vec2 uv = vec2((sine - LOWEST_SINE) / (1.0 - LOWEST_SINE), sqrt(clamp(height / uAirTop, 0.0, 1.0)));
  return airTable(uv, ${place('scatter')});
}

/** Light of the whole sky on level ground, per unit of starlight. */
vec3 skyAt(float height, float sine) {
  vec2 uv = vec2(
    (sine - LOWEST_SINE) / (1.0 - LOWEST_SINE),
    sqrt(clamp(height / (uAirTop * 0.6), 0.0, 1.0))
  );
  return airTable(uv, ${place('sky')});
}

float lobe(float g, float cosine) {
  return (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * cosine, 1.5));
}
/** How the light that went astray in the air differs between the side of a low star and the other. */
vec3 skySide(float cosine) {
  return pow(uSkySide.rgb, vec3(cosine)) * (1.0 + uSkySide.a * cosine);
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
  return vec2((atan(d.z, d.x) + uCloudTurn) / (2.0 * PI) + 0.5, asin(clamp(d.y, -1.0, 1.0)) / PI + 0.5);
}

/** How far a place on a deck rises above the clouds around it, about -0.4 to 0.4. */
float cloudRelief(vec3 onSphere) {
  vec2 uv = cloudPlace(onSphere);
  float here = textureLod(uCloudMap, uv, 0.0).r;
  return (here - textureLod(uCloudMap, uv, 3.0).r) + 0.7 * (here - textureLod(uCloudMap, uv, 5.0).r);
}

/** From this level on, the noise is flat. Every channel has a mean of one half. */
const float NOISE_FLAT = 5.0;
/** Noise at a level of detail. Where nothing is left of the pattern, nothing is read. */
vec4 noiseLevel(vec3 at, float level) {
  return level >= NOISE_FLAT ? vec4(0.5) : textureLod(uNoise, at, max(level, 0.0));
}

/** What the map of the weather says about a place, from 0 to 1. */
float cloudWeather(vec3 onSphere, float grain) {
  return textureLod(uCloudMap, cloudPlace(onSphere), log2(max(grain / 400.0, 1.0))).r;
}
vec2 cloudBorder(vec3 onSphere, float grain, float weather);

/**
 * Where clouds end to the side over a point on the ground, seen from the planet's center: 0 at the
 * border, 1 where the cover is whole. It goes on below 0 and above 1, so a line between two samples
 * crosses the border where the cloud does. The second number says how high clouds tower there, from
 * 0 to 1. \`grain\` is the distance between samples in meters: what is smaller is left out.
 */
vec2 cloudBorder(vec3 onSphere, float grain) {
  if (uCloud.x <= 0.0) return vec2(-1.0, 0.0);
  return cloudBorder(onSphere, grain, cloudWeather(onSphere, grain));
}
/** The same for someone who has already asked the map. */
vec2 cloudBorder(vec3 onSphere, float grain, float weather) {
  float n = weather;
  float edge = 1.0 - uCloud.x;
  // The map ends at a few hundred meters. Below that, borders curl in ever smaller steps, except
  // around the town, where the map has promised a gap.
  vec3 q = normalize(onSphere) * uRadius;
  float free = smoothstep(900.0, 5200.0, length(q + uCenter));
  float fine = log2(max(grain, 1.0));
  float fair = -1.0;
  if (uFairClouds > 0.0 && free < 1.0) {
    // Small clouds of a fair day drift through that gap, and their shade wanders over the land.
    vec3 adrift = q + uDrift * 1.3;
    float puffs = noiseLevel(adrift / 3100.0, fine - 5.6).r * 0.65 + noiseLevel(adrift / 1150.0, fine - 4.2).g * 0.35;
    fair = min((puffs - 0.63 + 0.15 * uFairClouds) / 0.13, 0.72) - free * 2.0;
  }
  if (free > 0.0) {
    vec4 swirl = noiseLevel(q / 13700.0, fine - 7.7);
    q += (swirl.rgb - 0.5) * 2600.0;
    float curl = (noiseLevel(q / 6100.0, fine - 6.6).r - 0.5) * 0.62 + (noiseLevel(q / 2170.0, fine - 5.1).r - 0.5) * 0.38;
    n += free * curl * 0.27 * (1.0 - 0.8 * smoothstep(edge + 0.1, edge + 0.45, n));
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
vec2 cloudField(vec3 onSphere) {
  vec2 field = cloudBorder(onSphere, 0.0);
  return vec2(smoothstep(0.0, 1.0, field.x), field.y);
}

/** Optical depth, straight up, of the sheet of ice crystals high above all other clouds. */
float veilAt(vec3 onSphere) {
  if (uVeil.x <= 0.0) return 0.0;
  vec3 d = normalize(onSphere);
  vec2 uv = cloudPlace(d);
  // It belongs to the same weather, though the wind up there has carried it on.
  float weather = textureLod(uCloudMap, vec2(uv.x + 0.035, uv.y + 0.02), 2.0).r;
  float ahead = textureLod(uCloudMap, vec2(uv.x + 0.06, uv.y - 0.03), 3.0).r;
  d = uTurn[0] * d.x + uTurn[1] * d.y + uTurn[2] * d.z;
  vec3 q = d * uRadius + vec3(ahead, weather * 0.35, -ahead) * 6000.0;
  vec4 wide = textureLod(uNoise, q / vec3(31000.0, 15000.0, 31000.0), 2.0);
  float sheets = wide.r;
  // Falling crystals draw out into fibers. They are short and bend a little, for long straight ones
  // would all run to one point in the sky, like a picture of something fast.
  q += (wide.gba - 0.5) * 5000.0;
  float fibers = textureLod(uNoise, q / vec3(11000.0, 4600.0, 11000.0), 0.6).g * 0.6
    + textureLod(uNoise, q / vec3(4300.0, 2100.0, 4300.0), 0.6).r * 0.4;
  float there = smoothstep(1.02 - uVeil.x, 1.5 - uVeil.x, weather * 0.5 + sheets * 0.55);
  return there * (0.35 + 0.95 * fibers) * 0.55;
}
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
uniform sampler2D uCloudShade; // cover of the clouds, the same times their height, and the veil far above them
uniform float uDustBanks; // how much of the haze is dust that wind lifts just now, from 0 to 1
uniform vec3 uLandTone; // mean color of land and sea for miles around, as the clouds see it from above
/**
 * Light that arrives at a place, before anything there turns it back. It changes over hundreds of
 * meters, so whatever has small triangles can work it out at their corners.
 */
struct Weather {
  vec3 direct; // share of the star's light that air and clouds let through
  vec3 sky; // light of the sky by day on level ground, per unit of starlight
  float overcast;
};
/**
 * How far the light is that of a high star, from 0 to 1. Only then does the map of the star's shadows
 * tell what covers a place from above, and only then is the ground the second lamp of the day.
 */
float highStar(float sine) { return smoothstep(0.52, 0.76, sine); }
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
    sum += vec3(exp(-field.x * depth * 0.55 * uShadeKept), field.y, exp(-field.z * 0.8));
  }
  return sum / float(SHADE_TAPS);
}
/** \`sine\` is that of the star above the horizon there. */
Weather weatherAt(vec3 p, float sine) {
  vec3 out_ = p - uCenter;
  float height = length(out_) - uRadius;
  Weather weather = Weather(starlightAt(height, sine), skyAt(height, sine), 0.0);
  float bright = highStar(sine);
  if (bright > 0.0 && height < uHazeHeight) {
    // Strong wind lifts dust in banks a few hundred meters wide. Where one drifts past the star, less of its
    // light comes through, and a part of what is lost arrives from the sky around the star instead.
    vec3 q = (out_ + uDrift) / vec3(620.0, 5200.0, 620.0);
    float bank = textureLod(uNoise, q, 0.0).r * 0.7 + textureLod(uNoise, q * 2.7 + 0.37, 0.0).g * 0.3;
    float more = (mix(0.2, 2.8, smoothstep(0.49, 0.65, bank)) - 1.0) * bright * (1.0 - uShadeBlurred) * uDustBanks;
    vec3 through = exp(-uHaze * uHazeHeight * more / max(sine, 0.12));
    weather.sky += 0.55 * weather.direct * sine * (1.0 - through) * uHazeAlbedo;
    weather.direct *= through;
  }
  if (uCloud.x <= 0.0) return weather;
  float thin = 0.0;
  if (height < uCloud.z) {
    // Where the star's ray crosses the cloud layer decides whether this spot lies in shade.
    float climb = (0.5 * (uCloud.z + uCloud.w) - height) / max(sine, 0.12);
    vec2 field = textureLod(uCloudShade, onShade(normalize(out_ + uStarDirection * climb)), 0.0).xy;
    float depth = uCloud.y * (uCloud.w - uCloud.z);
    // Under broken clouds and a high star, the shade of each cloud is a body of its own. A cover that
    // is nearly whole has no gaps that could be bright beside it.
    float broken = highStar(sine) * (1.0 - smoothstep(0.75, 0.97, uCloud.x));
    float tall = field.y / max(field.x, 0.05);
    float torn = field.x;
    // Farther out the map is coarser still, and a firm edge would show its texels as a saw.
    float coarse = smoothstep(700.0, 3000.0, length(p.xz));
#ifdef FINE_SHADE
    // The map is too coarse for the tufts at the edge of a cloud, which its shade shows as well.
    float near = broken * (1.0 - coarse);
    if (near > 0.0 && torn > 0.0 && torn < 1.0) {
      vec3 q = out_ + uStarDirection * climb + uDrift * 1.3;
      float tufts = textureLod(uNoise, q / 760.0, 0.0).r * 0.65 + textureLod(uNoise, q / 270.0, 0.0).g * 0.35 - 0.5;
      torn = clamp(torn + 9.0 * near * tufts * torn * (1.0 - torn), 0.0, 1.0);
    }
#endif
    float dense = mix(field.x, smoothstep(mix(0.2, 0.0, coarse), mix(0.55, 0.85, coarse), torn), broken);
    // The thin edge of a cloud turns light aside by a little only, and most of all toward the place
    // that the star has just left. So a line of stronger light runs around each shade.
    float rim = broken * smoothstep(0.0, 0.14, torn) * (1.0 - smoothstep(0.14, 0.4, torn));
    float open = exp(-dense * depth * 0.55 * uShadeKept);
    float veiled = 1.0;
    if (uVeil.x > 0.0) {
      float rise = (uVeil.y - height) / max(sine, 0.12);
      veiled = exp(-textureLod(uCloudShade, onShade(normalize(out_ + uStarDirection * rise)), 0.0).z * 0.8);
      // Crystals of ice turn half of the light aside by so little that it still comes from the star.
      veiled = mix(veiled, sqrt(veiled), broken);
    }
    if (uShadeBlurred > 0.0) {
      vec3 mean = meanShade(out_, 3.0 * uCloud.w, depth);
      open = mix(open, mean.x, uShadeBlurred);
      field.y = mix(field.y, mean.y, uShadeBlurred);
      if (uVeil.x > 0.0) veiled = mix(veiled, mean.z, uShadeBlurred);
    }
    weather.direct *= open * veiled * (1.0 + 0.3 * rim);
    weather.overcast = uCloud.x * (1.0 - exp(-depth * 0.35));
    thin = 1.0 - field.y;
    if (broken > 0.0) {
      vec3 day = starlightAt(uCloud.w, sine) * max(sine, 0.0) + weather.sky;
      // Below a cloud, its dark base takes the place of the brightest half of the sky. The rest stays
      // blue. In a gap, clouds hand down light from their sunlit sides.
      float under = 1.0 - open;
      float through = 1.0 / (1.0 + 0.6 * depth * tall);
      vec3 parted = weather.sky * (1.0 - 0.4 * uCloud.x) * (1.0 - 0.5 * under) + day * through * 0.5 * under
        + day * 0.5 * weather.overcast * (1.0 - 0.85 * under);
      // What the land throws back meets the clouds and comes down again, over and over. So over snow
      // no shade is deep, over sand it is warm, and over the dark sea it stays dark.
      vec3 again = uLandTone * uCloud.x * 0.6;
      parted += day * (1.0 - 0.6 * uCloud.x) * again / (1.0 - again) * (0.6 + 0.4 * under);
      vec3 even = mix(weather.sky, day * 0.45 * (0.5 + 1.15 * thin), weather.overcast);
      weather.sky = mix(even, parted, broken);
      return weather;
    }
  }
  // Clouds trade direct light for a soft gray light from everywhere.
  vec3 above = starlightAt(uCloud.w, sine) * max(sine, 0.0) + weather.sky;
  weather.sky = mix(weather.sky, above * 0.45 * (0.5 + 1.15 * thin), weather.overcast);
  return weather;
}

/** Share of the sky that a surface faces. */
float domeOver(vec3 n, vec3 up, float sine, float overcast) {
  // A deck glows most where the star stands behind it, which gives things a bright side.
  float toward = max(0.5 + 0.5 * dot(n, normalize(up * 0.55 + uStarDirection)), 0.0);
  return mix(0.5 + 0.5 * dot(n, up), 1.25 * toward * toward, 0.75 * overcast * smoothstep(-0.05, 0.1, sine));
}

/** One side of the night sky is brighter, as with the Milky Way, so that shapes stay readable. */
vec3 nightOver(vec3 n, float dome) {
  float side = 0.5 + 0.5 * dot(n, uNightSide);
  return uNight * PI * (0.3 + 0.7 * dome) * (0.55 + 2.25 * side * side * side);
}
`;

/** Everything that lights a surface: star, sky, night, and the colony itself. */
export const LIGHT = /* glsl */ `
#define FINE_SHADE
${WEATHER}
${STAR_SHADOW}
uniform vec4 uShadowTexel; // size of one shadow texel in meters, per map
uniform float uShadowStep; // the same as a share of a map
uniform vec4 uShadowShare; // how much each map counts just now, from 0 to 1
uniform sampler2D uPools;
uniform vec4 uPoolArea; // center x, center z, half width, unused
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

/**
 * The mean of nine taps in a square, one texel apart. The card mixes four texels in each tap, so
 * four taps between the right ones give the same sum of the sixteen texels as nine would.
 */
float tap(int map, vec3 at, float texel) {
  vec2 on = at.xy / texel - 0.5;
  vec2 f = fract(on);
  vec2 low = 2.0 - f;
  vec2 high = 1.0 + f;
  // Along each axis, four texels count 1 - f, 1, 1, and f.
  vec2 a = (floor(on) - 0.5 + 1.0 / low) * texel;
  vec2 b = (floor(on) + 1.5 + f / high) * texel;
  return (low.y * (low.x * starTap(map, a, at.z) + high.x * starTap(map, vec2(b.x, a.y), at.z))
    + high.y * (low.x * starTap(map, vec2(a.x, b.y), at.z) + high.x * starTap(map, b, at.z))) / 9.0;
}
/**
 * The same for a surface with a known slope in the map: each tap asks at the depth that the surface's
 * own plane has there. So it can lie close to what shades it, and short shadows begin at the wall.
 */
float tapPlane(int map, vec3 at, float texel, vec2 slope) {
  vec2 on = at.xy / texel - 0.5;
  vec2 f = fract(on);
  vec2 low = 2.0 - f;
  vec2 high = 1.0 + f;
  vec2 a = (floor(on) - 0.5 + 1.0 / low) * texel;
  vec2 b = (floor(on) + 1.5 + f / high) * texel;
  vec2 da = (a - at.xy) * slope;
  vec2 db = (b - at.xy) * slope;
  return (low.y * (low.x * starTap(map, a, at.z + da.x + da.y) + high.x * starTap(map, vec2(b.x, a.y), at.z + db.x + da.y))
    + high.y * (low.x * starTap(map, vec2(a.x, b.y), at.z + da.x + db.y) + high.x * starTap(map, b, at.z + db.x + db.y))) / 9.0;
}
/**
 * Set for what people built. The mesh that throws its shadow is coarser than the one that is seen, and
 * may lie almost a texel outside of it. The ground is closer to what throws its shadow, except in tracks.
 */
bool isThing = false;
/** Across the triangle that is drawn, where a program knows it. No map holds the bumps of its skin. */
vec3 facet = vec3(0.0);
/** How the depth of a plane with this normal changes across a map, per share of its width and height. */
vec2 slopeIn(mat4 m, vec3 n) {
  vec3 x = vec3(m[0].x, m[1].x, m[2].x);
  vec3 y = vec3(m[0].y, m[1].y, m[2].y);
  vec3 z = vec3(m[0].z, m[1].z, m[2].z);
  float down = min(dot(n, z), -0.2 * length(z));
  return -vec2(dot(n, x) / dot(x, x), dot(n, y) / dot(y, y)) * dot(z, z) / down;
}

/**
 * The same over a wider area, for the map that the eye comes closest to. Most places lie wholly in
 * the light or wholly in a shadow. Nine taps find that out, because each of them mixes four texels
 * and no gap is left between them. Only at an edge the other sixteen follow.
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

/** From a place in a crater up to where the ground was before. The widest map knows no craters. */
vec3 filled = vec3(0.0);

/**
 * What faces the star no more than this gets none of its light, and its shadow is not looked up,
 * which is costly. The ground needs the light also from behind, for snow and wet soil.
 */
float starFrom = -1.0;

/** Share of direct starlight at a point. Maps lie on a fixed grid of texels, so no shadow crawls as the eye moves. */
float starShadow(vec3 p, vec3 n) {
  if (uShadowOn < 0.5) return 1.0;
  float lit = 0.0;
  float open = 1.0;
  float facing = clamp(dot(n, uStarDirection), 0.0, 1.0);
  float slant = sqrt(1.0 - facing * facing);
  vec3 plane = dot(facet, facet) > 0.0 ? normalize(facet) : n;
  if (dot(plane, n) < 0.0) plane = -plane;
  // From close up a texel is wider than a pixel. Where the map has grown with the picture, it is not.
  bool isClose = uShadowTexel[0] < 31.0 * uShadowStep;
  for (int i = 0; i < 4; i++) {
    float size = uShadowTexel[i];
    bool isWide = i == 0 && isClose;
    // Lifted so far that no tap of the filter can reach the ground's own depth.
    vec3 q = p + n * size * (isWide ? 0.6 + 3.1 * slant : isThing ? 1.0 + 1.5 * slant : 1.0 + 0.8 * slant);
    if (i == 3) q += filled;
    vec3 at = (uShadowMatrix[i] * vec4(q, 1.0)).xyz;
    vec2 border = abs(at.xy - 0.5) * 2.0;
    float inside = uShadowShare[i] * (1.0 - smoothstep(0.82, 0.97, max(border.x, border.y)));
    if (inside <= 0.0 || at.z <= 0.0 || at.z >= 1.0) continue;
    // The filter is far wider than the soft edge that a star gives, so most of that is taken back.
    float got = isWide
      ? tapWide(i, at, uShadowStep)
      : smoothstep(0.2, 0.8, tapPlane(i, at, uShadowStep, slopeIn(uShadowMatrix[i], plane)));
    lit += got * inside * open;
    open *= 1.0 - inside;
    if (open < 0.01) break;
  }
  // Beyond all maps, nothing is known to stand in the way.
  return lit + open;
}

/** Whether the star reaches a point in the open air, read once from a map no finer than \`fine\` meters. */
float starReaches(vec3 q, float fine) {
  for (int i = 0; i < 4; i++) {
    if (i < 3 && uShadowTexel[i] < fine) continue;
    vec3 at = (uShadowMatrix[i] * vec4(q + uStarDirection * uShadowTexel[i] * 2.0 + (i == 3 ? filled : vec3(0.0)), 1.0)).xyz;
    vec2 border = abs(at.xy - 0.5) * 2.0;
    if (max(border.x, border.y) < 0.96 && at.z > 0.0 && at.z < 1.0) return starTap(i, at.xy, at.z);
  }
  return 1.0;
}
const int COVER_TAPS = 10;
/**
 * Share of the high sky that a place sees past roofs, canopies, and neighbors. A high star looks down
 * almost as the sky does, so air that it does not reach lies under something. The air is asked in a
 * widening spiral up to a few meters away.
 */
float skyPast(vec3 p, vec3 n, vec3 up) {
  if (uShadowOn < 0.5) return 1.0;
  vec3 a = normalize(cross(up, vec3(0.31, 0.0, 0.95)));
  vec3 b = cross(a, up);
  vec3 out_ = n - up * dot(n, up);
  float sum = 0.0;
  for (int i = 0; i < COVER_TAPS; i++) {
    float s = (float(i) + 0.5) / float(COVER_TAPS);
    float far = 0.35 + 4.6 * s * s;
    float turn = float(i) * 2.39996;
    vec3 q = p + n * 0.3 + up * (0.25 + 0.2 * far) + (a * cos(turn) + b * sin(turn) + out_ * 0.8) * far;
    sum += starReaches(q, 0.12 * far);
  }
  return sum / float(COVER_TAPS);
}
#ifdef GROUND_LIT
uniform sampler2D uGroundLit; // share of the ground that the star reaches, from above, with ever coarser levels
uniform vec2 uGroundLitArea; // half the width that it covers, and the width of a texel, in meters
/**
 * Share of the ground in front of a surface, and below it, that the star shines on. An upright wall sees
 * most of its ground about as far away as it is high, over a width that grows with that. So one level of
 * the map holds the answer.
 */
float groundLit(vec3 p, vec3 n, vec3 up) {
  if (uShadowOn < 0.5 || uCloudWorld > 0.5 || uGroundLitArea.x <= 0.0) return 1.0;
  float high = max(aboveGround(p), 0.05);
  vec2 at = p.xz + (n - up * dot(n, up)).xz * 1.3 * high;
  float inside = 1.0 - smoothstep(0.85, 1.0, max(abs(at.x), abs(at.y)) / uGroundLitArea.x);
  if (inside <= 0.0) return 1.0;
  float level = clamp(log2(1.2 * high / uGroundLitArea.y), 0.0, 6.0);
  return mix(1.0, textureLod(uGroundLit, at / uGroundLitArea.x * 0.5 + 0.5, level).r, inside);
}
#endif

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
  vec3 star;
  vec3 beam; // the star's light before it meets the surface at an angle, or 0 for less than starFrom
  vec3 sky; // with the light of the night
  vec3 night; // the part of it that comes from the night
  vec3 colony;
};

/** Light that a dull surface sends to the eye. Eyes see little color at night, and mostly blue. */
vec3 reflected(vec3 color, Light light) {
  float gray = dot(color, vec3(0.25, 0.5, 0.25));
  return (color * (light.star + max(light.sky - light.night, 0.0) + light.colony)
    + mix(color, vec3(gray), 0.72) * light.night) / PI;
}

/** Light from the windows and lamps of the colony. */
vec3 colonyAt(vec3 p, vec3 n, float upward) {
  vec3 light = vec3(0.0);
  vec2 at = (p.xz - uPoolArea.xy) / uPoolArea.z;
  if (max(abs(at.x), abs(at.y)) < 1.0 && uPoolArea.z > 0.0) {
    vec4 pool = texture(uPools, at * 0.5 + 0.5);
    float low = exp(-aboveGround(p) * 0.45);
    light = uWindowLight * pool.rgb * low * max(0.45 + 0.55 * upward, 0.0);
  }
  return light + uWindowLight * (LAMP_ON_GROUND * lampReach(p, n) * uLampPosition.w);
}

/** Set for what stands in a room. Its openness already says how much of the day comes in by the window. */
bool indoors = false;

/** What a surface gets of the light that arrives. \`open\` is how much of the sky the point sees. */
Light lightIn(Weather weather, vec3 p, vec3 n, float open, vec3 ground) {
  vec3 up = normalize(p - uCenter);
  float sine = dot(up, uStarDirection);
  Light light;
  float facing = max(dot(n, uStarDirection), 0.0);
  float shade = sine > -0.3 && facing > starFrom ? starShadow(p, facing > 0.0 ? n : up) : 0.0;
  light.beam = uStarLight * weather.direct * shade;
  light.star = light.beam * facing;

  vec3 last = duskOver(n, up, 1.0 - weather.overcast);
  vec3 sky = weather.sky * skySide(0.6 * dot(n, uStarDirection)) * last;
  float upward = dot(n, up);
  float dome = domeOver(n, up, sine, weather.overcast);
  vec3 bounce = (weather.direct * max(sine, 0.0) + sky) * ground * (0.5 - 0.5 * upward);
  light.night = nightOver(n, dome) * last * mix(open, 1.0, 0.1);
  vec3 given = (sky * dome + bounce * 0.8) * open;
  float high = indoors ? 0.0 : highStar(sine);
  if (high > 0.0) {
    float past = 1.0;
    // Beyond the edge of a sliver, a number that is mixed between corners leaves its range.
    float free = clamp(open, 0.0, 1.0);
    // Both numbers tell of some of the same walls, which must not count twice.
    float seen = mix(free * past, min(free, past), 0.6);
    // What little gets under a roof has met the ground and the walls on its way, and took their color.
    vec3 kept = seen / (1.0 - ground * (1.0 - seen));
    float faced = 0.5 - 0.5 * upward;
    float litGround = 1.0;
#ifdef GROUND_LIT
    // Between rows of panels and close to walls, much of the ground lies in their shadow.
    if (faced > 0.02) litGround = groundLit(p, n, up);
#endif
    vec3 lamp = weather.direct * sine * litGround + sky * past;
    // It shines from below, so what looks down gets a quarter more than from an even glow.
    vec3 below = lamp * ground * faced * (1.0 + 0.25 * max(-upward, 0.0));
    // Where the lit ground outside is not far, some of its light finds the way in by the walls.
    below += weather.direct * sine * ground * past * (1.0 - past) * 0.9;
    // Dust and drops turn light aside by a little, so what they send comes from around the star. That
    // lights whatever lies open to it, and walls hardly at all.
    float around = 0.8 * high * min(0.5 * uHaze.g * uHazeHeight / max(weather.sky.g, 1e-3), 1.0);
    float toStar = (1.0 + dot(n, uStarDirection)) / (1.0 + sine);
    dome = mix(dome, toStar * toStar * toStar, around);
    given = mix(given, sky * dome * kept + below * mix(free, 1.0, 0.3), high);
  }
  light.sky = uStarLight * given + light.night;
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

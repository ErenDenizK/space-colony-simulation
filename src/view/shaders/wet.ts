/**
 * Water that lies on the ground, whoever has brought it: a shower, or the sea that has left. Later a
 * melting patch of ice or the wash of a wave can tell it the same way.
 *
 * Whoever brings water says how high it stands against the ground, in meters. From there on all of it
 * goes one way: `wetAt` says what is under water and what is only damp, `moistened` how dark that is,
 * `wetLight` what it sends to the eye, and `COMPOSE_FRAGMENT` adds what it mirrors.
 */

import { SKIN } from '../../core/planet/showers.ts';
import { ifAnswers } from '../wet-switch.ts';

/** How water sends light on. For the ground, the sea, and what joins the picture. */
export const GLINT = /* glsl */ `
/**
 * Share of light mirrored by water whose waves lean by \`spread\` (after Bruneton, Neyret, and
 * Holzschuch 2010). The number least is what it mirrors where one looks straight down.
 */
float mirrorOf(float least, float cosine, float spread) {
  // Two directions that are nearly the same can have a cosine a little above 1.
  float grazing = pow(clamp(1.0 - cosine, 0.0, 1.0), 5.0 * exp(-2.69 * spread)) / (1.0 + 22.7 * pow(spread, 1.5));
  return least + (1.0 - least) * grazing;
}
/** Image of a small light in water whose slopes differ by variance. */
float glintOf(float least, vec3 n, vec3 eye, vec3 toLight, float variance, float ahead) {
  vec3 middle = normalize(eye + toLight);
  float c = clamp(dot(middle, n), 1e-3, 1.0);
  float c2 = c * c;
  float lean = (1.0 - c2) / c2;
  float crowd = exp(-min(lean / (2.0 * variance), 60.0)) / (2.0 * 3.14159265 * variance * c2 * c2);
  float fresnel = least + (1.0 - least) * pow(clamp(1.0 - dot(eye, middle), 0.0, 1.0), 5.0);
  // Waves hide behind each other where the way is low.
  float low = max(dot(n, toLight), 0.0);
  float hidden = sqrt(variance) * 0.8;
  float seen = ahead / (ahead + hidden) * low / (low + hidden);
  return fresnel * crowd * seen / (4.0 * max(ahead, 0.015));
}
/** What water mirrors of light that comes from straight above, and the square of how strongly it bends it. */
#ifdef METHANE
const float WATER_LEAST = 0.0155;
const float WATER_BENDS = 1.64;
#else
const float WATER_LEAST = 0.02;
const float WATER_BENDS = 1.78;
#endif
`;

/** How water trembles that lies on the ground. For its light, and for what it mirrors. */
export const TREMBLE = /* glsl */ `
/**
 * Slopes of the small waves on shallow water at a place. \`long_\` is how much of the water a pixel
 * takes along the line of sight, in meters. Waves shorter than that would only be noise, so the
 * farther the water is, the longer are the waves that one sees on it, down to a few that tear an
 * image into strips. A breath of wind gets hold of some of the water, and leaves the rest alone.
 */
vec2 trembleAt(vec2 at, float long_, float seconds) {
  float gust = smoothstep(0.4, 0.68, textureLod(uNoise, vec3(at / 47.0 + 17.0 + seconds * 0.004, 0.3), 0.0).r);
  float rank = log2(max(long_ * 24.0, 1.0));
  float first = floor(rank);
  vec2 sum = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    float size = exp2(first + float(i));
    // Short waves on shallow water run at about a hand's width a second, and across each other.
    vec2 runs = seconds * 0.13 * vec2(0.8, 0.6) / size;
    vec2 one = textureLod(uNoise, vec3(at / size + runs, 0.31), 0.0).rg + textureLod(uNoise, vec3(at.yx * 1.7 / size - runs, 0.77), 0.0).ba - 1.0;
    sum += one * (i == 0 ? 1.0 - (rank - first) : rank - first);
  }
  return sum * mix(0.018, 0.055, gust);
}
`;

/** How wet a place is, and how that looks. Needs `AIR`, `LIGHT`, and `GLINT`. */
export const WET = /* glsl */ `
${TREMBLE}
/** Water at one place of the ground. */
struct Wet {
  float under; // share of the pixel that lies under standing water
  float depth; // of that water, in meters
  float gloss; // share of the rest where water fills the gaps between the grains up to their top
  float moist; // how much water the grains hold, from 0 to 1
  float full; // 1 where the ground holds as much as it can, right beside standing water
};
Wet wetness = Wet(0.0, 0.0, 0.0, 0.0, 0.0);
float ruled = 0.0; // share of this place whose water \`wetness\` tells. The rest has only its own damp.

// What a shower has brought here, or nothing. Whoever draws the ground sets these before \`skinOf\`.
float told = 0.0; // water of a shower at this place, in mm
${ifAnswers(`const float SKIN = ${SKIN.toFixed(1)}; // mm of it that lie in the soil before any of it stands
`)}vec2 stirred = vec2(0.0); // slopes that drops leave on standing water
float hollow = 0.0; // meters by which the ground a few steps around is higher than here
float lifted = 0.0; // meters that have been heaped up here, below 0 where feet and wheels have dug
float closed = 0.0; // how far the cloud of a shower has closed the sky
float falls = 0.0; // 1 while it rains hard enough to keep all of the ground under water
float coats = 0.0; // share of the ground on which rain lies as a skin of water

/** What the tide has left here. */
struct Tide {
  float share; // of this place that it has bared
  float level; // of the water that has stayed, above the ground without its ripples, in meters
  float mud;
  float climbs; // height above the water at which the sand begins to look dry, in meters
  float hidden; // height of the ripples that this pixel cannot show, in meters
};
Tide tide = Tide(0.0, 0.0, 0.0, 1.0, 0.0);

/**
 * How wet the ground is where water stands \`deep\` meters above it, or below it. That height differs by
 * \`soft\` within the pixel, and by \`hidden\` between grains and ripples that nobody sees. Fine ground
 * holds water longest, and even ground lets it shine. \`soaked\` is how far rain has wetted it from above.
 */
Wet wetAt(float deep, float soft, float hidden, float climbs, float fine, float even, float soaked) {
  Wet wet;
  wet.under = smoothstep(-soft, soft, deep);
  wet.depth = max(deep, 0.0) + 0.3 * soft;
  float above = max(-deep, 0.0);
  // Ground full of water shines. A few millimeters higher the water has sunk between the grains, and
  // a hand's width higher only the lowest places between them still hold some.
  wet.gloss = (0.5 * exp(-above / (0.006 + hidden)) + 0.38 * exp(-above / (0.03 + 0.12 * fine))) * mix(0.8, 0.95, fine) * even;
  wet.gloss = max(wet.gloss, coats);
  // Every puddle has a dark rim, where it has filled the ground from below.
  wet.full = exp(-above / (0.022 + 0.05 * fine + hidden));
  // Higher up it holds less and less (van Genuchten 1980, with numbers for fine sand).
  float held = pow(1.0 + pow(above / climbs, 2.7), -0.63);
  // Mud is so fine that it stays full of water until more comes.
  held = mix(held, 1.0, 0.9 * smoothstep(0.05, 0.5, fine));
  wet.moist = max(held, soaked);
  return wet;
}
Wet blended(Wet a, Wet b, float share) {
  return Wet(mix(a.under, b.under, share), mix(a.depth, b.depth, share), mix(a.gloss, b.gloss, share), mix(a.moist, b.moist, share), mix(a.full, b.full, share));
}

/**
 * How dark wet matter is. Water between its grains sends light back in (Lekner and Dorf 1988), which
 * also strengthens its color. Loam sends back 0.30 of the light dry and 0.14 wet (Idso and others 1975).
 * About 0.02 of that is shine, which \`wetSheen\` adds. Ground that holds all it can is darker still.
 */
vec3 moistened(vec3 color, float moist, float full) {
  float mean = max(dot(color, vec3(0.3, 0.5, 0.2)), 1e-3);
  return mix(color, color * mix(vec3(1.0), color / mean, 0.3) * ${ifAnswers('mix(mix(0.4, 0.25, full), mix(0.36, 0.23, full), smoothstep(0.0, 0.3, told))', 'mix(0.4, 0.25, full)')}, moist);
}

/** Sky that a wet place mirrors. It is brightest low above the horizon and toward the star. */
vec3 skyOnWet(vec3 way, vec3 up, vec3 sky) {
  float low = pow(clamp(1.0 - dot(way, up), 0.0, 1.0), 3.0);
  float near = max(dot(way, uStarDirection), 0.0);
  // Below a closed cloud, the sky is darkest along the horizon. See \`AIR_FRAGMENT\`.
  return sky / PI * mix(0.8 + 0.9 * low + 2.2 * pow(near, 6.0), 3.0 / 7.0 * (1.0 + 2.0 * max(dot(way, up), 0.0)), closed);
}

/**
 * Shine of damp ground. Every grain has a skin of water, and they face all ways. Seen along the
 * ground, one hides the other. The more water fills the gaps between them, the smoother it is.
 */
vec3 wetSheen(float moist, float gloss, vec3 n, vec3 up, vec3 eye, vec3 sky, vec3 beam) {
  float rough = mix(0.62, 0.26, gloss);
  float ahead = clamp(dot(n, eye), 0.03, 1.0);
  float grazes = WATER_LEAST + max(0.98 - rough, 0.0) * pow(max(1.0 - ahead, 0.0), 5.0);
  float half_ = 0.125 * (1.0 + rough) * (1.0 + rough);
  grazes *= ahead / (ahead * (1.0 - half_) + half_);
  vec3 way = reflect(-eye, n);
  float climb = dot(way, up);
  vec3 above = skyOnWet(normalize(way + up * (max(climb, 0.0) - climb + 0.15 * rough)), up, sky);
  above *= smoothstep(-0.5, 0.3, climb);
  float power = 2.0 / pow(rough, 4.0) - 2.0;
  float shine = pow(max(dot(normalize(eye + key.to), n), 0.0), power) * (power + 8.0) / 60.0 * nightSharp();
  return moist * grazes * (above + beam * shine);
}

/** Image of the star, or of the lamp of the night, in still water. */
vec3 keyOnWater(vec3 n, vec3 up, vec3 eye, float variance, float ahead, Light level) {
  if (dot(up, key.to) <= 0.002) return vec3(0.0);
  // A giant is no point, and the picture holds it as bright as clouds and mist let it be. Low over the
  // horizon it is mirrored out of there, see \`waterMirror\`, and a second image would shine through them.
  float pictured = key.night * smoothstep(0.01, 0.03, key.wide) * (1.0 - smoothstep(0.25, 0.5, ahead));
  return (1.0 - pictured) * level.beam * nightSharp() * glintOf(WATER_LEAST, n, eye, key.to, variance + 0.25 * key.wide * key.wide, ahead);
}

/**
 * Light from wet ground. \`ground\` is what it would send in the open without any water on it, with all
 * of its ripples, and level the light on level ground. Of all that water mirrors, only the star is in it.
 * The rest is added out of the picture itself, see \`waterMirror\`, and \`mirrors\` says for how much of the
 * pixel. A meter of the water swallows \`swallow\` of the light, and where nothing comes up from its
 * floor it has the color \`body\`.
 */
vec3 wetLight(vec3 ground, vec3 body, vec3 swallow, float windy, float seconds, vec3 p, vec3 n, vec3 up, vec3 eye, float foot, Light level, out float mirrors) {
  float film = wetness.gloss * (1.0 - wetness.under);
  mirrors = wetness.under + film;
  vec3 result = ground;
  if (film > 0.0) {
    vec3 calm = normalize(mix(up, n, 0.4));
    float ahead = clamp(dot(calm, eye), 0.02, 1.0);
    float rough = mix(0.13, 0.06, wetness.gloss);
    result += film * (keyOnWater(calm, up, eye, rough * rough, ahead, level) - ground * mirrorOf(WATER_LEAST, ahead, rough));
  }
  if (wetness.under > 0.0) {
    vec2 lean = trembleAt(p.xz, foot / max(dot(eye, up), 0.02), seconds) * windy + stirred;
    vec3 calm = normalize(up + vec3(lean.x, 0.0, lean.y));
    float spread = 0.0025 + 0.02 * closed;
    float ahead = clamp(dot(calm, eye), 0.02, 1.0);
    // The light crosses the water on its way down, and again on its way to the eye.
    float cosine = sqrt(1.0 - (1.0 - ahead * ahead) / WATER_BENDS);
    vec3 clear = exp(-swallow * wetness.depth * (1.0 + 1.0 / cosine));
    vec3 pool = mix(reflected(body, level), ground, clear) * (1.0 - mirrorOf(WATER_LEAST, ahead, spread));
    // Waves that a pixel cannot show still tilt the water in it, so the image of a far lamp is wide and
    // pale. Each doubling of their length adds as much as \`trembleAt\` gives it on average.
    float hidden = 3.5e-5 * windy * windy * max(log2(24.0 * foot / max(dot(eye, up), 0.02)), 0.0);
    pool += keyOnWater(calm, up, eye, spread * spread + hidden, ahead, level);
    result = mix(result, pool, wetness.under);
  }
  return result;
}
`;

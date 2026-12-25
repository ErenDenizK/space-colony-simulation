/** The ground: quiet open plains, layered rock walls, frost, and water. */

import { AIR, LIGHT } from './air.ts';
import { SKIN } from './ground.ts';

export const TERRAIN_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
in vec3 position;
in vec3 normal;
in vec4 ground;
in float sea;
out vec3 vPosition;
out vec3 vNormal;
out vec4 vGround;
out float vSea;
void main() {
  vPosition = position;
  vNormal = normal;
  vGround = ground;
  vSea = sea;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/** Colors of open ground and rock. Objects banked with soil use the same function. */
export const GROUND = /* glsl */ `
uniform vec3 cameraPosition;
uniform vec3 uPlain;
uniform vec3 uPatch;
uniform vec3 uFrostColor;
uniform float uFrost; // at the settlement
uniform sampler2D uStrata; // bands of rock in one half, snow and sea ice along the planet's axis in the other
uniform float uStrataHeight;
uniform sampler2D uWorn;
uniform vec2 uWornArea; // half width in meters, strength
uniform vec3 uGrain; // streaks, pits, nets
uniform vec4 uSeam; // color of cracks between plates of ice, amount

vec3 onPlanet(vec3 p) {
  vec3 q = p - uCenter;
  return uTurn[0] * q.x + uTurn[1] * q.y + uTurn[2] * q.z;
}

/** Snow and sea ice at a place. Weather and hills make their borders ragged. */
vec2 climateAt(vec3 planet) {
  float along = normalize(planet).y;
  float ragged = (texture(uNoise, planet / 21000.0).r - 0.5) * 0.16 + (texture(uNoise, planet / 5200.0).g - 0.5) * 0.05;
  return textureLod(uStrata, vec2((along + ragged) * 0.5 + 0.5, 0.75), 0.0).rg;
}

/** Color of a layer of rock. Layers thinner than a pixel melt into one color. */
vec3 strataAt(float band) {
  float width = max(abs(dFdx(band)), abs(dFdy(band))) * 512.0;
  return textureLod(uStrata, vec2(band, 0.25), clamp(log2(max(width, 1.0)), 0.0, 5.0)).rgb;
}

/** Color of the ground. \`walls\` is 1 on bare rock and 0 on open ground. */
vec3 groundColor(vec3 p, vec3 planet, float altitude, float level, float walls, float soft) {
  // Dust drifts over old ground in wide sheets. Halfway down, this is what the eye reads.
  vec4 wide = texture(uNoise, planet / 8800.0);
  vec4 near = texture(uNoise, planet / vec3(2900.0, 2100.0, 2900.0));
  float drift = smoothstep(0.26, 0.74, wide.g * 0.55 + near.r * 0.45);
  // From orbit, all these sheets together would look like camouflage.
  drift = mix(drift, 0.6, 0.45 * smoothstep(500.0, 2000.0, length(cameraPosition - p)) + 0.55 * smoothstep(5000.0, 30000.0, length(cameraPosition - p)));
  vec3 color = mix(uPlain, uPatch, clamp(smoothstep(0.35, 0.85, soft) * 0.6 + (1.0 - drift) * 0.4, 0.0, 1.0));
  color *= mix(0.8, 1.1, drift);
  float warp = texture(uNoise, planet / 2300.0).g - 0.5;
  float band = (altitude + warp * 26.0) / uStrataHeight;
  vec3 rock = strataAt(band);
  color = mix(color, rock, walls);
  float hold = smoothstep(0.52, 0.8, level + (warp * 0.2));
  return mix(color, uFrostColor, climateAt(planet).r * hold * mix(1.0, 0.86, soft));
}

const vec2 WIND = vec2(0.36, 0.933);

/** Slow sway along a line, from 0 to 1. */
float swayAt(float along) {
  return texture(uNoise, vec3(along / 61.0, 0.13, 0.57)).r;
}

vec3 hash3(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}

/** Small craters, at most one per cell. Returns the slope and how deep inside one a point is. */
vec3 pits(vec2 at, float cell, float share, float foot) {
  vec2 home = floor(at / cell);
  vec3 h = hash3(home + cell);
  if (h.z > share) return vec3(0.0);
  float radius = cell * mix(0.1, 0.36, h.z / share * h.x);
  float keep = 1.0 - smoothstep(0.16, 0.5, foot / radius);
  if (keep <= 0.0) return vec3(0.0);
  float room = radius * 1.35 / cell;
  vec2 to = at - (home + mix(vec2(room), vec2(1.0 - room), h.xy)) * cell;
  float q = length(to) / radius;
  if (q > 1.35) return vec3(0.0);
  float slope = q < 1.0 ? 1.15 * q * smoothstep(1.0, 0.82, q) * smoothstep(0.1, 0.5, q)
    : -0.55 * smoothstep(1.35, 1.06, q) * smoothstep(1.0, 1.05, q);
  float fresh = mix(0.35, 1.0, fract(h.x * 7.3));
  return vec3(to / max(length(to), 1e-3) * slope * 0.55 * fresh, (1.0 - smoothstep(0.5, 1.0, q)) * fresh) * keep;
}

/** Distance to the nearest line of an irregular net, as a share of its cells. */
float net(vec2 p) {
  vec2 home = floor(p);
  float first = 8.0;
  float second = 8.0;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 cell = home + vec2(x, y);
      vec2 to = cell + 0.15 + 0.7 * hash3(cell).xy - p;
      float d = length(to);
      if (d < first) { second = first; first = d; } else second = min(second, d);
    }
  return second - first;
}

/**
 * Open ground between 10 and 300 meters: too small for the mesh and too large for ripples.
 * Changes the normal and the shade, and returns how much of the second ground color shows.
 */
float grain(vec2 at, vec3 planet, float bare, inout vec3 n, inout float open, inout float tone) {
  // Beyond the site's own surroundings, none of this is wide enough to see.
  float near = bare * (1.0 - smoothstep(7000.0, 12000.0, length(at)));
  if (near <= 0.0) return 0.0;
  float foot = max(length(dFdx(at)), length(dFdy(at)));
  vec4 wide = texture(uNoise, planet / 910.0);
  vec4 middle = texture(uNoise, planet / 260.0);
  float soft = (wide.a - 0.5) * 0.9 + (middle.r - 0.5) * 0.7;
  tone += near * ((middle.a - 0.5) * 0.13 + (wide.g - 0.5) * 0.1);

  // Streaks lie along the wind, long and thin, and bend around hills.
  if (uGrain.x > 0.0) {
    vec2 bent = at + (wide.rg - 0.5) * 260.0;
    vec2 along = vec2(dot(bent, WIND), dot(bent, vec2(-WIND.y, WIND.x)));
    float long_ = texture(uNoise, vec3(along.x / 2600.0, along.y / 430.0, 0.37)).r;
    float thin = texture(uNoise, vec3(along.x / 1100.0, along.y / 120.0, 0.71)).g;
    float streak = smoothstep(0.35, 0.95, long_) * 0.6 + smoothstep(0.4, 1.0, thin * (0.6 + 0.5 * long_)) * 0.7;
    tone += near * uGrain.x * (streak - 0.42) * 0.24;
    soft += uGrain.x * (streak - 0.42) * 0.8;
  }
  if (uGrain.y > 0.0) {
    vec3 sum = pits(at, 420.0, 0.5, foot) + pits(at + 91.0, 150.0, 0.55, foot)
      + pits(at + 17.0, 52.0, 0.6, foot) + pits(at + 41.0, 19.0, 0.6, foot);
    n = normalize(n - vec3(sum.x, 0.0, sum.y) * near * uGrain.y);
    open *= 1.0 - min(sum.z, 1.0) * 0.22 * near * uGrain.y;
  }
  if (uGrain.z > 0.0) {
    // Large nets split into smaller ones.
    vec2 bent = at + (middle.rg - 0.5) * 22.0;
    float big = net(bent / 84.0) * 84.0;
    float small = net(bent / 23.0 + 5.0) * 23.0;
    float seams = smoothstep(max(7.0, foot * 1.6), 0.0, big) * (1.0 - smoothstep(5.0, 16.0, foot))
      + 0.55 * smoothstep(max(2.2, foot * 1.6), 0.0, small) * (1.0 - smoothstep(1.2, 4.5, foot));
    seams *= near * uGrain.z * smoothstep(0.25, 0.7, wide.b);
    tone -= seams * 0.17;
    open *= 1.0 - 0.12 * seams;
  }
  return clamp(soft, -1.0, 1.0) * near;
}

/** How far feet and wheels have pressed the ground flat, from 0 to 1. */
float wornAt(vec3 p) {
  if (uWornArea.y <= 0.0 || max(abs(p.x), abs(p.z)) >= uWornArea.x) return 0.0;
  return texture(uWorn, p.xz / uWornArea.x * 0.5 + 0.5).r * uWornArea.y;
}

${SKIN}
/**
 * Ground that people dug out and tipped in a heap: darker than what the wind has covered, full of
 * clods, with a streak below the place where each load went over. The vector at is a place on the heap in
 * meters, with the ramp along z.
 */
vec3 dugSoil(vec3 p, vec3 planet, vec3 at, float altitude, float level, float away, inout vec3 n, inout float open) {
  float steep = 1.0 - smoothstep(0.82, 0.97, level);
  // Loads differ, because they come from different depths. Each one runs down as a streak.
  float load = texture(uNoise, vec3(at.x / 71.0, at.y / 260.0, at.z / 71.0)).r;
  float rill = texture(uNoise, vec3(at.x / 26.0, at.y / 190.0, at.z / 26.0) + 0.37).g;
  // Older parts lie under dust or snow again, first where the heap is flat.
  float fresh = smoothstep(-34.0, 0.0, at.z + (load - 0.5) * 40.0);
  float settled = level * mix(mix(1.0, 0.86, steep), 0.5, fresh);
  vec3 color = groundColor(p, planet, altitude, settled, 0.0, load);
  // Some of it is crushed rock, which has no layers left.
  vec3 rock = (strataAt(0.2) + strataAt(0.5) + strataAt(0.8)) / 3.0;
  color = mix(color, rock, 0.3 * (1.0 - climateAt(planet).r * smoothstep(0.52, 0.8, settled)));
  color *= mix(0.8, 1.0, smoothstep(0.3, 0.7, load)) * mix(1.0, mix(0.9, 1.06, smoothstep(0.35, 0.65, rill)), steep);
  // Stones and clods, as large as a fist or a head, fade before they can shimmer.
  float close = 1.0 - smoothstep(18.0, 90.0, away);
  if (close > 0.0) {
    // No flow in it, so three samples along different axes stand for one of finer grain.
    vec4 clods = texture(uNoise, p / 3.7);
    vec4 fine = texture(uNoise, p.zxy / 1.13);
    vec4 dust = texture(uNoise, p.yzx / 0.41);
    float near = 1.0 - smoothstep(6.0, 26.0, away);
    vec3 bumps = (clods.rgb - 0.5) * 0.05 * close + (fine.gbr - 0.5) * 0.12 * close + (dust.brg - 0.5) * 0.22 * near;
    n = normalize(n + vec3(bumps.x, 0.0, bumps.z));
    float lump = clods.g * 0.3 + fine.r * 0.4 + dust.g * 0.3 - 0.5;
    color *= 1.0 + lump * 0.26 * close;
    open *= 1.0 - 0.2 * close * smoothstep(0.02, -0.16, lump);
  }
  // Wheels keep the way up flat, in two tracks.
  float track = smoothstep(0.42, 0.2, abs(abs(at.x + (swayAt(at.z) - 0.5) * 1.6) - 0.95)) * (1.0 - steep) * smoothstep(-1.0, -9.0, at.z);
  color = mix(color, color * 0.78, track);
  return color;
}

/** The ground with all that lies on it: grain, cracks in ice, and paths. */
vec3 coveredGround(vec3 p, vec3 planet, float altitude, float level, float walls, float bare,
  float mixed, float dune, float worn, float marks, float away, inout vec3 n, inout float open) {
  float tone = 1.0;
  float soft = grain(p.xz, planet, bare * (1.0 - 0.8 * worn), n, open, tone);
  vec3 color = groundColor(p, planet, altitude, level, walls, clamp(mixed + soft * 0.45, 0.0, 1.0)) * tone;
  color = mix(color * (1.0 - 0.1 * dune * (1.0 - uFrost) * (1.0 - uSeam.a)), uSeam.rgb, dune * uSeam.a * 0.62);
  // Trodden snow turns gray, and trodden dust shows the darker soil below.
  vec3 trodden = mix(uPlain * 0.56, mix(uFrostColor, uPlain, 0.3) * 0.58, uFrost);
  color = skinned(color, p, planet, away, bare, worn, marks, n, open);
  return mix(color, trodden * mix(1.0, 0.4, skin.damp), worn * 0.8 * (1.0 - 0.8 * skin.film));
}
`;

export const TERRAIN_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
${AIR}
${LIGHT}
${GROUND}
uniform vec3 uSeaColor;
uniform vec3 uIceColor;
uniform float uSea; // 1 with a sea
uniform vec2 uBelts; // number, contrast
uniform float uLava; // share of the basins where molten rock shows
uniform float uEmber; // its light
uniform vec4 uDeckShade; // middle of the settlement's shade on the deck, radius
in vec3 vPosition;
in vec3 vNormal;
in vec4 vGround;
in float vSea;
layout(location = 0) out vec4 outColor;

/** Slope of small billows on a cloud deck. It fades where they get too small to see. */
vec3 billows(vec3 planet, float foot) {
  vec3 slope = vec3(0.0);
  float size = 3100.0;
  for (int i = 0; i < 3; i++) {
    float keep = (1.0 - smoothstep(0.02, 0.09, foot / size)) * (1.0 - 0.3 * float(i));
    if (keep <= 0.0) break;
    vec3 q = planet / size + float(i) * 0.37;
    const float E = 0.012;
    float here = texture(uNoise, q).b;
    slope += keep * vec3(texture(uNoise, q + vec3(E, 0.0, 0.0)).b - here,
      texture(uNoise, q + vec3(0.0, E, 0.0)).b - here, texture(uNoise, q + vec3(0.0, 0.0, E)).b - here) / E;
    size *= 0.36;
  }
  // From the planet's own axes back to the picture's.
  return vec3(dot(uTurn[0], slope), dot(uTurn[1], slope), dot(uTurn[2], slope));
}

/**
 * Light of molten rock where the crust of a basin has cracked. It keeps a distance from the
 * settlement, because nobody would have landed on it.
 */
vec3 molten(vec3 planet, float basin, float away) {
  float field = uLava * smoothstep(0.62, 0.86, basin) * smoothstep(900.0, 2600.0, length(vPosition));
  if (field <= 0.0) return vec3(0.0);
  float foot = max(length(dFdx(planet)), length(dFdy(planet)));
  vec4 wide = texture(uNoise, planet / 9100.0);
  vec4 middle = texture(uNoise, planet / 2300.0 + 0.31);
  // Most of the crust is cold and black. It breaks open only here and there.
  float lively = smoothstep(0.56, 0.86, wide.b * 0.72 + middle.a * 0.42);
  // Cracks run where a smooth field crosses its middle. Dividing by its slope gives their width.
  float light = 0.0;
  float size = 5200.0;
  for (int i = 0; i < 3; i++) {
    vec3 q = planet / size + wide.rgb * 0.16;
    float v = texture(uNoise, q).r - 0.5;
    float slope = max(fwidth(v) / max(foot, 1e-3), 0.1 / size);
    float apart = abs(v) / slope;
    float width = size * mix(0.0008, 0.006, lively);
    // A crack thinner than a pixel is drawn as wide as one, and dimmer.
    float drawn = max(width, foot * 0.8);
    light += smoothstep(drawn * 1.5, drawn * 0.3, apart) * min(1.0, width / drawn) * (1.0 - 0.25 * float(i));
    size *= 0.36;
  }
  float lake = smoothstep(0.8, 0.84, wide.r * 0.45 + middle.g * 0.55) * 1.2;
  float heat = field * clamp(light * (0.12 + 1.1 * lively) + lake * lively, 0.0, 1.3);
  // Hot rock is orange, and what has begun to cool is red.
  return uEmber * heat * mix(vec3(1.0, 0.075, 0.008), vec3(1.0, 0.27, 0.04), clamp(heat, 0.0, 1.0));
}

/**
 * Craters on the globe, for an eye too far away for those of \`grain\`. At most one lies in each
 * cell of space. Returns the slope along the planet's axes, and how deep inside one a place is.
 */
vec4 craters(vec3 q, float size, float foot) {
  float keep = 1.0 - smoothstep(0.03, 0.1, foot / size);
  if (keep <= 0.0) return vec4(0.0);
  vec4 sum = vec4(0.0);
  vec3 at = q / size;
  vec3 home = floor(at - 0.5);
  float r = length(at);
  for (int i = 0; i < 8; i++) {
    vec3 cell = home + vec3(i & 1, (i >> 1) & 1, i >> 2);
    vec3 h = hash3(cell.xy + cell.z * vec2(37.0, 113.0) + size);
    vec3 middle = cell + 0.25 + 0.5 * h;
    float off = (length(middle) - r) / 0.4;
    float luck = fract(h.x * 13.7 + h.y * 5.1);
    // Small ones are far more common than large ones.
    float radius = mix(0.1, 0.4, luck * luck * luck) * sqrt(max(1.0 - off * off, 0.0));
    if (radius < 0.03) continue;
    vec3 to = at - normalize(middle) * r;
    // No rim is a perfect circle: rock breaks along its own joints.
    float d = length(to) / radius * (1.0 + 0.3 * (textureLod(uNoise, q / (size * radius * 7.0) + h, 1.0).g - 0.5));
    if (d >= 1.5) continue;
    float slope = d < 1.0 ? 1.1 * d * smoothstep(1.0, 0.86, d) * smoothstep(0.2, 0.75, d)
      : -0.5 * smoothstep(1.5, 1.04, d) * smoothstep(1.0, 1.04, d);
    float fresh = mix(0.25, 1.0, h.z * h.z);
    sum += keep * fresh * vec4(to / max(length(to), 1e-4) * slope, 1.0 - smoothstep(0.6, 1.0, d));
  }
  return sum;
}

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
  // From orbit a wall is thinner than a pixel. Its light would break up into dashes.
  // Towers of cloud would look like a crust, so of a deck only the slow swells remain.
  // Without air and with craters, that relief is all there is to see.
  n = normalize(mix(n, up, mix(mix(0.5, 0.2, uGrain.y), 0.86, uCloudWorld) * smoothstep(9000.0, 34000.0, away)));
  // Beside the town, a smooth map of the land hides the edges of the triangles.
  float near = uLayHalf > 0.0 ? smoothstep(0.95, 0.7, max(abs(vPosition.x), abs(vPosition.z)) / uLayHalf) : 0.0;
  if (near > 0.0) {
    const vec2 E = vec2(4.0, 0.0);
    vec2 at = vPosition.xz;
    vec2 fall = vec2(layAt(at + E.xy, vPosition.y) - layAt(at - E.xy, vPosition.y),
      layAt(at + E.yx, vPosition.y) - layAt(at - E.yx, vPosition.y)) / (2.0 * E.x);
    n = normalize(mix(n, normalize(vec3(-fall.x, 1.0, -fall.y)), near));
  }
  float open = vGround.a * standingShade(vPosition);
  float level = dot(n, up);

  // What a slope hides from the star stays dark, however the small relief on it is turned.
  float faces = smoothstep(-0.01, 0.05, dot(n, uStarDirection));
  float worn = wornAt(vPosition);
  // The triangles are too coarse to draw the water's edge beside a town.
  float sea = uSea > 0.5 ? seaAt(vPosition.xz, vSea) : vSea;
  if (uSea > 0.5) {
    // The same holds for the light on the last steps down to the water.
    n = normalize(mix(n, up, 0.85 * smoothstep(3.5, 0.0, sea) * smoothstep(2500.0, 900.0, away)));
    level = dot(n, up);
  }
  // Halfway down, hills are too gentle to read. Drawn steeper, as on a map, they give the land its shape.
  float region = smoothstep(700.0, 2400.0, away) * (1.0 - smoothstep(9000.0, 24000.0, away));
  if (uCloudWorld < 0.5) n = normalize(up + (n - up * dot(n, up)) / max(dot(n, up), 0.2) * (1.0 + 1.5 * region));

  vec3 color;
  float walls = 0.0;
  float gloss = 0.0;
  if (uCloudWorld > 0.5) {
    // Winds draw the clouds out into belts. Their borders wave and curl.
    float along = normalize(planet).y;
    float wave = (texture(uNoise, vec3(planet.x, planet.y * 2.2, planet.z) / 30000.0).r - 0.5) * 0.34
      + (texture(uNoise, vec3(planet.x, planet.y * 3.0, planet.z) / 9000.0).g - 0.5) * 0.08;
    float belt = 0.5 + 0.5 * sin((along + wave / uBelts.x * 2.4) * uBelts.x * PI * 2.0 + 0.8);
    float streak = clamp(vGround.g * 0.55 + texture(uNoise, vec3(planet.x, planet.y * 5.0, planet.z) / 26000.0).a * 0.45, 0.0, 1.0);
    // Under a high star the belts have to carry the picture alone, so their borders turn soft.
    float soft = smoothstep(5000.0, 22000.0, away) * smoothstep(0.3, 0.75, dot(up, uStarDirection));
    vec2 border = mix(vec2(0.15, 0.8), vec2(-0.1, 1.15), soft);
    color = mix(uPatch, uPlain, mix(1.0, smoothstep(border.x, border.y, belt * 0.65 + streak * 0.5), uBelts.y));
    float foot = max(length(dFdx(planet)), length(dFdy(planet)));
    vec3 slope = billows(planet, foot);
    slope -= up * dot(slope, up);
    // Warm air rises in some regions and leaves others calm and smooth.
    float lively = 0.22 + 0.78 * smoothstep(0.32, 1.05, texture(uNoise, planet / 17000.0).g * 0.7 + vGround.r * 0.5);
    // Seen whole, a planet shows its belts and storms. Towers would look like a crust on it.
    n = normalize(n - slope * mix(0.036, 0.012, smoothstep(8000.0, 30000.0, away)) * lively);
  } else {
    walls = max(smoothstep(0.9, 0.66, level), vGround.r * smoothstep(0.985, 0.86, level));
    // Snow lies on ice as it does on land, and marks stay in it.
    float bare = (1.0 - walls) * (uSea > 0.5 ? max(smoothstep(0.0, 1.2, sea), smoothstep(0.3, 0.8, uFeel.w)) : 1.0);
    vec3 stand = vPosition;
    float marks = bare > 0.0 ? enter(stand, eye, away) : 0.0;
    color = coveredGround(stand, planet, altitude, level, walls, bare, vGround.b, vGround.g, worn, marks, away, n, open);
  }

  float whole = smoothstep(6000.0, 20000.0, away);
  if (uGrain.y > 0.0 && whole > 0.0) {
    vec3 q = normalize(planet) * uRadius;
    float foot = max(length(dFdx(planet)), length(dFdy(planet)));
    vec4 all = craters(q, 7900.0, foot) + craters(q, 3700.0, foot) + craters(q, 1700.0, foot) + craters(q, 800.0, foot);
    all *= whole * uGrain.y;
    n = normalize(n - 0.75 * vec3(dot(uTurn[0], all.xyz), dot(uTurn[1], all.xyz), dot(uTurn[2], all.xyz)));
    // Old lava has filled the lowest plains, and it is darker than the hills.
    color *= mix(1.0, 0.68 + 0.4 * smoothstep(0.3, 0.68, texture(uNoise, planet / 61000.0 + 0.2).g * 0.8 + texture(uNoise, planet / 9000.0).r * 0.2), whole);
  }

  float wet = 0.0;
  float ice = 0.0;
  float glazed = 0.0;
  if (uSea > 0.5) {
    // The border of the ice breaks up into floes.
    float floes = texture(uNoise, planet / 7400.0).b * 0.6 + texture(uNoise, planet / 1900.0).b * 0.4;
    ice = smoothstep(0.42, 0.58, climateAt(planet).g * 1.3 - 0.15 + (floes - 0.5) * 0.5);
    float edge = max(fwidth(sea), 0.02);
    wet = smoothstep(edge, -edge, sea);
    // A dark, damp shore.
    float damp = mix(2.0, 9.0, smoothstep(1500.0, 7000.0, away));
    color *= mix(1.0, 0.62, smoothstep(damp, 0.0, sea) * (1.0 - wet) * (1.0 - ice));
    // Sea ice breaks into plates. Dark water shows where they part, wide in some places, closed in others.
    vec4 drifted = texture(uNoise, planet / 3300.0);
    vec2 bent = vPosition.xz + (drifted.rg - 0.5) * 900.0;
    float foot = max(length(dFdx(vPosition)), length(dFdy(vPosition)));
    float wide = mix(4.0, 60.0, smoothstep(0.45, 0.85, drifted.a));
    float leads = smoothstep(wide + foot, wide * 0.5, net(bent / 1500.0) * 1500.0) * smoothstep(0.3, 0.6, drifted.a)
      + 0.5 * smoothstep(9.0 + foot, 3.0, net(bent / 380.0 + 7.0) * 380.0) * smoothstep(0.42, 0.7, drifted.b);
    leads = min(leads, 1.0) * (1.0 - smoothstep(14.0, 60.0, foot)) * (1.0 - smoothstep(6000.0, 14000.0, away)) * (1.0 - smoothstep(8000.0, 15000.0, length(vPosition.xz)));
    // From orbit, only the longest cracks show: dark lines that bend and cross over half the globe.
    float orbit = smoothstep(9000.0, 24000.0, away);
    float cracked = 0.0;
    for (int i = 0; i < 3; i++) {
      float size = 52000.0 / (1.0 + 1.3 * float(i));
      vec4 field = texture(uNoise, planet / size + 0.23 * float(i));
      float v = (i == 1 ? field.g : field.r) + 0.05 * (drifted.g - 0.5) - 0.5;
      float width = max(fwidth(v), 1e-4);
      cracked = max(cracked, (1.0 - 0.28 * float(i)) * smoothstep(1.1, 0.2, abs(v) / width) * smoothstep(0.35, 0.65, field.b));
    }
    leads = max(leads, orbit * cracked);
    // Bare ice is dark and clear, and snow lies on it in great pale sheets.
    float sheet = smoothstep(0.32, 0.68, texture(uNoise, planet / 38000.0 + 0.4).r * 0.7 + drifted.r * 0.3);
    // From orbit these drifts would look like woven cloth.
    float snowed = 0.9 + (0.22 * texture(uNoise, planet / 1500.0).g - 0.1 * texture(uNoise, planet / 420.0).r - 0.06) * (1.0 - smoothstep(4000.0, 20000.0, away));
    // Shallow water shows a little of its bed.
    vec3 water = mix(uSeaColor, mix(uSeaColor, uPlain, 0.35), smoothstep(-26.0, 0.0, sea));
    // Up close, ice without snow is dark and clear. Wind has left some snow in long tails on it.
    float bareIce = (1.0 - smoothstep(0.3, 0.8, uFeel.w)) * (1.0 - smoothstep(600.0, 3000.0, away));
    vec2 q = vec2(dot(vPosition.xz, WIND) / 31.0, dot(vPosition.xz, vec2(-WIND.y, WIND.x)) / 4.6);
    float tails = wave(q).x + 0.55 * wave(q * vec2(2.3, 3.1) + 5.0).x * (1.0 - smoothstep(0.2, 1.4, foot));
    tails = smoothstep(0.12, 0.3, tails);
    float cracks = smoothstep(0.05 + foot * 0.7, 0.0, net(vPosition.xz / 9.0 + wave(vPosition.xz / 4.0).yz * 0.2) * 9.0) * (1.0 - smoothstep(0.3, 1.5, foot));
    vec3 clear = mix(uSeaColor * 1.3, uIceColor * 0.42, cracks);
    vec3 iced = mix(uIceColor * snowed, mix(clear, uFrostColor * 0.85, tails), bareIce);
    // The ice along a coast is the oldest and carries the most snow, so no shore looks cut out.
    sheet = max(sheet, smoothstep(-55.0, -4.0, sea + (drifted.g - 0.5) * 50.0));
    iced = mix(iced, mix(uSeaColor * 1.4 + uIceColor * 0.2, uIceColor * 0.92, sheet), orbit * 0.85);
    skin.film = mix(skin.film, 0.0, wet);
    skin.damp *= 1.0 - wet;
    skin.snow = mix(skin.snow, mix(1.0, tails, bareIce), wet * ice);
    skin.sparkle = mix(skin.sparkle, uFeel.w, wet * ice);
    glazed = wet * ice * bareIce * (1.0 - tails);
    color = mix(color, mix(water, mix(iced, uSeaColor * 1.6, leads * 0.75), ice), wet);
    n = normalize(mix(n, up, wet * (1.0 - ice)));
  }

  // Thin cloud lies in the gaps between billows and in front of distant ones.
  float veil = 0.0;
  if (uCloudWorld > 0.5) {
    float steep = max(dot(eye, up), 0.03);
    veil = 1.0 - exp(-(0.42 + 1.2 * exp(-vGround.r * 4.0)) / (0.3 + steep));
    n = normalize(mix(n, up, veil * 0.85));
    vec3 aside = vPosition - uDeckShade.xyz;
    float edge = length(aside) / max(uDeckShade.w, 1.0);
    // Under a high star nothing casts a shadow, and only depth tells a hollow from a billow:
    // light that comes back out of it has met more cloud and taken on more of its color.
    float deep = 1.0 - smoothstep(0.08, 0.75, vGround.r + 0.5 * (texture(uNoise, planet / 5200.0).b - 0.5));
    float overhead = smoothstep(0.3, 0.75, dot(up, uStarDirection));
    // Seen whole, hollows would look like lichen. The belts stand out instead.
    float whole = smoothstep(5000.0, 22000.0, away);
    deep *= 1.0 - whole;
    color = max(mix(uPlain, color, 1.0 + 1.3 * overhead * whole), 0.0);
    color = pow(color, vec3(1.0 + 1.7 * deep * overhead)) * (1.0 - 0.3 * deep * overhead);
    color *= uDeckShade.w > 0.0 ? 1.0 - 0.5 * smoothstep(1.25, 0.55, edge) : 1.0;
  }

  Light light = lightAt(vPosition, n, open, uPlain);
  if (uCloudWorld < 0.5) light.star *= faces;
  vec3 result = uCloudWorld > 0.5 ? reflected(color, light) : groundLight(color, light, vPosition, n, eye, up, open);
  if (uLava > 0.0) result += molten(planet, vGround.b, away) * (1.0 - walls);

  if (uCloudWorld > 0.5) {
    // Cloud lets light in and scatters it on, so shaded sides glow and edges facing the star burn.
    float sine = dot(up, uStarDirection);
    vec3 arriving = uStarLight * starlightAt(altitude, sine);
    float wrap = max(0.0, (dot(n, uStarDirection) + 0.7) / 1.7);
    float thin = pow(1.0 - max(dot(n, eye), 0.0), 3.0);
    float forward = pow(max(dot(-eye, uStarDirection), 0.0), 6.0);
    result += color / PI * arriving * wrap * 0.5;
    result += arriving * color * thin * forward * 0.35;
  } else if (wet > 0.0) {
    // Small waves lean toward the eye, so real water mirrors more of the sky than a pane of glass.
    float steepness = max(dot(up, eye), 0.0);
    float calm = texture(uNoise, planet / 210.0).r * 0.6 + texture(uNoise, planet / 1300.0).g * 0.4;
    // Waves in front hide the flat backs behind them, so a rough sea never mirrors all of the sky.
    float fresnel = 0.02 + mix(0.5, 0.98, ice) * pow(1.0 - steepness, mix(5.0, 2.6 + 1.6 * calm, 1.0 - ice));
    vec3 mirrored = reflect(-eye, up);
    float sine = dot(up, uStarDirection);
    float low = pow(1.0 - max(dot(mirrored, up), 0.0), 3.0);
    vec3 sky = uStarLight * skyAt(altitude, sine) / PI * (1.0 + 0.7 * low + 1.5 * pow(max(dot(mirrored, uStarDirection), 0.0), 4.0)) + uNight;
    float shine = pow(max(dot(normalize(eye + uStarDirection), up), 0.0), mix(220.0, 60.0, ice));
    vec3 glint = uStarLight * starlightAt(altitude, sine) * shine * mix(9.0, 0.6, ice);
    result += wet * mix(1.0, mix(0.12, 0.3, glazed), ice) * fresnel * (sky + glint);
  }
  outColor = vec4(result, 1.0);
}
`;

/** Depth only, for shadow maps. */
export const TERRAIN_DEPTH_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
in vec3 position;
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
export const DEPTH_FRAGMENT = /* glsl */ `
precision highp float;
layout(location = 0) out vec4 outColor;
void main() { outColor = vec4(1.0); }
`;

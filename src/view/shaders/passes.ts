/** Full-screen passes: air, composition, glow, and the final image. */

import { AIR } from './air.ts';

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
uniform mat4 uRay; // from clip space to a direction, without the camera's position
uniform vec2 uClip; // near, far
vec3 rayAt(vec2 uv) {
  vec4 far = uRay * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  return normalize(far.xyz / far.w);
}
/** Distance along the view axis for a stored depth. */
float axisDistance(float depth) {
  float z = depth * 2.0 - 1.0;
  return 2.0 * uClip.x * uClip.y / (uClip.y + uClip.x - z * (uClip.y - uClip.x));
}
`;

/** Marches through the air once per pixel. Writes light gained and light kept. */
export const AIR_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
${AIR}
${RAY}
#define STEPS __STEPS__
#define CLOUD_STEPS __CLOUD_STEPS__
#define GLOWS 6
uniform sampler2D uDepth;
uniform vec3 uForward;
uniform highp sampler2DShadow uShadow; // four maps in one image, two by two
uniform mat4 uShadowMatrix[4];
uniform float uShadowOn;
uniform vec4 uGlow[GLOWS]; // position, softness
uniform vec3 uGlowLight[GLOWS];
uniform float uExposure;
/** Brightness, as the eye sees it, that lit haze only approaches: near the ground and from orbit. */
const vec2 GLOW_LIMIT = vec2(0.011, 0.05);
uniform float uGlowBoost;
in vec2 vUv;
layout(location = 0) out vec4 outLight;
layout(location = 1) out vec4 outKept;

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

float hazePattern(vec3 p, float height) {
  // Haze gathers in slow banks near the ground and evens out higher up.
  float bank = texture(uNoise, (p + uDrift) / vec3(5200.0, 2600.0, 5200.0)).g;
  float low = exp(-height / (uHazeHeight * 1.4));
  return mix(1.0, 0.35 + 1.3 * bank, low);
}

float farShadow(vec3 p) {
  if (uShadowOn < 0.5) return 1.0;
  vec3 at = (uShadowMatrix[3] * vec4(p, 1.0)).xyz;
  vec2 border = abs(at.xy - 0.5) * 2.0;
  float inside = 1.0 - smoothstep(0.8, 0.98, max(border.x, border.y));
  if (inside <= 0.0 || at.z >= 1.0 || at.z <= 0.0) return 1.0;
  return mix(1.0, texture(uShadow, vec3(at.xy * 0.5 + 0.5, at.z)), inside);
}

/** 0 near the ground and 1 in orbit, where small lumps of cloud would look like wool. */
float highAbove() { return smoothstep(4000.0, 22000.0, length(uEye - uCenter) - uRadius); }

/** Height of a deck's upper side, as a share of the layer. */
float deckTop(vec3 from, float high) {
  float over = smoothstep(0.4, 0.8, uCloud.x);
  vec3 q = from + uDrift * 1.3;
  float lumps = (textureLod(uNoise, q / 3900.0, 0.0).b - 0.5) * 0.5 * mix(1.0, 0.16, high)
    + (textureLod(uNoise, q / 1050.0, 0.0).g - 0.5) * 0.2 * (1.0 - high);
  return cloudField(normalize(from) * uRadius).y + lumps * mix(0.3, 1.0, over);
}

/** Clouds end in tatters. Right above the town, the map keeps its word about the gap there. */
vec2 raggedField(vec3 from, vec2 noise) {
  float free = smoothstep(700.0, 3200.0, length(from + uCenter));
  vec3 aside = vec3(noise.x - 0.5, 0.5 - noise.y, noise.y - noise.x) * 2600.0 * free;
  return cloudField(normalize(from + aside) * uRadius);
}

/** \`grain\` is the distance between samples. Detail finer than that would only flicker. */
float cloudDensity(vec3 from, float height, float grain) {
  float h = (height - uCloud.z) / (uCloud.w - uCloud.z);
  if (h <= 0.0 || h >= 1.0) return 0.0;
  vec3 q = from + uDrift * 1.3;
  vec4 lumps = textureLod(uNoise, q / 3900.0, log2(max(grain / 61.0, 1.0)));
  vec2 field = raggedField(from, lumps.rg);
  float cover = field.x;
  if (cover <= 0.0) return 0.0;
  float large = lumps.b;
  // Thick clouds tower and thin ones stay low, which gives a deck its hills.
  float over = smoothstep(0.4, 0.8, uCloud.x);
  float tall = clamp(field.y + (large - 0.5) * 0.5 * over * mix(1.0, 0.16, highAbove()), 0.12, 1.0);
  float base = 0.16 * (1.0 - large) * over;
  float shape = cover * smoothstep(base, base + 0.16, h) * smoothstep(tall, tall * mix(0.45, 0.7, over), h);
  float small = textureLod(uNoise, q / 1050.0, log2(max(grain / 16.0, 1.0))).g;
  float detail = large * 0.5 + small * 0.5;
  // Seen from orbit, small lumps would look like wool. The large shapes stay.
  detail = mix(detail, 0.62, 0.72 * smoothstep(5000.0, 24000.0, length(uEye - uCenter) - uRadius));
  return smoothstep(0.02, 0.75, shape * 1.2 - (1.0 - detail) * 0.42) * uCloud.y;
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
  for (int g = 0; g < GLOWS; g++) {
    float weight = dot(uGlowLight[g], vec3(0.333));
    townAt += (uGlow[g].xyz - uCenter) * weight;
    townLight += uGlowLight[g];
    sum += weight;
  }
  if (sum > 0.0) townAt /= sum;
}

Cloud marchCloud(vec3 from, vec3 ray, float t0, float t1, float cosine) {
  Cloud cloud;
  cloud.at = t0;
  cloud.light = vec3(0.0);
  cloud.kept = 1.0;
  if (t1 <= t0) return cloud;
  float dt = (t1 - t0) / float(CLOUD_STEPS);
  float sum = 0.0;
  float weight = 0.0;
  float phase = mix(lobe(0.72, cosine), lobe(-0.2, cosine), 0.35);
  float soft = mix(lobe(0.3, cosine), 1.0 / (4.0 * PI), 0.5);
  // The steps are too coarse to see the slopes of a deck, so they come from its shape directly.
  float slopes = 1.0;
  float high = highAbove();
  float over = smoothstep(0.35, 0.7, uCloud.x);
  if (length(uEye - uCenter) - uRadius > uCloud.w) {
    vec3 q = from + ray * mix(t0, t1, 0.25);
    vec3 up = normalize(q);
    float sine = dot(up, uStarDirection);
    vec3 side = uStarDirection - up * sine;
    float leaning = length(side);
    if (leaning > 0.02 && sine > -0.2) {
      side /= leaning;
      float e = mix(170.0, 900.0, high);
      float rise = (deckTop(q + side * e, high) - deckTop(q - side * e, high)) / (2.0 * e);
      float wide = (deckTop(q + side * e * 3.2, high) - deckTop(q - side * e * 3.2, high)) / (6.4 * e);
      float tall = mix(1000.0, 3400.0, high);
      float tilt = -(rise * 0.6 + wide) * tall;
      slopes = mix(1.0, clamp(1.0 + tilt * leaning / max(sine, 0.25), 0.34, 1.6), max(high, over));
    }
    // The low parts of a deck lie deeper in the air and in the shade of the rest.
    slopes *= mix(1.0, 0.66 + 0.42 * smoothstep(0.2, 0.95, deckTop(q, high)), over);
    slopes *= 1.0 + over * high * clamp(cloudRelief(q) * 1.9, -0.45, 0.3);
  }
  for (int i = 0; i < CLOUD_STEPS; i++) {
    float t = t0 + (float(i) + 0.5) * dt;
    vec3 p = from + ray * t;
    float r = length(p);
    float height = r - uRadius;
    float density = cloudDensity(p, height, dt);
    if (density <= 1e-7) continue;
    vec3 up = p / r;
    float sine = dot(up, uStarDirection);
    // How much cloud lies between here and the star.
    float shade = 0.0;
    float reach = (uCloud.w - uCloud.z) * 0.35;
    for (int k = 1; k <= 3; k++) {
      vec3 q = p + uStarDirection * reach * float(k) * 0.8;
      shade += cloudDensity(q, length(q) - uRadius, reach) * reach * 0.8;
    }
    vec3 direct = uStarLight * starlightAt(height, sine);
    // Two terms stand for light that crossed the cloud once and light that bounced around in it.
    vec3 lit = direct * slopes * (phase * exp(-shade) + soft * 0.9 * exp(-shade * 0.22));
    float h = clamp((height - uCloud.z) / (uCloud.w - uCloud.z), 0.0, 1.0);
    vec3 around = uStarLight * uSkyShade * skyAt(height, sine) / PI * (0.45 + 0.75 * h) + uNight * (0.5 + 0.7 * h);
    float kept = exp(-density * dt);
    // Lamps shine into the clouds above the town, so it can be found under a closed deck.
    vec3 gap = p - townAt;
    vec3 below = townLight * (TOWN_IN_CLOUD * uGlowBoost) / (dot(gap, gap) + 250000.0);
    vec3 gained = uCloudColor * (lit + around * 0.55 + below) * (1.0 - kept) * cloud.kept;
    cloud.light += gained;
    sum += t * cloud.kept * (1.0 - kept);
    weight += cloud.kept * (1.0 - kept);
    cloud.kept *= kept;
    if (cloud.kept < 0.01) break;
  }
  if (weight > 0.0) cloud.at = sum / weight;
  return cloud;
}

/** How early clouds form at a place, with tatters finer than the map, both from 0 to 1. */
float deckValue(vec3 d) {
  vec3 q = d * uRadius + uDrift * 1.3;
  vec4 wide = textureLod(uNoise, q / 5600.0, 0.0);
  float fine = textureLod(uNoise, q / 1500.0, 0.0).r;
  return textureLod(uCloudMap, cloudPlace(d), 0.0).r + (wide.r - 0.5) * 0.17 + (wide.g - 0.5) * 0.07 + (fine - 0.5) * 0.075;
}
/** Height of the deck, from 0 to 1. Its hills follow the flow of the map, not the finer noise. */
float deckHeight(vec3 d) {
  vec2 at = cloudPlace(d);
  float n = textureLod(uCloudMap, at, 0.0).r;
  float x = clamp((n - 1.0 + uCloud.x) / max(uCloud.x, 0.2), 0.0, 1.0);
  float rise = (n - textureLod(uCloudMap, at, 4.0).r) + 0.8 * (n - textureLod(uCloudMap, at, 5.5).r);
  vec3 q = d * uRadius + uDrift * 1.3;
  float rough = textureLod(uNoise, q / 3100.0, 0.0).r + 0.4 * textureLod(uNoise, q / 1100.0, 0.0).g - 0.7;
  // Seen whole, cumulus is too small to tell. Only its unrest at the borders of a deck shows.
  return clamp(0.62 * sqrt(x) + 0.8 * rise + 0.1 * rough * (1.25 - x), 0.0, 1.2);
}

/**
 * The weather from orbit, in two layers that answer the light separately. Below lies a deck with
 * hills, which throw shadows on it. Above it, ice blows off the highest clouds and is drawn out
 * along the flow. That veil still catches the star when the deck under it has lost it.
 */
Cloud marchOrbit(vec3 from, vec3 ray, float t1, float cosine) {
  Cloud cloud;
  cloud.at = 1e8;
  cloud.light = vec3(0.0);
  cloud.kept = 1.0;
  float middle = mix(uCloud.z, uCloud.w, 0.5);
  vec2 hit = sphere(from, ray, uRadius + middle);
  if (hit.x > hit.y || hit.x <= 0.0 || hit.x >= t1) return cloud;
  cloud.at = hit.x;
  vec3 d = normalize(from + ray * hit.x);
  float sine = dot(d, uStarDirection);
  float edge = 1.0 - uCloud.x;
  float value = deckValue(d);
  float cover = smoothstep(edge - 0.02, edge + 0.13, value);
  float own = deckHeight(d);

  vec3 side = uStarDirection - d * sine;
  float leaning = max(length(side), 1e-3);
  side /= leaning;
  const float TALL = 1500.0;
  float climb = max(sine, 0.0) / leaning;
  float hidden = 0.0;
  float reach = min(TALL / max(climb, 0.14), 5200.0);
  for (int k = 1; k <= 8; k++) {
    float s = reach * pow(float(k) / 8.0, 1.6);
    float rise = (deckHeight(normalize(d + side * s / uRadius)) - own) * TALL;
    hidden = max(hidden, (rise - s * climb) / (70.0 + 0.1 * s));
  }
  float shade = 1.0 - 0.9 * smoothstep(0.0, 1.0, hidden);
  float e = 130.0 / uRadius;
  float slope = (deckHeight(normalize(d + side * e)) - deckHeight(normalize(d - side * e))) * TALL / 260.0;
  float facing = clamp((sine - slope * leaning * 0.7) / sqrt(1.0 + slope * slope * 0.5), 0.0, 1.0);
  // Deep places see less of the sky than hills do.
  float low = cloudRelief(d);
  float free = clamp(0.86 + 1.7 * low, 0.35, 1.2);
  float solid = 1.0 - exp(-0.45 * uCloud.y * (uCloud.w - uCloud.z));
  // Thick smog above it blurs whatever lies below.
  cover *= solid * mix(1.0, 0.2, smoothstep(1.0, 4.0, uHaze.g * uHazeHeight));

  vec3 star = uStarLight * starlightAt(uCloud.w, sine);
  vec3 filled = (uStarLight * skyAt(uCloud.w, sine) * 0.9 + star * max(sine, 0.0) * 0.2) * uSkyShade * free / PI;
  vec3 lit = star * (0.86 * facing * shade + 0.1 * max(sine, 0.0)) * free / PI;
  vec3 gap = d * (uRadius + middle) - townAt;
  vec3 below = townLight * (TOWN_IN_CLOUD * uGlowBoost) / (dot(gap, gap) + 250000.0);
  vec3 deck = uCloudColor * (lit + filled + uNight * 0.8 + below);
  cloud.light = deck * cover;
  cloud.kept = 1.0 - cover;

  // The flow runs along the lines of equal value of the map.
  vec2 at = cloudPlace(d);
  vec2 step_ = vec2(3.0 / 1024.0, 3.0 / 512.0);
  float east = textureLod(uCloudMap, at + vec2(step_.x, 0.0), 2.0).r - textureLod(uCloudMap, at - vec2(step_.x, 0.0), 2.0).r;
  float north = textureLod(uCloudMap, at + vec2(0.0, step_.y), 2.0).r - textureLod(uCloudMap, at - vec2(0.0, step_.y), 2.0).r;
  vec3 pole = vec3(uTurn[0].y, uTurn[1].y, uTurn[2].y);
  vec3 toEast = normalize(cross(pole, d) + vec3(1e-4));
  vec3 flow = -toEast * north + cross(d, toEast) * east;
  float speed = length(flow);
  flow = speed > 1e-4 ? flow / speed : toEast;
  float streak = 0.0;
  for (int i = -3; i <= 3; i++) {
    vec3 q = d * uRadius + flow * float(i) * 210.0;
    streak += textureLod(uNoise, q / 2300.0, 0.0).r * 0.6 + textureLod(uNoise, q / 900.0 + 0.3, 0.0).g * 0.4;
  }
  streak /= 7.0;
  float source = textureLod(uCloudMap, cloudPlace(normalize(d - flow * 0.05)), 3.0).r;
  float veil = smoothstep(edge + 0.02, 1.0, source) * smoothstep(0.38, 0.66, streak) * 0.5 * solid;
  vec3 high = uStarLight * starlightAt(uCloud.w * 2.4, sine) * (0.3 * smoothstep(-0.12, 0.35, sine) + 0.55 * max(sine, 0.0)) / PI;
  high += uStarLight * uSkyShade * skyAt(uCloud.w, sine) * 0.5 / PI + uNight * 0.6;
  cloud.light = cloud.light * (1.0 - veil) + high * veil;
  cloud.kept *= 1.0 - veil;
  return cloud;
}

void main() {
  vec3 ray = rayAt(vUv);
  float depth = texture(uDepth, vUv).r;
  bool open = depth >= 1.0;
  float reach = open ? 1e7 : axisDistance(depth) / dot(ray, uForward);
  vec3 from = uEye - uCenter;
  vec2 shell = sphere(from, ray, uRadius + uAirTop);
  float t0 = max(shell.x, 0.0);
  float t1 = min(shell.y, reach);
  vec3 light = vec3(0.0);
  vec3 kept = vec3(1.0);
  // Distances are stored in units of 4 m, so that they fit into 16 bits.
  float stored = open ? 65000.0 : min(reach * 0.25, 60000.0);
  outLight = vec4(0.0, 0.0, 0.0, stored);
  outKept = vec4(1.0);
  // Above thick smog floats one more, thinner layer. Only its gas scatters, so it is blue.
  float fog = uHaze.g * uHazeHeight;
  float orbit = highAbove();
  vec3 apart = vec3(0.0);
  if (orbit > 0.0 && fog > 1.0 && uCloudWorld < 0.5) {
    float b = dot(from, ray);
    vec3 nearest = from - ray * b;
    float pass_ = length(nearest) - uRadius;
    float line = (pass_ - uAirTop * 1.04) / (uAirTop * 0.045);
    float lit = dot(normalize(nearest), uStarDirection);
    if (b < 0.0) apart = uStarLight * uGas / max(uGas.b, 1e-9) * vec3(1.9, 0.95, 0.9) * orbit * smoothstep(1.0, 4.0, fog)
      * exp(-line * line) * smoothstep(-0.25, 0.5, lit) * 0.045;
  }
  outLight.rgb = apart;
  if (t1 <= t0) return;

  float cosine = dot(ray, uStarDirection);
  vec3 phaseHaze = hazePhase(cosine);
  float phaseGas = 3.0 / (16.0 * PI) * (1.0 + cosine * cosine);

  // The ray can cross the cloud layer twice: near the eye and again beyond the horizon.
  Cloud first;
  Cloud second;
  Cloud far_;
  first.at = 1e8; first.light = vec3(0.0); first.kept = 1.0;
  second = first;
  far_ = first;
  if (uCloud.x > 0.0) {
    gatherTown();
    // Seen edge-on from orbit, the layer is thinner than a pixel and would break into dashes.
    float across = dot(from, ray);
    float lowest = sqrt(max(dot(from, from) - across * across, 0.0)) - uRadius;
    float limb = across < 0.0 ? smoothstep(-400.0, 300.0, lowest)
      * smoothstep(4000.0, 16000.0, length(from) - uRadius) : 0.0;
    if (orbit > 0.0 && uCloudWorld < 0.5) far_ = marchOrbit(from, ray, t1, cosine);
    vec2 outer = orbit < 1.0 || uCloudWorld > 0.5 ? sphere(from, ray, uRadius + uCloud.w) : vec2(1.0, -1.0);
    vec2 inner = sphere(from, ray, uRadius + uCloud.z);
    if (outer.y > 0.0 && outer.x < outer.y) {
      float a0 = max(outer.x, 0.0);
      float a1 = min(inner.x < inner.y && inner.x > 0.0 ? inner.x : (inner.x < inner.y && inner.y > 0.0 ? -1.0 : outer.y), t1);
      a1 = min(a1, a0 + 26000.0);
      if (a1 > a0) first = marchCloud(from, ray, a0, a1, cosine);
      if (inner.x < inner.y && inner.y > 0.0) {
        float b0 = inner.y;
        float b1 = min(min(outer.y, t1), b0 + 26000.0);
        if (b1 > b0) second = marchCloud(from, ray, b0, b1, cosine);
      }
      first.light *= 1.0 - 0.85 * limb;
      first.kept = mix(first.kept, 1.0, 0.85 * limb);
      second.light *= 1.0 - 0.85 * limb;
      second.kept = mix(second.kept, 1.0, 0.85 * limb);
    }
  }

  if (far_.kept < 1.0) {
    first.light = mix(first.light, far_.light, orbit);
    first.kept = mix(first.kept, far_.kept, orbit);
    first.at = first.at < 1e7 ? mix(first.at, far_.at, orbit) : far_.at;
  }

  // Slow winds sort smog by latitude: faint belts, and a darker hood over one pole.
  vec3 albedo = uHazeAlbedo;
  if (orbit > 0.0 && fog > 1.0) {
    vec3 d = normalize(from + ray * max(sphere(from, ray, uRadius + uHazeHeight * 2.0).x, t0));
    float along = dot(vec3(uTurn[0].y, uTurn[1].y, uTurn[2].y), d);
    float wave = (texture(uNoise, d * 0.4).r - 0.5) * 0.12;
    float belts = 0.45 * sin((along + wave) * 9.0 + 1.0) + 0.3 * sin((along + wave * 1.5) * 21.0) + 0.55 * along;
    float hood = smoothstep(0.74, 0.86, along + wave * 0.5);
    albedo = pow(uHazeAlbedo, vec3(1.0 + orbit * clamp(0.5 * belts + 1.1 * hood + 0.85, 0.2, 2.2)));
  }

  // Steps crowd near an eye inside the air and spread evenly for an eye outside it.
  float height0 = length(from) - uRadius;
  float crowd = mix(2.1, 1.0, smoothstep(0.15, 1.0, height0 / uAirTop));
  float before = 0.0;
  vec3 along[STEPS + 1];
  along[0] = kept;
  for (int i = 0; i < STEPS; i++) {
    float after = pow(float(i + 1) / float(STEPS), crowd);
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
    vec3 gas = uGas * exp(-height / uGasHeight);
    vec3 haze = uHaze * exp(-height / uHazeHeight) * hazePattern(site, height);
    vec3 lost = max(gas + haze, vec3(1e-9));
    vec3 dust = haze * albedo;
    vec3 direct = starlightAt(height, sine) * farShadow(site);
    vec3 many = scatteredAt(height, sine) * uAirShade;
    // What haze throws straight on is neither scattered nor lost.
    vec3 straight = dust * 0.75 * uHazeForward;
    vec3 source = uStarLight * (direct * (gas * phaseGas + dust * phaseHaze)
      + many * (gas + dust - straight) / max(lost - straight, vec3(1e-12)) * lost);
    source += uNight * (gas + haze * dot(uHazeAlbedo, vec3(0.333))) * 0.42;
    vec3 stay = exp(-lost * dt);
    vec3 gained = source * (1.0 - stay) / lost;

    // A cloud inside this step splits it in two.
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
    } else {
      light += kept * gained;
      kept *= stay;
    }
    along[i + 1] = kept;
  }

  // The colony lights the air around it. For one lamp the sum along a ray has a closed form.
  vec3 glow = vec3(0.0);
  for (int g = 0; g < GLOWS; g++) {
    if (dot(uGlowLight[g], vec3(1.0)) <= 0.0) continue;
    vec3 to = uGlow[g].xyz - uEye;
    float b = dot(to, ray);
    float h = sqrt(max(dot(to, to) - b * b, 0.0) + uGlow[g].w * uGlow[g].w);
    float sum = (atan((t1 - b) / h) - atan((t0 - b) / h)) / h;
    float height = max(length(uGlow[g].xyz - uCenter) - uRadius, 0.0);
    vec3 scatter = uGas * exp(-height / uGasHeight) + uHaze * uHazeAlbedo * exp(-height / uHazeHeight);
    // Even clear air gets a trace, so that a settlement never looks cut out.
    scatter = max(scatter, vec3(2.5e-5) * smoothstep(0.0, 6e-6, dot(scatter, vec3(0.333))));
    float place = pow(clamp((b - t0) / max(t1 - t0, 1.0), 0.0, 1.0), 1.0 / crowd) * float(STEPS);
    int k = int(place);
    vec3 way = mix(along[min(k, STEPS)], along[min(k + 1, STEPS)], fract(place));
    // Dust and gas swallow what is thrown far, so the night beyond the town stays blue.
    float far = h / (150.0 + 0.13 * length(to));
    glow += uGlowLight[g] * scatter * sum / (4.0 * PI) * way * uGlowBoost / (1.0 + far * far);
  }
  // The eye gets used to a bright town. Without this, a large one would drown in its own haze.
  // Down in the haze, a halo as bright as from orbit would turn the whole blue night brown.
  // From orbit the town is a point of light, and its halo stays small.
  float above = length(uEye - uCenter) - uRadius;
  float limit = mix(GLOW_LIMIT.x, GLOW_LIMIT.y, smoothstep(800.0, 7000.0, above));
  limit = mix(limit, 0.018, smoothstep(6e4, 6e5, above));
  light += glow / (1.0 + dot(glow, vec3(0.333)) * uExposure / limit);

  outLight = vec4(light + apart, stored);
  outKept = vec4(kept, 1.0);
}
`;

/** The image of the air, and how to read it for something that stands in the middle of it. */
export const NEAR_AIR = /* glsl */ `
uniform sampler2D uAirLight;
uniform sampler2D uAirKept;
uniform vec2 uAirSize;
/** What the air in front of something close adds and lets through, guessed from a longer path. */
void shorten(inout vec3 light, inout vec3 kept, float far, float near) {
  float length = min(far, 2000.0); // 8 km, in units of 4 m
  if (near >= length * 0.85) return;
  vec3 all = clamp(kept, 1e-4, 0.9999);
  vec3 some = pow(all, vec3(near / length));
  light *= (1.0 - some) / (1.0 - all);
  kept = some;
}
`;

/** Joins the scene and the air, and draws the star. */
export const COMPOSE_FRAGMENT = /* glsl */ `
precision highp float;
${RAY}
uniform sampler2D uScene;
uniform sampler2D uDepth;
uniform vec3 uForward;
uniform vec3 uStarDirection;
uniform vec3 uStarDisc;
uniform float uStarRadius;
uniform float uStars;
uniform vec3 uGalaxy; // square to the disc of the galaxy
uniform highp sampler3D uNoise;
in vec2 vUv;
layout(location = 0) out vec4 outColor;

${NEAR_AIR}
void main() {
  vec4 scene = texture(uScene, vUv);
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
  float own = depth >= 1.0 ? 65000.0 : min(axisDistance(depth) / dot(ray, uForward) * 0.25, 60000.0);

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

  float solid = clamp(scene.a, 0.0, 1.0);
  vec3 color = scene.rgb * mix(skyKept, solidKept, solid);
  color += solidLight * solid + skyLight.rgb * (1.0 - solid);

  if (solid < 1.0 && uStars > 0.0) {
    // Stars too faint to count, seen through lanes of dust. Brightest toward the galaxy's middle.
    float off = dot(ray, uGalaxy);
    vec3 middle = normalize(cross(uGalaxy, vec3(0.21, 0.9, 0.4)));
    float toward = 0.5 + 0.5 * dot(ray, middle);
    vec4 wide = texture(uNoise, ray * 0.47);
    vec4 fine = texture(uNoise, ray * 1.35);
    float width = 0.13 + 0.1 * toward * toward;
    float band = exp(-off * off / (width * width)) * (0.35 + 0.65 * toward);
    float lanes = smoothstep(0.3, 0.75, wide.r * 0.55 + fine.r * 0.45 + 2.2 * abs(off));
    vec3 milk = mix(vec3(0.62, 0.72, 1.0), vec3(1.0, 0.84, 0.66), toward * exp(-off * off * 60.0));
    vec3 sky = milk * band * mix(0.12, 1.0, lanes) * (0.6 + 0.8 * fine.g) * 0.0052;
    // Dust between the planets glows along their common path, brightest beside the star.
    if (uStarRadius > 0.0) {
      vec3 to = ray - uStarDirection;
      float above = dot(to, normalize(vec3(-0.25, 0.93, 0.28)));
      float away = sqrt(max(dot(to, to) + 6.0 * above * above, 1e-6));
      sky += uStarDisc / max(max(uStarDisc.r, uStarDisc.g), 1e-6) * vec3(0.026, 0.0215, 0.0155) * exp(-away / 0.15);
    }
    color += sky * uStars * skyKept * (1.0 - solid);
  }

  if (uStarRadius > 0.0 && solid < 1.0) {
    float angle = acos(clamp(dot(ray, uStarDirection), -1.0, 1.0));
    float width = max(fwidth(angle), 1e-5);
    float disc = 1.0 - smoothstep(uStarRadius - width, uStarRadius + width, angle);
    float limb = sqrt(max(0.0, 1.0 - pow(min(angle / uStarRadius, 1.0), 2.0)));
    color += uStarDisc * disc * (0.55 + 0.45 * limb) * skyKept * (1.0 - solid);
  }
  outColor = vec4(color, 1.0);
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
layout(location = 0) out vec4 outColor;

/** Radius of the disc in pixels, and the distance of what is there. */
vec2 discAt(vec2 uv) {
  float depth = textureLod(uDepth, uv, 0.0).r;
  float away = depth >= 1.0 ? 1e9 : axisDistance(depth);
  return vec2(min(uLens.x * abs(1.0 / away - uLens.y), uLens.z), away);
}
void main() {
  vec3 sharp = texture(uImage, vUv).rgb;
  vec2 own = discAt(vUv);
  vec2 texel = 1.0 / vec2(textureSize(uImage, 0));
  // Most of a picture is in focus. There, only something near that spreads this far matters.
  float widest = own.x;
  for (int i = 0; i < 8; i++) {
    float turn = float(i) * 2.3999632;
    widest = max(widest, discAt(vUv + vec2(cos(turn), sin(turn)) * texel * uLens.z * (0.35 + 0.65 * float(i) / 7.0)).x);
  }
  if (widest < 0.7) { outColor = vec4(sharp, 1.0); return; }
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
  outColor = vec4(sum / count, 1.0);
}
`;

/** Halves an image with a wide, stable filter. */
export const DOWN_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uImage;
uniform vec2 uTexel;
uniform float uLimit;
in vec2 vUv;
layout(location = 0) out vec4 outColor;
vec3 at(float x, float y) {
  return min(texture(uImage, vUv + vec2(x, y) * uTexel).rgb, vec3(uLimit));
}
void main() {
  vec3 center = at(0.0, 0.0);
  vec3 inner = at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0);
  vec3 cross_ = at(-2.0, 0.0) + at(2.0, 0.0) + at(0.0, -2.0) + at(0.0, 2.0);
  vec3 corner = at(-2.0, -2.0) + at(2.0, -2.0) + at(-2.0, 2.0) + at(2.0, 2.0);
  outColor = vec4(center * 0.125 + inner * 0.125 + cross_ * 0.0625 + corner * 0.03125, 1.0);
}
`;

export const UP_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uImage;
uniform sampler2D uBelow;
uniform vec2 uTexel;
uniform float uSpread;
in vec2 vUv;
layout(location = 0) out vec4 outColor;
vec3 at(float x, float y) { return texture(uBelow, vUv + vec2(x, y) * uTexel).rgb; }
void main() {
  vec3 wide = at(0.0, 0.0) * 4.0
    + (at(-1.0, 0.0) + at(1.0, 0.0) + at(0.0, -1.0) + at(0.0, 1.0)) * 2.0
    + at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0);
  outColor = vec4(mix(texture(uImage, vUv).rgb, wide / 16.0, uSpread), 1.0);
}
`;

/** Brings the light into the range of a screen. */
export const DEVELOP_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uImage;
uniform sampler2D uGlowImage;
uniform float uExposure;
uniform float uGlowShare;
uniform float uContrast; // more from orbit, where no air lies in between
uniform float uPivot; // brightness that the contrast leaves as it is
uniform vec3 uDeep; // what the darkest tones lean to
in vec2 vUv;
layout(location = 0) out vec4 outColor;

/** A soft shoulder that keeps hue, with highlights that lose color only near white. */
vec3 develop(vec3 c) {
  float peak = max(max(c.r, c.g), max(c.b, 1e-6));
  float mapped = peak < 0.55 ? peak : 0.55 + 0.45 * (1.0 - exp(-(peak - 0.55) / 0.45));
  vec3 kept = c * (mapped / peak);
  vec3 each = mix(c, 1.0 - exp(-c * 1.15), smoothstep(0.35, 0.9, c));
  float over = smoothstep(0.55, 6.0, peak);
  return mix(kept, vec3(mapped), over * 0.72) * 0.75 + min(each, vec3(1.0)) * 0.25;
}
vec3 encode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  vec3 color = mix(texture(uImage, vUv).rgb, texture(uGlowImage, vUv).rgb, uGlowShare);
  color *= uExposure;
  float light = dot(color, vec3(0.25, 0.6, 0.15));
  color = mix(vec3(light), color, 1.0 + (uContrast - 1.0) * 0.8);
  color = max(color, 0.0) * pow(max(light, 1e-5) / uPivot, uContrast - 1.0);
  // Film keeps a color where there is hardly any light, and so do eyes. Gray shadows look dead.
  light = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(color, light * uDeep, 0.35 * smoothstep(0.14, 0.0, light));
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

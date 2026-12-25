/** Shared shader code: reading the air tables, and the light at any point. */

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
uniform sampler2D uTransmittance;
uniform sampler2D uScatter;
uniform sampler2D uSky;
uniform highp sampler3D uNoise;
uniform vec3 uDrift;
uniform vec4 uCloud; // coverage, optical depth per meter, base, top
uniform vec3 uCloudColor;
uniform float uCloudWorld;
uniform sampler2D uCloudMap;
uniform float uCloudTurn;
uniform vec3 uTurn[3]; // the planet's own axes, so that patterns stay with the planet

const float PI = 3.14159265;
const float LOWEST_SINE = -0.5;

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
  uv = (uv * vec2(159.0, 47.0) + 0.5) / vec2(160.0, 48.0);
  return texture(uTransmittance, uv).rgb * clear;
}

vec3 scatteredAt(float height, float sine) {
  vec2 uv = vec2((sine - LOWEST_SINE) / (1.0 - LOWEST_SINE), sqrt(clamp(height / uAirTop, 0.0, 1.0)));
  uv = (clamp(uv, 0.0, 1.0) * vec2(31.0, 19.0) + 0.5) / vec2(32.0, 20.0);
  return texture(uScatter, uv).rgb;
}

/** Light of the whole sky on level ground, per unit of starlight. */
vec3 skyAt(float height, float sine) {
  vec2 uv = vec2(
    (sine - LOWEST_SINE) / (1.0 - LOWEST_SINE),
    sqrt(clamp(height / (uAirTop * 0.6), 0.0, 1.0))
  );
  uv = (clamp(uv, 0.0, 1.0) * vec2(47.0, 7.0) + 0.5) / vec2(48.0, 8.0);
  return texture(uSky, uv).rgb;
}

float lobe(float g, float cosine) {
  return (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * cosine, 1.5));
}
vec3 hazePhase(float cosine) {
  float back = 0.18 * lobe(-0.25, cosine);
  return vec3(
    0.82 * lobe(uHazeForward.r, cosine) + back,
    0.82 * lobe(uHazeForward.g, cosine) + back,
    0.82 * lobe(uHazeForward.b, cosine) + back
  );
}

uniform vec4 uGaze; // x and z of what the picture is about, radius of the gap above it, how broken the clouds are
/**
 * Where clouds are broken, their shade leaves patches of light on the ground. One of them lies
 * where the eye goes, and the others lie far apart. 1 in the light, 0 in the shade.
 */
float cloudGap(vec2 at, float height) {
  if (uGaze.w <= 0.0) return 1.0;
  vec2 from = at - uGaze.xy;
  float away = length(from);
  float rough = textureLod(uNoise, vec3(at / 61.0, 0.31), 0.0).r - 0.5 + 0.4 * (textureLod(uNoise, vec3(at / 17.0, 0.77), 0.0).g - 0.5);
  float here = smoothstep(uGaze.z * 1.25, uGaze.z * 0.8, away + rough * uGaze.z * 0.8);
  float others = smoothstep(0.7, 0.8, textureLod(uNoise, vec3(at / 1900.0, 0.43), 0.0).g) * smoothstep(uGaze.z * 4.0, uGaze.z * 12.0, away);
  // The picture shows the shade of its own clouds from higher up.
  float low = uGaze.w * (1.0 - smoothstep(300.0, 900.0, height)) * (1.0 - smoothstep(2600.0, 5200.0, away));
  return mix(1.0, max(here, others), low);
}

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

/**
 * Cloud cover over a point on the ground, seen from the planet's center, and how high the
 * clouds tower there, both from 0 to 1.
 */
vec2 cloudField(vec3 onSphere) {
  if (uCloud.x <= 0.0) return vec2(0.0);
  float n = textureLod(uCloudMap, cloudPlace(onSphere), 0.0).r;
  float edge = 1.0 - uCloud.x;
  // The map is spread evenly between 0 and 1, so the cover matches the parameter.
  // Thin veils surround thick cores.
  float cover = smoothstep(edge - 0.06, edge + 0.4, n);
  // The thickest clouds close the last gaps. Left open, they would end like torn paper.
  float closed = smoothstep(0.98, 0.998, uCloud.x);
  cover = mix(cover, 1.0, closed);
  // A closed deck covers everything, so only its hills and valleys tell where the weather is.
  float over = smoothstep(0.4, 0.8, uCloud.x);
  float top = mix(0.3 + 0.7 * cover, 0.22 + 0.78 * smoothstep(edge * 0.8, 1.0, n), over);
  return vec2(cover, mix(top, 0.8 + 0.2 * top, closed));
}
`;

/** The lay of the land around the settlement, for things that have to follow it. */
export const LAY = /* glsl */ `
uniform sampler2D uLay; // height of the ground, and height above the sea
uniform float uLayHalf; // half the width that it covers, or 0
float layAt(vec2 at, float otherwise) {
  if (uLayHalf <= 0.0 || max(abs(at.x), abs(at.y)) >= uLayHalf) return otherwise;
  return texture(uLay, at / uLayHalf * 0.5 + 0.5).r;
}
/** Height above the sea, smooth enough that the water's edge is one even line. */
float seaAt(vec2 at, float otherwise) {
  float rim = max(abs(at.x), abs(at.y)) / max(uLayHalf, 1.0);
  if (uLayHalf <= 0.0 || rim >= 0.97) return otherwise;
  // A cubic B-spline, read as four taps between texels.
  vec2 size = vec2(textureSize(uLay, 0));
  vec2 q = (at / uLayHalf * 0.5 + 0.5) * size - 0.5;
  vec2 f = fract(q);
  q -= f;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 low = w0 + w1;
  vec2 a = (q - 0.5 + w1 / low) / size;
  vec2 b = (q + 1.5 + w3 / (1.0 - low)) / size;
  float smoothed = mix(
    mix(texture(uLay, b).g, texture(uLay, vec2(a.x, b.y)).g, low.x),
    mix(texture(uLay, vec2(b.x, a.y)).g, texture(uLay, a).g, low.x), low.y);
  smoothed = clamp(smoothed, -2.92, 2.92);
  return mix(smoothed / (1.0 - abs(smoothed) / 3.0), otherwise, smoothstep(0.8, 0.97, rim));
}
`;

/** Everything that lights a surface: star, sky, night, and the colony itself. */
export const LIGHT = /* glsl */ `
uniform highp sampler2DShadow uShadow; // four maps in one image, two by two
uniform mat4 uShadowMatrix[4];
uniform vec4 uShadowTexel; // size of one shadow texel in meters, per map
uniform float uShadowOn;
uniform float uShadowStep;
uniform sampler2D uPools;
uniform vec4 uPoolArea; // center x, center z, half width, unused
uniform vec3 uWindowLight; // light that a lit window gives off
uniform vec4 uLampPosition; // xyz, strength
uniform mat4 uLampMatrix;
uniform highp sampler2DShadow uLampShadow; // through the window on the left, the room on the right
uniform mat4 uLampBackMatrix; // the same lamp, looking into its room
uniform vec4 uLampFloor; // middle of the light that falls on the ground, and how much there is
${LAY}
/** Height above the ground near the settlement. Nothing lies below a deck in the clouds. */
float aboveGround(vec3 p) {
  return uLayHalf > 0.0 ? max(p.y - layAt(p.xz, p.y), 0.0) : p.y < -30.0 ? 60.0 : max(p.y, 0.0);
}

/** Place in the image of one of the four maps of the star. */
vec3 onShadow(int map, vec3 at) {
  return vec3((at.xy + vec2(map & 1, map >> 1)) * 0.5, at.z);
}

float tap(int map, vec3 at, float texel) {
  at = onShadow(map, at);
  texel *= 0.5;
  float sum = 0.0;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++)
      sum += texture(uShadow, vec3(at.xy + vec2(x, y) * texel, at.z));
  return sum / 9.0;
}

/** The same over a wider area, for the map that the eye comes closest to. */
float tapWide(int map, vec3 at, float texel) {
  at = onShadow(map, at);
  texel *= 0.5;
  float sum = 0.0;
  for (int y = -2; y <= 2; y++)
    for (int x = -2; x <= 2; x++)
      sum += texture(uShadow, vec3(at.xy + vec2(x, y) * texel * 1.15, at.z));
  return sum / 25.0;
}

/** Share of direct starlight at a point. Maps are fixed to the settlement, never to the camera. */
float starShadow(vec3 p, vec3 n) {
  if (uShadowOn < 0.5) return 1.0;
  float lit = 0.0;
  float open = 1.0;
  float facing = max(dot(n, uStarDirection), 0.0);
  float slant = sqrt(1.0 - facing * facing);
  for (int i = 0; i < 4; i++) {
    float size = uShadowTexel[i];
    // Lifted so far that no tap of the filter can reach the ground's own depth.
    vec3 q = p + n * size * (0.6 + (i == 0 ? 3.1 : 1.9) * slant);
    vec3 at = (uShadowMatrix[i] * vec4(q, 1.0)).xyz;
    vec2 border = abs(at.xy - 0.5) * 2.0;
    float inside = 1.0 - smoothstep(0.82, 0.97, max(border.x, border.y));
    if (inside <= 0.0 || at.z <= 0.0 || at.z >= 1.0) continue;
    float texel = uShadowStep;
    float s = i == 0 ? tapWide(i, at, texel) : tap(i, at, texel);
    lit += s * inside * open;
    open *= 1.0 - inside;
    if (open < 0.01) break;
  }
  // Beyond all maps, nothing is known to stand in the way.
  return lit + open;
}

/** Reads one of the two maps of the target room's lamp. */
float lampTap(float map, vec3 at) {
  return texture(uLampShadow, vec3((clamp(at.x, 0.0005, 0.9995) + map) * 0.5, at.yz));
}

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
      vec3 tapAt = vec3(q.xy + mat2(1.0, 0.2, -0.2, 1.0) * vec2(x, y) * spread, q.z - 0.003);
      sum += lampTap(front ? 0.0 : 1.0, tapAt);
    }
  return sum / 25.0;
}

/** Light of the target room's lamp that falls out through its window. */
float lampReach(vec3 p, vec3 n) {
  if (uLampPosition.w <= 0.0) return 0.0;
  vec3 away = uLampPosition.xyz - p;
  float d2 = dot(away, away);
  if (d2 > 3600.0) return 0.0;
  vec4 at = uLampMatrix * vec4(p + n * 0.02, 1.0);
  if (at.w <= 0.0) return 0.0;
  vec3 q = at.xyz / at.w;
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return 0.0;
  // The lamp has a size, so shadows soften with distance.
  // Farther apart than two texels, the taps would leave stripes.
  float spread = min(0.0009 + 0.00016 * sqrt(d2), 0.0021);
  float sum = 0.0;
  for (int y = -2; y <= 2; y++)
    for (int x = -2; x <= 2; x++)
      // Turned by a fifth, so that no two taps meet a straight edge at once and leave stripes.
      sum += lampTap(0.0, vec3(q.xy + mat2(1.0, 0.2, -0.2, 1.0) * vec2(x, y) * spread, q.z));
  float facing = max(dot(n, away) / sqrt(d2), 0.0);
  float fade = 1.0 - smoothstep(900.0, 3600.0, d2);
  return sum / 25.0 * facing * fade / (d2 + 1.0);
}

uniform float uBounce; // share of the light on the ground that it sends up to walls
/** Direct and scattered light under a thick cloud, against the light in a gap. */
const vec2 GAP_SHADE = vec2(0.05, 0.22);
struct Light {
  vec3 star;
  vec3 sky; // with the light of the night
  vec3 night; // the part of it that comes from the night
  vec3 colony;
  vec3 lamp; // from the lamp behind the window that the picture is about
};

/** Light that a dull surface sends to the eye. Eyes see little color at night, and mostly blue. */
vec3 reflected(vec3 color, Light light) {
  float gray = dot(color, vec3(0.25, 0.5, 0.25));
  return (color * (light.star + max(light.sky - light.night, 0.0) + light.colony + light.lamp)
    + mix(color, vec3(gray), 0.72) * light.night) / PI;
}

/** How far relief that is only painted moves a place for the shadows that fall on it, in meters. */
vec3 leanStar = vec3(0.0);
vec3 leanLamp = vec3(0.0);
/** \`open\` is how much of the sky the point sees. */
Light lightAt(vec3 p, vec3 n, float open, vec3 ground) {
  vec3 out_ = p - uCenter;
  float r = length(out_);
  vec3 up = out_ / r;
  float height = r - uRadius;
  float sine = dot(up, uStarDirection);
  Light light;

  vec3 direct = starlightAt(height, sine);
  float overcast = 0.0;
  float thin = 0.0;
  float heavy = 1.0;
  if (uCloud.x > 0.0 && height < uCloud.z) {
    // Where the star's ray crosses the cloud layer decides whether this spot lies in shade.
    float climb = (0.5 * (uCloud.z + uCloud.w) - height) / max(sine, 0.12);
    vec3 cross_ = normalize(out_ + uStarDirection * climb) * uRadius;
    vec2 field = cloudField(cross_);
    float depth = uCloud.y * (uCloud.w - uCloud.z);
    float gap = cloudGap(p.xz, height);
    direct *= exp(-field.x * depth * 0.55 * (1.0 - gap * uGaze.w)) * mix(GAP_SHADE.x, 1.0, gap);
    heavy = mix(1.0, mix(GAP_SHADE.y, 0.5, gap), uGaze.w);
    overcast = uCloud.x * (1.0 - exp(-depth * 0.35));
    thin = 1.0 - field.y * field.x;
  }
  float facing = max(dot(n, uStarDirection), 0.0);
  float shade = facing > 0.0 && sine > -0.3 ? starShadow(p + leanStar, n) : 1.0;
  light.star = uStarLight * direct * facing * shade;

  vec3 sky = skyAt(height, sine);
  // Clouds trade direct light for a soft gray light from everywhere.
  vec3 above = starlightAt(uCloud.w, sine) * max(sine, 0.0) + sky;
  sky = mix(sky, above * 0.45 * (0.72 + 0.7 * thin), overcast) * heavy;
  float upward = dot(n, up);
  float dome = 0.5 + 0.5 * upward;
  // A deck glows most where the star stands behind it, which gives things a bright side.
  float toward = max(0.5 + 0.5 * dot(n, normalize(up * 0.55 + uStarDirection)), 0.0);
  dome = mix(dome, 1.25 * toward * toward, 0.75 * overcast * smoothstep(-0.05, 0.1, sine));
  vec3 bounce = (direct * max(sine, 0.0) + sky) * ground * (0.5 - 0.5 * upward) * uBounce;
  light.sky = uStarLight * (sky * dome + bounce) * open;
  // One side of the night sky is brighter, as with the Milky Way, so that shapes stay readable.
  float side = 0.5 + 0.5 * dot(n, normalize(vec3(-0.72, 0.12, -0.7)));
  light.night = uNight * PI * (0.3 + 0.7 * dome) * mix(open, 1.0, 0.1) * (0.2 + 2.6 * side * side * side);
  light.sky += light.night;

  light.colony = vec3(0.0);
  vec2 at = (p.xz - uPoolArea.xy) / uPoolArea.z;
  if (max(abs(at.x), abs(at.y)) < 1.0 && uPoolArea.z > 0.0) {
    vec4 pool = texture(uPools, at * 0.5 + 0.5);
    float low = exp(-aboveGround(p) * 0.45);
    light.colony = uWindowLight * pool.rgb * low * (0.45 + 0.55 * upward);
  }
  light.lamp = uWindowLight * lampReach(p + leanLamp, n) * uLampPosition.w;
  // The lit ground throws some of that light back at the wall, and nothing else does.
  if (uLampFloor.w > 0.0) {
    vec3 to = uLampFloor.xyz - p;
    float d2 = dot(to, to);
    float leaving = max(-to.y, 0.0) / sqrt(d2 + 0.01) + 0.12;
    light.colony += uWindowLight * ground * uLampFloor.w * max(dot(n, to) / sqrt(d2 + 0.01), 0.0) * leaving / (d2 + 3.0) * open;
  }
  return light;
}

/** Softens contact: what stands on the ground takes sky light away from it. */
float standingShade(vec3 p) {
  vec2 at = (p.xz - uPoolArea.xy) / uPoolArea.z;
  if (max(abs(at.x), abs(at.y)) >= 1.0 || uPoolArea.z <= 0.0) return 1.0;
  float shade = texture(uPools, at * 0.5 + 0.5).a;
  return 1.0 - clamp(shade, 0.0, 0.85) * exp(-aboveGround(p) * 0.5);
}
`;

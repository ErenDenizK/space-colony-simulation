/**
 * What the ground is made of, seen from close by: ripples of sand, wet clods, crust, flour, or deep
 * snow, and what boots and wheels have done to it. Everything follows from the footing of the
 * planet (`src/core/planet/footing.ts`), so that whoever looks knows what a step would feel like.
 *
 * Needs `GROUND`, and `LIGHT` before it.
 */
export const FOOTING = /* glsl */ `
uniform vec4 uStuff; // loose, frozen, wet, crusted
uniform vec4 uGrit; // grain in meters, how well edges hold, how dust clings, ripple spacing
uniform vec4 uBoot; // snow, how deep a boot goes, how often wind lifts grains, how many stones lie about
uniform vec4 uTraceArea; // middle x, middle z, half the width of the yard, half that of the quarter

/** How a material answers the light, apart from its color. */
struct Feel {
  float wet; // film of liquid, from 0 to 1
  float glaze; // ice or wind-polished crust
  float flour; // fine dust that throws light back to where it came from
  float snow;
  float glint; // crystals that catch the star
};

/** Steps of the place on the ground from pixel to pixel. Set before anything is read. */
vec2 gDx = vec2(0.0);
vec2 gDy = vec2(0.0);
/** Share of a place that is covered by standing liquid. */
float gStanding = 0.0;

/** Height of what feet, wheels, and wind have left, in meters. */
float traceHeight(vec2 at) {
  vec2 to = at - uTraceArea.xy;
  float far = max(abs(to.x), abs(to.y));
  if (far >= uTraceArea.w) return 0.0;
  float close = smoothstep(0.98, 0.84, far / uTraceArea.z);
  float high = 0.0;
  vec2 s = vec2(0.5) / uTraceArea.zw;
  if (close < 1.0) high = textureGrad(uWorn, to * s.y + 0.5, gDx * s.y, gDy * s.y).g * smoothstep(1.0, 0.85, far / uTraceArea.w);
  if (close > 0.0) high = mix(high, textureGrad(uWorn, to * s.x + 0.5, gDx * s.x, gDy * s.x).r, close);
  return high;
}
float turnedAt(vec2 at) {
  vec2 to = at - uTraceArea.xy;
  float far = max(abs(to.x), abs(to.y)) / uTraceArea.z;
  if (far >= 0.98) return 0.0;
  float s = 0.5 / uTraceArea.z;
  return min(textureGrad(uWorn, to * s + 0.5, gDx * s, gDy * s).b, 1.0) * smoothstep(0.98, 0.84, far);
}

vec4 noiseOn(vec2 at, float size, float layer) {
  return texture(uNoise, vec3(at.x / size, layer, at.y / size));
}

/**
 * Height of the untouched top of the ground, in meters. The vector keep says how much of the fine,
 * middle, and broad shapes is wide enough to be seen from here.
 */
float relief(vec2 at, vec3 keep) {
  vec2 w = vec2(dot(at, WIND), dot(at, vec2(-WIND.y, WIND.x)));
  float dry = 1.0 - uStuff.z;
  float crust = uStuff.w;
  float powder = uBoot.x * (1.0 - crust);
  float high = 0.0;
  if (keep.z > 0.0) {
    vec4 broad = noiseOn(at, 13.0, 0.41);
    high += (broad.r - 0.5) * keep.z * (0.035 + 0.12 * powder + 0.05 * crust + 0.03 * uStuff.z);
  }
  float carried = uStuff.x * dry * uBoot.z;
  if (carried > 0.01 && uGrit.w > 0.0) {
    // Grains hop from crest to crest. Small ripples ride on long ones of coarser grain.
    vec4 bend = noiseOn(at, 9.0, 0.13);
    float size = clamp(uGrit.w * 9.0, 0.7, 6.0);
    float long_ = w.x * 6.2832 / size + (bend.r - 0.5) * 9.0;
    float lies = smoothstep(0.2, 0.7, bend.g);
    high += keep.y * carried * size * 0.028 * (0.4 + 0.6 * lies) * sin(long_ + 0.5 * sin(long_));
    if (keep.x > 0.0) {
      float small = w.x * 6.2832 / uGrit.w + (bend.r - 0.5) * 22.0 + (bend.a - 0.5) * 7.0;
      high += keep.x * carried * uGrit.w * 0.05 * (0.35 + 0.65 * smoothstep(0.75, 0.3, bend.g)) * sin(small + 0.45 * sin(small));
    }
  }
  if (crust > 0.01 && keep.y > 0.0) {
    // Wind files hard snow into low steps with sharp edges that point into it.
    float layers = texture(uNoise, vec3(w.x / 21.0, 0.77, w.y / 8.0)).r * 0.86 + texture(uNoise, vec3(w.x / 5.0, 0.31, w.y / 2.6)).g * 0.14;
    float step_ = layers * 4.0;
    high += keep.y * crust * 0.034 * (floor(step_) + smoothstep(0.5, 1.0, fract(step_)) - 0.6 * step_);
  }
  if (powder > 0.01 && keep.y > 0.0) high += keep.y * powder * 0.035 * (noiseOn(at, 3.7, 0.23).r - 0.5);
  if (uStuff.z > 0.01 && keep.y > 0.0) {
    vec4 clods = noiseOn(at, 2.3, 0.61);
    high += keep.y * uStuff.z * (0.3 + uGrit.y) * 0.03 * (smoothstep(0.1, 0.8, clods.g) - 0.5);
  }
  if (keep.x > 0.0) high += keep.x * (1.0 - 0.85 * crust) * (0.004 + 0.009 * uStuff.z + 30.0 * uGrit.x * (1.0 - uGrit.z)) * (1.0 - 0.8 * powder) * (noiseOn(at, 0.62, 0.87).r - 0.5);
  return high;
}

/** Stones, at most one per cell: slope in xy, how much of the pixel is stone in z, shade of its foot in w. */
vec4 stones(vec2 at, float cell, float share, float foot, out float tone) {
  tone = 0.5;
  vec2 home = floor(at / cell);
  vec3 h = hash3(home + cell * 37.0);
  if (h.z > share) return vec4(0.0);
  float size = cell * mix(0.1, 0.3, h.z / share * h.y);
  float keep = 1.0 - smoothstep(0.25, 0.8, foot / size);
  if (keep <= 0.0) return vec4(0.0);
  vec2 to = at - (home + mix(vec2(0.34), vec2(0.66), h.xy)) * cell;
  float turn = h.x * 6.2832;
  to = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * to * vec2(1.0, 1.25);
  float ragged = 1.0 + 0.16 * sin(atan(to.y, to.x) * 3.0 + h.y * 9.0);
  float q = length(to) / (size * ragged);
  tone = fract(h.x * 13.7 + h.y);
  float on = smoothstep(1.0, 1.0 - max(0.12, foot / size), q);
  vec2 side = transpose(mat2(cos(turn), sin(turn), -sin(turn), cos(turn))) * (to / max(length(to), 1e-4));
  return vec4(-side * q * 1.5 * on, on, smoothstep(1.7, 0.9, q)) * keep;
}

/** Share of a light that reaches the bottom of a print. The slope is how fast that light climbs. */
float overEdges(vec2 at, float own, vec2 toward, float slope) {
  float hidden = 0.0;
  float reach = clamp(uBoot.y * 1.6 / max(slope, 0.05), 0.05, 0.9);
  for (int i = 1; i <= 6; i++) {
    float t = reach * float(i * i) / 36.0;
    hidden = max(hidden, (traceHeight(at + toward * t) - own - t * slope) / (0.004 + 0.05 * t));
  }
  return 1.0 - clamp(hidden, 0.0, 1.0);
}

/** Changes color, normal, and light of open ground to those of its material. */
Feel feelGround(vec3 p, vec3 eye, float away, float worn, float bare, inout vec3 color, inout vec3 n, inout float open) {
  Feel feel = Feel(0.0, 0.0, 0.0, 0.0, 0.0);
  vec2 at = p.xz;
  gDx = dFdx(at);
  gDy = dFdy(at);
  float foot = max(length(gDx), length(gDy));
  float fair = sqrt(length(gDx) * length(gDy));
  feel.snow = gSnow;
  float soil = bare * (1.0 - gSnow);
  // Flat places hold more of a liquid than small rises do.
  vec4 pools = noiseOn(at, 31.0, 0.19);
  float low = smoothstep(0.25, 0.9, pools.g * 0.65 + pools.r * 0.35);
  feel.wet = uStuff.z * soil * mix(0.55, 1.35, low);
  feel.glaze = uStuff.w * gSnow * bare * mix(0.5, 1.0, low);
  feel.flour = soil * uGrit.z * smoothstep(1.4e-4, 6e-5, uGrit.x);
  feel.glint = bare * gSnow * (1.0 - 0.6 * uStuff.w);
  float near = bare * (1.0 - smoothstep(120.0, 420.0, away));
  if (near > 0.0) {
    vec3 keep = near * vec3(1.0 - smoothstep(0.14, 0.5, foot / clamp(uGrit.w, 0.08, 0.5)),
      1.0 - smoothstep(0.14, 0.5, foot / 0.7), 1.0 - smoothstep(0.14, 0.5, foot / 2.4));
    keep *= 1.0 - vec3(0.85, 0.75, 0.3) * worn;
    float e = max(fair * 0.8, 0.007);
    float own = traceHeight(at);
    float here = relief(at, keep) + own;
    vec2 slope = vec2(relief(at + vec2(e, 0.0), keep) + traceHeight(at + vec2(e, 0.0)),
      relief(at + vec2(0.0, e), keep) + traceHeight(at + vec2(0.0, e))) - here;
    n = normalize(n - vec3(slope.x, 0.0, slope.y) / e * mix(1.7, 1.0, smoothstep(0.01, 0.1, uBoot.y)));
    float pressed = smoothstep(0.0, 0.02 + uBoot.y * 0.8, -own);
    float turned = max(turnedAt(at) * near, pressed * 0.7);
    open *= 1.0 - 0.45 * pressed * smoothstep(0.004, 0.05, uBoot.y);

    // Below the top lies another color: moist sand, dust that no ray has bleached, soil under crust.
    vec3 under = mix(
      color * mix(vec3(0.6, 0.57, 0.55), vec3(0.45), uStuff.z),
      mix(uFrostColor * vec3(0.84, 0.9, 0.97), uPlain * 0.62, uStuff.w), gSnow);
    color = mix(color, under, 0.75 * clamp(turned, 0.0, 1.0));
    feel.wet = min(feel.wet * (1.0 + 0.8 * pressed), 1.0);
    feel.glaze *= 1.0 - 0.8 * turned;

    // Grain: fine sand has none that shows, coarse sand is a mix of light and dark pieces.
    float speck = noiseOn(at, clamp(uGrit.x * 700.0, 0.09, 0.5), 0.5).a - 0.5;
    float seen = near * (1.0 - smoothstep(0.004, 0.03, foot));
    color *= 1.0 + speck * seen * mix(0.16, 0.5, smoothstep(1.5e-4, 5e-4, uGrit.x)) * (1.0 - 0.75 * gSnow);

    if (uBoot.w > 0.0) {
      float tone = 0.5;
      float share = uBoot.w * (1.0 - 0.9 * worn) * (1.0 - turned);
      for (int i = 0; i < 3; i++) {
        float cell = i == 0 ? 1.7 : i == 1 ? 0.62 : 0.23;
        vec4 stone = stones(at + float(i) * 7.3, cell, share, foot, tone) * near * (1.0 - smoothstep(14.0, 48.0, away));
        n = normalize(n - vec3(stone.x, 0.0, stone.y));
        color = mix(color * (1.0 - 0.45 * stone.w * (1.0 - stone.z)), uPlain * mix(0.62, 1.35, tone), stone.z * (1.0 - 0.8 * gSnow));
        open *= 1.0 - 0.4 * stone.w * (1.0 - stone.z);
        feel.wet *= 1.0 - 0.6 * stone.z;
        feel.flour *= 1.0 - 0.7 * stone.z;
      }
    }

    // Where more liquid gathers than the grains can hold, it stands open and lies perfectly level.
    float rank = noiseOn(at, 17.0, 0.29).r * 0.75 + noiseOn(at, 3.1, 0.71).g * 0.25;
    float brim = smoothstep(0.985 - 0.42 * uStuff.z, 1.03 - 0.42 * uStuff.z, rank - 0.25 * smoothstep(0.02, 0.12, own)) * smoothstep(0.35, 0.55, uStuff.z);
    float standing = brim * soil * near * (1.0 - smoothstep(30.0, 90.0, away));
    n = normalize(mix(n, vec3(0.0, 1.0, 0.0), 0.94 * standing));
    color = mix(color, uPlain * 0.16, 0.85 * standing);
    feel.wet = mix(feel.wet, 1.0, standing);
    gStanding = standing;

    vec2 flat_ = uStarDirection.xz;
    float level = length(flat_);
    if (uStarDirection.y > 0.0 && uStarDirection.y < 0.85 * level && away < 60.0)
      gStarOpen = mix(1.0, overEdges(at, own, flat_ / level, uStarDirection.y / level), near);
    if (uLampPosition.w > 0.0 && away < 40.0) {
      vec2 to = uLampPosition.xz - at;
      float reach = length(to);
      if (reach < 16.0) gLampOpen = overEdges(at, own, to / reach, (uLampPosition.y - p.y) / reach);
    }
  }
  // A film of liquid between the grains lets light in and hardly out again.
  color = mix(color, pow(max(color, 1e-4), vec3(1.55)) * vec3(0.66, 0.55, 0.5), min(feel.wet * 1.1, 1.0) * (1.0 - gStanding));
  return feel;
}

/**
 * Share of a low star's light that a place on the ground gets. No open ground is level: every small
 * drift stands in the shade of the one before it, so light runs along the crests and the hollows
 * keep the color of the shade. Without this, both would mix to gray.
 */
float alongCrests(vec3 p, vec3 n, vec3 up) {
  float sine = dot(up, uStarDirection);
  float low = smoothstep(0.16, 0.07, sine) * smoothstep(-0.02, 0.03, sine);
  if (low <= 0.0) return 1.0;
  vec2 w = vec2(dot(p.xz, WIND), dot(p.xz, vec2(-WIND.y, WIND.x)));
  float drifts = texture(uNoise, vec3(w.x / 210.0, 0.53, w.y / 47.0)).r * 0.6 + texture(uNoise, vec3(w.x / 61.0, 0.27, w.y / 17.0)).g * 0.4;
  float climbs = dot(n, uStarDirection) / max(sine, 0.03) - 1.0;
  float crest = smoothstep(0.42, 0.78, drifts + 0.16 * clamp(climbs, -1.5, 1.5));
  return mix(1.0, 2.1 * crest, 0.92 * low);
}

/** What a material does with light beyond scattering it evenly. */
vec3 feelLight(vec3 p, vec3 n, vec3 up, vec3 eye, float open, vec3 color, Feel feel, Light light) {
  vec3 more = vec3(0.0);
  float facing = max(dot(n, uStarDirection), 0.0);
  float seen = max(dot(n, eye), 0.0);
  if (feel.flour > 0.0) {
    // Dust full of small shadows looks as bright at a slant as head-on (Lommel and Seeliger), and
    // brightest around the shadow of the eye, where those shadows hide behind their grains.
    float opposite = exp(-acos(clamp(dot(eye, uStarDirection), -1.0, 1.0)) / 0.16);
    float law = min(1.35 / (facing + seen + 0.12), 2.4) * (1.0 + 0.7 * opposite);
    more += color / PI * light.star * (law - 1.0) * feel.flour;
  }
  // Snow lets light in. It comes out again a little farther on, so edges glow.
  if (feel.snow > 0.0) {
    float wrap = max((dot(n, uStarDirection) + 0.35) / 1.35, 0.0) - facing;
    float shade = facing > 0.02 ? 1.0 : 0.5;
    more += color / PI * uStarLight * starlightAt(0.0, dot(up, uStarDirection)) * wrap * 0.3 * feel.snow * shade * gStarOpen;
  }
  float mirror = max(feel.wet, feel.glaze * 0.8);
  if (mirror > 0.0) {
    float height = length(p - uCenter) - uRadius;
    float sine = dot(up, uStarDirection);
    // The film follows the grains only roughly, so its mirror lies flatter than they do.
    vec3 m = normalize(mix(n, up, 0.3));
    float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(m, eye), 0.0), 5.0);
    vec3 mirrored = reflect(-eye, m);
    vec3 sky = mirroredSky(height, sine, mirrored, up);
    more += mirror * min(fresnel * mix(1.2, 1.6, gStanding), mix(0.62, 0.95, gStanding)) * sky * open;
    float power = mix(26.0, 110.0, feel.wet);
    float shine = pow(max(dot(normalize(eye + uStarDirection), m), 0.0), power) * (power + 8.0) / 25.0;
    more += mirror * light.star / max(facing, 0.08) * (0.02 + fresnel) * shine * 0.6;
    if (uLampPosition.w > 0.0) {
      vec3 to = uLampPosition.xyz - p;
      float d2 = dot(to, to);
      float streak = pow(max(dot(normalize(eye + to / sqrt(d2)), m), 0.0), power) * (power + 8.0) / 25.0;
      more += mirror * uWindowLight * light.lamp * uLampPosition.w * (0.03 + fresnel) * streak * 1.5;
    }
  }
  if (feel.glint > 0.0) {
    float foot = max(length(gDx), length(gDy));
    float keep = 1.0 - smoothstep(0.006, 0.03, foot);
    if (keep > 0.0) {
      vec3 h = hash3(floor(p.xz / 0.021));
      vec3 facet = normalize(vec3(h.x - 0.5, 0.55, h.y - 0.5));
      float hit = smoothstep(0.985, 0.999, dot(facet, normalize(eye + uStarDirection))) * step(0.8, h.z);
      more += keep * feel.glint * hit * light.star * 1.6;
    }
  }
  return more;
}
`;

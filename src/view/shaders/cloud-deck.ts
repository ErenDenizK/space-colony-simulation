import { CLEAR_AIR } from '../cloud-deck.ts';

/**
 * The closed cloud below a town that floats.
 *
 * It is a cloud and not a surface: a ray goes on into it until nothing of it is left, and at every
 * stretch of that way it asks how much cloud lies between there and the star. So tops have soft
 * edges, burn at the rim where the star stands behind them, and let light into the valleys. The
 * same function gives its shape from orbit and from the rail of a platform. What is smaller than a
 * pixel is left out by the levels of the noise.
 *
 * It belongs to the pass that marches through the air, so haze lies in front of it and the town
 * cuts it off where it should. See `AIR_FRAGMENT`.
 */
export const CLOUD_DECK = /* glsl */ `
#define DECK_STEPS __DECK_STEPS__
uniform vec3 uPlain;
uniform vec3 uPatch;
uniform vec2 uBelts; // number, contrast
uniform vec4 uDeckShade; // middle of the settlement's shade on the deck as seen from orbit, radius
uniform vec4 uDroplet; // angle of the ring of a glory for red, green, and blue, and its strength
uniform float uStarWidth; // half the width of the star, in radians
uniform float uClearShare; // share of the haze that is left near the town
uniform vec4 uTowers[3]; // where the tallest clouds around the town rise, from the planet's center, and how high

/** Heights between which clouds can be, in meters around the middle of the deck. */
const vec2 DECK_REACH = vec2(-460.0, 760.0);
/** Optical depth of a meter of cloud. Real ones have about as much, 0.01 to 0.1. */
const float DECK_THICK = 0.034;
/** Half of the way on which a cloud begins, in meters. */
const float DECK_SOFT = 20.0;

/**
 * How much brighter than they are the lamps of the town light the deck. The picture shows the night
 * far brighter than it is against a lamp, and they would drown in it.
 */
const float LAMPS_ON_DECK = 40.0;

/** What does not hang together with the town passes below it. */
vec3 deckPlace(vec3 p) {
  p += uDrift * 0.2;
  return uTurn[0] * p.x + uTurn[1] * p.y + uTurn[2] * p.z;
}

/**
 * How high the clouds stand at a place, and the height around which they rise and sink there.
 * \`detail\` says how small the heaps are that count, from 0 to 2.
 */
vec2 deckTop(vec3 q, float foot, int detail) {
  // Winds draw the deck out along the equator.
  vec4 wide = textureLod(uNoise, vec3(q.x, q.y * 1.9, q.z) / 33000.0, log2(max(foot / 516.0, 1.0)));
  // From orbit, heaps this small would look like wool long before they are as small as a pixel.
  float calm = foot * (1.0 + 1.7 * smoothstep(40.0, 110.0, foot));
  vec4 heap = textureLod(uNoise, q / 7300.0 + 0.31, log2(max(calm / 114.0, 1.0)));
  // Warm air rises in some regions and leaves others calm and smooth. Towns drift along in a lively
  // one, where the wind goes up and down and brings them droplets.
  vec3 level = q * (uRadius / length(q));
  float near = 1.0 - smoothstep(5000.0, 17000.0, distance(level, uTowers[0].xyz));
  float lively = max(0.24 + 0.98 * smoothstep(0.3, 0.86, wide.g), 1.1 * near);
  float swell = (wide.r - 0.5) * 240.0 * (1.0 - 0.6 * near);
  // Where the deck is calm, waves run through it, as they do over the mountains of Venus.
  float waves = smoothstep(0.55, 0.2, wide.g) * (1.0 - smoothstep(160.0, 600.0, foot));
  swell += 21.0 * waves * sin(dot(q, vec3(0.0021, 0.0036, 0.0016)) + heap.r * 2.4);
  // Tops are round, and the air sinks again in narrow creases between them.
  float crease = 1.0 - heap.b;
  float rise = (0.62 - crease * crease) * 290.0;
  rise += 190.0 * smoothstep(0.74, 1.0, heap.r);
  if (near > 0.0)
    for (int k = 0; k < 3; k++) {
      vec3 off = level - uTowers[k].xyz;
      rise += uTowers[k].w * exp(-dot(off, off) / 420000.0) * (0.55 + 0.6 * heap.b);
    }
  if (detail > 0) {
    vec4 small = textureLod(uNoise, q / 2300.0 + 0.57, log2(max(foot / 36.0, 1.0)));
    rise += (small.b - 0.5) * 135.0 * (0.4 + 0.9 * heap.b);
    if (detail > 1) {
      vec4 tiny = textureLod(uNoise, q / 610.0 + 0.13, log2(max(foot / 9.5, 1.0)));
      rise += (tiny.b * 0.7 + tiny.a * 0.3 - 0.5) * 46.0 * (0.4 + 0.9 * small.b);
    }
  }
  float top = swell + rise * lively;
  // Above this height the air is warmer than what rises, and tops spread out below it.
  return vec2(top < 260.0 ? top : 260.0 + 480.0 * (1.0 - exp((260.0 - top) / 480.0)), swell);
}
/** The most that the finer heaps can add, in meters. */
const float DECK_FINE = 140.0;

/** Optical depth of the cloud between a place and the star. */
float towardStar(vec3 p, float foot, int detail) {
  float sum = 0.0;
  float before = 0.0;
  float reach = 42.0;
  for (int k = 0; k < 4; k++) {
    vec3 s = p + uStarDirection * (before + reach) * 0.5;
    float top = deckTop(deckPlace(s), max(foot, reach * 0.16), min(detail, 2 - k)).x;
    float soft = DECK_SOFT + reach * 0.12;
    sum += smoothstep(-soft, soft, top - (length(s) - uRadius)) * (reach - before);
    before = reach;
    reach *= 3.4;
  }
  return sum * DECK_THICK;
}

/** Winds draw the clouds out into belts. Their borders wave and curl. */
vec3 deckColor(vec3 q, float away, float overhead) {
  float along = normalize(q).y;
  float wave = (textureLod(uNoise, vec3(q.x, q.y * 2.2, q.z) / 30000.0, 0.0).r - 0.5) * 0.34
    + (textureLod(uNoise, vec3(q.x, q.y * 3.0, q.z) / 9000.0, 1.0).g - 0.5) * 0.08;
  float belt = 0.5 + 0.5 * sin((along + wave / uBelts.x * 2.4) * uBelts.x * PI * 2.0 + 0.8);
  float streak = textureLod(uNoise, vec3(q.x, q.y * 5.0, q.z) / 26000.0, 0.0).a;
  // Under a high star the belts have to carry the picture alone, so their borders turn soft.
  float whole = smoothstep(5000.0, 22000.0, away);
  vec2 border = mix(vec2(0.15, 0.8), vec2(-0.1, 1.15), whole * overhead);
  vec3 color = mix(uPatch, uPlain, mix(1.0, smoothstep(border.x, border.y, belt * 0.65 + streak * 0.45), uBelts.y));
  return max(mix(uPlain, color, 1.0 + 1.3 * overhead * whole), 0.02);
}

/** Share of starlight that the town above lets through to a place on the deck. */
float underTown(vec3 p, float sine) {
  float lit = 1.0;
  if (uDeckShade.w > 0.0) {
    // From orbit the town is smaller than a pixel. A soft spot tells where it is.
    float edge = length(p + uCenter - uDeckShade.xyz) / uDeckShade.w;
    lit = 1.0 - 0.5 * smoothstep(1.25, 0.55, edge) * highAbove();
  }
  if (uShadowOn < 0.5 || sine < 0.03) return lit;
  vec3 at = (uShadowMatrix[2] * vec4(p + uCenter, 1.0)).xyz;
  vec2 border = abs(at.xy - 0.5) * 2.0;
  float inside = 1.0 - smoothstep(0.86, 0.98, max(border.x, border.y));
  if (inside <= 0.0 || at.z <= 0.0) return lit;
  // The star is no point, and light wanders sideways inside of the cloud before it comes out again.
  float away = length(p + uCenter);
  float spread = (away * uStarWidth + 11.0) * length(vec3(uShadowMatrix[2][0].x, uShadowMatrix[2][1].x, uShadowMatrix[2][2].x));
  // Every fourth place first. Where all of those are lit, no shadow is near. With so few alone, the
  // decks of a raft and the gaps between them would weave a net.
  float sum = 0.0;
  int count = 0;
  for (int k = 0; k < 36; k++) {
    if (k == 9 && sum > 8.99) break;
    int n = k < 9 ? 4 * k + 3 : (4 * (k - 9)) / 3;
    float turn = float(n) * 2.3999632;
    vec2 q = at.xy + vec2(cos(turn), sin(turn)) * spread * sqrt((float(n) + 0.5) / 36.0);
    sum += starTap(2, clamp(q, 0.001, 0.999), min(at.z, 0.9995));
    count++;
  }
  return lit * mix(1.0, sum / float(count), inside * smoothstep(0.03, 0.1, sine));
}

/**
 * Round droplets of one size send light back in rings around the shadow of the eye. The smaller
 * they are, the wider the rings. \`back\` is the cosine of the angle to the point opposite the star.
 */
vec3 glory(float back) {
  if (uDroplet.w <= 0.0 || back < 0.6) return vec3(1.0);
  vec3 at = acos(min(back, 1.0)) / uDroplet.rgb;
  // From orbit it lies over a wide land of clouds whose droplets are not all of one size, so the
  // rings blur into a faint light.
  vec2 wide = mix(vec2(0.05, 0.06), vec2(0.16, 0.3), uFar);
  vec3 ring = exp(-(at - 1.0) * (at - 1.0) / wide.x) + 0.35 * exp(-(at - 1.95) * (at - 1.95) / wide.y);
  // What the rings have more, the cloud around them has less.
  vec3 less = 0.4 * (1.0 - smoothstep(1.5, 3.0, at));
  return 1.0 + uDroplet.w * mix(1.0, 0.4, uFar) * (0.75 * exp(-at * at / 0.16) + ring - less);
}

/**
 * Share of the haze that is left at this distance from the town. Between the tops of clouds the air
 * is clearer than farther off, so the nearest ones stand out from the rest. See \`CLEAR_AIR\`.
 */
float clearness(float away) {
  return mix(uClearShare, 1.0, smoothstep(${CLEAR_AIR.from.toFixed(1)}, ${CLEAR_AIR.to.toFixed(1)}, away));
}

/** Share of cloud between two places on a ray whose heights above the top are known. */
float softShare(float u) {
  return u <= 0.0 ? 0.0 : u < 1.0 ? u * u * u * (1.0 - 0.5 * u) : u - 0.5;
}

Cloud marchDeck(vec3 from, vec3 ray, float t0, float t1, float cosine) {
  Cloud cloud;
  cloud.at = 1e8;
  cloud.light = vec3(0.0);
  cloud.kept = 1.0;
  vec2 shell = sphere(from, ray, uRadius + DECK_REACH.y);
  float start = max(shell.x, t0);
  float end = min(shell.y, t1);
  if (shell.x >= shell.y || end <= start) return cloud;
  // Light that goes straight on, light that was turned a few times, and light that has wandered.
  float silver = 1.15 * lobe(0.8, cosine) + 0.1 * lobe(-0.3, cosine);
  float bent = 0.62 * lobe(0.42, cosine);
  const float LOST = 2.4 / (4.0 * PI);
  vec3 rings = glory(-cosine);
  // Whoever looks along the light sees no shadows, because each lies behind what throws it.
  float along = smoothstep(0.8, 0.985, -cosine);
  float shaded = -1.0;
  vec3 color = vec3(0.0);
  vec3 last = vec3(0.0);
  float t = start;
  float before = start;
  float above = 1e4;
  float inner = 0.0;
  float sum = 0.0;
  for (int i = 0; i < DECK_STEPS; i++) {
    vec3 p = from + ray * t;
    float r = length(p);
    float h = r - uRadius;
    float foot = t * uAirFoot;
    vec3 q = deckPlace(p);
    vec2 top = deckTop(q, foot, 0);
    float gap = h - top.x - DECK_FINE;
    if (gap < 40.0) {
      top = deckTop(q, foot, 2);
      gap = h - top.x;
    }
    float soft = DECK_SOFT + foot;
    float u0 = (soft - above) / (2.0 * soft);
    float u1 = (soft - gap) / (2.0 * soft);
    float stretch = t - before;
    float share = abs(u1 - u0) < 0.01 ? smoothstep(0.0, 1.0, 0.5 * (u0 + u1)) : (softShare(u1) - softShare(u0)) / (u1 - u0);
    // A little mist hangs over the tops, thinner the higher.
    float mist = 0.0011 * exp(-max(0.5 * (above + gap), 0.0) / 90.0);
    float lost = (share * DECK_THICK + mist * step(above, 9e3)) * stretch;
    if (lost > 0.0015) {
      // Light comes from where the cloud begins to be thick, and not from the end of the step.
      float back = above > gap ? clamp((above + 0.35 * soft) / max(above - gap, 1.0), 0.0, 1.0) : 0.5;
      // Neither may show how long the step was, or shadows on the deck would come out in stripes.
      float at = before + stretch * back + min(0.25 * stretch * (1.0 - back), 0.4 * soft);
      vec3 s = from + ray * at;
      float high = length(s) - uRadius;
      float sine = dot(s, uStarDirection) / length(s);
      if (shaded < 0.0) {
        shaded = underTown(s, sine);
        color = deckColor(q, t, smoothstep(0.3, 0.75, sine));
      }
      // Seen as a whole planet, the deck is smooth. Its colors tell more than its hollows.
      float whole = smoothstep(30.0, 110.0, foot);
      float depth = sine > -0.2 ? towardStar(s, foot, 2) * (1.0 - 0.8 * whole) : 40.0;
      float open = mix(smoothstep(-170.0, 190.0, high - top.y), 0.62, 0.75 * whole);
      vec3 star = uStarLight * starlightAt(high, sine) * shaded;
      // A place on the deck gets more light the higher the star stands.
      float flat_ = LOST * (0.85 + 0.6 * smoothstep(0.2, 0.9, sine));
      vec3 lit = star * (silver * exp(-depth) + bent * exp(-0.32 * depth) + flat_ * rings * mix(0.4 + 0.72 * open, 1.0, 0.85 * along) * exp(-0.115 * depth));
      vec3 around = uStarLight * skyAt(high, sine) / PI * (0.26 + 0.75 * open) + uNight * (0.24 + 0.92 * open);
      // Lamps shine down on the clouds below the town, and by day nobody sees that.
      vec3 to = s - townAt;
      float dark = smoothstep(0.12, -0.08, sine);
      around += townLight * (0.4 + 0.9 * open) * (LAMPS_ON_DECK * dark * uWindowLight + mix(0.3, 0.9, dark) * uGlowBoost * highAbove()) / (dot(to, to) + 9e4);
      // Light that comes out of a hollow has met more cloud and taken on more of its color.
      vec3 tint = pow(color, vec3(0.75 + 1.5 * (1.0 - open) + 0.7 * (1.0 - exp(-0.08 * depth))));
      last = tint * (lit + around);
      float kept = exp(-lost);
      float weight = cloud.kept * (1.0 - kept);
      cloud.light += last * weight;
      cloud.kept *= kept;
      sum += weight * at;
    }
    if (cloud.kept < 0.012 || t >= end) break;
    before = t;
    above = gap;
    float down = -dot(p, ray) / r;
    float least = 13.0 + 0.011 * t;
    if (gap < soft) {
      inner += 1.0;
      least *= 1.0 + 0.35 * inner;
    }
    t = min(t + max((gap - 0.5 * soft) / max(down + 0.6 * sqrt(max(1.0 - down * down, 0.0)), 0.25), least), end);
  }
  // Whoever has looked so far through mist sees nothing of what lies behind it.
  if (cloud.kept < 0.012 || (t < end && sum > 0.0)) {
    cloud.light += last * cloud.kept;
    sum += cloud.kept * t;
    cloud.kept = 0.0;
  }
  if (cloud.kept < 1.0) cloud.at = sum / (1.0 - cloud.kept);
  return cloud;
}
`;

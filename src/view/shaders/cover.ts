/**
 * What lies on the rock at a place, and how it looks.
 *
 * Three hands change it in turn, each in its own file: the land itself (`coverAt` here), whatever
 * stands or walks there (`settle` in `settled.ts`), and the sea (`wash` in `sea.ts`). Only then
 * does `coverColor` turn it into a color. So wet sand is dry sand made wet, and never a third kind.
 *
 * Rock never fades into sand. It has a relief of its own, loose ground lies on it, and a place
 * shows rock where the relief stands higher than the cover is deep. Far away, where a pixel holds
 * many such places, it shows the share of them.
 */

export const COVER = /* glsl */ `
uniform vec3 uRubble; // mean color of all layers of rock, for what has fallen from them

struct Cover {
  float deep;   // meters of loose ground over the rock. Below 0, rock stands out
  float coarse; // 0 is dust or sand, 0.5 gravel, 1 blocks
  float damp;   // 0 is dry, 1 soaked
  float packed; // pressed by feet and wheels, from 0 to 1
};

/** What the land itself knows about a place, for its color. */
struct Land {
  float walls;  // 1 on a wall of rock, 0 on open ground
  float unsure; // meters of relief that the pixel is too coarse to resolve
  float stone;  // share of the pixel that single stones cover
  float shade;  // how light or dark those stones are
  float hard;   // how well the layer of rock at this height holds, from 0 to 1
  float bed;    // fine layers inside of it
};

/** How much of a pattern of one size a pixel of another size still resolves, from 0 to 1. */
float seen(float size, float foot) {
  return 1.0 - smoothstep(0.2, 0.75, foot / size);
}

/** Bends the light on a surface by a small relief of known height, without reading it again. */
vec3 bumped(vec3 n, vec3 p, float height) {
  vec3 along = dFdx(p);
  vec3 across = dFdy(p);
  vec3 a = cross(across, n);
  vec3 b = cross(n, along);
  float size = dot(along, a);
  vec3 fall = sign(size) * (dFdx(height) * a + dFdy(height) * b);
  // Next to an edge the difference says nothing about the slope, so it is held back.
  fall *= min(1.0, 1.2 * abs(size) / max(length(fall), 1e-6));
  // On the last pixel of a triangle, both differences can be zero.
  return normalize(max(abs(size), 1e-9) * n - fall);
}

/** Broken rock, at most one piece per cell: height in meters, share of the pixel, and shade. */
vec3 pieces(vec2 at, float cell, float share, float foot) {
  float keep = seen(cell * 0.5, foot);
  if (keep <= 0.0 || share <= 0.0) return vec3(0.0);
  vec2 home = floor(at / cell);
  vec3 h = hash3(home + cell * 1.7);
  if (h.z > share) return vec3(0.0);
  float radius = cell * mix(0.1, 0.3, h.x * h.x);
  vec2 to = at - (home + mix(vec2(0.33), vec2(0.67), fract(h.xy * 7.7))) * cell;
  float turn = h.y * 6.28;
  to = vec2(cos(turn) * to.x + sin(turn) * to.y, (cos(turn) * to.y - sin(turn) * to.x) * mix(1.0, 1.5, h.x));
  // Between a ball and a box, because it broke along its cracks.
  float d = mix(length(to), max(abs(to.x) + 0.3 * abs(to.y), abs(to.y)), 0.6) / radius;
  float in_ = smoothstep(1.0 + foot / radius, 1.0 - foot / radius, d);
  return vec3(radius * 0.9 * (1.0 - min(d * d, 1.0)), in_, fract(h.x * 13.7)) * keep;
}

/**
 * The land before anybody touches it. The vector lies has what the mesh knows: depth, coarseness,
 * and the number that stays the same down a slope. Turns the normal to the steps of the rock.
 */
Cover coverAt(vec3 p, vec3 planet, vec3 up, vec4 lies, float walls, float altitude, float foot,
  inout vec3 n, inout float open, out Land land) {
  Cover cover = Cover((lies.x * 2.0 - 1.0) * 8.0, lies.y, 0.0, 0.0);
  land = Land(walls, 0.1, 0.0, 0.5, 0.5, 0.5);

  // Relief of the rock: ridges and hollows from 150 meters down to 2.
  vec4 broad = texture(uNoise, planet / 610.0);
  vec4 small = texture(uNoise, planet.zxy / 71.0);
  float finest = seen(6.0, foot);
  float stand = (broad.r - 0.5) * 3.6 * seen(60.0, foot) + (small.r - 0.5) * 2.6 * finest;
  land.unsure = 0.08 + 1.3 * (1.0 - seen(60.0, foot)) + 0.9 * (1.0 - finest);

  float ribbed = 0.0;
  if (walls > 0.0) {
    // Layers differ in how well they hold. Hard ones stand as steps. Soft ones wear back into
    // slopes, and there lies what has fallen from above.
    float bend = (texture(uNoise, planet / 2300.0).g - 0.5) * 26.0;
    float band = (altitude + bend) / uStrataHeight;
    vec4 layer = texture(uStrata, vec2(band, 0.5));
    float above = texture(uStrata, vec2(band + 5.0 / uStrataHeight, 0.5)).a;
    // Straight up and down, the wall has the same cracks and ribs in all layers.
    vec3 below = normalize(planet) * uRadius;
    vec4 ribs = texture(uNoise, below / 260.0);
    vec4 cracks = texture(uNoise, below / 61.0);
    land.bed = texture(uNoise, vec3((altitude + bend) / 47.0, below.xz / 1900.0)).r;
    land.hard = clamp(layer.a + (land.bed - 0.5) * 0.7 * seen(4.0, foot), 0.0, 1.0);
    float step_ = smoothstep(0.35, 0.65, land.hard);
    vec3 flat_ = up * dot(n, up);
    n = normalize(mix(n, normalize(flat_ + (n - flat_) * mix(0.55, 2.6, step_)), walls));
    ribbed = walls * (ribs.r - 0.5) * 12.0;
    // Dust and rubble stay in the gullies too, but hardly on a rib.
    cover.deep += walls * (mix(2.4, -1.4, step_) + 3.0 * smoothstep(0.34, 0.1, ribs.r) - 1.5 * smoothstep(0.5, 0.8, ribs.r));
    cover.coarse = mix(cover.coarse, clamp(0.35 + (above - layer.a) * 0.9, 0.0, 0.95), walls);
    stand = mix(stand, (cracks.r - 0.5) * 2.0 * seen(6.0, foot), walls);
    open *= 1.0 - walls * 0.3 * smoothstep(0.55, 0.15, ribs.r);
  }

  // What came down the slope lies in tongues and between rills that all run down from the wall.
  if (cover.coarse > 0.02) {
    float rill = texture(uNoise, vec3(lies.z * 1.7, 0.31, dot(planet, vec3(0.4, 0.5, 0.3)) / 2600.0)).r;
    // Each flood leaves its load where it loses speed, so a tongue ends in a ragged front.
    float load = rill * 0.6 + broad.a * 0.25 + small.r * 0.15 * seen(9.0, foot);
    // From far away, the tongues would look like hair, and only their mean remains.
    float apart = (1.0 - walls) * seen(90.0, foot);
    cover.coarse *= mix(0.8, mix(0.25, 1.35, smoothstep(0.38, 0.62, load + cover.coarse * 0.2)), apart);
    cover.coarse = clamp(cover.coarse, 0.0, 1.0);
    vec2 at = p.xz;
    float share = smoothstep(0.1, 0.9, cover.coarse);
    // Only what is lower than a knee can be drawn on a surface. Larger pieces are bodies of their own.
    vec3 one = pieces(at, 2.6, share * 0.7, foot);
    vec3 little = pieces(at + 3.0, 0.9, share, foot);
    one = one.x >= little.x ? one : little;
    land.stone = one.y;
    land.shade = one.z;
    if (one.y > 0.0) n = bumped(n, p, one.x);
  }
  n = bumped(n, p, (stand + ribbed) * 0.35 * smoothstep(1.0, -0.5, cover.deep - stand));
  cover.deep -= stand;
  return cover;
}

/** Turns what lies there into a color. Loose is the ground where it lies deep. */
vec3 coverColor(Cover cover, Land land, vec3 planet, float altitude, vec3 loose) {
  float bare = smoothstep(land.unsure, -land.unsure, cover.deep);
  float gravel = smoothstep(0.12, 0.75, cover.coarse);
  // Between stones there is shade, so rubble is darker than the rock that it came from.
  vec3 rubble = uRubble * mix(0.62, 0.84, land.shade);
  vec3 color = mix(loose, mix(loose, rubble, 0.7), gravel);
  color = mix(color, rubble * mix(0.75, 1.15, land.shade), land.stone);
  if (bare > 0.0) {
    float bend = (texture(uNoise, planet / 2300.0).g - 0.5) * 26.0;
    vec3 rock = texture(uStrata, vec2((altitude + bend) / uStrataHeight, 0.5)).rgb;
    rock = mix(rock, uRubble, 0.25) * mix(0.72, 1.12, land.bed);
    // Dust lies as a film on level rock. Only walls are swept clean.
    color = mix(color, mix(mix(rock, loose, 0.5), rock, land.walls), bare);
  }
  return color;
}
`;

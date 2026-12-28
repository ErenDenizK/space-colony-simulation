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
uniform float uDamp; // how wet the lowest ground is, from 0 to 1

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
  float stone;  // 1 on a fallen block, less where dust lies on it
  float shade;  // how light or dark that block is
  float hard;   // how well the layer of rock at this height holds, from 0 to 1
  float bed;    // how light the rock is, by its fine layers and by stains, from 0 to 1
};

/** How much of a pattern of one size a pixel of another size still resolves, from 0 to 1. */
float seen(float size, float foot) {
  return 1.0 - smoothstep(0.2, 0.75, foot / size);
}

/**
 * What came down a slope lies in tongues and between rills that all run down it. The number fall stays
 * the same down the slope. Each flood leaves its load where it loses speed, so a tongue ends in a ragged
 * front, which the number front decides. From far away, tongues would look like hair, so only their mean
 * remains as apart goes to 0.
 */
float tongues(float coarse, float fall, float along, float front, float apart) {
  if (coarse <= 0.0) return 0.0;
  float load = texture(uNoise, vec3(fall * 1.7, 0.31, along)).r * 0.6 + front;
  return clamp(coarse * mix(0.8, mix(0.25, 1.35, smoothstep(0.42, 0.6, load + (coarse - 0.4) * 0.12)), apart), 0.0, 1.0);
}

/**
 * The land before anybody touches it. The vector lies has what the mesh knows: depth, coarseness,
 * and the number that stays the same down a slope. The vector thrown has what a crater dug up: how much
 * rock its wall shows, coarseness, and such a number again. Turns the normal to the steps of the rock.
 */
Cover coverAt(vec3 p, vec3 planet, vec3 up, vec4 lies, vec3 thrown, float walls, float altitude, float foot,
  inout vec3 n, inout float open, out Land land) {
  Cover cover = Cover((mix(lies.x, 0.42, thrown.x) * 2.0 - 1.0) * 8.0, lies.y, 0.0, 0.0);
  land = Land(walls, 0.1, 0.0, 0.5, 0.5, 0.5);

  // Relief of the rock: ridges and hollows from 150 meters down to 2. Small patches seen from high
  // above would look like camouflage, so they give way to their mean long before they blur.
  vec4 broad = texture(uNoise, cutThrough(planet / 610.0));
  vec4 small = texture(uNoise, cutThrough(planet / 71.0 + 5.0));
  float wide = 1.0 - smoothstep(2.0, 9.0, foot);
  float fine = seen(6.0, foot);
  float stand = (broad.r - 0.5) * 2.0 * wide + (small.r - 0.5) * 2.2 * fine;
  land.unsure = 0.08 + 0.9 * (1.0 - wide) + 0.8 * (1.0 - fine);
  // Close by, single stones and cracks make every edge ragged.
  float crumbs = seen(1.2, foot);
  float crumb = crumbs > 0.0 ? (texture(uNoise, cutThrough(planet / 13.0 + 9.0)).r - 0.5) * crumbs : 0.0;
  stand += crumb * 0.9;

  if (walls > 0.0) {
    // Layers differ in how well they hold. Hard ones stand as steps. Soft ones wear back into
    // slopes, and there lies what has fallen from above.
    float bend = (texture(uNoise, planet / 2300.0).g - 0.5) * 26.0;
    float height = altitude + bend;
    vec4 layer = texture(uStrata, vec2(height / uStrataHeight, 0.5));
    float above = texture(uStrata, vec2((height + 6.0) / uStrataHeight, 0.5)).a;
    // Straight up and down, the wall has the same ribs and gullies in all layers.
    vec3 below = normalize(planet) * uRadius;
    vec4 ribs = texture(uNoise, cutThrough(below / 420.0));
    // Layers break off in slabs, wide along the wall and thin across it.
    vec4 joints = texture(uNoise, cutThrough(below / 150.0) + vec3(0.3, 0.9, 0.3) * height / 44.0);
    // Along the wall, one layer holds here and has broken off there, over hundreds of meters.
    float held = texture(uNoise, below / 2600.0 + vec3(height / 90.0)).a;
    land.bed = texture(uNoise, vec3(height / 47.0, below.xz / 1900.0)).r;
    land.hard = layer.a + (held - 0.5) * 1.3 + (land.bed - 0.5) * 0.5 * seen(5.0, foot);
    float step_ = smoothstep(0.3, 0.6, land.hard);
    vec3 flat_ = up * dot(n, up);
    n = normalize(mix(n, normalize(flat_ + (n - flat_) * mix(0.55, 2.4, step_)), walls));
    // Water cuts a gully to a sharp line, so light turns there from one side to the other at once.
    float rib = abs(ribs.r - 0.5) * 2.0;
    float gully = smoothstep(0.3, 0.05, rib);
    cover.deep += walls * (mix(1.6, -1.8, step_) + 3.0 * gully - 1.2 * smoothstep(0.4, 0.9, rib));
    // Dust and water run straight down and leave stains, and under the edge of a ledge lies shade. With
    // the star behind the eye, no shadow shows the shape of a wall, and these still do.
    float stain = smoothstep(0.5, 0.85, ribs.a) * step_ + 0.8 * max(above - layer.a, 0.0);
    land.bed *= 1.0 - 0.9 * min(stain, 1.0) * walls * seen(14.0, foot);
    cover.coarse = mix(cover.coarse, clamp(0.4 + (above - layer.a) * 0.6 + 0.3 * gully, 0.0, 0.95), walls);
    float relief = (joints.r - 0.5) * 3.4 * fine + crumb * 2.0;
    stand = mix(stand, relief, walls);
    land.unsure = mix(land.unsure, 0.15 + 1.5 * (1.0 - fine), walls);
    // Read twice more, along the wall and up it. A slope taken from the triangles would show them,
    // and one taken from the pixels beside this one would break up into squares.
    float reach = max(3.0, foot);
    vec3 aside = cross(up, n);
    aside /= max(length(aside), 1e-3);
    vec3 upward = cross(n, aside);
    vec2 fall = abs(vec2(texture(uNoise, cutThrough(normalize(onPlanet(p + aside * reach)) * uRadius / 420.0)).r,
      texture(uNoise, cutThrough(normalize(onPlanet(p + upward * reach)) * uRadius / 420.0)).r) - 0.5) * 2.0 - rib;
    n = normalize(n - (aside * fall.x + upward * fall.y) * (8.0 * wide * walls / reach));
    // Joints break the rock into faces that look left and right, up and down.
    vec2 face = smoothstep(0.44, 0.56, joints.ga) - 0.5;
    n = normalize(n + (aside * face.x + upward * face.y) * (0.5 * fine * walls * step_));
    open *= 1.0 - walls * 0.35 * smoothstep(0.5, 0.0, rib);
  }

  // From the walls comes one load, and from a crater another. Whichever is coarser shows.
  float along = dot(planet, vec3(0.4, 0.5, 0.3)) / 2600.0;
  float front = broad.a * 0.25 + small.r * 0.15 * fine;
  float apart = (1.0 - walls) * wide;
  cover.coarse = max(tongues(cover.coarse, lies.z, along, front, apart), tongues(thrown.y, thrown.z, along, front, apart));
  cover.deep -= stand;
  // Where rock looks out, it stands a step higher than the loose ground around it, and light falls on
  // the side of that step. Closer by, the map of the floor has ledges of its own.
  float steps = smoothstep(0.15, 0.6, foot) * wide * (1.0 - walls);
  if (steps > 0.0) {
    float high = 1.3 * smoothstep(0.5, -1.2, cover.deep);
    vec3 dx = dFdx(p);
    vec3 dy = dFdy(p);
    vec3 beside = cross(dy, up);
    vec3 before = cross(up, dx);
    float area = dot(dx, beside);
    vec3 rises = (dFdx(high) * beside + dFdy(high) * before) / (abs(area) < 1e-9 ? 1e-9 : area);
    n = normalize(n - rises * steps * min(1.0, 0.5 / max(length(rises), 1e-4)));
  }
  // Water sinks into hollows and stays below a slope, where fine soil holds it.
  cover.damp = uDamp * (1.0 - walls) * smoothstep(0.5, 4.5, cover.deep) * smoothstep(0.62, 0.3, broad.g * 0.7 + small.g * 0.3);
  // Where the cover is thin, wind and frost bring up the stones below it.
  cover.coarse = max(cover.coarse, 0.5 * smoothstep(0.9, 0.0, cover.deep) * (1.0 - walls));
  return cover;
}

/** Turns what lies there into a color. Loose is the ground where it lies deep. */
vec3 coverColor(Cover cover, Land land, vec3 planet, float altitude, float foot, vec3 loose) {
  // Seen from high above, rubble and thin soil follow each wall as lines, like contours on a map. Land has
  // few broad tones there, and only a wall itself still shows.
  float near = 1.0 - smoothstep(5.0, 22.0, foot);
  float bare = smoothstep(land.unsure, -land.unsure, cover.deep) * mix(land.walls, 1.0, near);
  // Snow fills the gaps between small stones first.
  float gravel = smoothstep(0.15, 0.7, cover.coarse) * (1.0 - 0.6 * uFrost) * near;
  // Between stones there is shade, so rubble is darker than the rock that it came from.
  vec3 color = mix(loose, uRubble * 0.66, 0.78 * gravel);
  color = mix(color, uRubble * mix(0.6, 1.02, land.shade), land.stone);
  if (bare > 0.0) {
    float bend = (texture(uNoise, planet / 2300.0).g - 0.5) * 26.0;
    vec3 rock = texture(uStrata, vec2((altitude + bend) / uStrataHeight, 0.5)).rgb;
    // Soft layers lie under what has fallen from all others, so only hard ones show their own color. From
    // far away, single layers would flicker along the walls like stitches.
    float own = seen(16.0, foot) * mix(0.35, 0.85, smoothstep(0.2, 0.55, land.hard));
    rock = mix(uRubble, rock, own) * mix(0.74, 1.1, land.bed);
    // Dust lies as a film on level rock. Only walls are swept clean.
    color = mix(color, mix(mix(rock, loose, 0.5), rock, land.walls), bare);
  }
  return color;
}
`;

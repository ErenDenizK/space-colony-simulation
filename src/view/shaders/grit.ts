/**
 * Grit: what lies on the ground at one's feet and is smaller than the stones of `near-stones.ts`.
 *
 * From eye height, soil is not a soft surface with spots of color. It has crumbs as wide as a thumb, and
 * each of them has a bright side, a dark side, and a shadow that points away from the star. The map of the
 * floor is too coarse for that, and so are the maps of the star's shadows: their filter is as wide as
 * such a crumb is long. So the ground works them out where it is drawn. Every crumb has a place in a cell,
 * and a pixel asks the cells around it. Farther away than a few steps, no pixel asks.
 *
 * They come with the small stones, see `standing.ts`.
 */

/** Cells of each layer in meters. Crumbs are an eighth to a third as wide as their cell. */
const CELLS = [0.105, 0.034] as const;
/** A pixel may be so wide, as shares of a cell, before a layer begins to fade, and until it is gone. */
const FADES = [0.05, 0.15] as const;
/** Fine relief between the crumbs: how wide, and how high, in meters. */
const SKIN = [
  [0.37, 0.0085],
  [0.083, 0.0021],
] as const;

const number = (value: number): string => value.toFixed(5);

/** Needs `cutAt`, `hash3`, and `uNoise`. */
export const GRIT = /* glsl */ `
uniform float uStanding; // see standing.ts
/** What crumbs do at one place: the slope that they add, and how much light from the star and the sky they leave. */
struct Grit {
  vec2 slope;
  float lit;
  float open;
  float tone;
  float crumb; // share of this place that is one
};
void gritOf(vec2 at, float cell, float share, float round_, vec2 away, float climb, float seen, inout Grit grit) {
  if (seen <= 0.0 || share <= 0.0) return;
  // No crumb looks out of its own cell, and only shadows do. So what darkens a place lies there, or toward the star.
  vec2 home = floor(at / cell);
  vec2 back = vec2(away.x > 0.0 ? -1.0 : 1.0, away.y > 0.0 ? -1.0 : 1.0);
  for (int y = 0; y <= 1; y++)
    for (int x = 0; x <= 1; x++) {
      vec2 one = home + vec2(x, y) * back;
      vec3 h = hash3(one + cell * 7919.0);
      if (h.z > share) continue;
      float luck = 1.0 - h.z / share;
      float wide = mix(0.07, 0.3, luck * luck * luck);
      float r = cell * wide;
      vec2 to = at - (one + mix(vec2(1.45 * wide), vec2(1.0 - 1.45 * wide), h.xy)) * cell;
      float turn = h.x * 41.0;
      vec2 side = vec2(cos(turn), sin(turn));
      vec2 own = vec2(dot(to, side), dot(to, vec2(-side.y, side.x)) * (1.1 + 0.5 * fract(h.y * 7.3))) / r;
      // None is an egg: each has its own dents.
      own += 0.16 * sin(own.yx * 2.6 + h.yz * 40.0) + 0.07 * sin(own.yx * 6.1 + h.zx * 40.0);
      // Broken rock has corners, and what water has rolled has none.
      float ring = mix(max(max(abs(own.x), abs(own.y)) * 0.96, abs(own.x) * 0.62 + abs(own.y) * 0.8), length(own), 0.15 + 0.5 * round_);
      float stands = mix(0.45, 0.9, fract(h.y * 13.7));
      float inside = seen * smoothstep(1.05, 0.9, ring);
      if (inside > 0.0) {
        // Flat on top, steep at the side, and tipped one way or another.
        vec2 lean = -stands * to / r * (0.35 + 1.9 * ring * ring * ring) + 0.55 * (fract(h.yx * 23.1) - 0.5);
        grit.slope = mix(grit.slope, lean, inside);
        grit.lit = mix(grit.lit, 1.0, inside);
        grit.tone = mix(grit.tone, 0.62 + 0.6 * fract(h.x * 17.9), inside);
        grit.open = mix(grit.open, 1.0, inside);
        grit.crumb = max(grit.crumb, inside);
        continue;
      }
      // Little light of the sky comes in right beside it.
      grit.open *= 1.0 - 0.3 * seen * smoothstep(1.4, 0.9, ring);
      float along = dot(to, away);
      float across = abs(dot(to, vec2(-away.y, away.x)));
      float reach = min(r * (0.5 + stands / climb), 0.85 * cell);
      float s = along / reach;
      if (s > 0.0 && s < 1.0)
        grit.lit = min(grit.lit, 1.0 - seen * smoothstep(1.0, 0.7, across / (r * (1.0 - 0.5 * s * s))) * smoothstep(1.0, 0.65, s));
    }
}
float skinHeight(vec3 wide, vec3 fine, vec2 much) {
  return much.x * (texture(uNoise, wide).a - 0.5) + much.y * (texture(uNoise, fine).g - 0.5);
}
/** A pixel is so wide at a place, and crumbs are so many there, from 0 to 1. */
Grit gritAt(vec2 at, float foot, float many, float rough, float round_, vec3 star) {
  Grit grit = Grit(vec2(0.0), 1.0, 1.0, 1.0, 0.0);
  float near_ = 1.0 - smoothstep(${number(CELLS[0] * FADES[0])}, ${number(CELLS[0] * FADES[1])}, foot);
  if (near_ <= 0.0) return grit;
  // They lie in drifts, as wind, water, and feet have left them, with cleaner ground between.
  vec4 drift = texture(uNoise, cutAt(at / 2.3 + 1.0));
  float gathers = smoothstep(0.42, 0.72, 0.55 * drift.r + 0.45 * drift.b);
  // A low star would draw every bump as a hole, and nothing that lies on them could be seen any more.
  rough *= mix(0.42, 1.0, smoothstep(0.15, 0.8, star.y)) * (0.45 + 0.9 * gathers);
  vec2 much = vec2(${number(SKIN[0][1])}, ${number(SKIN[1][1])} * (1.0 - smoothstep(0.002, 0.008, foot))) * rough * near_;
  float e = max(0.0025, foot);
  vec2 widths = vec2(${number(SKIN[0][0])}, ${number(SKIN[1][0])});
  vec3 wide = cutAt(at / widths.x + 3.0);
  vec3 fine = cutAt(at / widths.y + 9.0);
  float here = skinHeight(wide, fine, much);
  vec3 x = cutBeside(vec2(e, 0.0));
  vec3 z = cutBeside(vec2(0.0, e));
  grit.slope = vec2(skinHeight(wide + x / widths.x, fine + x / widths.y, much) - here, skinHeight(wide + z / widths.x, fine + z / widths.y, much) - here) / e;
  grit.open = clamp(1.0 + 26.0 * here, 0.7, 1.1);
  float flat_ = length(star.xz);
  vec2 away = flat_ > 1e-3 ? -star.xz / flat_ : vec2(1.0, 0.0);
  float climb = max(star.y, 0.04) / max(flat_, 0.05);
  float lie = many * (0.12 + 0.88 * gathers);
  gritOf(at, ${number(CELLS[1])}, 0.75 * lie, round_, away, climb, 1.0 - smoothstep(${number(CELLS[1] * FADES[0])}, ${number(CELLS[1] * FADES[1])}, foot), grit);
  gritOf(at, ${number(CELLS[0])}, 0.5 * lie, round_, away, climb, near_, grit);
  return grit;
}
`;

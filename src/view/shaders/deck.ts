/**
 * What the sea, the years, and people do to the deck of a raft.
 *
 * Nothing here is strewn at random over the town. Spray comes over the sides that lie open to the
 * wind, keeps them wet, and dries to salt farther in. A new raft is pale and clean, and an old one
 * is stained. Each joint that broke has left a patch. Feet keep their ways bare. Belongs behind
 * `RIDING` and `GROUND`.
 */

import { RAFT_HALF } from '../honeycomb.ts';
import { DECK_HEIGHT } from '../objects/rafts.ts';
import { ifAnswers } from '../wet-switch.ts';

export const DECK = /* glsl */ `
${ifAnswers('float soaks = 0.0; // how wet the spray of the sea keeps a place on a deck\n')}/** How much people walk at a place, from 0 to 1. */
float troddenAt(vec2 at) {
  float fine = settledShare(uSettledNear, at);
  float wide = settledShare(uSettledTown, at) * (1.0 - fine);
  float feet = 0.0;
  if (wide > 0.0) feet += wide * settledRaw(uSettledTown, 0.0, at).g;
  if (fine > 0.0) feet += fine * settledRaw(uSettledNear, 1.0, at).g;
  return smoothstep(0.12, 0.8, feet);
}
/** \`age\` goes from 0 for a new raft to 1 after a lifetime, and \`patched\` grows with each repair. */
void weathered(vec3 p, float level, float away, float age, float patched, inout vec3 color, inout float gloss) {
  vec4 cell = cellAt(p.xz);
  vec2 way = p.xz - cell.zw;
  vec4 plane = planeAt(cell.xy);
  float luck = fract(sin(dot(cell.xy, vec2(12.99, 78.23))) * 4375.85);
  vec2 ahead = uAfloat.xy;
  vec2 right = vec2(uAfloat.y, -uAfloat.x);
  float tall = uTrain.y * max(abs(plane.w) - 1.0, 0.0);

  // Spray comes from the sides behind which there is open water.
  float spray = 0.0;
  float rim = 1e3;
  float along = 0.0;
  for (int i = 0; i < 6; i++) {
    vec2 steps = i % 3 == 0 ? vec2(1.0, 0.0) : i % 3 == 1 ? vec2(0.0, 1.0) : vec2(-1.0, 1.0);
    if (i > 2) steps = -steps;
    vec2 out_ = ahead * (steps.x + 0.5 * steps.y) + right * 0.8660254 * steps.y;
    float off = ${RAFT_HALF.toFixed(1)} - dot(way, out_);
    if (off < rim) {
      rim = off;
      along = dot(way, vec2(out_.y, -out_.x));
    }
    if (planeAt(cell.xy + steps).w > 0.5) continue;
    float meets = smoothstep(-0.35, 0.75, -dot(out_, uWind));
    spray = max(spray, (0.3 + 0.7 * meets) * exp(-max(off, 0.0) / (1.4 + 3.4 * meets * min(tall, 3.0))));
  }
  spray *= 0.35 + 0.65 * smoothstep(0.1, 1.0, tall);

  // The noise repeats like tiles, but a cut through it at a slant does not.
  vec3 at = vec3(p.x, 40.0 * luck + 0.618 * p.x - 0.414 * p.z, p.z);
  float broad = texture(uNoise, at / 131.0).r;
  float blots = texture(uNoise, at.zyx / 83.0).g;
  float speck = texture(uNoise, at / 17.3).a;
  float feet = level > 0.5 ? troddenAt(p.xz) : 0.0;

  // The years: a new coat is pale, an old one is dull and full of stains, and each raft has its own.
  color *= mix(1.42, 1.0, smoothstep(0.0, 0.3, age)) * mix(0.86, 1.14, luck);
  color *= mix(vec3(1.0), mix(vec3(1.05, 1.0, 0.92), vec3(0.93, 1.0, 1.04), fract(luck * 7.0)), 0.8);
  float stained = age * smoothstep(0.45, 0.95, broad * 0.6 + blots * 0.4);
  color *= mix(vec3(1.0), vec3(0.6, 0.58, 0.55), stained * (0.5 + 0.3 * speck));

  if (level > 0.5) {
    // Sheets that were laid over a crack or in place of rotten planks.
    vec2 own = vec2(dot(way, right), dot(way, ahead));
    vec2 size = vec2(3.7, 2.64);
    vec2 slot = own / size + 13.0 * luck;
    vec2 id = floor(slot);
    vec3 h = fract(sin(vec3(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)), dot(id, vec2(419.2, 371.9))) + 90.0 * luck) * 43758.5453);
    if (h.x < 0.006 + 0.012 * age + 0.07 * patched) {
      vec2 in_ = (0.5 - abs(fract(slot) - 0.5)) * size - vec2(0.12 + 0.7 * h.y, 0.1 + 0.5 * h.z);
      float inside = min(in_.x, in_.y);
      float near = 1.0 - smoothstep(25.0, 90.0, away);
      vec3 sheet = h.y < 0.3 ? vec3(0.2, 0.165, 0.13) : h.y < 0.75 ? vec3(0.3, 0.3, 0.287) : vec3(0.16, 0.172, 0.176);
      float edge = max(fwidth(inside), 0.004);
      color = mix(color, sheet * (0.9 + 0.2 * speck), 0.8 * smoothstep(-edge, edge, inside));
      color *= 1.0 - 0.6 * near * smoothstep(0.035 + edge, 0.01, abs(inside));
    }
    // Rust runs from the steel at the edge: the posts for the ropes, and the joints.
    float steel = max(smoothstep(1.0, 0.25, abs(abs(along) - 6.4)) * smoothstep(1.5, 0.3, abs(rim - 1.3)),
      smoothstep(0.7, 0.15, abs(abs(along) - 8.6)) * smoothstep(2.2, 0.2, rim));
    color = mix(color, vec3(0.2, 0.095, 0.05), 0.6 * (0.25 + 0.75 * age) * steel * smoothstep(0.3, 0.65, speck));
  }

  // Feet keep their ways bare, and nothing settles there.
  color = mix(color, color * 1.5 + vec3(0.018, 0.017, 0.015), 0.62 * feet * (0.7 + 0.6 * speck));
  gloss = max(gloss, 0.2 * feet);

  float wetness = 1.25 * spray + 0.3 * (blots - 0.5) + 0.07 * (speck - 0.5);
  float wet = smoothstep(0.42, 0.84, wetness);
${ifAnswers('  soaks = wet * (1.0 - uIce.x) * step(0.9, level);\n')}  // Where it dries before the next storm, the salt stays: most at the edge of the wet, less inward.
  float crust = smoothstep(0.0, 0.62, wetness + 0.25 * (broad - 0.5)) * (1.0 - smoothstep(0.46, 0.74, wetness)) * smoothstep(0.015, 0.2, spray);
  crust *= (0.75 + 0.5 * (speck - 0.5)) * (1.0 - 0.8 * feet);
  color = mix(color, vec3(0.6, 0.6, 0.58), min(0.5 * crust, 0.26));
  gloss *= 1.0 - 0.8 * min(crust, 1.0);
  // Rain stays in a few shallow places.
  if (level > 0.9) wet = max(wet, 0.6 * smoothstep(0.93, 1.0, 0.6 * blots + 0.4 * broad + 0.12 * (speck - 0.5)));
  color *= 1.0 - 0.32 * wet;
  gloss = max(gloss, 0.55 * wet);
}
/** Whether a place lies on the deck and not at its edge. No water stands in the grooves there. */
bool isInside(vec3 p, float stands) {
  vec2 way = p.xz - cellAt(p.xz).zw;
  return stands > ${(DECK_HEIGHT - 0.12).toFixed(2)} && dot(way, sideOf(way).xy) < ${(RAFT_HALF - 0.5).toFixed(1)};
}
/**
 * Waves that climb the open sides of a raft. Each one comes up quickly, white and torn, and runs down
 * again until the next one is there. \`stands\` is the height above the still water, in meters.
 */
void surged(vec3 p, float level, float stands, inout vec3 color, inout float gloss) {
  vec4 cell = cellAt(p.xz);
  vec4 plane = planeAt(cell.xy);
  float tall = min(uTrain.y * max(plane.w - 1.0, 0.0), 2.6);
  if (tall < 0.15 || stands > 3.2 || level > 0.75) return;
  vec2 way = p.xz - cell.zw;
  vec4 side = sideOf(way);
  if (planeAt(cell.xy + side.zw).w > 0.5) return;
  float meets = smoothstep(-0.2, 0.8, -dot(side.xy, uWind));
  float along = dot(way, vec2(side.y, -side.x));
  float luck = fract(sin(dot(cell.xy, vec2(12.99, 78.23))) * 4375.85);
  // The crests do not arrive along the whole side at once.
  float wave = uTrain.x + along / 37.0 + 1.3 * texture(uNoise, vec3(along / 31.0, luck, 0.03 * uTrain.x)).r + 5.0 * luck;
  float since = fract(wave);
  float force = 0.4 + 0.6 * fract(sin(floor(wave) * 12.99 + 40.0 * luck) * 4375.85);
  float rises = smoothstep(0.0, 0.14, since) * pow(max(1.0 - since, 0.0), 1.5);
  // The noise is cut at a slant along the side. Straight cuts would repeat after one length each.
  float torn = texture(uNoise, vec3(along / 2.9, stands / 5.3 - 0.4 * since, luck + 0.21 * floor(wave) + along / 7.1)).g;
  float fine = texture(uNoise, vec3(along / 0.8, stands / 1.1 + since, luck + along / 1.87)).r;
  // It has no edge above: the higher, the thinner it gets, until only drops are left.
  float top = meets * tall * force * (0.25 + 1.1 * rises * (0.7 + 0.6 * torn));
  float body = clamp(1.0 - stands / max(top, 0.05), 0.0, 1.0);
  float white = body * (0.45 + 0.75 * fine) * smoothstep(0.05, 0.5, top);
  // What ran down leaves threads of foam behind.
  float high = meets * tall * force * 1.1;
  float threads = smoothstep(0.45, 0.85, texture(uNoise, vec3(along / 0.45, stands / 6.0, luck + along / 1.03)).b);
  white = max(white, 0.32 * threads * clamp(1.0 - stands / max(high, 0.05), 0.0, 1.0) * smoothstep(0.95, 0.4, since));
  color = mix(color, vec3(0.74, 0.78, 0.79), min(0.9 * white, 0.9));
  gloss = mix(gloss, 0.12, white);
}
`;

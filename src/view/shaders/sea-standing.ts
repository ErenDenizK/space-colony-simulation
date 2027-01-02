/**
 * What the sea does around a thing that stands or floats in it: a boulder, a boat, a hull, a
 * breakwater. All of them come from one map, drawn in `src/view/sea-standing.ts`, which only says how far
 * off the nearest side is, how large that thing is, and which way leads out.
 */

/** Half the width of the map, in meters. It is the same for each town, so the shaders need no number. */
export const STANDING_HALF = 256;
/** Where nothing stands within so many meters, the map says just this. */
export const STANDING_FAR = 24;

const FAR = STANDING_FAR.toFixed(1);

/** Goes behind `WASH`, in the programs of the sea. Nothing in front of it needs it. */
export const STANDING = /* glsl */ `
uniform sampler2D uStanding; // distance to the nearest side, size of that thing, both in meters, and the way out
vec4 standingAt(vec2 at) {
  if (max(abs(at.x), abs(at.y)) > ${(STANDING_HALF - 0.5).toFixed(1)}) return vec4(${FAR}, 0.0, 0.0, 0.0);
  return textureLod(uStanding, at / ${(2 * STANDING_HALF).toFixed(1)} + 0.5, 0.0);
}
/**
 * Changes the water around whatever stands in it, and the gusts that roughen it. Returns the share of
 * the light that still finds its way down beside the thing.
 */
float aroundStanding(vec2 at, float lift, float foot, inout Shore shore, inout float gusts) {
  vec4 here = standingAt(at);
  float off = here.x;
  if (off >= ${(STANDING_FAR - 0.05).toFixed(2)}) return 1.0;
  float size = here.y;
  float fades = smoothstep(1.0, 0.55, off / min(5.0 + 4.0 * size, ${FAR}));
  // The way out is as long as the share of the waves that comes here, and there is none between two things.
  vec2 outward = here.zw;
  float met = min(length(outward), 1.0);
  // The largest stones in the surf have foam of their own. See aroundStones.
  float own = 1.0;
  for (int i = 0; i < uStones; i++) {
    float beside = length(at - uStone[i].xy);
    own *= 1.0 - uStone[i].w * smoothstep(8.0, 5.0, beside / max(uStone[i].z, 0.1));
  }
  if (own <= 0.01) return 1.0;
  // On the open sea, waves go with the wind. At a shore, they have turned toward it.
  float lined = smoothstep(4.5 * uTrain.w, 1.7 * uTrain.w, shore.depth);
  vec2 ahead = mix(uSeaWind, uPlane.xy / max(length(uPlane.xy), 1e-6), lined);
  ahead /= max(length(ahead), 1e-3);
  vec2 aside = vec2(-ahead.y, ahead.x);
  float tall = met * min(uTrain.y * mix(shore.free, 0.8, lined), 0.7 * shore.depth + 0.12);

  // Each crest throws foam up on the side that it hits, and it slides back before the next one.
  float meets = smoothstep(-0.3, 0.9, -dot(outward, ahead) / max(met, 0.1));
  float ragged = noiseAt(cutAt(at / 5.0) + vec3(0.0, uCaps.w * 8.0, 0.0), foot / 5.0).r - 0.5;
  float beats = smoothstep(-0.45, 0.6, lift / max(tall, 0.05) + 0.5 * ragged);
  float power = smoothstep(0.08, 0.9, tall);
  // However high a storm is, a crest throws its foam only a few meters far before the next one takes it away.
  float wide = (0.16 + 0.1 * min(size, 3.0) + 0.85 * min(tall, 1.4) * meets * (0.25 + 0.75 * beats)) * (1.0 + 1.2 * ragged);
  float away = max(off, 0.0);
  float share = 0.55 * exp(-away / 0.2) * smoothstep(0.0, 0.3, tall);
  share = max(share, 0.9 * power * (0.3 + 0.7 * meets) * (0.45 + 0.55 * beats) * exp(-away / wide));

  // What is torn off drifts away behind it. So a look against the waves tells where foam comes from.
  float lee = 0.0;
  float gone = 0.0;
  float last = off;
  float reached = 0.0;
  float bends = (noiseAt(cutAt(at / 9.0 + 3.0) + vec3(0.0, uCaps.w * 3.0, 0.0), foot / 9.0).g - 0.5) * 0.5;
  for (int i = 0; i < 6; i++) {
    gone += clamp(last, 0.45, 6.0);
    vec4 there = standingAt(at - ahead * gone + aside * bends * gone);
    last = there.x;
    float behind = smoothstep(0.45 + 0.06 * gone, -0.2, last) * exp(-gone / (3.0 + 3.0 * size));
    lee = max(lee, behind);
    reached = max(reached, behind * length(there.zw));
  }
  lee *= fades * own;
  vec2 drifts = at - uFoamDrift;
  drifts = vec2(dot(drifts, ahead), dot(drifts, aside));
  float streaks = noiseAt(cutAt(drifts / vec2(6.0, 2.1) + 11.0), foot / 2.1).g * 0.6
    + noiseAt(cutAt(drifts / vec2(2.3, 0.9) + 4.0), foot / 0.9).r * 0.4;
  share = max(share, smoothstep(0.1, 1.2, uTrain.y) * reached * fades * mix(0.1, 0.66, smoothstep(0.38, 0.66, streaks)));
  // The old ship is open at its end, and calm inside.
  float foam = 0.95 * netOf(at - ahead * 0.5 * beats, min(share, 0.66) * own, 0.7, 0.47, foot) * smoothstep(-1.2, -0.3, off);
  shore.foam = max(shore.foam, foam);
  shore.lump = max(shore.lump, 0.35 * foam * beats * meets);

  // Small waves do not come through to the lee.
  gusts *= 1.0 - 0.75 * lee;

  // A wall sends waves back, and a boat that the sea lifts pushes some of its own. Long ones are faster.
  // Rounded to whole beats of the train, they go on when its count begins again.
  float number = 6.2831853 / (1.3 + 0.45 * min(size, 5.0));
  vec2 numbers = number * vec2(1.0, 2.1);
  float round_ = 6.2831853 / (64.0 * uPlane.z);
  vec2 beat = floor(uPlane.w * sqrt(numbers) / round_ + 0.5) * round_;
  vec2 phases = numbers * (off + 0.5 * ragged) - beat * uTrain.x * uPlane.z;
  float parts = smoothstep(0.25, 0.7, noiseAt(cutAt(at / 6.5 + 7.0) + vec3(0.0, uCaps.w * 6.0, 0.0), foot / 6.5).b);
  float strength = (0.1 + 0.18 * smoothstep(0.03, 0.7, tall)) * fades * exp(-away / (2.5 + 1.3 * size))
    * (0.45 + 0.55 * meets) * smoothstep(0.2, 1.2, size) * parts * (1.0 - 0.6 * foam) * own;
  vec2 clear = smoothstep(vec2(1.6), vec2(0.5), numbers * foot);
  vec2 heave = strength * vec2(1.0, 0.6) * sin(phases) * clear;
  shore.slope += outward * (heave.x + heave.y);
  shore.lost += 0.5 * strength * strength * (1.0 - clear.x);
  // Right at its side it is dark, but a wave that goes over a stone lies in the light.
  return 1.0 - 0.4 * own * smoothstep(1.2, 0.0, off) * smoothstep(-0.5, -0.1, off);
}
`;

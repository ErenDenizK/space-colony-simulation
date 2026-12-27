/**
 * Loose rock, the same as in the wall that it fell from. It broke along its layers and cracks, so
 * it has faces and edges at every size. The wind keeps the side bare that it blows on, and dust
 * stays on top and in the lee. Without air, small impacts round every edge instead.
 */

/** Needs `uRubble`, `uStrata`, `uNoise`, `uWind`, `uWindFeel`, `uTread`, and the colors of the ground. */
export const ROCK = /* glsl */ `
vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

/** The face of a break at a place: its tilt, and how far it is to its edge. Lengths are in faces. */
vec4 brokenAt(vec3 p) {
  vec3 home = floor(p);
  vec3 f = p - home;
  float first = 8.0;
  float second = 8.0;
  vec3 tilt = vec3(0.5);
  for (int z = -1; z <= 1; z++)
    for (int y = -1; y <= 1; y++)
      for (int x = -1; x <= 1; x++) {
        vec3 g = vec3(x, y, z);
        vec3 h = hash33(home + g);
        vec3 to = g + 0.15 + 0.7 * h - f;
        float d = dot(to, to);
        if (d < first) { second = first; first = d; tilt = h; } else second = min(second, d);
      }
  return vec4(fract(tilt * 7.31) * 2.0 - 1.0, sqrt(second) - sqrt(first));
}

/** Color of loose rock. The vector on is a place on it in meters, chance differs from piece to piece. */
vec3 rockColor(vec3 p, vec3 on, vec3 up, float size, float foot, float chance, float away, inout vec3 n) {
  vec3 whole = n;
  // Each piece comes from one layer, and its own thin layers lie as they came to rest.
  float bed = texture(uNoise, vec3(chance * 9.0, 0.4, 0.7)).r;
  vec3 layer = texture(uStrata, vec2(0.05 + 0.9 * fract(chance * 7.7), 0.5)).rgb;
  // Where rust lies on everything, a loose piece is no more colorful than the plates beside it.
  vec3 color = mix(layer, uRubble, mix(0.4, 0.85, uSand.a)) * mix(0.62, 0.9, bed);
  vec3 axis = normalize(vec3(chance - 0.5, 1.4, fract(chance * 5.3) - 0.5));
  float along = dot(on, axis);

  float pixel = max(length(dFdx(on)), length(dFdy(on)));
  float broad = 1.0 - smoothstep(0.05, 0.2, pixel);
  float sharp = mix(0.3, 1.0, uWindFeel.w);
  float close = 1.0 - smoothstep(0.012, 0.05, pixel);
  if (broad > 0.0) {
    // Large faces, flatter than wide because the rock splits along its layers.
    vec3 split = on + axis * along * 0.7;
    vec4 large = brokenAt(split / 0.36 + chance * 17.0);
    n = normalize(n + large.xyz * 0.42 * sharp * broad);
    color *= 1.0 + 0.16 * large.x * broad;
    // Edges are worn pale.
    color *= 1.0 + 0.22 * sharp * smoothstep(0.1, 0.0, large.w) * broad;
    vec4 bands = texture(uNoise, vec3(along / 0.9 + chance, 0.21, chance));
    color *= mix(1.0, 0.8 + 0.4 * bands.g, broad);
    if (close > 0.0) {
      vec4 small = brokenAt(split / 0.105 + 5.0);
      n = normalize(n + small.xyz * 0.24 * sharp * close);
      color *= 1.0 + 0.14 * small.y * close;
      vec4 grit = texture(uNoise, on.yzx / 0.31);
      color *= 1.0 + 0.5 * (grit.r - 0.5) * close;
    }
    // A few cracks run through the whole piece.
    vec4 crack = brokenAt(split / 0.95 + chance * 3.0);
    float open = smoothstep(0.035 + pixel, 0.0, crack.w) * smoothstep(0.42, 0.55, texture(uNoise, on / 3.1 + chance).b);
    color *= 1.0 - 0.62 * open * broad;
  }

  // A film of the finest dust sticks to every face, so rock is never far from the color of its
  // ground. Wind and rain take some of it away.
  float calm = 1.0 - uTread.w;
  color = mix(color, uPlain * 0.92, mix(0.16, 0.62, calm));
  // Dust lies where nothing takes it away: on level faces, in the lee, and around the foot. Without
  // wind it also stays on slopes, and it has no sharp edge.
  // Around stones the open ground is a mixture as well, and its dust alone would shine out of it.
  vec3 dust = mix(uPlain * mix(1.0, 0.8, uSand.a), uFrostColor, uFrost);
  dust = mix(dust, mix(uPatch, vec3(dot(uPatch, vec3(0.3, 0.6, 0.1))), 0.25), 0.6 * uSand.a);
  float uneven = (texture(uNoise, p / 1.9 + chance).g - 0.5) * mix(1.0, 0.5, calm);
  float level = dot(mix(whole, n, 0.6), up);
  float lee = uTread.w * dot(whole.xz, uWind);
  float lies = smoothstep(mix(0.62, 0.1, calm), 0.95, level + 0.22 * lee + 0.5 * uneven);
  lies = max(lies, 0.75 * uTread.w * smoothstep(0.35, 0.95, lee + 0.5 * uneven + 0.2 * level));
  float low = foot + uneven * 0.2 * size;
  lies = max(lies, 0.85 * smoothstep(0.2 * size + 0.05, 0.0, low));
  return mix(color, dust, 0.86 * lies);
}
`;

/** Bodies in the sky: a star, a giant with its bands and rings, and planets, each on one square. */

export const BODY_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 uRotation;
in vec2 corner; // from -1 to 1
in vec4 place; // direction from the eye, tangent of its half width
in vec4 sun; // direction from the body to its star, kind: 0 a planet, 1 a giant, 2 a star
in vec4 tint; // light of its bright parts, and how much of it has the even light of a point
in vec4 dark; // light of its dark parts, share of it that is drawn
in vec4 axis; // pole, turn around it
in vec4 more; // rings, half width of the square, light of the air around it, light of a point
out vec2 vAt;
flat out vec4 vPlace;
flat out vec3 vRight;
flat out vec3 vUp;
flat out vec4 vSun;
flat out vec4 vTint;
flat out vec4 vDark;
flat out vec4 vAxis;
flat out vec4 vMore;
void main() {
  vec3 right = cross(place.xyz, axis.xyz);
  float size = length(right);
  right = size > 1e-3 ? right / size : normalize(cross(place.xyz, vec3(0.31, 0.2, 0.93)));
  vec3 up = cross(right, place.xyz);
  vAt = corner * more.y;
  vPlace = place;
  vRight = right;
  vUp = up;
  vSun = sun;
  vTint = tint;
  vDark = dark;
  vAxis = axis;
  vMore = more;
  vec3 at = place.xyz + (right * vAt.x + up * vAt.y) * place.w;
  // As far away as anything can be, so that hills, houses, and the world itself cover it.
  gl_Position = (uRotation * vec4(at, 0.0)).xyww;
}
`;

export const BODY_FRAGMENT = /* glsl */ `
precision highp float;
uniform highp sampler3D uNoise;
in vec2 vAt;
flat in vec4 vPlace;
flat in vec3 vRight;
flat in vec3 vUp;
flat in vec4 vSun;
flat in vec4 vTint;
flat in vec4 vDark;
flat in vec4 vAxis;
flat in vec4 vMore;
layout(location = 0) out vec4 outColor;

/** Light and dark bands of a giant. Winds of different speed draw their borders out and fold them. */
vec3 bands(vec3 n) {
  vec3 pole = vAxis.xyz;
  float y = dot(n, pole);
  vec3 a = normalize(abs(pole.y) < 0.9 ? cross(pole, vec3(0.0, 1.0, 0.0)) : cross(pole, vec3(1.0, 0.0, 0.0)));
  vec3 b = cross(pole, a);
  vec2 flat_ = vec2(dot(n, a), dot(n, b));
  float s = sin(vAxis.w);
  float c = cos(vAxis.w);
  flat_ = vec2(c * flat_.x - s * flat_.y, s * flat_.x + c * flat_.y);

  // Slow waves, eddies along the borders, and threads that the wind pulls along.
  float wave = texture(uNoise, vec3(flat_.x, y * 2.2, flat_.y) * 0.21 + 0.13).g - 0.5;
  float eddy = texture(uNoise, vec3(flat_.x * 0.55, y * 2.1, flat_.y * 0.55) + 0.41).r - 0.5;
  float curl = texture(uNoise, vec3(flat_.x * 1.3, y * 5.2, flat_.y * 1.3) + 0.77).b - 0.5;
  float at = y + 0.034 * wave + 0.026 * eddy + 0.010 * curl;
  float wide = texture(uNoise, vec3(0.13, at * 0.43 + 0.29, 0.37)).r;
  float narrow = texture(uNoise, vec3(0.61, at * 1.15 + 0.17, 0.83)).a;
  float thread = texture(uNoise, vec3(flat_.x * 0.35, at * 6.5, flat_.y * 0.35) + 0.23).g - 0.5;
  // Winds that blow east and west by turns cut the clouds into belts, wider ones near the middle.
  float belts = 0.5 + 0.5 * sin(6.2832 * (at * (3.1 + 1.3 * abs(at)) + 1.1 * (wide - 0.5)));
  float bright = 0.34 * wide + 0.30 * narrow + 0.34 * belts + 0.20 * thread + 0.16 * eddy;
  // A bright belt of rising air runs along the middle, and the poles are dull.
  bright += 0.16 * exp(-at * at * 70.0);
  bright = smoothstep(0.24, 0.74, bright);
  bright *= 1.0 - 0.45 * smoothstep(0.62, 0.98, abs(y));
  return mix(vDark.rgb, vTint.rgb, bright);
}

/** Rings: light in some places, empty in others. \`r\` is in radii of the giant. */
float ringAt(float r) {
  float inside = smoothstep(1.24, 1.3, r) * (1.0 - smoothstep(2.2, 2.27, r));
  float grain = texture(uNoise, vec3(0.37, r * 0.9, 0.71)).a;
  float gap = 1.0 - 0.9 * smoothstep(0.035, 0.015, abs(r - 1.99));
  return inside * gap * mix(0.35, 1.0, smoothstep(0.2, 0.8, grain)) * (0.45 + 0.55 * smoothstep(1.4, 1.62, r));
}

void main() {
  float r = length(vAt);
  float pixel = max(fwidth(r), 1e-5);
  float disc = 1.0 - smoothstep(1.0 - pixel, 1.0 + pixel * 0.5, r);
  float deep = sqrt(max(1.0 - r * r, 0.0));
  vec3 color;
  float cover = disc;
  if (vSun.w > 1.5) {
    color = vTint.rgb * (0.55 + 0.45 * deep);
  } else {
    vec2 q = r > 1.0 ? vAt / r : vAt;
    vec3 n = vRight * q.x + vUp * q.y - vPlace.xyz * deep;
    float facing = dot(n, vSun.xyz);
    // Air at the border of day and night softens it. Bare worlds are too small in the sky to show.
    float lit = pow(max(facing + 0.03, 0.0) / 1.03, 1.08);
    lit = mix(lit, vMore.w, vTint.a);
    color = vTint.rgb;
    if (vSun.w > 0.5) {
      color = bands(n);
      // High haze covers the bands where the eye looks at them from the side, and swallows light.
      float side = 1.0 - deep;
      color = mix(color, vTint.rgb * vec3(0.88, 0.94, 1.0), 0.45 * side * side);
      color *= mix(0.5, 1.0, sqrt(deep));
      // Its air is deep. Day fades slowly there, turns red, and reaches far past the border. Its night
      // is never quite black, and a last shine along the edge tells that the dark part is a ball too.
      float evening = pow(clamp((facing + 0.24) / 1.24, 0.0, 1.0), 1.6);
      vec3 late = mix(vec3(1.0, 0.5, 0.26), vec3(1.0), smoothstep(-0.12, 0.42, facing));
      vec3 night = vec3(0.42, 0.62, 1.0) * (0.010 + 0.034 * side * side * side);
      color = mix(color * (evening * late + night), color * lit, vTint.a);
    } else {
      color *= lit;
    }

    // With the star behind it, the air of a giant bends some light around its edge.
    if (vMore.z > 0.0) {
      vec2 star = vec2(dot(vSun.xyz, vRight), dot(vSun.xyz, vUp)) / vPlace.w;
      vec2 rim = vAt / max(r, 1e-4);
      float behind = max(dot(vSun.xyz, vPlace.xyz), 0.0);
      float close = dot(star, star) > 1e-9 ? dot(rim, normalize(star)) : 1.0;
      float thin = exp(-abs(r - 1.0) / max(0.006, pixel * 0.8));
      float toward = pow(behind, 60.0) * mix(1.0, 0.5 + 0.5 * close, smoothstep(0.05, 0.6, length(star)));
      color += vec3(1.0, 0.56, 0.27) * vMore.z * thin * toward;
      cover = max(cover, thin * toward * step(1.0, r) * step(0.02, thin * toward));
    }

    if (vMore.x > 0.0) {
      // The rings lie in the plane of the equator. From the ground they are only a thin line.
      float lean = dot(vPlace.xyz, vAxis.xyz);
      float open = max(abs(lean), fwidth(vAt.y) * 0.7) * (lean < 0.0 ? -1.0 : 1.0);
      float along = -vAt.y * sqrt(max(1.0 - lean * lean, 0.0)) / open;
      vec3 p = vRight * vAt.x + vUp * vAt.y + vPlace.xyz * along;
      float far = length(vec2(vAt.x, vAt.y / open));
      float there = ringAt(far) * vMore.x;
      float before = along < 0.0 || r > 1.0 ? 1.0 : 1.0 - disc;
      // The giant throws its shadow on them.
      float toward = dot(p, vSun.xyz);
      float aside = length(p - vSun.xyz * toward);
      float shade = toward < 0.0 ? smoothstep(0.96, 1.04, aside) : 1.0;
      vec3 dust = mix(vTint.rgb, vec3(dot(vTint.rgb, vec3(0.333))), 0.35) * 0.85 * shade;
      float share = there * before;
      color = mix(color * step(1e-4, cover), dust, share / max(share + cover * (1.0 - share), 1e-4));
      cover = share + cover * (1.0 - share);
    }
  }
  cover *= vDark.a;
  if (cover < 0.002) discard;
  outColor = vec4(color, cover);
}
`;

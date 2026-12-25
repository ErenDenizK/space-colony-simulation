import {
  AdditiveBlending,
  Color,
  FrontSide,
  Mesh,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import { gridSurface, orientOutward } from '../../kit/shapes';
import type { SurfaceKit } from '../../kit/surfaces';

const LENGTH = 8.5;
const LENS = 0.09;
/** Growth of the radius per meter. */
const SPREAD = 0.15;

/**
 * Dust in the light of a headlight. The stage lights the air too, but it follows a lamp for a few
 * meters only and in long steps, which is too coarse for a beam as thin as this one. Here the light
 * along each line of sight is summed over the stretch inside the cone, so it begins at the lens and
 * ends softly on all sides.
 */
export function createBeams(
  surfaces: SurfaceKit,
  beams: readonly { from: Vector3; toward: Vector3 }[],
  color: Color,
  strength: number,
): Mesh[] {
  const loops = [0, 0.02, 0.06, 0.14, 0.3, 0.6, 1].map((share) =>
    Array.from({ length: 40 }, (_, i) => {
      const [x, angle] = [share * LENGTH, (i / 40) * Math.PI * 2];
      const r = LENS + x * SPREAD;
      return new Vector3(x, Math.cos(angle) * r, Math.sin(angle) * r);
    }),
  );
  const closing = (x: number) => Array.from({ length: 40 }, () => new Vector3(x, 0, 0));
  const cone = orientOutward(
    gridSurface([closing(0), ...loops, closing(LENGTH)], { closed: true }),
  );
  const material = new ShaderMaterial({
    side: FrontSide,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: {
      beamColor: { value: color.clone().multiplyScalar(strength) },
      worldDustiness: surfaces.world.worldDustiness,
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      varying vec3 vWorld;
      varying vec3 vEye;
      void main() {
        vLocal = position;
        vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vLocal;
      varying vec3 vWorld;
      varying vec3 vEye;
      uniform vec3 beamColor;
      uniform float worldDustiness;
      const float LENGTH = ${LENGTH.toFixed(2)};
      const float LENS = ${LENS.toFixed(2)};
      const float SPREAD = ${SPREAD.toFixed(3)};
      void main() {
        vec3 ray = normalize(vLocal - vEye);
        // Where the line of sight leaves the cone again: its wall, one of its ends, or the ground.
        float leave = ray.x > 0.0 ? (LENGTH - vLocal.x) / max(ray.x, 1e-5) : vLocal.x / max(-ray.x, 1e-5);
        float wall = LENS + SPREAD * vLocal.x;
        float a = dot(ray.yz, ray.yz) - SPREAD * SPREAD * ray.x * ray.x;
        float b = dot(vLocal.yz, ray.yz) - wall * SPREAD * ray.x;
        // The start lies on the wall, so one root is zero and the other is -2b / a.
        float other = abs(a) > 1e-6 ? -2.0 * b / a : -1.0;
        if (other > 1e-4 && length(vLocal.yz) > wall * 0.97) leave = min(leave, other);
        float down = (vWorld - cameraPosition).y / length(vWorld - cameraPosition);
        if (down < -1e-4) leave = min(leave, max(vWorld.y, 0.0) / -down);
        float stride = max(leave, 0.0) / 24.0;
        float light = 0.0;
        for (int i = 0; i < 24; i++) {
          vec3 p = vLocal + ray * stride * (float(i) + 0.5);
          float r = length(p.yz) / (LENS + SPREAD * p.x);
          float cone = max(0.0, 1.0 - r * r);
          float ahead = clamp(p.x / LENGTH, 0.0, 1.0);
          float fade = (1.0 - ahead) * (1.0 - ahead);
          light += cone * cone * fade / (0.3 + 0.55 * p.x + 0.16 * p.x * p.x);
        }
        // Along the beam the eye looks through all of it at once. Held back there, or the light would
        // hide the front of the rover behind a gray cloud.
        float toEye = mix(1.25, 0.3, smoothstep(0.1, 0.9, abs(ray.x)));
        gl_FragColor = vec4(beamColor * light * stride * toEye * mix(0.45, 1.0, worldDustiness), 1.0);
      }`,
  });
  return beams.map(({ from, toward }) => {
    const mesh = new Mesh(cone, material);
    mesh.name = 'beam';
    mesh.position.copy(from);
    mesh.quaternion.copy(
      new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), toward.clone().normalize()),
    );
    // Above everything that is solid, and below the glass that one looks through.
    mesh.renderOrder = 1;
    return mesh;
  });
}

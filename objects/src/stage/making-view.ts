import {
  BufferAttribute,
  DoubleSide,
  type Material,
  Matrix3,
  Matrix4,
  MeshDepthMaterial,
  type Object3D,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { type Making, MAKING_GLSL, MAKING_LIGHT_GLSL } from '../kit/making';

/**
 * Shows an object at any share of its work, with the same shader text that the page uses. Returns
 * what sets the share. Call it before the first picture.
 */
export function showMaking(root: Object3D, making: Making): (work: number) => void {
  const work = { value: 1 };
  root.add(making.temporary);
  root.updateWorldMatrix(true, true);
  const toObject = new Matrix4().copy(root.matrixWorld).invert();
  const patched = new Set<Material>();
  const depth = new MeshDepthMaterial({ side: DoubleSide });
  patch(depth, work);
  const temporary: Object3D[] = making.temporary.children;
  for (const mesh of [...making.meshes, ...(temporary as Making['meshes'])]) {
    // The start is given in the space of the object, and a shader works in that of the mesh.
    const turn = new Matrix3().setFromMatrix4(
      new Matrix4().multiplyMatrices(toObject, mesh.matrixWorld).invert(),
    );
    const from = mesh.geometry.getAttribute('makingFrom') as BufferAttribute;
    mesh.geometry.setAttribute('makingWay', from.clone().applyMatrix3(turn));
    mesh.customDepthMaterial = depth;
    // What rises from below the ground would be left out by the box of the finished shape.
    mesh.frustumCulled = false;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (patched.has(material)) continue;
      patched.add(material);
      patch(material, work);
    }
  }
  return (share) => {
    work.value = share;
    // At the end the workshop is gone, as on the page.
    making.temporary.visible = share < 1;
  };
}

function patch(material: Material, work: { value: number }): void {
  const before = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before(shader, renderer);
    shader.uniforms.makingWork = work;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec3 makingTime; attribute vec3 makingWay; uniform float makingWork;
        ${MAKING_GLSL}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed = atWork(transformed, makingTime, makingWay, makingWork);`,
      );
    // The light of a room is added there by its surface, so this has to come after it.
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float makingWork;
        ${MAKING_LIGHT_GLSL}`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `totalEmissiveRadiance *= makingLight(makingWork);
        #include <lights_physical_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `${key()}-making`;
}

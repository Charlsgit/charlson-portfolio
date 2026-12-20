import * as THREE from 'three'
import { palette } from '../config/theme'

/** Clock shared by every animated shader; advanced once per frame by SceneClock. */
export const timeUniform = { value: 0 }

interface RimOptions extends THREE.MeshStandardMaterialParameters {
  rim?: number
  rimPower?: number
}

/**
 * Standard material with a fresnel edge light: cyan from screen-left, violet from
 * screen-right. Gives the backlit cinematic outline without extra lights or bloom.
 */
export function createRimMaterial({ rim = 0.6, rimPower = 3, ...params }: RimOptions) {
  const material = new THREE.MeshStandardMaterial(params)
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRim = { value: rim }
    shader.uniforms.uRimPower = { value: rimPower }
    shader.uniforms.uRimLeft = { value: new THREE.Color(palette.cyan) }
    shader.uniforms.uRimRight = { value: new THREE.Color(palette.violet) }
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform float uRim;
        uniform float uRimPower;
        uniform vec3 uRimLeft;
        uniform vec3 uRimRight;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        float rimFacing = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
        float rimUp = 0.25 + 0.75 * smoothstep(-0.4, 0.7, normal.y);
        totalEmissiveRadiance += mix(uRimLeft, uRimRight, smoothstep(-0.2, 0.6, normal.x))
          * pow(rimFacing, uRimPower) * rimUp * uRim;`,
      )
  }
  return material
}

/** Unlit additive shader material used for every hologram and glow. */
export function createHoloMaterial(
  params: Pick<
    THREE.ShaderMaterialParameters,
    'vertexShader' | 'fragmentShader' | 'uniforms' | 'side'
  >,
) {
  return new THREE.ShaderMaterial({
    ...params,
    uniforms: { uTime: timeUniform, ...params.uniforms },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
}

export const uvVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

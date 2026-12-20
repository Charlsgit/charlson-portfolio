import * as THREE from 'three'
import { HEM_Y } from './characterGeometry'
import { denimTexture } from './surfaceTextures'

/**
 * Medium-blue denim for the jeans. The weave, fading and stitching are placed by the
 * rest pose of the legs, so they stay fixed to the cloth while the skeleton moves it.
 */
export function createDenimMaterial() {
  // Greyer than it looks in the scene: the room's own light is already blue
  const material = new THREE.MeshStandardMaterial({ color: '#7489a3', roughness: 0.92 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDenim = { value: denimTexture }
    shader.uniforms.uScale = { value: denimTexture.repeat.x }
    shader.uniforms.uHem = { value: HEM_Y }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vCloth;
        varying vec3 vClothNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        vCloth = position;
        vClothNormal = normal;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform sampler2D uDenim;
        uniform float uScale, uHem;
        varying vec3 vCloth;
        varying vec3 vClothNormal;`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `#include <map_fragment>
        vec3 clothFacing = normalize(vClothNormal);
        vec2 clothUv = abs(clothFacing.z) > abs(clothFacing.x) ? vCloth.xy : vCloth.zy;
        float weave = texture2D(uDenim, clothUv * uScale).r;

        // Washed lighter down the front of the thighs, and a touch at the knees
        float front = smoothstep(0.1, 0.9, -clothFacing.z);
        float worn = front * smoothstep(0.42, 0.7, vCloth.y) * 0.3
          + front * exp(-pow((vCloth.y - 0.515) / 0.06, 2.0)) * 0.12;
        diffuseColor.rgb *= mix(0.62, 1.12, weave) * (1.0 + worn);

        // Pressed seam down the outside of each leg, with a pale line of stitches
        float outward = clothFacing.x * sign(vCloth.x);
        float seam = outward > 0.0 ? abs(clothFacing.z) : 1.0;
        diffuseColor.rgb *= 1.0 - 0.22 * (1.0 - smoothstep(0.015, 0.06, seam));
        float alongLeg = step(0.35, fract(vCloth.y * 150.0));
        float sideStitch = (1.0 - smoothstep(0.008, 0.018, abs(seam - 0.075)))
          * step(outward, 1.0) * step(0.0, clothFacing.z) * alongLeg;
        float aroundHem = step(0.35, fract((clothUv.x) * 150.0));
        float hemStitch = (1.0 - smoothstep(0.0007, 0.0016, abs(vCloth.y - uHem - 0.02)))
          * aroundHem;
        diffuseColor.rgb = mix(
          diffuseColor.rgb, vec3(0.5, 0.33, 0.16), max(sideStitch, hemStitch) * 0.6
        );`,
      )
  }
  return material
}

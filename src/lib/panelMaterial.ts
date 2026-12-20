import * as THREE from 'three'
import { palette } from '../config/theme'
import { timeUniform, uvVertexShader } from './materials'

/** Holographic glass, with optional artwork floating in front of it. */
export const createPanelMaterial = (map: THREE.Texture) =>
  new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: timeUniform,
      uMap: { value: map },
      uTint: { value: new THREE.Color(palette.cyan) },
      uGlass: { value: new THREE.Color('#040d18') },
      uFocus: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec2 vSlant;
      void main() {
        vUv = uv;
        // Slope of the view ray in panel space, for the parallax between layers
        vec3 toCamera = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - position;
        vSlant = clamp(toCamera.xy / max(abs(toCamera.z), 0.001), -1.2, 1.2);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec2 vSlant;
      uniform float uTime, uFocus, uOpacity;
      uniform sampler2D uMap;
      uniform vec3 uTint, uGlass;
      void main() {
        vec4 ink = texture2D(uMap, vUv);
        // The same artwork on a layer behind the glass: a soft shadow that shifts with
        // the camera, so the ink floats in front of it
        vec2 behind = vUv - vSlant * vec2(0.03, 0.045) + vec2(-0.003, 0.006);
        float shadow = texture2D(uMap, behind, 1.5).a;
        vec2 edge = min(vUv, 1.0 - vUv) * vec2(1.5, 1.0);
        float border = 1.0 - smoothstep(0.004, 0.01, min(edge.x, edge.y));
        // Only the corners of the frame are bright
        float corner = step(edge.x, 0.1) * step(edge.y, 0.1);
        float scan = 1.0 - smoothstep(0.0, 0.07, abs(fract(vUv.y + uTime * 0.06) - 0.5));
        float glow = scan * 0.035 * (1.0 - uFocus) + 0.02 + vUv.y * 0.03
          + border * mix(0.3, 0.95, corner);

        // Ink over tinted glass: stays readable against a bright background
        float glass = mix(0.78, 0.94, uFocus);
        vec3 backing = (uGlass + uTint * glow) * (1.0 - shadow * 0.7);
        vec3 color = mix(backing, ink.rgb * 1.15, ink.a) + uTint * border * 0.1;
        float alpha = max(mix(glass, 1.0, ink.a), border * corner);
        gl_FragColor = vec4(color, alpha * uOpacity);
        #include <colorspace_fragment>
      }
    `,
  })

/**
 * Glass made of the projector's own light: translucent cyan with rounded, luminous edges,
 * brightest where the beam enters from below. One transparent layer and no lookups.
 */
export const createProjectionMaterial = (width: number, height: number, radius: number) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: timeUniform,
      uSize: { value: new THREE.Vector2(width, height) },
      uRadius: { value: radius },
      uTint: { value: new THREE.Color(palette.cyan) },
      uGlass: { value: new THREE.Color('#0b506a') },
      uOpacity: { value: 0 },
    },
    vertexShader: uvVertexShader,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime, uRadius, uOpacity;
      uniform vec2 uSize;
      uniform vec3 uTint, uGlass;
      void main() {
        // Signed distance to the rounded outline, in metres; negative inside
        vec2 q = abs((vUv - 0.5) * uSize) - uSize * 0.5 + uRadius;
        float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius;
        float inside = 1.0 - smoothstep(-fwidth(d), 0.0, d);
        float line = smoothstep(-0.004, -0.0015, d);
        float rim = exp(d * 55.0);
        float beam = pow(1.0 - vUv.y, 2.5);
        float drift = 1.0 - smoothstep(0.0, 0.2, abs(fract(vUv.y - uTime * 0.04) - 0.5));

        // Glass seen at a steeper angle towards the sides gathers more light
        float turn = pow(abs(vUv.x * 2.0 - 1.0), 3.0);

        vec3 color = uGlass + uTint * (beam * 0.14 + turn * 0.09 + rim * 0.2 + drift * 0.015 + line * 0.75);
        float alpha = min(1.0, 0.86 + beam * 0.05 + rim * 0.12 + line * 0.3);
        gl_FragColor = vec4(color, alpha * inside * uOpacity);
        #include <colorspace_fragment>
      }
    `,
  })

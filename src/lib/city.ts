import * as THREE from 'three'
import { timeUniform, uvVertexShader } from './materials'
import { cityTexture, cityWindows } from './surfaceTextures'

/** Size of the skyline behind the window, in metres. */
export const CITY = { width: 12, height: 6 }

/**
 * The night skyline, brought to life in its own shader: lit windows switch on and off,
 * traffic runs along an elevated road, rooftop beacons blink and an aircraft crosses now
 * and then. Still one surface and one draw call, with nothing for the CPU to do.
 */
export const cityMaterial = new THREE.ShaderMaterial({
  uniforms: {
    uTime: timeUniform,
    uMap: { value: cityTexture },
    uWindows: { value: cityWindows },
    uSize: { value: new THREE.Vector2(CITY.width, CITY.height) },
  },
  vertexShader: uvVertexShader,
  fragmentShader: /* glsl */ `
    varying vec2 vUv;
    uniform float uTime;
    uniform sampler2D uMap, uWindows;
    uniform vec2 uSize;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    // Headlights or tail lights along a line: a soft dot per occupied space
    float traffic(vec2 p, float height, float speed, float spacing, float seed) {
      float along = p.x / spacing - uTime * speed / spacing;
      float space = floor(along);
      float car = step(0.42, hash(vec2(space, seed)));
      float offset = (hash(vec2(space, seed + 3.0)) - 0.5) * 0.5;
      vec2 d = vec2((fract(along) - 0.5 - offset) * spacing, p.y - height);
      return car * exp(-dot(d * vec2(1.0, 1.5), d * vec2(1.0, 1.5)) * 1300.0);
    }

    float spot(vec2 p, vec2 at, float size) {
      vec2 d = (p - at) / size;
      return exp(-dot(d, d));
    }

    void main() {
      vec2 p = vUv * uSize;
      vec3 color = texture2D(uMap, vUv).rgb;

      // Windows: each has its own number, and so its own times to go dark
      float id = texture2D(uWindows, vUv).r;
      float beat = uTime * (0.02 + fract(id * 91.7) * 0.05) + id * 60.0;
      float before = step(0.22, hash(vec2(id, floor(beat))));
      float after = step(0.22, hash(vec2(id, floor(beat) + 1.0)));
      float lit = mix(before, after, smoothstep(0.0, 0.02, fract(beat)));
      // Switched off, a window is no brighter than the wall around it
      vec3 wall = min(color, vec3(0.02, 0.035, 0.1));
      color = mix(color, wall, step(0.05, id) * (1.0 - lit));

      // Haze drifting slowly along the skyline
      float haze = sin(p.x * 0.9 + uTime * 0.05) * sin(p.x * 0.37 - uTime * 0.031);
      color += vec3(0.010, 0.014, 0.028) * (0.6 + haze) * (1.0 - smoothstep(1.6, 3.6, p.y));

      // Elevated road, rising gently to the right
      float road = p.y - p.x * 0.018;
      float deck = smoothstep(1.17, 1.19, road) * (1.0 - smoothstep(1.41, 1.43, road));
      color = mix(color, vec3(0.006, 0.009, 0.018), deck * 0.9);
      color += vec3(0.05, 0.06, 0.09) * (1.0 - smoothstep(0.0, 0.012, abs(road - 1.42)));
      vec2 lane = vec2(p.x, road);
      color += vec3(1.0, 0.86, 0.62) * traffic(lane, 1.35, 0.34, 0.42, 1.0) * 0.9;
      color += vec3(1.0, 0.16, 0.1) * traffic(lane, 1.25, -0.27, 0.36, 5.0) * 0.75;
      // A farther street, smaller and slower
      color += vec3(0.95, 0.75, 0.5) * traffic(p * 1.9, 3.36, 0.2, 0.5, 9.0) * 0.3;

      // Rooftop beacons, each with its own slow blink
      float blink = pow(0.5 + 0.5 * sin(uTime * 1.9), 6.0);
      float blinkLate = pow(0.5 + 0.5 * sin(uTime * 1.5 + 2.1), 6.0);
      color += vec3(1.0, 0.12, 0.08)
        * (spot(p, vec2(7.55, 3.7), 0.028) * blink + spot(p, vec2(6.67, 3.21), 0.028) * blinkLate);

      // An aircraft crosses the sky about once a minute
      float flight = fract(uTime / 58.0 + 0.8);
      vec2 plane = vec2(mix(2.0, 11.0, flight * 2.2), 4.05 + flight * 0.5);
      float strobe = 0.35 + 0.65 * step(0.86, fract(uTime * 0.9));
      color += vec3(0.85, 0.92, 1.0) * spot(p, plane, 0.017) * strobe * step(flight, 0.45);

      gl_FragColor = vec4(color, 1.0);
      #include <colorspace_fragment>
    }
  `,
})

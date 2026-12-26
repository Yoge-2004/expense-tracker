/**
 * @module spatial/shaders
 * @description Custom 2026 GLSL Shaders (Liquid-Mineral Fresnel & Scan Rings)
 * @exports createLiquidMineralMaterial
 * @exports createScanRingMaterial
 */
import * as THREE from "../vendor/three.module.min.js";

export function createLiquidMineralMaterial({ primary = "#5eead4", secondary = "#7dd3fc", accent = "#fb7185" } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime:      { value: 0 },
      uPulse:     { value: 1.0 },
      uPrimary:   { value: new THREE.Color(primary) },
      uSecondary: { value: new THREE.Color(secondary) },
      uAccent:    { value: new THREE.Color(accent) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPulse;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying float vDisp;

      float wave(vec3 p, float t) {
        return sin(p.x * 2.4 + t * 1.15) * cos(p.y * 2.1 - t * 0.9) * sin(p.z * 2.3 + t * 0.8)
             + 0.45 * sin(length(p.xy) * 3.8 - t * 1.4);
      }

      void main() {
        float d = wave(position, uTime) * 0.24 * uPulse;
        vDisp = d;
        vec3 displaced = position + normal * d;
        vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
        vViewPos = -mvPos.xyz;
        vNormal = normalize(normalMatrix * normalize(normal + position * d * 0.35));
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uAccent;
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying float vDisp;

      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(vViewPos);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.6);

        vec3 L1 = normalize(vec3(2.4, 3.2, 4.0));
        vec3 L2 = normalize(vec3(-3.0, -1.5, 2.0));
        float diff1 = max(dot(N, L1), 0.0);
        float diff2 = max(dot(N, L2), 0.0);

        vec3 H = normalize(L1 + V);
        float spec = pow(max(dot(N, H), 0.0), 48.0);

        vec3 base = mix(uPrimary * 0.22, uSecondary * 0.42, clamp(vDisp * 2.4 + 0.5, 0.0, 1.0));
        vec3 lit = base * (0.38 + diff1 * 0.85) + uSecondary * diff2 * 0.26;
        vec3 rim = mix(uPrimary, uAccent, 0.25 + 0.25 * sin(uTime * 0.7 + vDisp * 6.0)) * fresnel * 1.45;
        vec3 col = lit + rim + vec3(0.92, 0.99, 0.98) * spec * 0.72;

        gl_FragColor = vec4(col, 0.94);
      }
    `,
    transparent: true,
  });
}

/**
 * Builds a custom Three.js `ShaderMaterial` for the animated radial scan ring effect.
 *
 * @param {{color?: string}} [options={}] - Material configuration.
 * @returns {object} Configured Three.js `ShaderMaterial` instance.
 */
export function createScanRingMaterial({ color = "#5eead4" } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime:  { value: 0 },
      uColor: { value: new THREE.Color(color) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float pulse = 0.5 + 0.5 * sin(vUv.x * 24.0 - uTime * 2.6);
        float edge = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
        float alpha = (0.28 + 0.52 * pulse) * edge;
        gl_FragColor = vec4(uColor * (1.1 + 0.4 * pulse), alpha);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

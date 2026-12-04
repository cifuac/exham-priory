// Agua negra de la caverna nocturna (L7): el «río de grasa» del cuento bajo los puentes de roca.
// (v58) Antes era un plano con una textura de vetas horizontales estiradas (agua_negra.jpg): en perspectiva las vetas
// se abrían en abanico y parecían líneas de velocidad. Ahora es un espejo plano (Reflector de three) que refleja la caverna
// de verdad, con una ondulación lenta y espesa (grasa, no agua viva), fresnel y un leve tornasol aceitoso.
import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";

const SHADER = {
  name: "AguaNegra",
  uniforms: {
    color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
    time: { value: 0 },
    base: { value: new THREE.Color(0.0007, 0.00063, 0.0005) },   // fondo de la grasa: casi negro, pardo (la caverna irradia ~0,005 en lineal)
    tint: { value: new THREE.Color(0.86, 0.80, 0.70) },      // el reflejo sale sepia y algo apagado
    distort: { value: 0.035 },
  },
  vertexShader: /* glsl */`
    uniform mat4 textureMatrix; varying vec4 vUvR; varying vec3 vW;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
      vUvR = textureMatrix * vec4(position, 1.0);
      vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 color, base, tint; uniform sampler2D tDiffuse; uniform float time, distort;
    varying vec4 vUvR; varying vec3 vW;
    #include <logdepthbuf_pars_fragment>
    float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vn(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y); }
    // oleaje espeso y lento: tres octavas que derivan en direcciones distintas
    float hgt(vec2 p) { float t = time;
      return 0.55 * vn(p * 0.32 + vec2(t * 0.045, t * 0.028)) + 0.30 * vn(p * 0.85 - vec2(t * 0.07, -t * 0.04)) + 0.15 * vn(p * 2.1 + vec2(-t * 0.1, t * 0.085)); }
    void main() {
      #include <logdepthbuf_fragment>
      vec2 p = vW.xz; float e = 0.06;
      float h0 = hgt(p), hx = hgt(p + vec2(e, 0.0)), hz = hgt(p + vec2(0.0, e));
      vec3 V = normalize(cameraPosition - vW);
      float dist = length(cameraPosition - vW);
      float amp = 0.32 * (1.0 - smoothstep(18.0, 45.0, dist));     // de lejos, espejo quieto (sin centelleo)
      vec3 n = normalize(vec3(-(hx - h0) / e * amp, 1.0, -(hz - h0) / e * amp));
      float cosT = clamp(dot(V, n), 0.0, 1.0);
      float F = 0.035 + 0.965 * pow(1.0 - cosT, 5.0);
      vec4 uv = vUvR; uv.xy += n.xz * distort * uv.w;
      vec3 refl = texture2DProj(tDiffuse, uv).rgb;
      // tornasol de grasa, muy leve y solo en el rasante
      float th = vn(p * 0.45 + vec2(time * 0.015, -time * 0.01));
      vec3 iri = 0.5 + 0.5 * cos(6.2831 * (th * 1.4 + vec3(0.0, 0.33, 0.67)));
      vec3 col = base + refl * tint * (0.3 + 0.7 * F);
      float lr = dot(refl, vec3(0.3, 0.59, 0.11));
      col += (iri - 0.5) * (0.18 * lr + 0.00025) * F;   // tornasol proporcional a lo que refleja: nunca más claro que la caverna
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

// geoW: geometría ya en coordenadas de mundo (horizontal, y = cte). El Reflector necesita un plano XY local con normal +Z.
export function crearAguaNegra(geoW, renderer) {
  const g = geoW.index ? geoW.toNonIndexed() : geoW.clone();
  const pos = g.attributes.position; let y0 = 0;
  for (let i = 0; i < pos.count; i++) y0 += pos.getY(i); y0 /= Math.max(1, pos.count);
  const P = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { P[3 * i] = pos.getX(i); P[3 * i + 1] = -pos.getZ(i); P[3 * i + 2] = 0; }
  const gl = new THREE.BufferGeometry(); gl.setAttribute("position", new THREE.BufferAttribute(P, 3));
  // orientación de las caras hacia +Z local (= +Y de mundo)
  for (let i = 0; i < pos.count; i += 3) {
    const ax = P[3 * i], ay = P[3 * i + 1], bx = P[3 * i + 3], by = P[3 * i + 4], cx = P[3 * i + 6], cy = P[3 * i + 7];
    if ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) < 0) for (let k = 0; k < 3; k++) { const t = P[3 * (i + 1) + k]; P[3 * (i + 1) + k] = P[3 * (i + 2) + k]; P[3 * (i + 2) + k] = t; }
  }
  gl.computeVertexNormals(); gl.computeBoundingSphere();
  const pr = renderer.getPixelRatio();
  const W = Math.round(Math.min(1400, innerWidth * pr * 0.5)), H = Math.round(Math.min(800, innerHeight * pr * 0.5));
  const m = new Reflector(gl, { shader: SHADER, textureWidth: W, textureHeight: H, clipBias: 0.003, multisample: 0, color: 0xffffff });
  m.name = "agua_negra_nocol"; m.rotation.x = -Math.PI / 2; m.position.y = y0; m.updateMatrixWorld(true);
  const reflect = m.onBeforeRender;
  // el reflejo se repinta a fotogramas alternos (segunda pasada de toda la escena): la grasa se mueve despacio y se ahorra ~la mitad del coste
  let k = 0;
  m.onBeforeRender = function (r, s, c, ...rest) { this.material.uniforms.time.value = performance.now() / 1000; if ((k++ & 1) === 0) reflect.call(this, r, s, c, ...rest); };
  return m;
}

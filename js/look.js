// Módulo de aspecto: iluminación, gradación por nivel, materiales "aguada", cielo pintado, haces de luz y farol.
// main.js lo importa dinámicamente; todas las funciones son opcionales.
//   init(ctx)            una vez, tras crear escena, luces y materiales
//   patchMaterial(m, n)  cada material toon que se crea (n = nombre de material de Blender) — se llama ANTES de init
//   update(dt, t, lv)    cada fotograma (lv = "L0".."L8")
//   render(t)            sustituye a paint.render(t)
// El posproceso (tinta, aguada, papel, rayado, SSAO, halos) vive en js/paint.js; aquí se fijan sus parámetros por nivel.
import * as THREE from "three";
import { makeNoiseTexture } from "./paint.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

// ---------- recursos compartidos por los materiales ----------
const NOISE = makeNoiseTexture(256);
// rampa de luz "aguada": sombra profunda y plana, terminador suave, medios largos, luz que no quema
const RAMP = (() => {
  const N = 64, d = new Uint8Array(N); const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < N; i++) { const x = i / (N - 1) * 2 - 1; // dot(N,L)
    let v = 0.16 + 0.06 * sm(-1, -0.15, x); v += (0.56 - 0.22) * sm(-0.12, 0.2, x); v += 0.22 * sm(0.2, 0.65, x); v += 0.06 * sm(0.65, 1.0, x);
    d[i] = Math.round(Math.min(1, v) * 255); }
  const t = new THREE.DataTexture(d, N, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
})();
const MOT = { value: new THREE.Vector4(0.17, 0.08, 0.5, 0.0) }; // manchas grandes, granulado, deriva de tono, (libre)
const PATCHED = new WeakSet();
const TRACK = [];   // materiales con nombre (para reintentar texturas que no llegaron)
// Reintento de texturas pintadas: si una descarga falla (servidor saturado, red móvil), TextureLoader deja la textura sin
// imagen y la superficie sale negra. Se vuelve a pedir la imagen del manifiesto y se coloca en la misma textura.
function retryTextures() {
  const L = new THREE.TextureLoader(); let n = 0;
  for (const m of TRACK) {
    const e = PM[m.userData.lkName]; if (!e) continue;
    for (const [slot, file] of [["map", e.file], ["normalMap", e.normal]]) {
      const t = m[slot]; if (!t || !file || t.flipY === false) continue;
      if (t.image && (t.image.width || t.image.naturalWidth)) continue;
      const now = performance.now(); if (t.userData.lkRetry && now - t.userData.lkRetry < 5000) continue; t.userData.lkRetry = now; n++;
      L.load("assets/textures/painted/" + file + "?r=" + Math.floor(now), (t2) => { t.image = t2.image; t.needsUpdate = true; });
    }
  }
  return n;
}
// ---------- anti-repetición de las texturas pintadas (proyección de caja) ----------
// El manifiesto de texturas (assets/textures/painted/manifest.json) dice por material qué hacer ("anti"):
//   "hex": muestreo estocástico por celdas hexagonales (3 muestras con desplazamiento aleatorio por celda,
//          mezcla de contraste conservado, gradientes de la UV original → sin costuras de mip). Superficies orgánicas.
//   "low": la mancha grande (mip alto) se sustituye por la de una copia girada y escalada de la misma textura:
//          las juntas, trazos y piedras siguen donde están, pero las manchas de humedad dejan de repetirse.
// Solo se aplica a mapas con flipY (texturas compartidas proyectadas por main.js); las UV propias de zona no se tocan.
const PM = await fetch("assets/textures/painted/manifest.json").then(r => r.ok ? r.json() : {}).then(j => j.materials || {}).catch(() => ({}));
try { if (/[?&]lkanti=0/.test(location.search)) window.__lkAntiOff = true; } catch (e) {}
const ANTI_DEF = { hex: { scale: 1.7, amt: 1.0 }, low: { lod: 5.0, amt: 0.85 } };
function antiFor(m, name) {
  if (!m.map || m.map.flipY === false || !name) return null;
  const e = PM[String(name).replace(/\.\d+$/, "")]; if (!e || !e.anti || e.anti === "none") return null;
  const d = ANTI_DEF[e.anti]; if (!d) return null;
  return { mode: e.anti, scale: e.antiScale ?? d.scale, amt: e.antiAmt ?? d.amt, lod: e.antiLod ?? d.lod ?? 5.0 };
}
const HEX_GLSL = `
vec2 lkH2(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))))*43758.5453); }
// rejilla triangular (Mikkelsen 2022, «Practical Real-Time Hex-Tiling»)
void lkTriGrid(vec2 uv, out vec3 w, out vec2 v1, out vec2 v2, out vec2 v3){
  uv *= 3.4641016; vec2 sk = mat2(1.0, 0.0, -0.57735027, 1.15470054)*uv;
  vec2 b = floor(sk); vec3 t = vec3(fract(sk), 0.0); t.z = 1.0 - t.x - t.y;
  float s = step(0.0, -t.z); float s2 = 2.0*s - 1.0;
  w = vec3(-t.z*s2, s - t.y*s2, s - t.x*s2);
  v1 = b + vec2(s); v2 = b + vec2(s, 1.0 - s); v3 = b + vec2(1.0 - s, s); }
vec3 lkHexW(vec2 uv){ vec3 w; vec2 a, b, c; lkTriGrid(uv*lkAnti.x, w, a, b, c); return w; }
// pesos con contraste conservado: transiciones estrechas; el trazo oscuro gana (la tinta no se lava al mezclar)
vec3 lkHexWeights(vec3 w, vec3 l1, vec3 l2, vec3 l3){
  vec3 lum = vec3(dot(l1, vec3(0.3,0.59,0.11)), dot(l2, vec3(0.3,0.59,0.11)), dot(l3, vec3(0.3,0.59,0.11)));
  vec3 W = pow(max(w, vec3(0.0)), vec3(6.0)) * (1.15 - 0.6*lum); return W/max(1e-5, W.x + W.y + W.z); }
vec4 lkHexSample(sampler2D tx, vec2 uv, out vec2 o1, out vec2 o2, out vec2 o3, out vec3 W){
  vec3 w; vec2 a, b, c; lkTriGrid(uv*lkAnti.x, w, a, b, c);
  o1 = lkH2(a); o2 = lkH2(b); o3 = lkH2(c);
  vec2 gx = dFdx(uv), gy = dFdy(uv);
  // coste: una muestra cuyo peso (w^6) queda por debajo del 2 % no se lee (en el interior de cada celda solo hay 1–2 lecturas)
  vec3 w6 = pow(max(w, vec3(0.0)), vec3(6.0)); w6 /= max(1e-5, w6.x + w6.y + w6.z); vec3 on = step(vec3(0.02), w6);
  vec4 c1 = on.x > 0.5 ? textureGrad(tx, uv + o1, gx, gy) : vec4(0.5), c2 = on.y > 0.5 ? textureGrad(tx, uv + o2, gx, gy) : vec4(0.5), c3 = on.z > 0.5 ? textureGrad(tx, uv + o3, gx, gy) : vec4(0.5);
  W = lkHexWeights(w, c1.rgb, c2.rgb, c3.rgb) * on; W /= max(1e-5, W.x + W.y + W.z);
  vec4 h = c1*W.x + c2*W.y + c3*W.z;
  return lkAnti.y > 0.999 ? h : mix(texture2D(tx, uv), h, lkAnti.y); }
vec4 lkLowSample(sampler2D tx, vec2 uv){
  vec4 c = texture2D(tx, uv);
  vec3 b0 = textureLod(tx, uv, lkAnti.z).rgb;
  vec2 uv2 = mat2(0.8, -0.6, 0.6, 0.8)*uv*0.613 + vec2(0.371, 0.719);
  vec3 b1 = textureLod(tx, uv2, lkAnti.z).rgb;
  c.rgb *= mix(vec3(1.0), clamp(b1/max(b0, vec3(0.03)), 0.55, 1.7), lkAnti.y);
  return c; }
`;

// Luz de llama sobre las paredes: la gradación de paint.js sustituye el tono de cada píxel por el de la lámina según su luminancia,
// así que el charco de luz de una vela o de la chimenea salía crema. En los toon opacos, el bucle de luces puntuales suma aparte la
// parte de luz difusa que viene de luces «de llama» (color muy anaranjado: (r-b)/r ≥ 0,45; las lámparas #ffd9a0, el farol del
// jugador y los focos de ventana no cuentan) y la guarda como fracción de toda la luz del píxel en el alfa de rtScene:
// alfa = 1 + 0,5·fracción (el fuego usa alfa 0; todo lo que lee ese alfa en paint.js lo satura a [0, 1]). paint.js tiñe después
// esos píxeles de ámbar apagado. Coste: un producto escalar por luz y fragmento, sin lecturas de textura.
const RE_POINT = "RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );";
const LIGHTS_WARM = (() => { const c = THREE.ShaderChunk.lights_fragment_begin; const i = c.indexOf(RE_POINT), j = c.indexOf("NUM_SPOT_LIGHTS");
  if (i < 0 || j < 0 || i > j) return null;   // otra versión de three: sin tinte (nada se rompe)
  return c.slice(0, i) + `{ vec3 lkD0 = reflectedLight.directDiffuse;
		${RE_POINT}
		vec3 lkC = directLight.color; float lkWm = smoothstep(0.45, 0.8, (lkC.r - lkC.b)/max(lkC.r, 1e-5));
		lkWarm += lkWm*dot(reflectedLight.directDiffuse - lkD0, vec3(0.2126, 0.7152, 0.0722)); }` + c.slice(i + RE_POINT.length); })();
const warmOn = (m) => !!LIGHTS_WARM && m.isMeshToonMaterial && !m.transparent && !window.__lkWarmOff;
// Los aditivos (haces de luz, halos, chispas) suman alfa en rtScene (blendFunc SRC_ALPHA, ONE también para el alfa) y se leerían
// como luz de llama: mismo color aditivo, pero sin tocar el alfa de lo que hay detrás. (La mezcla normal no da problemas: deja el
// alfa entre 1 y el de debajo.)
function keepAlpha(m) {
  if (!m || m.blending !== THREE.AdditiveBlending || (m.userData && m.userData.lkKeepA)) return; m.userData.lkKeepA = true;
  m.blending = THREE.CustomBlending; m.blendEquation = m.blendEquationAlpha = THREE.AddEquation;
  m.blendSrc = m.premultipliedAlpha ? THREE.OneFactor : THREE.SrcAlphaFactor; m.blendDst = THREE.OneFactor;
  m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; m.needsUpdate = true;
}

// Vidrio emplomado con recorte alfa (est_vidrio_emplomado del estudio: plomos finos en la textura, alphaTest 0,5): de lejos el
// plomo ocupaba menos de un píxel y el recorte lo dejaba en puntos que titilaban al moverse; además escribía la profundidad de
// cada plomo y el contorno de tinta los repasaba como siluetas. Ahora se dibuja con emplomado en rombos analítico (suavizado
// exacto por fwidth en espacio de pantalla, grosor mínimo ~1,15 px con conservación de cobertura) sin escribir profundidad ni
// alterar el alfa de rtScene (no activa falsas marcas de fuego). paint.setAA(false) / ?lkaa=0 devuelven el recorte original.
const GLASS = []; let AA_ON = true; try { AA_ON = !/[?&]lkaa=0/.test(location.search); } catch (e) {}
const GLASS_AA = { value: AA_ON ? 1.0 : 0.0 };
function glassAA(m, on) {
  if (on) {
    m.alphaTest = 0; m.transparent = true; m.depthWrite = false;
    m.blending = THREE.CustomBlending; m.blendEquation = m.blendEquationAlpha = THREE.AddEquation;
    m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
    m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
    if (m.map) m.map.anisotropy = Math.max(m.map.anisotropy || 1, 16);
  } else {
    m.alphaTest = m.userData.lkA0; m.transparent = !!m.userData.lkT0; m.depthWrite = true;
    m.blending = THREE.NormalBlending;
  }
  m.needsUpdate = true;
}
export function setAA(on) {   // antialias de la escena y de la tinta (paint.js) + vidrio emplomado; para comparar con el acabado anterior
  AA_ON = !!on; GLASS_AA.value = AA_ON ? 1.0 : 0.0;
  for (const m of GLASS) glassAA(m, AA_ON);
  if (X && X.paint && X.paint.setAA) X.paint.setAA(AA_ON);
  return AA_ON;
}

export function patchMaterial(m, name) {
  if (!m || PATCHED.has(m)) return; PATCHED.add(m);
  const isLeadedGlass = !!(m.alphaTest > 0 && m.map && /vidrio|vidrier|emplom/i.test(String(name || m.name || "")));
  if (isLeadedGlass) { m.userData.lkA0 = m.alphaTest; m.userData.lkT0 = m.transparent; GLASS.push(m); glassAA(m, AA_ON); }
  if (m.isMeshToonMaterial) m.gradientMap = RAMP;
  if (!(m.isMeshToonMaterial || m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial)) return;
  const prev = m.onBeforeCompile;
  // texturas propias de zona (UV de GLB, flipY=false) ya vienen pintadas: menos mancha añadida
  const amt = (m.map && m.map.flipY === false) ? 0.5 : 1.0;
  const anti = antiFor(m, name); m.userData.lkAnti = anti; if (name) { m.userData.lkName = String(name).replace(/\.\d+$/, ""); TRACK.push(m); }
  m.onBeforeCompile = function (s, r) {
    if (prev) prev.call(this, s, r);
    s.uniforms.lkNoise = { value: NOISE }; s.uniforms.lkMot = MOT; s.uniforms.lkAmt = { value: amt };
    if (isLeadedGlass) s.uniforms.lkGlassAA = GLASS_AA;
    // (3-dic) normales nulas (vértices colapsados de las piezas Meshy, huesos de las rampas): normalize(0) da NaN, el NaN pasaba
    // al halo de paint.js y salían manchas blancas que «brillaban» junto a los esqueletos de la gruta y en los claros del suelo
    s.vertexShader = s.vertexShader.replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\n if (!(dot(objectNormal, objectNormal) > 1e-12)) objectNormal = vec3(0.0, 1.0, 0.0);");
    s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\n if (any(isnan(normal)) || !(dot(normal, normal) > 0.25)) normal = vec3(0.0, 0.0, 1.0);");
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vLkW;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n{ vec4 lkp = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n lkp = instanceMatrix * lkp;\n#endif\n vLkW = (modelMatrix * lkp).xyz; }");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
varying vec3 vLkW; uniform sampler2D lkNoise; uniform vec4 lkMot; uniform float lkAmt;${isLeadedGlass ? "\nuniform float lkGlassAA;" : ""}
vec4 lkTri(vec3 p, vec3 w, float sc){ return texture2D(lkNoise, p.zy*sc)*w.x + texture2D(lkNoise, p.xz*sc)*w.y + texture2D(lkNoise, p.xy*sc)*w.z; }`)
      .replace("#include <map_fragment>", `#include <map_fragment>
${isLeadedGlass ? `{ if (lkGlassAA > 0.5) {
  // Emplomado gótico en rombos (cuarterones diagonales) + barras finas horizontales de sujeción (ferramenta), analítico con fwidth:
  // a cualquier distancia o ángulo conserva cobertura de área exacta: líneas nítidas, continuas y quietas, jamás a puntos ni parpadeantes.
  vec2 guv = vMapUv * 2.4;  // ~0,26 m de paso de rombo (UV 1 = 0,62 m)
  vec2 d1 = vec2(guv.x + guv.y * 0.72, guv.x - guv.y * 0.72);
  vec2 fw = max(fwidth(d1), vec2(1e-4));
  vec2 dist = abs(fract(d1 + 0.5) - 0.5);
  float halfPhys = 0.036;   // ~8 mm de plomo real
  vec2 effW = max(vec2(halfPhys), fw * 0.65);
  vec2 cov = (halfPhys / effW) * (1.0 - smoothstep(effW - fw * 0.65, effW + fw * 0.65, dist));
  float lead = clamp(max(cov.x, cov.y), 0.0, 1.0);
  // sutil barra horizontal cada ~0,62 m
  float hfw = max(fwidth(vMapUv.y), 1e-4);
  float hd = abs(fract(vMapUv.y + 0.5) - 0.5);
  float heff = max(0.014, hfw * 0.65);
  float hbar = (0.014 / heff) * (1.0 - smoothstep(heff - hfw * 0.65, heff + hfw * 0.65, hd));
  lead = clamp(max(lead, hbar), 0.0, 1.0);
  // leve tono pizarra-musgo de vidrio antiguo (4 % opacidad) + plomo en tinta parda armonizada con la aguada
  vec3 leadCol = vec3(0.11, 0.095, 0.078);
  vec3 paneCol = vec3(0.52, 0.54, 0.48);
  float a = clamp(0.04 + lead * 0.78, 0.0, 0.86);
  diffuseColor = vec4(mix(paneCol, leadCol, clamp(lead / max(a, 1e-4), 0.0, 1.0)), a);
} }` : ""}
{ vec3 lkC = cross(dFdx(vLkW), dFdy(vLkW)); vec3 lkN = dot(lkC, lkC) > 1e-24 ? abs(normalize(lkC)) : vec3(0.0, 1.0, 0.0); /* (v60) triángulos casi degenerados (puerta gótica de Hanwell): cross = 0 y normalize daba NaN: píxel negro con un halo que titilaba */ lkN = pow(lkN, vec3(4.0)); lkN /= max(1e-4, lkN.x+lkN.y+lkN.z);
  vec4 nl = lkTri(vLkW, lkN, 0.09), ng = lkTri(vLkW, lkN, 0.85);
  float m = 1.0 + lkAmt*(lkMot.x*(nl.r-0.5)*2.0 + lkMot.y*(ng.g-0.5)*2.0);
  diffuseColor.rgb *= m;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(1.06, 1.0, 0.86), lkAmt*lkMot.z*clamp((nl.b-0.5)*2.0, -1.0, 1.0)); }`);
    if (warmOn(this)) {
      s.fragmentShader = s.fragmentShader.replace("#include <lights_fragment_begin>", "float lkWarm = 0.0;\n" + LIGHTS_WARM)
        .replace("#include <dithering_fragment>", `#include <dithering_fragment>
  { float lkT = dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722));
    gl_FragColor.a = 1.0 + 0.5*clamp(lkWarm/max(lkT, 1e-5), 0.0, 1.0); }   // luz de llama (paint.js)`);
    }
    if (anti && this.map && !window.__lkAntiOff) {
      s.uniforms.lkAnti = { value: new THREE.Vector3(anti.scale, anti.amt, anti.lod) };
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 lkAnti;\n" + HEX_GLSL);
      if (anti.mode === "hex") {
        s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", `#ifdef USE_MAP
  vec2 lkO1, lkO2, lkO3; vec3 lkW; vec4 sampledDiffuseColor = lkHexSample(map, vMapUv, lkO1, lkO2, lkO3, lkW);
  diffuseColor *= sampledDiffuseColor;
#endif`);
        if (this.normalMap) s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_maps>",
          THREE.ShaderChunk.normal_fragment_maps.replace("vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;",
            `vec2 lkgx = dFdx(vNormalMapUv), lkgy = dFdy(vNormalMapUv);
  vec3 lkNh = (lkW.x > 0.0 ? textureGrad(normalMap, vNormalMapUv + lkO1, lkgx, lkgy).xyz*lkW.x : vec3(0.0)) + (lkW.y > 0.0 ? textureGrad(normalMap, vNormalMapUv + lkO2, lkgx, lkgy).xyz*lkW.y : vec3(0.0)) + (lkW.z > 0.0 ? textureGrad(normalMap, vNormalMapUv + lkO3, lkgx, lkgy).xyz*lkW.z : vec3(0.0));
  vec3 mapN = (lkAnti.y > 0.999 ? lkNh : mix(texture2D(normalMap, vNormalMapUv).xyz, lkNh, lkAnti.y)) * 2.0 - 1.0;`));
      } else {
        s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", `#ifdef USE_MAP
  vec4 sampledDiffuseColor = lkLowSample(map, vMapUv);
  diffuseColor *= sampledDiffuseColor;
#endif`);
      }
    }
  };
  const key0 = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : null;
  // window.__lkAntiOff (o ?lkanti=0) desactiva la anti-repetición: solo para comparar coste y aspecto
  m.customProgramCacheKey = () => "lk6|" + (isLeadedGlass ? "g" : "-") + (warmOn(m) ? "w" : "-") + (anti && !window.__lkAntiOff ? anti.mode : "-") + "|" + (key0 ? key0() : "");
  m.needsUpdate = true;
}

// ---------- ajustes por nivel (medidos en las ilustraciones 01..11) ----------
// grade: colores de sombra / oscuro / medio / claro / luz (sRGB) medidos por percentiles de luminancia en la lámina
const C = (h) => new THREE.Color(h);
const BASE = { exp: [0.2, 2.8], expBias: 1.1, black: 0.0, white: 1.0, gamma: 1.0, contrast: 1.25, gradeAmt: 0.85, localSat: 0.5, sat: 1.0, wb: 1.0,
  amb: 0.05, sun: [0, "#ffffff"], lightMul: 3.0, zoneMul: 1.5, lantern: 0, ao: [1.0, 1.35], hatch: [0.32, 0.6], ink: 0.92, wash: [0.3, 0.75], glow: 0.9, vign: 0.6, vtop: 0.22, lineFar: 220, sky: null, beams: 0, crease: 0.85, water: null };
const PRESETS = {
  L0: { ill: "01_exterior", grade: ["#302b21", "#49463b", "#66604f", "#857c65", "#a6997e"], key: 0.38, contrast: 1.15, exp: [0.45, 2.4], localSat: 0.42, wb: 0.45,
        fog: ["#8f8a72", 0.0032], lineFar: 480, hemi: [1.25, "#c4bea6", "#5a563c"], amb: 0.12, sun: [1.15, "#ffdcaa"], lightMul: 1.0, ao: [0.85, 1.0], hatch: [0.32, 0.5], wash: [0.3, 0.8], glow: 0.6, vign: 0.5, vtop: 0.0, sky: ["#2f2f2c", "#62604f", "#b89c66"] },
  L1: { ill: "02_estancia", grade: ["#332e24", "#443d32", "#635b4c", "#948369", "#c8a885"], key: 0.36,
        fog: ["#2e271d", 0.02], hemi: [0.34, "#d8c4a0", "#3e3426"], amb: 0.06, sun: [0.55, "#ffd6a0"], lightMul: 3.2, ao: [1.0, 1.2], glow: 0.8, sky: ["#4c4a43", "#8c8670", "#cdb27c"] },
  L2: { ill: "03_estudio", grade: ["#2b251a", "#3c362b", "#534c3e", "#786c5a", "#ac997e"], key: 0.31,
        fog: ["#2a241b", 0.02], hemi: [0.32, "#d0c2a8", "#3a3024"], amb: 0.06, sun: [0.7, "#ffcf9a"], lightMul: 3.2, ao: [1.0, 1.2], glow: 0.8, sky: ["#3f3c44", "#8c7a78", "#d9a46c"] },
  L3: { ill: "04_torre", grade: ["#242116", "#3c3a2c", "#575543", "#827c5e", "#b0a276"], key: 0.33, exp: [0.2, 3.6], expBias: 1.3,
        fog: ["#26231a", 0.028], hemi: [0.28, "#c9c4a4", "#35301f"], amb: 0.05, sun: [0.35, "#cfd8e8"], lightMul: 3.6, ao: [1.0, 1.25], glow: 0.95, sky: ["#2e3440", "#56606a", "#8a8a80"] },
  L4: { ill: "05_cripta", grade: ["#201e16", "#2f2e25", "#4e4b3d", "#817559", "#b6a680"], key: 0.30, contrast: 1.25, exp: [0.2, 3.6], expBias: 1.35, localSat: 0.4,
        fog: ["#1a1812", 0.05], hemi: [0.16, "#a9a88c", "#2a2618"], lightMul: 3.4, lantern: 2.2, ao: [1.0, 1.3], glow: 1.0, vign: 0.7 },
  L5: { ill: "06_escalera", grade: ["#28251a", "#39372c", "#5d5949", "#918968", "#c2b896"], key: 0.34, contrast: 1.25, exp: [0.2, 3.6], expBias: 1.35, localSat: 0.4,
        fog: ["#1c1a13", 0.05], hemi: [0.16, "#b4b49a", "#2a2618"], lightMul: 3.0, lantern: 2.4, ao: [1.0, 1.3], glow: 1.0, vign: 0.7 },
  // (v63) L5t: el pasadizo de roca al pie de la escalera de huesos (x < −22,4). Con el ajuste de la escalera la exposición automática
  // subía hasta ×3,6 para llevar la roca lisa y uniforme del túnel al gris medio de la lámina: las paredes salían blanquecinas, como
  // de yeso, «sin justificación». Aquí la clave es más baja y la exposición no pasa de ×1,8: penumbra parda donde solo la linterna
  // aclara de cerca; los pliegues de las facetas, menos entintados (las aristas largas salían como grietas negras en punta).
  L5t: { ill: "06_escalera", grade: ["#1f1c14", "#2d2a21", "#48443a", "#736b53", "#a39876"], key: 0.2, contrast: 1.3, exp: [0.2, 1.8], expBias: 1.1, localSat: 0.4,
        fog: ["#14120d", 0.07], hemi: [0.1, "#9c9682", "#221e14"], lightMul: 3.0, lantern: 2.0, ao: [1.0, 1.35], glow: 0.8, vign: 0.8, crease: 0.45 },
  // L6: niebla gris verdosa oscura (antes #3a3a2f: con la exposición al máximo volvía casi blanca la pared del fondo; la lámina 07 la
  // pinta en penumbra) + más luz de ambiente y exposición para que el suelo de huesos y las paredes se lean como en la lámina
  L6: { ill: "07_gruta", grade: ["#2c2b20", "#3d3c31", "#585647", "#827d62", "#aea686"], key: 0.245, contrast: 1.3, exp: [0.2, 4.4], expBias: 1.1, // (29-nov) más oscura en dos pasos: clave 0,33 → 0,245, sesgo 1,3 → 1,1, ambiente 0,6 → 0,42
        fog: ["#2a2e25", 0.011], hemi: [0.42, "#a8ad9c", "#2c2a1e"], lightMul: 2.6, lantern: 2.6, ao: [1.0, 1.3], wash: [0.32, 0.8], glow: 0.45, vign: 0.62, vtop: 0.1, beams: 1 }, // (29-nov) halo 1,0 → 0,45: los huesos claros hacían corona
  // L7: niebla algo más clara y verdosa y menos densa (antes #17160f/0.028: a ~60 m de la vista c1 la pared del fondo y el puente se
  // fundían en un pardo uniforme, y el puente, con más niebla que el telón del fondo, salía MÁS claro que lo de detrás). Ahora el fondo
  // es una bruma gris verdosa y el puente se recorta oscuro contra ella, como en la lámina 10.
  L7: { ill: "10_caverna", grade: ["#14130d", "#1b1a14", "#2d2d28", "#4e4d45", "#918977"], key: 0.2, contrast: 1.3, exp: [0.2, 5.0], gamma: 1.0, sat: 0.85, localSat: 0.45,
        fog: ["#23241a", 0.022], hemi: [0.09, "#7c7e78", "#141310"], amb: 0.03, lightMul: 2.4, lantern: 2.8, ao: [1.0, 1.35], hatch: [0.3, 0.6], ink: 0.95, glow: 1.1, vign: 0.85,
        crease: 0.4, water: [-43.45, 7.0, 47.0, 152.0, 204.5] }, // (v59) pliegues a 0,4: las facetas del suelo y de la roca ya no se entintan en red; el mar negro sin rayado
  L8: { ill: "11_hanwell", grade: ["#2e2b21", "#4f4c41", "#797669", "#aea99a", "#cecabc"], key: 0.46, contrast: 1.2, localSat: 0.35, sat: 0.75,
        fog: ["#c9c5b6", 0.02], hemi: [0.45, "#e6e4dc", "#6a6458"], amb: 0.1, lightMul: 2.4, ao: [1.0, 1.4], hatch: [0.42, 0.6], glow: 0.6, vign: 0.6, vtop: 0.1 },
};
for (const k of Object.keys(PRESETS)) PRESETS[k] = { ...BASE, ...PRESETS[k] };
const LUMA = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
function gradeNodes(hexes) { // colores sRGB medidos → (luminancia, tono normalizado)
  return hexes.map(h => { const c = new THREE.Color(); c.setStyle(h, THREE.LinearSRGBColorSpace); // guardar sRGB tal cual
    const l = LUMA(c); return { l, h: new THREE.Vector3(c.r / l, c.g / l, c.b / l) }; });
}
for (const p of Object.values(PRESETS)) {
  p.nodes = gradeNodes(p.grade);
  // luminancia clave (pantalla) → valor lineal esperado antes de la curva 1-exp(-1.6c)
  p.keyLin = -Math.log(1 - Math.pow(p.key, 2.2)) / 1.6;
}
// nivel de una posición (igual que main.js)
function levelAt(p) {
  if (p.x > 250) return "L8"; if (p.y < -30) return p.z > 126 ? "L7" : "L6"; if (p.y < -13 && p.x < -17.5) return "L5"; if (p.y < -4) return "L4";
  if (p.y > 14) return "L3"; if (p.y > 6) return "L2"; if (p.x > -19 && p.x < 19 && p.z > -15 && p.z < 15) return "L1"; return "L0";
}

// nivel "de aspecto": como el de juego, pero las vistas desde el valle o por encima de los tejados son exterior
function lookLevel(p, lv) {
  if (p.x > 250) return "L8";
  const inBuilding = p.x > -30 && p.x < 22 && p.z > -22 && p.z < 18;
  if (p.x < -34 && p.y > -80) return "L0";                    // aire del precipicio y valle al oeste
  if (p.y > 6 && !inBuilding) return "L0";                     // por encima del terreno, fuera del edificio
  if (lv === "L5" && p.x < -22.4) return "L5t";                 // (v63) pasadizo al pie de la escalera de huesos
  return lv;
}
const LANTERN_REG = { L4: 1, L5: 1, L5t: 1, L6: 1, L7: 0.75 }; // como torchWanted de main.js (1.6 / 1.2)
// ---------- estado ----------
let X = null; // ctx
const S = { lv: null, cur: null, lantern: null, beams: [], hazMeshes: [], oldBeamPlanes: [], sunBase: 1.45 };
const lerp = (a, b, k) => a + (b - a) * k;

// Cielo pintado del exterior: panorama equirectangular de Gemini (assets/gemini_ag/listas/cielo_panorama.jpg, 2:1, empalma en
// horizontal) sobre la cúpula. Horizonte del cuadro en la fila 505/1024 (+1,2°); la franja clara del ocaso (columna 1121/2048)
// se orienta hacia el sol de main.js (al oeste). Cerca del horizonte se funde con la niebla de la escena para que el terreno
// lejano (con niebla) empalme con el valle pintado. Mientras carga (o si falla) queda el cielo procedural.
const SKY_PANO = { url: "assets/gemini_ag/listas/cielo_panorama.jpg", horizonV: 1 - 505 / 1024, sunU: 1121 / 2048 };
function makeSkyShader(skyMat) {
  skyMat.uniforms.time = { value: 0 }; skyMat.uniforms.tNoise = { value: NOISE }; skyMat.uniforms.ink = { value: new THREE.Color("#3a3024") };
  skyMat.uniforms.tPano = { value: null }; skyMat.uniforms.panoAmt = { value: 0 }; skyMat.uniforms.panoRot = { value: 0 }; skyMat.uniforms.panoHor = { value: SKY_PANO.horizonV };
  skyMat.uniforms.fogC = { value: new THREE.Color("#8f8a72") }; skyMat.uniforms.haze = { value: 0.55 }; skyMat.uniforms.panoGain = { value: 0.78 }; skyMat.uniforms.panoExp = { value: 0.72 };
  skyMat.fragmentShader = `uniform vec3 top, mid, hor, ink, fogC; uniform float dark, time, panoAmt, panoRot, panoHor, haze, panoGain, panoExp; uniform sampler2D tNoise, tPano; varying vec3 vP;
  float n2(vec2 p){ return texture2D(tNoise, p).r; }
  float fbm(vec2 p){ float a = 0.0, w = 0.5; for (int i=0;i<5;i++){ a += w*texture2D(tNoise, p).g; p = p*2.03 + vec2(0.17, 0.31); w *= 0.5; } return a/0.97; }
  void main(){
    vec3 d = normalize(vP - cameraPosition); float h = d.y;
    vec3 c = mix(hor, mid, smoothstep(-0.04, 0.22, h)); c = mix(c, top, smoothstep(0.22, 0.75, h));
    // capa de nubes en perspectiva, alargadas en horizontal
    vec2 cp = d.xz/(max(h, 0.0) + 0.12); cp *= vec2(0.05, 0.09); cp += vec2(time*0.0009, time*0.0004);
    float f = fbm(cp);
    float cl = smoothstep(0.36, 0.66, f) * smoothstep(-0.02, 0.1, h);
    vec3 cloudDark = mix(top*0.82, mid*0.7, 0.35); vec3 cloudLit = mix(mid, hor, 0.55)*1.05;
    float under = smoothstep(0.55, 0.42, fbm(cp + vec2(0.013, -0.02)));
    vec3 cc = mix(cloudDark, cloudLit, under*0.7*(1.0 - smoothstep(0.05, 0.5, h)));
    c = mix(c, cc, cl*0.85);
    // contornos de pluma en las nubes (isolíneas del ruido) y rayado ligero en la parte oscura
    float iso = abs(fract(f*7.0) - 0.5); float aa = fwidth(f*7.0)*1.2;
    float line = (1.0 - smoothstep(0.0, aa + 0.02, iso)) * smoothstep(0.38, 0.6, f) * smoothstep(0.0, 0.12, h);
    c = mix(c, ink, line*0.28);
    float hatch = step(0.62, fract((gl_FragCoord.x*0.7 + gl_FragCoord.y)/5.0 + n2(cp*3.0)*0.8));
    c = mix(c, ink, hatch * smoothstep(0.62, 0.8, f) * 0.12 * smoothstep(0.0, 0.2, h));
    // bruma clara sobre el horizonte
    c = mix(c, hor*1.05, smoothstep(0.08, -0.02, h)*0.6);
    float b = 0.94 + 0.06*n2(d.xz*0.8 + d.y);
    c *= b;
    if (panoAmt > 0.0) {
      // equirectangular: u = acimut (crece hacia la derecha al girar a la derecha), v = 0.5 + latitud/π, desplazado a su horizonte
      float lat = asin(clamp(h, -1.0, 1.0));
      // por encima del horizonte la latitud del cuadro crece más deprisa (exponente panoExp): franja clara baja y estrecha,
      // nubarrones oscuros desde ~15°, como en la lámina 01; por debajo (valle pintado) se deja lineal
      float la = lat > 0.0 ? 1.5707963*pow(lat/1.5707963, panoExp) : lat;
      vec2 puv = vec2(fract(atan(d.z, d.x)*0.15915494 + 0.5 + panoRot), clamp(panoHor + la*0.31830989, 0.002, 0.998));
      vec3 p = pow(texture2D(tPano, puv).rgb, vec3(1.25))*panoGain*vec3(0.92, 0.99, 1.1);   // más contraste y menos sepia: nubarrones pizarra como la lámina 01
      // bruma: el valle pintado y la base del cielo se funden con la niebla de la escena junto al horizonte
      float hz = haze*(1.0 - smoothstep(-0.02, 0.10, h))*(0.55 + 0.45*smoothstep(-0.25, -0.01, h));
      p = mix(p, fogC, hz);
      c = mix(c, p, panoAmt);
    }
    gl_FragColor = vec4(c*(1.0-dark), 1.0); }`;
  skyMat.needsUpdate = true;
}

// Llamas, brasas, velas y faroles: el MeshBasic escribe alfa 0 en rtScene; paint.js lee esa marca y las pinta con la paleta
// de fuego de las láminas (núcleo claro, ámbar y naranja apagados) en vez de pasarlas por la gradación, que las volvía crema.
const FIRE_RE = /llama|brasa|vela|bujia|fuego|lucerna|pantalla|candel|antorcha|ascua/i;
function markFire(m) {
  if (m.userData.lkFire) return; m.userData.lkFire = true;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = function (s, r) { if (prev) prev.call(this, s, r);
    s.fragmentShader = s.fragmentShader.replace("#include <dithering_fragment>", "#include <dithering_fragment>\n  gl_FragColor.a = 0.0; // marca de llama (paint.js)"); };
  m.customProgramCacheKey = () => "lkFire"; m.needsUpdate = true;
}

// ---------- reparto de luces (rendimiento) ----------
// three.js recorre en cada fragmento TODAS las luces visibles de la escena (≈107 entre castillo, cripta y gruta): era el 75 % del
// coste del fotograma. Las luces originales pasan a la capa 31 (la cámara no la ve: no entran en el sombreador, y sus dueños pueden
// seguir cambiando intensidad, color o .visible) y un banco FIJO de NP puntuales + NS focos copia en cada fotograma las más
// relevantes para la cámara. El número de luces del sombreador no cambia nunca → sin recompilaciones.
// Relevancia = luz que cada una deja en lo que se VE: 40 rayos (8×5) contra las colisiones dan puntos y normales de las superficies
// visibles; se suma su atenuación × la rampa toon (0,16 por detrás: sin sombras, la luz atraviesa suelos y muros) × el cono del foco.
const POOL = { NP: 16, NS: 6, pts: [], spots: [], src: new Set(), list: [], scan: 0, on: true };
const _pv = new THREE.Vector3(), _pt = new THREE.Vector3(), _fr = new THREE.Frustum(), _fm = new THREE.Matrix4(), _sph = new THREE.Sphere(), _dv = new THREE.Vector3(), _sd = new THREE.Vector3(), _v2 = new THREE.Vector2();
// (11-dic) la rejilla de 5 × 8 rayos se lanza por filas, una por fotograma (sampleStep), y la muestra nueva sustituye a la anterior
// al completarse: de golpe eran 40 rayos en un solo fotograma cada 0,2 s, y en un iPhone eso se notaba como tirones
const SAMP = { p: [], n: [], t: 0, ok: false, camP: new THREE.Vector3(1e9, 0, 0), camD: new THREE.Vector3(), rc: new THREE.Raycaster(), fila: -1, np: [], nn: [] };
function sampleRow(cam, j, P, N) {   // una fila de la rejilla: puntos y normales de lo que ve la cámara (rayos contra las colisiones de main.js, con BVH)
  const cols = window.exham && window.exham.colliders; if (!cols || !cols.length) return false;
  const rc = SAMP.rc; rc.firstHitOnly = true; rc.far = 160;
  for (let i = 0; i < 8; i++) {
    rc.setFromCamera(_v2.set(-0.92 + 1.84 * i / 7, -0.9 + 1.8 * j / 4), cam);
    const h = rc.intersectObjects(cols, false)[0]; if (!h) continue;
    const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0); if (n.dot(rc.ray.direction) > 0) n.negate();
    P.push(h.point.clone()); N.push(n);
  }
  return true;
}
const sampleFeet = (cam, P, N) => { P.push(cam.position.clone().setY(cam.position.y - 1.5)); N.push(new THREE.Vector3(0, 1, 0)); };   // el suelo a los pies
function sampleVisible(cam) {   // la rejilla entera de una vez (capturas)
  SAMP.fila = -1; SAMP.p.length = 0; SAMP.n.length = 0;
  for (let j = 0; j < 5; j++) if (!sampleRow(cam, j, SAMP.p, SAMP.n)) return false;
  sampleFeet(cam, SAMP.p, SAMP.n); return true;
}
function sampleStep(cam) {   // una fila más de la muestra en curso; al terminar la quinta, pasa a ser la vigente
  if (!sampleRow(cam, SAMP.fila, SAMP.np, SAMP.nn)) { SAMP.fila = -1; return; }   // aún sin colisiones: se sigue con la proximidad
  if (++SAMP.fila < 5) return;
  sampleFeet(cam, SAMP.np, SAMP.nn);
  [SAMP.p, SAMP.np] = [SAMP.np, SAMP.p]; [SAMP.n, SAMP.nn] = [SAMP.nn, SAMP.n];
  SAMP.ok = true; SAMP.fila = -1; SAMP.t = 0.2;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function visibleLight(e, I) {
  const l = e.l; l.getWorldPosition(_pv); const R = l.distance || 80, dec = l.decay ?? 2; let cO = 0, cI = 0;
  if (e.spot) { l.target.getWorldPosition(_sd).sub(_pv).normalize(); cO = Math.cos(l.angle); cI = Math.cos(l.angle * (1 - l.penumbra)); }
  let s = 0;
  for (let k = 0; k < SAMP.p.length; k++) {
    _dv.subVectors(_pv, SAMP.p[k]); const d = _dv.length(); if (d >= R || d < 1e-3) continue; _dv.divideScalar(d);
    let f = (1 - (d / R) ** 4) ** 2 / Math.max(d ** dec, 0.01) * (0.16 + 0.84 * smooth(-0.12, 0.6, SAMP.n[k].dot(_dv)));
    if (e.spot) { f *= smooth(cO, cI, -_dv.dot(_sd)); }
    s += f;
  }
  return I * s;
}
function effVisible(o) { for (let p = o; p; p = p.parent) if (p.visible === false) return false; return true; }
function poolAdopt(scene) {
  scene.traverse(o => {
    if (!(o.isPointLight || o.isSpotLight) || o.userData.lkPool || POOL.src.has(o) || o === S.lantern || o === S.fill) return;
    POOL.src.add(o); o.layers.set(31);
    const e = { l: o, spot: !!o.isSpotLight, lv: null, slot: -1 };
    o.updateWorldMatrix(true, false); if (e.spot) o.target.updateWorldMatrix(true, false);
    e.lv = levelAt(e.spot ? o.target.getWorldPosition(_pv) : o.getWorldPosition(_pv)); POOL.list.push(e);   // un foco cuenta en el nivel al que apunta
  });
}
// materiales toon creados después de init (criaturas, pinturas…): también reciben la rampa y la aguada (patchMaterial es idempotente)
function patchLate(scene) {
  scene.traverse(o => { if (!o.material) return; for (const m of (Array.isArray(o.material) ? o.material : [o.material])) { if (o.isMesh && m.isMeshToonMaterial && !PATCHED.has(m)) patchMaterial(m, m.name); keepAlpha(m); } });
}
function poolInit(scene) {
  if (/[?&]lkpool=0/.test(location.search)) { POOL.on = false; return; }
  for (let i = 0; i < POOL.NP; i++) { const l = new THREE.PointLight(0xffffff, 0, 10, 1.5); l.userData.lkPool = true; scene.add(l); POOL.pts.push({ l, e: null, fade: 0 }); }
  for (let i = 0; i < POOL.NS; i++) { const l = new THREE.SpotLight(0xffffff, 0, 10, 0.5, 0.5, 1.5); l.userData.lkPool = true; scene.add(l); scene.add(l.target); POOL.spots.push({ l, e: null, fade: 0 }); }
  poolAdopt(scene);
}
function poolOff() {   // si algo falla: vuelven las luces originales tal cual
  POOL.on = false; for (const l of POOL.src) l.layers.set(0); for (const s of [...POOL.pts, ...POOL.spots]) { s.l.intensity = 0; s.l.visible = false; }
}
function poolUpdate(dt, cam, camLv) {
  if (!POOL.on || !POOL.pts.length) return; const cap = !!window.__cap;
  if ((POOL.scan -= dt) <= 0) { POOL.scan = 2; poolAdopt(X.scene); }   // luces que otros módulos añadan más tarde
  const C = cam.position; cam.updateMatrixWorld(); _fr.setFromProjectionMatrix(_fm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  // muestras de lo visible: cada 0,2 s, o antes si la cámara se mueve o gira; en las capturas, siempre
  SAMP.t -= dt; cam.getWorldDirection(_dv);
  if (cap) { SAMP.ok = sampleVisible(cam); SAMP.t = 0.2; SAMP.camP.copy(C); SAMP.camD.copy(_dv); }
  else {
    if (SAMP.fila < 0 && (SAMP.t <= 0 || SAMP.camP.distanceToSquared(C) > 0.5 || SAMP.camD.dot(_dv) < 0.985)) { SAMP.fila = 0; SAMP.np.length = 0; SAMP.nn.length = 0; SAMP.camP.copy(C); SAMP.camD.copy(_dv); }
    if (SAMP.fila >= 0) sampleStep(cam);
  }
  // proximidad (desempate y reserva): intensidad base (sin parpadeo) × alcance, atenuada por la distancia que queda fuera del alcance;
  // otro nivel ×0.4; si la esfera de alcance (con 3 m de margen) no toca el encuadre, la luz no ilumina nada visible: ×0.05
  const sc = [[], []];
  for (const e of POOL.list) {
    const l = e.l; e.score = 0; if (!effVisible(l)) continue;
    const I = (l.userData.base ?? l.intensity) * Math.max(l.color.r, l.color.g, l.color.b); if (I <= 1e-4) continue;
    l.getWorldPosition(_pv); let d = _pv.distanceTo(C); const R = l.distance || 80;
    if (e.spot) { l.target.getWorldPosition(_pt); d = Math.min(d, _pt.distanceTo(C)); _sph.center.copy(_pt).sub(_pv).setLength(R * 0.5).add(_pv); _sph.radius = R * 0.62 + 3; }
    else { _sph.center.copy(_pv); _sph.radius = R + 3; }
    const out = Math.max(0, d - R);
    const near = I * (1 + Math.max(0, 1 - d / R)) / (1 + (out / 14) ** 2) * (e.lv === camLv ? 1 : 0.4) * (_fr.intersectsSphere(_sph) ? 1 : 0.05);
    // con muestras: manda la luz que llega a lo visible (la proximidad solo desempata); sin ellas (aún sin colisiones), la proximidad
    e.score = (SAMP.ok ? visibleLight(e, I) + 1e-4 * near : near) * (e.slot >= 0 ? 1.35 : 1);
    if (e.score > 0) sc[e.spot ? 1 : 0].push(e);
  }
  for (const [k, arr, bank] of [[0, sc[0], POOL.pts], [1, sc[1], POOL.spots]]) {
    arr.sort((a, b) => b.score - a.score); const keep = new Set(arr.slice(0, bank.length));
    for (const s of bank) if (s.e && !keep.has(s.e)) { s.e.slot = -1; s.e = null; s.fade = 0; }
    for (const e of keep) if (e.slot < 0) { const i = bank.findIndex(s => !s.e); if (i < 0) break; bank[i].e = e; bank[i].fade = cap ? 1 : 0; e.slot = i; }
    for (const s of bank) {
      const l = s.l, e = s.e; if (!e) { l.intensity = 0; continue; }
      s.fade = cap ? 1 : Math.min(1, s.fade + dt / 0.25);
      const o = e.l; o.getWorldPosition(l.position); l.color.copy(o.color); l.intensity = o.intensity * s.fade; l.distance = o.distance; l.decay = o.decay;
      if (k === 1) { o.target.getWorldPosition(l.target.position); l.target.updateMatrixWorld(); l.angle = o.angle; l.penumbra = o.penumbra; }
    }
  }
}

// material aditivo para mallas de haces de luz (haz_*) que vengan en los GLB de zona: brillo máximo en el eje del haz
// (normales suavizadas → se desvanece hacia la silueta), más intenso junto a la boca y con polvo en suspensión
function beamMeshMaterial(color, intensity, yBot, yTop) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { color: { value: new THREE.Color(color) }, intensity: { value: intensity }, time: { value: 0 }, tNoise: { value: NOISE }, yr: { value: new THREE.Vector2(yBot, yTop) } },
    vertexShader: `varying vec3 vN, vV, vW; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = -mv.xyz; vW = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 color; uniform float intensity, time; uniform sampler2D tNoise; uniform vec2 yr; varying vec3 vN, vV, vW;
      void main(){
        // (v56) dentro del túmulo de Trask (cúpula de hierba en (10, 50), boca hacia (0,24, 0,971)) no hay haz: ahora tiene cámara
        vec2 dT = vW.xz - vec2(10.0, 50.0); float uT = dot(dT, vec2(0.23995, 0.97079)), vT = dot(dT, vec2(0.97079, -0.23995));
        float rT = length(vec2(vT/7.34, uT/6.39)); if (rT < 1.0 && vW.y < -40.0 + 3.75*pow(1.0 - rT*rT, 0.82)*0.93) discard;
        float f = abs(dot(normalize(vN), normalize(vV))); float core = pow(f, 3.0);
        float h = clamp((vW.y - yr.x)/max(1e-3, yr.y - yr.x), 0.0, 1.0); float fade = smoothstep(0.0, 0.3, h) * (0.35 + 0.65*h);
        float dust = 0.55 + 0.9*texture2D(tNoise, vec2(vW.x*0.04 + vW.z*0.04, vW.y*0.015 - time*0.008)).r*texture2D(tNoise, vec2(vW.z*0.11 - time*0.003, vW.x*0.09)).g;
        gl_FragColor = vec4(color*intensity*core*fade*dust, 1.0); }` });
}

// (Aquí vivía swapRock, que cambiaba la caliza de sillar del macizo del acantilado por la roca pintada «risco_caliza». Ya no hace
// falta: el exterior reconstruido trae esas mallas con su propio material (zone_exterior_risco_caliza[_sombra]) y main.js les pone
// la textura del manifiesto; swapRock buscaba las mallas viejas y reintentaba 60 veces cada 2 s sin encontrarlas.)

export async function init(ctx) {
  X = ctx; const { scene, lights, hemi, sun, ambient, torch, camera, skyMat } = ctx;
  // rampa de luz para todos los materiales toon (también los creados sin patchMaterial)
  if (ctx.grad) { ctx.grad.image = { data: RAMP.image.data, width: RAMP.image.width, height: 1 }; ctx.grad.minFilter = ctx.grad.magFilter = THREE.LinearFilter; ctx.grad.needsUpdate = true; }
  scene.traverse(o => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (m.isMeshToonMaterial) patchMaterial(m, m.name);
      // llamas, velas y fisuras (MeshBasic claros y cálidos): más brillo para que generen halo
      else if (m.isMeshBasicMaterial && !m.transparent && m.color && !m.userData.lkGlow) { const c = m.color; const mx = Math.max(c.r, c.g, c.b); if (mx > 0.55 && c.r >= c.b) {
        const fire = m.visible !== false && FIRE_RE.test(o.name) && !/fisura|cielo|ventana/i.test(o.name);
        if (fire) { c.g = Math.min(c.g, c.r / 1.6); c.b = Math.min(c.b, c.r * 0.25); markFire(m); }   // velas y bujías casi blancas → llama cálida (también su halo)
        m.color.multiplyScalar(/fisura|cielo/i.test(o.name) ? 2.2 : 3.2); m.userData.lkGlow = true; } }
    }
    if (/haz/i.test(o.name) || /haz/i.test((o.material && o.material.name) || "")) S.hazMeshes.push(o);
    if (o.material && o.material.isMeshBasicMaterial && o.material.blending === THREE.AdditiveBlending && o.geometry && o.geometry.type === "PlaneGeometry") S.oldBeamPlanes.push(o);
  });
  for (const o of S.hazMeshes) {
    try { const g = new THREE.BufferGeometry(); g.setAttribute("position", o.geometry.attributes.position); if (o.geometry.index) g.setIndex(o.geometry.index); const m = mergeVertices(g, 1e-3); m.computeVertexNormals(); o.geometry = m; } catch (e) {}
    o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
    o.material = beamMeshMaterial("#fff1cf", 0.07, bb.min.y, bb.max.y); keepAlpha(o.material); o.renderOrder = 5; o.frustumCulled = false; }
  for (const o of S.oldBeamPlanes) o.visible = false;
  // zonas detalladas: sus luces (ya ajustadas por cada agente) y sus cajas dropBaseLightsIn
  const ZL = { pts: [], spots: [], drop: [] };
  try {
    // solo las zonas que main.js llegó a cargar (grupo zone_<id> en la escena); ctx.ZONES si algún día se pasa
    const loaded = new Set(); scene.traverse(o => { if (o.name && o.name.startsWith("zone_") && o.isGroup) loaded.add(o.name.slice(5)); });
    const getJSON = async (url) => { for (let i = 0; i < 5; i++) { try { const r = await fetch(url + (url.includes("?") ? "&" : "?") + "lk=" + Date.now()); if (r.ok) return await r.json(); if (r.status === 404) return null; } catch (e) {} await new Promise(res => setTimeout(res, 250 * (i + 1))); } return null; };
    const js = ctx.ZONES || (await Promise.all([...loaded].map(id => getJSON(`assets/zones/${id}.json`))));
    for (const z of js) { if (!z || z.enabled === false || !z.file) continue; if (z.dropBaseLightsIn) ZL.drop.push(z.dropBaseLightsIn);
      for (const L of z.lights || []) (L.type === "spot" ? ZL.spots : ZL.pts).push(new THREE.Vector3(...L.pos)); }
  } catch (e) {}
  S.ZL = ZL; const near = (arr, p) => arr.some(q => q.distanceToSquared(p) < 1e-4);
  const inDrop = (p) => ZL.drop.some(b => p.x >= b[0] && p.x <= b[1] && p.y >= b[2] && p.y <= b[3] && p.z >= b[4] && p.z <= b[5]);
  // luces puntuales: las de base (tenues, del aspecto antiguo) se refuerzan para crear charcos de luz y rincones oscuros;
  // las de zona se tocan poco (su agente ya las ajustó)
  for (const l of lights) {
    const lv = levelAt(l.position); const p = PRESETS[lv] || PRESETS.L1; const zone = near(ZL.pts, l.position); l.userData.lkZone = zone;
    const k = zone ? p.zoneMul : p.lightMul;
    l.userData.base = (l.userData.base ?? l.intensity) * k; l.intensity *= k; l.distance = (l.distance || 12) * (zone ? 1.15 : 1.35); l.decay = zone ? (l.decay || 1.6) : 1.5;
    // color más cálido para las llamas
    if (l.userData.flicker >= 0.2) l.color.lerp(new THREE.Color("#ffad5c"), 0.3);
  }
  // focos: los de base dentro de una caja dropBaseLightsIn se apagan (la zona trae los suyos); los de la gruta dan haces de luz
  scene.traverse(o => {
    if (!o.isSpotLight) return; const lv = levelAt(o.target.position); const zone = near(ZL.spots, o.position);   // nivel según adónde apunta (la boca de la fisura puede quedar más alta)
    if (!zone && inDrop(o.position)) { o.intensity = 0; o.visible = false; return; }
    if (lv === "L6" || lv === "L5") { const A = o.position.clone(), B = o.target.position.clone(); const len = A.distanceTo(B); if (len < 1) return;
      o.intensity *= 0.55;   // sin sombras, el foco atraviesa la roca y pinta una cuña dura: el haz pintado hace el resto
      const rB = Math.min(len * Math.tan(o.angle || 0.4) * (zone ? 0.32 : 0.22), 3.5);
      S.beams.push({ A, B, rA: zone ? 0.3 : 0.5, rB: Math.max(rB, 0.6), I: zone ? 1.6 : 1.5, color: new THREE.Color("#fff0cc"), zone }); }
  });
  if (S.hazMeshes.length) for (const b of S.beams) if (b.zone) b.I *= 0.5;
  S.beams.sort((a, b) => (b.zone ? 1 : 0) - (a.zone ? 1 : 0));
  S.beams = S.beams.slice(0, 6);
  // farol del jugador (sustituye la luz de antorcha de main, cuyo valor se respeta como regulador)
  torch.color.setRGB(0, 0, 0);
  const lantern = new THREE.PointLight(0xffc690, 0, 22, 1.45); lantern.position.set(0.35, -0.25, -0.15); camera.add(lantern); S.lantern = lantern;
  const fill = new THREE.PointLight(0xd8b888, 0, 7, 2); fill.position.set(0, 0.2, 0.6); camera.add(fill); S.fill = fill;
  try { poolInit(scene); } catch (e) { console.warn("look: reparto de luces", e); poolOff(); }
  // cielo pintado con nubes entintadas; encima, el panorama pintado (cuando carga)
  try { makeSkyShader(skyMat);
    const loadPano = (tries) => new THREE.TextureLoader().load(SKY_PANO.url + (tries ? "?r=" + tries : ""), (t) => { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
      t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 1;   // sin mipmaps: sin costura en el corte del acimut
      skyMat.uniforms.tPano.value = t; skyMat.uniforms.panoAmt.value = 1; }, undefined, () => { if (tries < 6) setTimeout(() => loadPano(tries + 1), 2000 * (tries + 1)); });
    loadPano(0);
    // la franja clara del cuadro hacia el sol: u(acimut del sol) = sunU
    const sd = sun.position.clone().normalize(); const uSun = Math.atan2(sd.z, sd.x) / (2 * Math.PI) + 0.5;
    skyMat.uniforms.panoRot.value = ((SKY_PANO.sunU - uSun) % 1 + 1) % 1;
  } catch (e) { console.warn("sky", e); }
  S.sunBase = sun.intensity;
  // el grano y la viñeta del DOM se sustituyen por los del sombreador
  for (const id of ["grain", "vignette"]) { const el = document.getElementById(id); if (el) el.style.display = "none"; }
  try { for (const [lv, p] of Object.entries(PRESETS)) { if (ctx.ZONE_FOG && ctx.ZONE_FOG[lv]) { ctx.ZONE_FOG[lv][0] = new THREE.Color(p.fog[0]).getHex(); ctx.ZONE_FOG[lv][1] = p.fog[1]; } if (ctx.ZONE_AMB && lv in ctx.ZONE_AMB) ctx.ZONE_AMB[lv] = p.hemi[0] / 0.9; } } catch (e) {}
  S.cur = snapshot(PRESETS.L0);
  { let k = 0; const tick = () => { const n = retryTextures(); if (++k < 30 && (n > 0 || k < 6)) setTimeout(tick, 2500); }; setTimeout(tick, 3000); }
  try { patchLate(scene); } catch (e) {}
  window.__look = { PRESETS, S, POOL, paint: ctx.paint, MOT, GLASS, setAA, apply: (lv) => { S.cur = snapshot(PRESETS[lv]); } };
}

function snapshot(p) {
  return { keyLin: p.keyLin, key: p.key, expMin: p.exp[0], expMax: p.exp[1], expBias: p.expBias, black: p.black, white: p.white, gamma: p.gamma, contrast: p.contrast, gradeAmt: p.gradeAmt, localSat: p.localSat, sat: p.sat, wb: p.wb,
    nodes: p.nodes.map(n => ({ l: n.l, h: n.h.clone() })), fogC: C(p.fog[0]), fogD: p.fog[1], hemiI: p.hemi[0], hemiS: C(p.hemi[1]), hemiG: C(p.hemi[2]), amb: p.amb,
    sunI: p.sun[0], sunC: C(p.sun[1]), lantern: p.lantern, aoAmt: p.ao[0], aoStr: p.ao[1], hatchStart: p.hatch[0], hatchAmt: p.hatch[1], ink: p.ink, washN: p.wash[0], washF: p.wash[1], glow: p.glow, vign: p.vign, vtop: p.vtop ?? 0, lineFar: p.lineFar, crease: p.crease ?? 0.85, water: p.water || null,
    sky: p.sky ? p.sky.map(C) : null, beams: p.beams || 0 };
}
function blend(cur, p, k) {
  const t = snapshot(p);
  for (const key of ["keyLin", "key", "expMin", "expMax", "expBias", "black", "white", "gamma", "contrast", "gradeAmt", "localSat", "sat", "wb", "fogD", "hemiI", "amb", "sunI", "lantern", "aoAmt", "aoStr", "hatchStart", "hatchAmt", "ink", "washN", "washF", "glow", "vign", "vtop", "lineFar", "beams", "crease"]) cur[key] = lerp(cur[key], t[key], k);
  cur.water = t.water;
  for (let i = 0; i < 5; i++) { cur.nodes[i].l = lerp(cur.nodes[i].l, t.nodes[i].l, k); cur.nodes[i].h.lerp(t.nodes[i].h, k); }
  cur.fogC.lerp(t.fogC, k); cur.hemiS.lerp(t.hemiS, k); cur.hemiG.lerp(t.hemiG, k); cur.sunC.lerp(t.sunC, k);
  if (t.sky) { if (!cur.sky) cur.sky = t.sky.map(c => c.clone()); else cur.sky.forEach((c, i) => c.lerp(t.sky[i], k)); }
}

export function update(dt, t, lv) {
  if (!X) return; lv = lookLevel(X.camera.position, levelAt(X.camera.position)); S.lv = lv; const p = PRESETS[lv] || PRESETS.L1; const cap = !!window.__cap;
  const k = cap ? 1 : 1 - Math.exp(-dt * 1.8);
  blend(S.cur, p, k); const c = S.cur; const { scene, hemi, ambient, sun, torch, skyMat, paint } = X;
  // luces globales y niebla (se imponen sobre las de main.js)
  scene.fog.color.copy(c.fogC); scene.fog.density = c.fogD;
  hemi.intensity = c.hemiI; hemi.color.copy(c.hemiS); hemi.groundColor.copy(c.hemiG); ambient.intensity = c.amb; ambient.color.copy(c.hemiG);
  sun.intensity = c.sunI; sun.color.copy(c.sunC);
  S.skyDark = lerp(S.skyDark ?? 0, ["L0", "L1", "L2", "L3"].includes(lv) ? 0 : 1, cap ? 1 : Math.min(1, dt)); skyMat.uniforms.dark.value = S.skyDark;
  if (c.sky) { skyMat.uniforms.top.value.copy(c.sky[0]); skyMat.uniforms.mid.value.copy(c.sky[1]); skyMat.uniforms.hor.value.copy(c.sky[2]); }
  if (skyMat.uniforms.time) skyMat.uniforms.time.value = t;
  if (skyMat.uniforms.fogC) skyMat.uniforms.fogC.value.copy(c.fogC);
  // farol: main regula torch.intensity (0 … 1.6; en la caverna se apaga tras la lámina XIV); lo usamos como regulador
  const ex = window.exham; const failing = lv === "L7" && ex && ex.ui && ex.ui.visited && ex.ui.visited.has("L14");
  // tras la lámina XIV el farol falla (main lo hace parpadear casi apagado): queda una brasa temblorosa, no la negrura total
  const reg = failing ? 0.3 + 0.5 * Math.min(1, Math.max(0, torch.intensity / 1.6)) : (LANTERN_REG[lv] ?? 0);
  const flick = 1 + 0.06 * Math.sin(t * 13.1) * Math.sin(t * 7.7 + 1.3);
  S.lantern.intensity = c.lantern * reg * flick * 1.35; S.fill.intensity = c.lantern * reg * 0.25;
  if ((S.lateT = (S.lateT ?? 1) - dt) <= 0) { S.lateT = 2; try { patchLate(X.scene); } catch (e) {} }
  try { poolUpdate(dt, X.camera, levelAt(X.camera.position)); } catch (e) { console.warn("look: reparto de luces", e); poolOff(); }
  // haces
  for (const o of S.hazMeshes) if (o.material.uniforms) o.material.uniforms.time.value = t;
  // posproceso
  if (paint && paint.uni) {
    const u = paint.uni; paint.fast = cap;
    u.keyLin.value = c.keyLin; u.pivot.value = c.key; u.expMin.value = c.expMin; u.expMax.value = c.expMax; u.expBias.value = c.expBias; u.black.value = c.black; u.white.value = c.white; u.gamma.value = c.gamma;
    u.contrast.value = c.contrast; u.gradeAmt.value = c.gradeAmt; u.localSat.value = c.localSat; u.sat.value = c.sat; u.wbAmt.value = c.wb;
    for (let i = 0; i < 5; i++) { u.gL.value[i] = c.nodes[i].l; u.gH.value[i].copy(c.nodes[i].h); }
    u.aoAmt.value = c.aoAmt; paint.matAO.uniforms.strength.value = c.aoStr; u.hatchStart.value = c.hatchStart; u.hatchAmt.value = c.hatchAmt; u.inkAmt.value = c.ink;
    u.washNear.value = c.washN; u.washFar.value = c.washF; u.glowAmt.value = c.glow; u.vignAmt.value = c.vign; u.vignTop.value = c.vtop; u.lineFar.value = c.lineFar; u.fogDensity.value = c.fogD;
    if (u.creaseAmt) u.creaseAmt.value = c.crease ?? 0.85; if (u.waterY) { const w = c.water; u.waterY.value = w ? w[0] : -1e9; if (w) u.waterBox.value.set(w[1], w[2], w[3], w[4]); }
    const nb = c.beams > 0.02 ? S.beams.length : 0; u.nBeams.value = nb;
    for (let i = 0; i < nb; i++) { const b = S.beams[i]; u.bA.value[i].copy(b.A); u.bB.value[i].copy(b.B); u.bP.value[i].set(b.rA, b.rB, b.I * c.beams, 0); u.bC.value[i].set(b.color.r, b.color.g, b.color.b); }
  }
}

// regulador de resolución (objetivo ≥ 50 fps): por debajo de 47 fps baja la densidad de píxeles 0,25 por paso (mín. 1,0). Si luego va
// sobrado (≥ 58 fps, el tope de una pantalla de 60 Hz, durante ~10 tandas: p. ej. el portátil se enfrió o se salió de una zona pesada)
// prueba a subirla un paso, sin pasar de la inicial; si la prueba vuelve a bajar de 47 fps, ya no lo intenta más.
const GOV = { n: 0, acc: 0, last: 0, cool: 3, good: 0, max: 0, probe: false, noUp: false };
function governor() {
  // (11-dic) mientras el precalentado trabaja (precalentar.js) los fotogramas son más lentos por él, no por la escena: en un
  // iPhone 16 Pro bajaba la densidad de 1,75 a 1 antes de entrar, y se quedaba ahí
  const pc = window.__precalentado; if (pc && pc.fase !== "listo" && pc.fase !== "error") { GOV.n = 0; GOV.acc = 0; GOV.last = 0; GOV.cool = Math.max(GOV.cool, 2); return; }
  const now = performance.now(); const d = GOV.last ? (now - GOV.last) / 1000 : 0; GOV.last = now;
  if (window.__cap || document.hidden || d <= 0 || d > 0.5) return; if (GOV.cool > 0) { GOV.cool -= d; return; }
  GOV.acc += d; GOV.n++; if (GOV.n < 120) return; const fps = GOV.n / GOV.acc; GOV.n = 0; GOV.acc = 0;
  const r = X.renderer, pr = r.getPixelRatio(); if (!GOV.max) GOV.max = pr;
  const set = (np) => { r.setPixelRatio(np); r.setSize(innerWidth, innerHeight); X.paint.setSize(innerWidth, innerHeight); GOV.cool = 2; GOV.good = 0; console.info("look: densidad de píxeles", pr, "→", np, "(" + fps.toFixed(0) + " fps)"); };
  if (fps < 47 && pr > 1.0) { if (GOV.probe) GOV.noUp = true; GOV.probe = false; set(Math.max(1.0, +(pr - 0.25).toFixed(2))); }
  else if (fps >= 58 && pr < GOV.max && !GOV.noUp) { GOV.probe = false; if (++GOV.good >= 10) { set(Math.min(GOV.max, +(pr + 0.25).toFixed(2))); GOV.probe = true; } }
  else { GOV.good = 0; if (fps >= 47) GOV.probe = false; }
}
export function render(t) { try { governor(); } catch (e) {} X.paint.render(t); }

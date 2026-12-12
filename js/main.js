// Exham Priory · recorrido 3D ilustrado. Three.js + GLB de Blender + láminas de Hogle.
import * as THREE from "three";
import { DENSIDAD_MAX, BAJO, MOVIL } from "./movil.js"; // (11-dic) antes que nada: texturas compartidas y, en el teléfono, modelos con imágenes de 1024 px
import { piezaCol, fusionarCol, aligerarEscena } from "./aligerar.js"; // (12-dic) mallas y colisiones ligeras en el teléfono
import { precalentar } from "./precalentar.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { PointerLockControls } from "three/addons/controls/PointerLockControls.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from "three-mesh-bvh";
import { LAMINAS, NIVELES, SPAWNS, PUNTOS } from "./content.js";
import { UI } from "./ui.js";
import { PaintPipeline } from "./paint.js";
// Módulo de "aspecto" (iluminación, gradación, posproceso). Opcional: si falla, se usa el aspecto base.
const LOOK = await import("./look.js").catch(e => { console.warn("look.js", e); return {}; });
// Criaturas y huesos (ratas, gatos, mar de huesos). Opcional: js/criaturas.js puede declarar
//   export const replacesRats = true / replacesBones = true  para sustituir las versiones simples de este archivo.
const PINT = await import("./pinturas.js").catch(e => { if (!/Failed to fetch|404|Importing a module script failed/i.test(String(e))) console.warn("pinturas.js", e); return {}; }); // piezas pintadas (retratos, tapices, inscripciones, telones de fondo)
const SON = await import("./sonido.js").catch(e => { if (!/Failed to fetch|404|Importing a module script failed/i.test(String(e))) console.warn("sonido.js", e); return {}; }); // ambiente sonoro (SoundCraft); replacesAudio = true sustituye al sintetizado
const CRIAT = await import("./criaturas.js").catch(e => { if (!/Failed to fetch|404|Importing a module script failed/i.test(String(e))) console.warn("criaturas.js", e); return {}; });
const GRAJ = await import("./grajos.js").catch(e => { console.warn("grajos.js", e); return {}; }); // (29-nov) la bandada de grajos en vuelo
const LIBR = await import("./libreros.js").catch(e => { console.warn("libreros.js", e); return {}; }); // (3-dic) libreros de Meshy del estudio
const VEGE = await import("./vegetacion.js").catch(e => { console.warn("vegetacion.js", e); return {}; }); // (3-dic) árboles, setos y matas de Meshy con colisión
const AGUA = await import("./agua.js").catch(e => { console.warn("agua.js", e); return {}; }); // (v58) agua negra de la caverna con reflejo real
// Texturas pintadas (manifiesto) y zonas detalladas (GLB por zona que sustituyen piezas del GLB base)
const PAINTED = await fetch("assets/textures/painted/manifest.json").then(r => r.ok ? r.json() : {}).catch(() => ({}));
// zones.json = { "zones": ["exterior", ...] }; cada zona vive en assets/zones/<id>.json (la escribe su propio agente)
const ZONE_IDS = await fetch("assets/zones/zones.json").then(r => r.ok ? r.json() : { zones: [] }).then(j => j.zones || []).catch(() => []);
const ZONES = (await Promise.all(ZONE_IDS.map(id => fetch(`assets/zones/${id}.json?v=${Date.now()}`).then(r => r.ok ? r.json() : null).then(j => j ? { id, ...j } : null).catch(() => null)))).filter(z => z && z.enabled !== false && z.file);
// una zona cuyo GLB aún no existe no debe ocultar piezas del modelo base
const headOk = (u) => fetch(u, { method: "HEAD" }).then(r => r.ok || r.status === 405 || r.status === 501).catch(() => false); // 405/501: el servidor no admite HEAD
for (const z of ZONES) { z._ok = await headOk(z.file) || await headOk(z.file.replace(/\.glb$/, ".wasm")); }
for (let i = ZONES.length - 1; i >= 0; i--) if (!ZONES[i]._ok) ZONES.splice(i, 1);

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const status = (t) => { const s = document.getElementById("status"); if (s) s.textContent = t; };
const isTouch = matchMedia("(pointer: coarse)").matches; if (isTouch) document.body.classList.add("touch");

const intro = document.getElementById("intro"), enterBtn = document.getElementById("enter"), introFilm = document.getElementById("introFilm");
// portada: la ilustración en capas (assets/portada/portada.json), la barra de carga y el teclado los lleva el script de index.html
// (window.portada), y también la película de apertura (videos/apertura.mp4), que así se puede ver mientras carga el 3D.
// Aquí solo se avisa cuando el priorato está listo y al entrar. Sin ratas: en 1923 nadie las ve.
// ---------- escena ----------
const app = document.getElementById("app");
const renderer = new THREE.WebGLRenderer({ antialias: !MOVIL, /* (12-dic) el lienzo solo recibe un rectángulo: en el teléfono, sus cuatro muestras por píxel eran memoria perdida */ powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, DENSIDAD_MAX)); renderer.setSize(innerWidth, innerHeight); // 1,25 en teléfonos de poca memoria (movil.js)
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = false; renderer.localClippingEnabled = true;
app.appendChild(renderer.domElement);
// (11-dic) si el teléfono se queda sin memoria gráfica, el navegador retira el contexto WebGL y la escena queda en negro aunque luego
// lo devuelva. Se avisa con un botón para volver a cargar; en esta pestaña la carga siguiente usa el perfil de poca memoria (movil.js)
renderer.domElement.addEventListener("webglcontextlost", () => {
  try { sessionStorage.setItem("exham.bajo", "1"); } catch (e) {}
  if (document.getElementById("sinMemoria")) return;
  const d = document.createElement("div"); d.id = "sinMemoria"; d.setAttribute("role", "alertdialog"); d.setAttribute("aria-labelledby", "sinMemoriaTit"); d.setAttribute("aria-describedby", "sinMemoriaTxt");
  d.innerHTML = '<div class="caja"><p id="sinMemoriaTit">El dispositivo se ha quedado sin memoria gráfica y la escena se ha perdido.</p>' +
    '<p id="sinMemoriaTxt" class="sub">' + (BAJO ? "Ya se usaban las texturas más ligeras; puedes volver a intentarlo o abrir el recorrido en un ordenador." : "Al volver a cargar, el priorato se dibuja con texturas más ligeras.") + ' Las láminas leídas se conservan.</p>' +
    '<button type="button" class="k-btn k-btn--principal"><span>Volver a cargar</span></button></div>';
  d.querySelector("button").onclick = () => location.reload();
  document.body.appendChild(d); d.querySelector("button").focus();
});
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.08, 900);
scene.add(camera);
const paint = new PaintPipeline(renderer, scene, camera);
// (11-dic) en el teléfono la escena se dibuja sin multimuestreo ×4: con la densidad de píxeles de su pantalla los bordes apenas se
// notan (y siguen la tinta estable y el FXAA del final), y en su tarjeta gráfica era el paso más caro de cada fotograma (resolver
// cuatro muestras de color y de profundidad a resolución completa). Mismo acabado de tinta y aguada que en escritorio.
if (MOVIL && paint.aa && paint.msaa) { paint.aa = false; paint.msaa = 0; paint.setAA(true); }
// campo de visión: 68° verticales en apaisado; en vertical (móvil) se abre para que el horizontal no baje de ~50° (antes 35°: «túnel»)
function fitFov() { const a = innerWidth / innerHeight; camera.aspect = a; camera.fov = a >= 1 ? 68 : Math.min(88, Math.max(68, 2 * Math.atan(Math.tan(29 * Math.PI / 180) / a) * 180 / Math.PI)); camera.updateProjectionMatrix(); }
fitFov();
addEventListener("resize", () => { fitFov(); renderer.setSize(innerWidth, innerHeight); paint.setSize(innerWidth, innerHeight); tick._repinta = true; }); // (v69) con una lámina abierta, un solo fotograma tras cambiar el tamaño
addEventListener("keydown", (e) => { if (e.code === "KeyP") paint.enabled = !paint.enabled; });

// cielo de atardecer de julio: cúpula con gradiente (ilustración)
const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { top: { value: new THREE.Color("#3a4557") }, mid: { value: new THREE.Color("#8a8f93") }, hor: { value: new THREE.Color("#c9a97a") }, dark: { value: 0 } },
  vertexShader: `varying vec3 vP; void main(){ vP = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `uniform vec3 top, mid, hor; uniform float dark; varying vec3 vP; void main(){ float h = normalize(vP - cameraPosition).y; vec3 c = mix(hor, mid, smoothstep(-0.05, 0.25, h)); c = mix(c, top, smoothstep(0.25, 0.8, h)); float b = 0.9 + 0.1*sin(vP.x*0.01)*sin(vP.z*0.013); gl_FragColor = vec4(c*b*(1.0-dark), 1.0); }` });
const sky = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 16), skyMat); scene.add(sky);
scene.fog = new THREE.FogExp2(0x9aa0a6, 0.0022);

// luces
const hemi = new THREE.HemisphereLight(0xcfd6e0, 0x6b6a4a, 0.75); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe2b8, 1.45); sun.position.set(-180, 55, 40); scene.add(sun);
const ambient = new THREE.AmbientLight(0x404048, 0.35); scene.add(ambient);
const torch = new THREE.PointLight(0xffc98a, 0, 14, 1.8); camera.add(torch); torch.position.set(0.3, -0.2, -0.4);

// ---------- materiales toon ----------
const grad = (() => { const d = new Uint8Array([70, 130, 215]); const t = new THREE.DataTexture(d, 3, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; })();
const texLoader = new THREE.TextureLoader();
const TEX = {};
const MC_SETS = {}; // materiales procedentes de MaterialCraft (basecolor + normal), detectados al arrancar
// (sondeo de MaterialCraft retirado: todos los materiales usan ya las texturas pintadas del manifiesto; evitaba 5 errores 404)
const MC_FOR = { caliza: "caliza", roble_artesonado: "roble", roble_oscuro: "roble", piedra_romana: "piedra_romana", roca_gruta: "roca_gruta", teselado: "teselado" };
const normalFor = (name) => { const mc = MC_FOR[name]; if (!mc || !MC_SETS[mc]) return null; const key = "n_" + mc; if (!TEX[key]) { const t = texLoader.load(`assets/textures/materialcraft/${mc}/normal.png`); t.wrapS = t.wrapT = THREE.RepeatWrapping; TEX[key] = t; } return TEX[key]; };
const texFor = (name) => { if (!TEX[name]) { const mc = MC_FOR[name]; const url = (mc && MC_SETS[mc]) ? `assets/textures/materialcraft/${mc}/basecolor.png` : `assets/textures/${name}.png`; const t = texLoader.load(url); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; TEX[name] = t; } return TEX[name]; };
// material de Blender -> textura y escala (metros por repetición)
const MAT_TEX = { caliza: ["caliza", 4], caliza_sombra: ["caliza", 4], piedra_vieja: ["piedra_romana", 3.5], roble: ["roble_artesonado", 3.2], roble_oscuro: ["roble_oscuro", 3], piedra_romana: ["piedra_romana", 4], teselado: ["teselado", 5], piedra_gruta: ["roca_gruta", 9], piedra_gruta_osc: ["roca_gruta", 9], hueso: ["hueso", 1.2], madera_vieja: ["madera_vieja", 3], hierba: ["hierba", 7], musgo: ["hierba", 2], acolchado: ["acolchado", 2], tapiz_rojo: ["tapiz", 0], tapiz_azul: ["tapiz", 0], tapiz_verde: ["tapiz", 0], tierra: ["roca_gruta", 14] };
const EMISSIVE = new Set(["fuego", "cielo_fisura", "grabado_tumulo"]);   // grabado_tumulo: surcos de los signos del túmulo de Trask
const TINT = { roble: "#8a6a48", roble_oscuro: "#6a5038", tapiz_rojo: "#9a6a5a", tapiz_azul: "#5a6a8a", tapiz_verde: "#5f7a62", piedra_gruta: "#6e6c78", piedra_gruta_osc: "#45434f", tierra: "#8f7a5c", musgo: "#7f9a5f" };
const PMAT = (PAINTED && PAINTED.materials) || {};
for (const [k, v] of Object.entries(PMAT)) { MAT_TEX[k] = [k, v.scale || 3]; if (v.tint) TINT[k] = v.tint; else delete TINT[k]; }
function paintedTex(name) { const v = PMAT[name]; if (!v) return null; const key = "p_" + name; if (!TEX[key]) { const t = texLoader.load("assets/textures/painted/" + v.file); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; TEX[key] = t; } return TEX[key]; }
function paintedNormal(name) { const v = PMAT[name]; if (!v || !v.normal) return null; const key = "pn_" + name; if (!TEX[key]) { const t = texLoader.load("assets/textures/painted/" + v.normal); t.wrapS = t.wrapT = THREE.RepeatWrapping; TEX[key] = t; } return TEX[key]; }
// (29-nov) titileo de caras coplanares (tools/qa/coplanares.py): donde dos materiales distintos ocupan el mismo plano, el de «fondo»
// (mortero, tierra, núcleo del muro, sillar base de la fachada…) se aparta un poco en profundidad y la pieza de delante gana siempre.
// Nivel > 0 lo empuja hacia atrás (más nivel, más atrás); < 0 lo adelanta (los marcos de roble sobre muros y paneles).
const CAVERNA_MAT = { piedra_gruta: "piedra_caverna", piedra_gruta_osc: "piedra_caverna_osc", tierra: "suelo_caverna" };
// (v59) la mancha bajo Norrys era un polígono oscuro de borde duro (se leía como una placa con rayado). Ahora es una mancha húmeda de
// borde difuso e irregular (textura alfa hecha aquí), sin escribir profundidad: ni contorno de tinta ni placa
// (v59) orilla mojada: la roca y la tierra se oscurecen en los últimos 0,6 m sobre el mar negro (solo junto al agua, no en la sima seca)
function mojar(geo, nuevo) { const p = geo.attributes.position; let c = geo.attributes.color;
  if (!c || nuevo) { c = new THREE.BufferAttribute(new Float32Array(p.count * 3).fill(1), 3); geo.setAttribute("color", c); }
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (x < 5 || x > 49 || z < 151.5 || z > 206) continue;
    const t = Math.min(1, Math.max(0, (y + 42.85) / -0.6)), w = 1 - 0.52 * t * t * (3 - 2 * t); c.setXYZ(i, c.getX(i) * w, c.getY(i) * w, c.getZ(i) * w); }
  c.needsUpdate = true; return geo; }
function alisarSuelo(g2) { // normales por vértice = media de las caras que lo comparten (por posición, rejilla de 5 cm), siempre hacia arriba
  const p2 = g2.attributes.position, n2 = g2.attributes.normal, acc = new Map(), kk = (i) => Math.round(p2.getX(i) * 20) + "," + Math.round(p2.getY(i) * 20) + "," + Math.round(p2.getZ(i) * 20);
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  for (let i = 0; i < p2.count; i += 3) { A.fromBufferAttribute(p2, i); B.fromBufferAttribute(p2, i + 1); C.fromBufferAttribute(p2, i + 2); const f = B.sub(A).cross(C.sub(A)); if (f.y < 0) f.negate();
    for (let v = 0; v < 3; v++) { const k = kk(i + v), e = acc.get(k); if (e) e.add(f); else acc.set(k, f.clone()); } }
  for (let i = 0; i < p2.count; i++) { const e = acc.get(kk(i)).clone().normalize(); n2.setXYZ(i, e.x, e.y, e.z); } n2.needsUpdate = true; return g2; }
function manchaSuave(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.computeBoundingBox(); const bb = g.boundingBox, p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[2 * i] = (p.getX(i) - bb.min.x) / Math.max(1e-3, bb.max.x - bb.min.x); uv[2 * i + 1] = (p.getZ(i) - bb.min.z) / Math.max(1e-3, bb.max.z - bb.min.z); }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); g.computeVertexNormals(); if (g.attributes.color) g.deleteAttribute("color");
  const N = 256, cv = document.createElement("canvas"); cv.width = cv.height = N; const cx = cv.getContext("2d"); let sd = 977; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  cx.fillStyle = "rgba(255,255,255,0)"; cx.fillRect(0, 0, N, N);
  const blob = (x, y, r, a) => { const gr = cx.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.55, `rgba(255,255,255,${a * 0.75})`); gr.addColorStop(1, "rgba(255,255,255,0)"); cx.fillStyle = gr; cx.beginPath(); cx.arc(x, y, r, 0, 6.2832); cx.fill(); };
  blob(N * 0.5, N * 0.5, N * 0.34, 0.85);
  for (let k = 0; k < 26; k++) { const a = rnd() * 6.2832, d = Math.pow(rnd(), 0.7) * N * 0.3; blob(N * 0.5 + Math.cos(a) * d, N * 0.5 + Math.sin(a) * d * 0.9, N * (0.04 + 0.1 * rnd()), 0.3 + 0.4 * rnd()); }
  for (let k = 0; k < 40; k++) { const a = rnd() * 6.2832, d = N * (0.28 + 0.14 * rnd()); blob(N * 0.5 + Math.cos(a) * d, N * 0.5 + Math.sin(a) * d, N * (0.008 + 0.02 * rnd()), 0.25 + 0.35 * rnd()); } // salpicaduras
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshLambertMaterial({ color: 0x120a06, map: tx, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const mesh = new THREE.Mesh(g, m); mesh.name = "decal_mancha_norrys"; mesh.renderOrder = 2; return mesh;
}
const FONDO_COPLANAR = {
  exterior: { ext_sillar: 1, hierba: 1, ext_labra: -1 }, // (3-dic) la labra del portal (jambas, basas) delante del zócalo y del enlosado
  // (3-dic, noche) estudio y torre habían quedado DENTRO del comentario de la línea anterior (edición del 3-dic): sus fondos dejaron de
  // retroceder y volvió a titilar el arco del caracol (sillar contra mortero). Cada zona va en su propia línea.
  estudio: { est_mamposteria: 2, est_tarima: 1 },
  torre: { mortero: 2, caliza: 1, labra_torre: -1 }, // labra_torre: las dovelas de puerta y ventana, delante del sillar
  cripta: { tierra: 1 }, ruinas: { tierra: 1, cal: 1, piedra_vieja: 1 }, gruta: { piedra_vieja: 1 }, estancia: { roble_marcos: -1, caliza: 1, tela: 1, papel: -1, peltre: -1, alfombra_estancia: -1 },
  caverna_hanwell: { tierra: 2, piedra_gruta_osc: 1, suelo_caverna: 2, piedra_caverna_osc: 1 }, // (29-nov) en la boca (z 131,7–133,6) el suelo de tierra de la caverna coincide con el de huesos de la gruta: mancha negra
};
// (3-dic) el terreno del exterior pasa a y = -0,55 bajo la estancia y tapaba los peldaños del sótano (estancia.py: caja de la escalera
// x ±1,27, z 12,12–14,4): se recorta solo dentro de esa caja (queda bajo la casa, desde fuera no se ve). clipIntersection: se descarta lo
// que queda dentro de los seis planos a la vez
const cajaRecorte = (x0, x1, y0, y1, z0, z1) => [[-1, 0, 0, x0], [1, 0, 0, -x1], [0, -1, 0, y0], [0, 1, 0, -y1], [0, 0, -1, z0], [0, 0, 1, -z1]]
  .map(([a, b, c, k]) => new THREE.Plane(new THREE.Vector3(a, b, c), k));
const RECORTE = { exterior: cajaRecorte(-2.0, 1.47, -4.0, 2.8, 12.12, 19.25) };   // la bajada al sótano atraviesa la caseta del exterior y la tierra
function fondoCoplanar(m, zona, nombre, capa) {
  // los derrames (el forro de los vanos de ventanas y puertas) van siempre delante del muro que atraviesan: van en su propia malla
  const k = capa === "derrame" ? -1 : FONDO_COPLANAR[zona] && FONDO_COPLANAR[zona][nombre]; if (!k) return;
  m.polygonOffset = true; m.polygonOffsetFactor = k; m.polygonOffsetUnits = 2 * k;
}
function toonMaterial(name, baseColor) {
  const m0 = toonMaterialBase(name, baseColor); if (LOOK.patchMaterial) { try { LOOK.patchMaterial(m0, name); } catch (e) { console.warn(e); } } return m0;
}
function toonMaterialBase(name, baseColor) {
  if (EMISSIVE.has(name)) return new THREE.MeshBasicMaterial({ color: baseColor });
  if (PMAT[name]) { const v = PMAT[name]; const m = new THREE.MeshToonMaterial({ color: v.tint ? new THREE.Color(v.tint) : 0xffffff, gradientMap: grad, map: paintedTex(name) }); if (v.gain) m.color.multiplyScalar(v.gain); const nm = paintedNormal(name); if (nm) { m.normalMap = nm; m.normalScale = new THREE.Vector2(v.normalScale || 0.6, v.normalScale || 0.6); } if (v.transparent) { m.transparent = true; m.opacity = v.opacity ?? 0.6; } return m; }
  const m = new THREE.MeshToonMaterial({ color: TINT[name] ? new THREE.Color(TINT[name]) : baseColor, gradientMap: grad });
  const t = MAT_TEX[name]; if (t) { m.map = texFor(t[0]); const nm = normalFor(t[0]); if (nm) { m.normalMap = nm; m.normalScale = new THREE.Vector2(0.6, 0.6); } }
  if (name === "vidrio") { m.transparent = true; m.opacity = 0.45; m.color = new THREE.Color("#9fb3c4"); }
  return m;
}
// contorno a tinta: casco invertido
function outlineFor(geom, thickness = 0.028) {
  const m = new THREE.MeshBasicMaterial({ color: 0x1a1510, side: THREE.BackSide });
  m.onBeforeCompile = (s) => { s.uniforms.oT = { value: thickness }; s.vertexShader = s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>\n transformed += normalize(normal) * oT;`).replace("void main() {", "uniform float oT;\nvoid main() {"); };
  const o = new THREE.Mesh(geom, m); o.frustumCulled = true; return o;
}
// UV por proyección de caja en coordenadas de mundo (textura continua entre bloques)
const _p = new THREE.Vector3(), _n = new THREE.Vector3();
function boxMapUV(geom, matrixWorld, scale, planar = false, bbox = null) {
  const pos = geom.attributes.position, n = pos.count;
  if (planar && bbox) { // tapices: la cara mayor mapea 0..1
    const uv = new Float32Array(n * 2), sz = bbox.getSize(new THREE.Vector3());
    for (let i = 0; i < n; i++) {
      _p.fromBufferAttribute(pos, i);
      if (sz.y < 0.05) { uv[2 * i] = (_p.x - bbox.min.x) / Math.max(1e-4, sz.x); uv[2 * i + 1] = (_p.z - bbox.min.z) / Math.max(1e-4, sz.z); continue; } // alfombra horizontal
      const horiz = sz.x > sz.z ? "x" : "z";
      uv[2 * i] = (_p[horiz] - bbox.min[horiz]) / Math.max(1e-4, sz[horiz]); uv[2 * i + 1] = (_p.y - bbox.min.y) / sz.y;
    }
    geom.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); return;
  }
  // (3-dic) el eje de proyección se elige por TRIÁNGULO (normal de la cara), no por vértice: con el eje por vértice, un triángulo cuyos
  // vértices elegían ejes distintos estiraba la textura en vetas (la cresta del borde del acantilado parecía madera junto a la roca).
  // Los vértices compartidos por triángulos de ejes distintos se duplican (solo esos).
  const W = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { _p.fromBufferAttribute(pos, i).applyMatrix4(matrixWorld); W[3 * i] = _p.x; W[3 * i + 1] = _p.y; W[3 * i + 2] = _p.z; }
  const idx = geom.index ? geom.index.array : null, nt = idx ? idx.length / 3 : Math.floor(n / 3);
  const eje = new Int8Array(n).fill(-1), dup = new Map(), extra = [], ni = idx ? Array.from(idx) : null;
  for (let t = 0; t < nt; t++) {
    const i0 = idx ? idx[3 * t] : 3 * t, i1 = idx ? idx[3 * t + 1] : 3 * t + 1, i2 = idx ? idx[3 * t + 2] : 3 * t + 2;
    const ux = W[3 * i1] - W[3 * i0], uy = W[3 * i1 + 1] - W[3 * i0 + 1], uz = W[3 * i1 + 2] - W[3 * i0 + 2];
    const vx = W[3 * i2] - W[3 * i0], vy = W[3 * i2 + 1] - W[3 * i0 + 1], vz = W[3 * i2 + 2] - W[3 * i0 + 2];
    const ax = Math.abs(uy * vz - uz * vy), ay = Math.abs(uz * vx - ux * vz), az = Math.abs(ux * vy - uy * vx);
    const e = (ay >= ax && ay >= az) ? 1 : (ax >= az ? 0 : 2);
    for (let k = 0; k < 3; k++) {
      const v = idx ? idx[3 * t + k] : 3 * t + k;
      if (eje[v] === -1 || eje[v] === e) { eje[v] = e; continue; }
      if (!idx) continue;   // sin índice cada triángulo ya tiene sus vértices
      const key = v * 3 + e; let nv = dup.get(key);
      if (nv === undefined) { nv = n + extra.length; extra.push([v, e]); dup.set(key, nv); }
      ni[3 * t + k] = nv;
    }
  }
  // copiar los vértices duplicados en todos los atributos (y pasar a Float32 los que no lo sean, p. ej. el color normalizado: si no,
  // mergeGeometries no fusiona geometrías con tipos distintos)
  if (extra.length || Object.values(geom.attributes).some(at => at.isInterleavedBufferAttribute || !(at.array instanceof Float32Array) || at.normalized)) {
    for (const [name, at] of Object.entries(geom.attributes)) {
      const it = at.itemSize, arr = new Float32Array((n + extra.length) * it), get = ["getX", "getY", "getZ", "getW"];
      for (let i = 0; i < n; i++) for (let c = 0; c < it; c++) arr[i * it + c] = at[get[c]](i);
      extra.forEach(([v], j) => { for (let c = 0; c < it; c++) arr[(n + j) * it + c] = at[get[c]](v); });
      geom.setAttribute(name, new THREE.BufferAttribute(arr, it));
    }
    if (idx) geom.setIndex(new THREE.BufferAttribute((n + extra.length) > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), 1));
  }
  const tot = n + extra.length, uv = new Float32Array(tot * 2);
  for (let i = 0; i < tot; i++) {
    const o = i < n ? i : extra[i - n][0], e = i < n ? (eje[i] < 0 ? 1 : eje[i]) : extra[i - n][1];
    const x = W[3 * o], y = W[3 * o + 1], z = W[3 * o + 2];
    const u = e === 1 ? x : (e === 0 ? z : x), v = e === 1 ? z : y;
    uv[2 * i] = u / scale; uv[2 * i + 1] = v / scale;
  }
  geom.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

// ---------- carga del GLB ----------
const DYNAMIC = /^(altar_central|altar_central_fuego|puerta_sotano_hoja|gran_puerta_roble|puerta_gotica_torre|tapiz_oeste$|farol_\d_llama|bujia_|negrito_|fisura_luz_|fisura_pasadizo_|chimenea_fuego)/;
const world = new THREE.Group(); scene.add(world);
const dyn = {}; // objetos dinámicos por nombre
let collider = null; const colliders = [], camColliders = []; // camColliders: piezas visibles sin colisión que solo apartan la cámara (QA cámara, 3.ª pasada)
const PROPS_ALL = await fetch("assets/props/props.json").then(r => r.ok ? r.json() : { props: [] }).then(j => j.props || []).catch(() => []);
const PROPS = PROPS_ALL.filter(p => p.enabled !== false); // las desactivadas siguen ocultando sus piezas del modelo base
const REPLACED = [...PROPS_ALL.flatMap(p => p.replace || []), ...ZONES.flatMap(z => z.replace || [])].map(r => new RegExp(r));
status("Cargando el priorato (modelo de Blender)…");
// Carga de GLB con alternativa .wasm (en la publicación como artefacto los modelos se sirven con esa extensión)
const gltfLoader = new GLTFLoader();
let GLB_EXT = null; // se recuerda qué extensión sirve el servidor (.glb en local, .wasm en el artefacto)
async function loadGLB(url) { const alt = url.replace(/\.glb$/, ".wasm"); if (GLB_EXT === ".wasm") return gltfLoader.loadAsync(alt); try { const g = await gltfLoader.loadAsync(url); GLB_EXT = ".glb"; return g; } catch (e) { const g = await gltfLoader.loadAsync(alt); GLB_EXT = ".wasm"; return g; } }
const gltf = await loadGLB("assets/exham.glb");
status("Pintando a gouache…");
{
  const groups = {}; const colGeoms = [];
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    if (REPLACED.some(rx => rx.test(o.name))) return;
    const matName = ((o.material && o.material.name) || "default").replace(/\.\d+$/, "");
    const baseColor = (o.material && o.material.color) ? o.material.color.clone() : new THREE.Color(0x888888);
    if (DYNAMIC.test(o.name)) {
      const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); if (MAT_TEX[matName]) boxMapUV(g, new THREE.Matrix4(), MAT_TEX[matName][1] || 3, matName.startsWith("tapiz"), new THREE.Box3().setFromBufferAttribute(g.attributes.position));
      const mesh = new THREE.Mesh(g, toonMaterial(matName, baseColor)); mesh.name = o.name; world.add(mesh); dyn[o.name] = mesh;
      
      if (o.name === "altar_central") { g.computeBoundsTree(); colliders.push(mesh); }
      return;
    }
    const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (!["position", "normal"].includes(k)) g.deleteAttribute(k);
    g.computeVertexNormals();
    const bb = new THREE.Box3().setFromBufferAttribute(g.attributes.position);
    const t = MAT_TEX[matName]; boxMapUV(g, new THREE.Matrix4(), t ? (t[1] || 3) : 3, matName.startsWith("tapiz"), bb);
    (groups[matName] ||= { geoms: [], color: baseColor }).geoms.push(g);
    if (!["vidrio", "musgo"].includes(matName)) colGeoms.push(g);
  });
  for (const [name, gr] of Object.entries(groups)) {
    const merged = mergeGeometries(gr.geoms, false); if (!merged) continue;
    // (3-dic) lo que queda del modelo base (escaleras del sótano, hojas de la puerta) va un poco detrás: donde coincide con una zona detallada gana la zona
    const mbase = toonMaterial(name, gr.color); mbase.polygonOffset = true; mbase.polygonOffsetFactor = 1; mbase.polygonOffsetUnits = 2;
    const mesh = new THREE.Mesh(merged, mbase); mesh.name = "merged_" + name; world.add(mesh);
    
  }
  const colGeom = MOVIL ? fusionarCol(colGeoms.map(piezaCol)) : mergeGeometries(colGeoms.map(g => { const ni = g.index ? g.toNonIndexed() : g; const c = new THREE.BufferGeometry(); c.setAttribute("position", ni.attributes.position); return c; }), false);
  colGeom.computeBoundsTree({ maxLeafTris: 8 });
  collider = new THREE.Mesh(colGeom, new THREE.MeshBasicMaterial({ visible: false })); colliders.push(collider); scene.add(collider);
}
// ---------- piezas héroe (Meshy) ----------
const propLoader = new GLTFLoader();
// (3-dic) esqueletos Meshy: su textura es anaranjada y oscura (mediana 0,5, rojo/azul 1,8) y entre los huesos color hueso de la
// gruta se leían como bultos negros (los sentados del crómlech, como cajas). "hueso": [r, g, b, realce] en props.json la pasa a
// luminancia × realce × tono hueso; una textura por archivo
const HUESO_TX = new Map();
function texHueso(tx, key, T) {
  if (HUESO_TX.has(key)) return HUESO_TX.get(key);
  const im = tx.image, w = im.width, h = im.height, cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const g = cv.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, w, h), a = d.data;
  const cap = T[4] ?? 1; // (v65) techo suave de luminancia: los cráneos claros de Meshy 7 salían como discos de papel blanco
  for (let i = 0; i < a.length; i += 4) { let L = Math.min(1, (0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2]) / 255 * T[3]); if (L > cap * 0.8) L = cap * 0.8 + (L - cap * 0.8) * 0.35;
    a[i] = 255 * Math.min(1, L * T[0]); a[i + 1] = 255 * Math.min(1, L * T[1]); a[i + 2] = 255 * Math.min(1, L * T[2]); a[i + 3] = 255; }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.flipY = tx.flipY; t.wrapS = tx.wrapS; t.wrapT = tx.wrapT; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  HUESO_TX.set(key, t); return t;
}
// (v61) textura con grano de arena (piedra clara de la puerta gótica de Hanwell): la tinta de textura de paint.js marca cada poro más
// oscuro que su entorno y la piedra blanca salía cubierta de puntitos. Se suaviza solo donde la imagen es clara (piedra), no la madera.
const SUAVE_TX = new Map();
function texSuave(tx, key, cfg) {
  if (SUAVE_TX.has(key)) return SUAVE_TX.get(key);
  const im = tx.image, w = im.width, h = im.height, mk = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const c0 = mk(), g0 = c0.getContext("2d", { willReadFrequently: true }); g0.drawImage(im, 0, 0); const d0 = g0.getImageData(0, 0, w, h), a = d0.data;
  const c1 = mk(), g1 = c1.getContext("2d", { willReadFrequently: true }); g1.filter = `blur(${cfg.px || 2}px)`; g1.drawImage(im, 0, 0); const b = g1.getImageData(0, 0, w, h).data;
  const lo = cfg.lo ?? 0.42, hi = cfg.hi ?? 0.58;
  for (let i = 0; i < a.length; i += 4) { const L = (0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2]) / 255, q = Math.min(1, Math.max(0, (L - lo) / (hi - lo))), t = q * q * (3 - 2 * q);
    a[i] += (b[i] - a[i]) * t; a[i + 1] += (b[i + 1] - a[i + 1]) * t; a[i + 2] += (b[i + 2] - a[i + 2]) * t; }
  g0.putImageData(d0, 0, 0);
  const t = new THREE.CanvasTexture(c0); t.flipY = tx.flipY; t.wrapS = tx.wrapS; t.wrapT = tx.wrapT; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  SUAVE_TX.set(key, t); return t;
}
// (v64) bloque de piedra (poyo adosado a un muro) con el material de una malla de zona: p.bloque = { size: [ancho, alto, fondo], mat: "prefijo" }.
// Los UV se proyectan por cara con la densidad (uv por metro) de la malla de origen, para que la piedra tenga el mismo tamaño que en los muros.
const BLOQUES = [];
function crearBloque(p) {
  let src = null; scene.traverse(o => { if (!src && o.isMesh && o.name.startsWith(p.bloque.mat) && o.geometry.attributes.uv) src = o; });
  if (!src) { console.warn("bloque sin material", p.id, p.bloque.mat); return; }
  const [w, h, d] = p.bloque.size, g = new THREE.BoxGeometry(w, h, d); g.translate(0, h / 2, 0);
  const sg = src.geometry, sp = sg.attributes.position, su = sg.attributes.uv, si = sg.index, A = new THREE.Vector3(), B = new THREE.Vector3(); let du = 0, dl = 0;
  src.updateMatrixWorld(true);
  for (let t = 0; t < Math.min(400, Math.floor((si ? si.count : sp.count) / 3)); t++) { const ia = si ? si.getX(3 * t) : 3 * t, ib = si ? si.getX(3 * t + 1) : 3 * t + 1;
    A.fromBufferAttribute(sp, ia).applyMatrix4(src.matrixWorld); B.fromBufferAttribute(sp, ib).applyMatrix4(src.matrixWorld); dl += A.distanceTo(B); du += Math.hypot(su.getX(ia) - su.getX(ib), su.getY(ia) - su.getY(ib)); }
  const k = dl > 0 ? du / dl : 0.5, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), ax = Math.abs(N.getX(i)), ay = Math.abs(N.getY(i));
    const [a, b] = ay > 0.5 ? [x, z] : ax > 0.5 ? [z, y] : [x, y]; U.setXY(i, 0.137 + a * k, 0.371 + b * k); }
  g.setAttribute("uv1", U.clone()); g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(P.count * 3).fill(p.bloque.tono ?? 0.85), 3));
  const m = new THREE.Mesh(g, src.material); m.name = "prop_" + p.id; m.position.set(p.pos[0], p.pos[1], p.pos[2]); m.rotation.y = (p.rotY || 0) * Math.PI / 180;
  scene.add(m); m.updateMatrixWorld(true);
}
for (const p of PROPS) {
  try {
    if (p.bloque) { BLOQUES.push(p); continue; } // se crean tras cargar las zonas (necesitan su material)
    const g = await loadGLB(p.file); const root = g.scene;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root); const size = box.getSize(new THREE.Vector3());
    const sc = p.height / Math.max(1e-6, p.axis === "x" ? size.x : (p.axis === "z" ? size.z : (p.axis === "max" ? Math.max(size.x, size.y, size.z) : size.y))); root.scale.setScalar(sc);
    root.updateMatrixWorld(true); const b2 = new THREE.Box3().setFromObject(root); const c2 = b2.getCenter(new THREE.Vector3());
    const holder = new THREE.Group(); holder.name = "prop_" + p.id; holder.add(root);
    root.position.set(-c2.x, (p.pivot === "center" ? -c2.y : -b2.min.y), -c2.z);
    holder.position.set(p.pos[0], p.pos[1], p.pos[2]); holder.rotation.y = (p.rotY || 0) * Math.PI / 180;
    if (p.rotX || p.rotZ) { holder.rotation.order = "YXZ"; holder.rotation.x = (p.rotX || 0) * Math.PI / 180; holder.rotation.z = (p.rotZ || 0) * Math.PI / 180; } // (v65) inclinación (p. ej. tendido en una rampa), en ejes locales tras el giro
    if (p.stretch) holder.scale.set(p.stretch[0], p.stretch[1], p.stretch[2]);
    const base = p.file.split("/").pop().replace(/\.(glb|wasm)$/, ""); let ao = null;
    if (p.ao !== false) { try { const r = await fetch(`assets/props/ao/${base}_ao.png`, { method: "HEAD" }); if (r.ok) { ao = texLoader.load(`assets/props/ao/${base}_ao.png`); ao.channel = 0; ao.flipY = false; } } catch (e) {} } // "ao": false en props.json = sin mapa AO (evita el 404)
    root.traverse(o => { if (o.isMesh && p.uvShift && o.geometry.attributes.uv) { // (v60) islas de UV que caen en una zona oscura de la textura (puerta_hanwell: una «muesca» negra en lo alto del arco)
      const ga = o.geometry.attributes, ps = ga.position, uvA = ga.uv; o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox;
      for (const sh of [].concat(p.uvShift)) { const [u0, u1, v0, v1] = sh.box; let nmv = 0;
        for (let i = 0; i < uvA.count; i++) { const h = (ps.getY(i) - bb.min.y) / Math.max(1e-6, bb.max.y - bb.min.y), u = uvA.getX(i), v = uvA.getY(i);
          if (h > sh.minH && u >= u0 && u <= u1 && v >= v0 && v <= v1) { uvA.setX(i, u + sh.du); nmv++; } }
        if (!nmv) console.warn("uvShift sin vértices", p.id, sh.box); }
      uvA.needsUpdate = true; } });
    root.traverse(o => { if (o.isMesh) { const m = o.material; const tm = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: grad, map: m && m.map ? (p.hueso ? texHueso(m.map, p.file + "|" + p.hueso.join(), p.hueso) : p.texSuave ? texSuave(m.map, p.file + "|suave", p.texSuave) : m.map) : null }); if (tm.map) tm.map.colorSpace = THREE.SRGBColorSpace; if (!tm.map && m && m.color) tm.color.copy(m.color); if (p.tint) tm.color.multiply(new THREE.Color(p.tint)); if (p.gain) tm.color.multiplyScalar(p.gain); if (p.glow && tm.map) { tm.emissive = new THREE.Color(p.tint || "#ffffff").multiplyScalar(p.glow); tm.emissiveMap = tm.map; } if (ao) { tm.aoMap = ao; tm.aoMapIntensity = 0.9; } if (p.oro && o.geometry.attributes.position) { // (v65) el sello del anillo (isla UV propia que Meshy modeló en el dorso de la mano; la textura hueso lo dejaba blanco): color por vértice
        const n = o.geometry.attributes.position.count, col = new Float32Array(n * 3).fill(1), G = p.oro.k || [1.12, 0.9, 0.42];
        for (const i of p.oro.v) if (i < n) { col[3 * i] = G[0]; col[3 * i + 1] = G[1]; col[3 * i + 2] = G[2]; }
        o.geometry.setAttribute("color", new THREE.BufferAttribute(col, 3)); tm.vertexColors = true; }
      if (LOOK.patchMaterial) { try { LOOK.patchMaterial(tm, "prop_" + p.id); } catch (e) {} } o.material = tm; } });
    scene.add(holder); holder.updateMatrixWorld(true);
    if (p.aplanar) root.traverse(o => { if (!o.isMesh) return; // (v60) aplana a un plano de mundo z = cte los vértices de una caja (puerta_hanwell: la ranura abierta del arco)
      const [x0, x1, y0, y1, z0, z1] = p.aplanar.box, P = o.geometry.attributes.position, N = o.geometry.attributes.normal, inv = o.matrixWorld.clone().invert(), nm = new THREE.Matrix3().getNormalMatrix(inv).transpose(), v = new THREE.Vector3(); let k = 0;
      const nl = new THREE.Vector3(...(p.aplanar.n || [0, 0, -1])).applyMatrix3(new THREE.Matrix3().getNormalMatrix(o.matrixWorld).invert()).normalize();
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); if (v.x < x0 || v.x > x1 || v.y < y0 || v.y > y1 || v.z < z0 || v.z > z1) continue;
        v.z = p.aplanar.z; v.applyMatrix4(inv); P.setXYZ(i, v.x, v.y, v.z); if (N) N.setXYZ(i, nl.x, nl.y, nl.z); k++; }
      P.needsUpdate = true; if (N) N.needsUpdate = true; o.geometry.computeBoundingSphere(); if (!k) console.warn("aplanar sin vértices", p.id); });
    if (p.plegar) root.traverse(o => { if (!o.isMesh) return; // (v61) une en un plano dos caras casi alineadas (puerta_hanwell: el derrame del arco
      // era una franja de 2 cm más un bisel de 3 cm; el pliegue entre ambos, muy suave, la tinta lo pintaba a puntos). Los vértices de la
      // caja pasan a la recta a–b (en x–z de mundo).
      const P = o.geometry.attributes.position, inv = o.matrixWorld.clone().invert(), v = new THREE.Vector3(); let k = 0;
      for (const pl of [].concat(p.plegar)) { const [x0, x1, y0, y1, z0, z1] = pl.box, [xa, za] = pl.a, [xb, zb] = pl.b;
        for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); if (v.x < x0 || v.x > x1 || v.y < y0 || v.y > y1 || v.z < z0 || v.z > z1) continue;
          v.z = za + (v.x - xa) * (zb - za) / (xb - xa); v.applyMatrix4(inv); P.setXYZ(i, v.x, v.y, v.z); k++; } }
      P.needsUpdate = true; o.geometry.computeBoundingSphere(); if (!k) console.warn("plegar sin vértices", p.id); }); // normales intactas (recalcularlas cambiaba el sombreado de toda la puerta)
    if (p.soldar) root.traverse(o => { if (!o.isMesh) return; // (v61) cierra uniones en T: un vértice a < tol de la arista de otro triángulo (sin
      // ser uno de sus extremos) pasa a esa arista. En el derrame del arco de puerta_hanwell quedaba una rendija de 1,25 m y hasta 2 mm.
      const P = o.geometry.attributes.position, inv = o.matrixWorld.clone().invert(), W = [], v = new THREE.Vector3();
      for (let i = 0; i < P.count; i++) W.push(v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).clone());
      const idx = o.geometry.index ? Array.from(o.geometry.index.array) : [...Array(P.count).keys()];
      for (const sd of [].concat(p.soldar)) { const [x0, x1, y0, y1, z0, z1] = sd.box, tol = sd.tol || 0.004, inb = (q) => q.x >= x0 && q.x <= x1 && q.y >= y0 && q.y <= y1 && q.z >= z0 && q.z <= z1;
        const edges = []; for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = idx[t + e], b = idx[t + (e + 1) % 3]; if (inb(W[a]) || inb(W[b])) edges.push([a, b]); }
        let n = 0, dmax = 0; const ab = new THREE.Vector3(), pr = new THREE.Vector3();
        for (let i = 0; i < P.count; i++) { const V = W[i]; if (!inb(V)) continue; let best = null, bd = tol;
          for (const [a, b] of edges) { const A = W[a], B = W[b]; if (A.distanceTo(V) < 1e-5 || B.distanceTo(V) < 1e-5) continue; ab.subVectors(B, A); const L2 = ab.lengthSq(); if (L2 < 1e-10) continue;
            const t = pr.subVectors(V, A).dot(ab) / L2; if (t < 0.003 || t > 0.997) continue; const q = A.clone().addScaledVector(ab, t), d = q.distanceTo(V); if (d < bd) { bd = d; best = q; } }
          if (best) { dmax = Math.max(dmax, bd); V.copy(best); const l = best.clone().applyMatrix4(inv); P.setXYZ(i, l.x, l.y, l.z); n++; } }
        if (!n) console.warn("soldar sin vértices", p.id, sd.box); else console.info("soldar", p.id, n, "vértices, máx", (dmax * 1000).toFixed(1), "mm"); }
      P.needsUpdate = true; o.geometry.computeBoundingSphere(); });
    if (p.respaldo) { const extra = []; root.traverse(o => { if (o.isMesh) extra.push(o); }); for (const o of extra) { // (v61) grietas de una unión en T
      // (puerta_hanwell, derrame del arco: un vértice que no cae sobre la arista vecina): por ellas se veía el fondo negro y la tinta lo
      // pintaba a puntos. Una copia de esas caras, 3 mm detrás y algo más ancha, con el mismo material: por la grieta se ve la misma piedra.
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, P = g.attributes.position, U = g.attributes.uv, N = g.attributes.normal, inv = o.matrixWorld.clone().invert();
      const pos = [], uv = [], nor = [], A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), n = new THREE.Vector3(), v = new THREE.Vector3();
      for (const rs of [].concat(p.respaldo)) { const [x0, x1, y0, y1, z0, z1] = rs.box, inb = (q) => q.x >= x0 && q.x <= x1 && q.y >= y0 && q.y <= y1 && q.z >= z0 && q.z <= z1;
        for (let i = 0; i < P.count; i += 3) { A.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); B.fromBufferAttribute(P, i + 1).applyMatrix4(o.matrixWorld); C.fromBufferAttribute(P, i + 2).applyMatrix4(o.matrixWorld);
          if (!inb(A) || !inb(B) || !inb(C)) continue; n.subVectors(B, A).cross(v.subVectors(C, A)).normalize(); const cx = (A.x + B.x + C.x) / 3;
          for (const [q, j] of [[A, i], [B, i + 1], [C, i + 2]]) { q.addScaledVector(n, -(rs.d || 0.003)); q.x += Math.sign(q.x - cx) * (rs.ex || 0.002); q.applyMatrix4(inv); pos.push(q.x, q.y, q.z);
            if (U) uv.push(U.getX(j), U.getY(j)); if (N) nor.push(N.getX(j), N.getY(j), N.getZ(j)); } } }
      if (!pos.length) continue; const g2 = new THREE.BufferGeometry(); g2.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); if (uv.length) g2.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); if (nor.length) g2.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); else g2.computeVertexNormals();
      const m2 = new THREE.Mesh(g2, o.material); m2.name = (o.name || "prop") + "_respaldo"; o.parent.add(m2); m2.position.copy(o.position); m2.quaternion.copy(o.quaternion); m2.scale.copy(o.scale); m2.updateMatrixWorld(true); } }
    if (p.uvAstilla) root.traverse(o => { if (!o.isMesh || !o.geometry.attributes.uv) return; // (v61) caras larguísimas y finas (puerta_hanwell: el
      // derrame interior del arco, triángulos de 1,5 m x 2 cm): su franja de UV roza las vetas de la madera de al lado de la textura y la
      // tinta las dibujaba como una fila de puntitos. Toman el color de su centro (piedra lisa).
      if (o.geometry.index) o.geometry = o.geometry.toNonIndexed();
      const P = o.geometry.attributes.position, U = o.geometry.attributes.uv, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); let k = 0;
      for (let i = 0; i < P.count; i += 3) { a.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(P, i + 1).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(P, i + 2).applyMatrix4(o.matrixWorld);
        const e = [a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)]; if (Math.max(...e) < p.uvAstilla.minLargo || Math.min(...e) > p.uvAstilla.maxAncho) continue;
        const u = (U.getX(i) + U.getX(i + 1) + U.getX(i + 2)) / 3, v = (U.getY(i) + U.getY(i + 1) + U.getY(i + 2)) / 3; for (let j = 0; j < 3; j++) U.setXY(i + j, u, v); k++; }
      U.needsUpdate = true; if (!k) console.warn("uvAstilla sin caras", p.id); });
    if (p.collide !== false) { const geoms = []; root.traverse(o => { if (o.isMesh) { if (MOVIL) { geoms.push(piezaCol(o.geometry).applyMatrix4(o.matrixWorld)); return; } const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry; const gg = new THREE.BufferGeometry(); gg.setAttribute("position", src.attributes.position.clone()); gg.applyMatrix4(o.matrixWorld); geoms.push(gg); } }); const mg = MOVIL ? fusionarCol(geoms) : mergeGeometries(geoms, false); if (mg) { mg.computeBoundsTree(); const cm = new THREE.Mesh(mg, new THREE.MeshBasicMaterial({ visible: false })); cm.name = "col_" + p.id; scene.add(cm); colliders.push(cm); if (p.dyn) dyn[p.dyn] = holder; } }
    else if (p.dyn) dyn[p.dyn] = holder;
  } catch (e) { console.warn("prop", p.id, e); }
}
// ---------- zonas detalladas (GLB por zona, hechas en Blender por zona) ----------
const zoneLights = [];
// (12-dic) en el teléfono, una pausa corta entre salas: el navegador solo recoge la memoria que ya no se usa cuando la página descansa, y
// con las nueve salas montadas de corrido se le acumulaban ~200 MB
const respiro = (ms = 120) => new Promise((r) => setTimeout(r, ms));
for (const z of ZONES) {
  try {
    status("Pintando " + (z.title || z.id) + "…");
    const g = await loadGLB(z.file); g.scene.updateMatrixWorld(true);
    if (MOVIL && g.parser && g.parser.cache) g.parser.cache.removeAll(); // (12-dic) si no, el cargador retiene el archivo y todas sus mallas hasta acabar la sala
    const grp = new THREE.Group(); grp.name = "zone_" + z.id; const colG = [], camG = []; const merged = {};
    g.scene.traverse(o => {
      if (!o.isMesh) return;
      const src = o.material || {}; let mname = (src.name || "default").replace(/\.\d+$/, "");
      // (v58) la caverna nocturna tiene roca y suelo propios (texturas realistas del manifiesto); la gruta conserva los suyos
      if (z.id === "caverna_hanwell" && CAVERNA_MAT[mname] && PMAT[CAVERNA_MAT[mname]]) { mname = CAVERNA_MAT[mname];
 }
      if (/telara/i.test(o.name) || /telara/i.test(mname)) return; // sin telarañas (el usuario las quitó: se leían como rejillas rotas)
      const geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld);
      if (MOVIL) o.geometry = null; // (12-dic) la original ya no hace falta: con las dos copias de cada malla, la carga pasaba de 650 MB
      if (z.id === "ruinas" && /^ruinas_ing_(forro|roca)$/.test(o.name)) { try { if (arregloCocina(o.name, geo) === false) return; } catch (e) { console.warn("cocina", o.name, e); } } // (v69)
      // (v58) el barro de la caverna («tierra») traía un color por vértice de 0,11: con la tierra fotográfica salía en manchas negras; queda solo algo más húmedo
      if (z.id === "caverna_hanwell" && /^piedra_caverna/.test(mname) && geo.attributes.color && !/^caverna_casco/.test(o.name)) mojar(geo);
      if (z.id === "caverna_hanwell" && mname === "suelo_caverna" && geo.attributes.color) { const cc = geo.attributes.color; for (let i = 0; i < cc.count; i++) cc.setXYZ(i, 0.55 + 0.45 * cc.getX(i), 0.55 + 0.45 * cc.getY(i), 0.55 + 0.45 * cc.getZ(i)); cc.needsUpdate = true; }
      const nocol = /nocol|vidrio|hiedra|musgo_|telaran|haz_|luz_|decal/i.test(o.name) || /vidrio|haz|decal/.test(mname);
      if (!nocol && z.collide !== false) { if (MOVIL) colG.push(piezaCol(geo)); else { const ni = geo.index ? geo.toNonIndexed() : geo; const c = new THREE.BufferGeometry(); c.setAttribute("position", ni.attributes.position.clone()); colG.push(c); } }
      else if (z.collide !== false && /nocol/i.test(o.name) && !/haz|luz_|decal|vidrio|llama|fuego|brasa|telara|agua|abismo|velo|mortero|hollin|ceniza|carbon|manchas|bovedas|arcos|fondo_ventana|grajos/i.test(o.name + "|" + mname)) { if (MOVIL) camG.push(piezaCol(geo)); else { const ni = geo.index ? geo.toNonIndexed() : geo; const c = new THREE.BufferGeometry(); c.setAttribute("position", ni.attributes.position.clone()); camG.push(c); } } // solo aparta la cámara (libros, flecos, papeles…)
      // (v58) agua negra de la caverna: espejo plano con oleaje espeso (js/agua.js) en vez del plano con vetas estiradas
      if (z.id === "caverna_hanwell" && /^decal_mancha_norrys/.test(o.name)) { grp.add(manchaSuave(geo)); return; }
      if (z.id === "caverna_hanwell" && /^agua_negra/.test(o.name) && AGUA.crearAguaNegra) { try { grp.add(AGUA.crearAguaNegra(geo, renderer)); return; } catch (e) { console.warn("agua", e); } }
      let mat;
      if (DYNAMIC.test(o.name)) { mat = src.map ? null : toonMaterial(mname, src.color ? src.color.clone() : new THREE.Color(0x888888)); }
      if (src.map && !PMAT[mname]) { // material propio con textura UV (pintada para esta zona)
        src.map.colorSpace = THREE.SRGBColorSpace; src.map.anisotropy = 8;
        mat = new THREE.MeshToonMaterial({ color: src.color ? src.color.clone() : 0xffffff, gradientMap: grad, map: src.map, normalMap: src.normalMap || null, aoMap: src.aoMap || null, transparent: !!src.transparent, alphaTest: src.alphaTest || (src.transparent ? 0.4 : 0), side: src.side });
        if (src.emissiveMap || (src.emissive && src.emissive.getHex() > 0)) { mat.emissive = src.emissive ? src.emissive.clone() : new THREE.Color(1, 1, 1); mat.emissiveMap = src.emissiveMap || null; mat.emissiveIntensity = src.emissiveIntensity || 1; }
        if (RECORTE[z.id]) { mat.clippingPlanes = RECORTE[z.id]; mat.clipIntersection = true; }   // también los de textura propia (forro_sillar: la cara de la caseta tapaba la bajada)
        if (LOOK.patchMaterial) { try { LOOK.patchMaterial(mat, mname); } catch (e) {} }
        const mesh = new THREE.Mesh(MOVIL ? geo : o.geometry.clone().applyMatrix4(o.matrixWorld), mat); mesh.name = o.name; grp.add(mesh); if (DYNAMIC.test(o.name)) dyn[o.name] = mesh; return;
      }
      if (/^luz_|emis|fuego|llama|vela_llama/i.test(mname) || (src.emissive && src.emissive.getHex() > 0 && !src.map)) { mat = new THREE.MeshBasicMaterial({ color: src.emissive && src.emissive.getHex() > 0 ? src.emissive.clone() : (src.color ? src.color.clone() : new THREE.Color(0xffc070)) }); const mesh = new THREE.Mesh(geo, mat); mesh.name = o.name; grp.add(mesh); if (DYNAMIC.test(o.name)) dyn[o.name] = mesh; return; }
      if (DYNAMIC.test(o.name)) { const t = MAT_TEX[mname]; for (const k of Object.keys(geo.attributes)) if (!["position", "normal", "color"].includes(k)) geo.deleteAttribute(k); boxMapUV(geo, new THREE.Matrix4(), t ? (t[1] || 3) : 3); const mesh = new THREE.Mesh(geo, mat); mesh.name = o.name; grp.add(mesh); dyn[o.name] = mesh; return; }
      // material por nombre (paleta compartida): agrupar y fusionar, UV por proyección de caja
      for (const k of Object.keys(geo.attributes)) if (!["position", "normal", "color"].includes(k)) geo.deleteAttribute(k);
      if (!geo.attributes.normal) geo.computeVertexNormals();
      // (29-nov) boca de la caverna: la tierra y las losas de roca de caverna_hanwell asomaban por encima del suelo de huesos de la gruta
      // al norte de la boca (z < 136) como un «relieve negro». Ahí se hunden 0,3 m (solo lo que se dibuja: la colisión no cambia).
      if (z.id === "caverna_hanwell" && /^(tierra|piedra_gruta|piedra_gruta_osc|suelo_caverna|piedra_caverna|piedra_caverna_osc)$/.test(mname)) {
        const pa = geo.attributes.position;
        for (let i = 0; i < pa.count; i++) { const zz = pa.getZ(i), yy = pa.getY(i);
          if (zz < 136 && yy < -40.6 && pa.getX(i) > 12 && pa.getX(i) < 52) pa.setY(i, yy - 0.3 * Math.min(1, (136 - zz) / 1.6)); }
        pa.needsUpdate = true; geo.computeBoundingBox(); geo.computeBoundingSphere();
      }
      // (3-dic) megalitos del crómlech de la gruta (piedra_gruta_osc, 0,27): entre los huesos claros se leían como cajas negras;
      // piedra de pizarra media (×1,8 en su color de vértice), sin tocar túneles ni casco, que sí deben hundirse en la tiniebla
      if (z.id === "gruta" && o.name === "megalitos_g" && geo.attributes.color) { const ca = geo.attributes.color;   // mismo tipo que el resto (si no, no se fusiona)
        for (let i = 0; i < ca.count; i++) ca.setXYZ(i, Math.min(1, ca.getX(i) * 1.8), Math.min(1, ca.getY(i) * 1.8), Math.min(1, ca.getZ(i) * 1.8));
        ca.needsUpdate = true; }
      // (v58) caverna: en el casco, las caras que miran hacia arriba (el suelo que se pisa) dejan la roca de vetas horizontales (de cerca
      // parecía madera) y llevan la tierra de cueva fotográfica (suelo_caverna, la de la gruta más fría y oscura); paredes y techo, roca
      if (z.id === "caverna_hanwell" && /^caverna_casco/.test(o.name) && PMAT.suelo_caverna && /^(piedra_gruta|piedra_caverna|suelo_caverna)$/.test(mname)) { // (v60) también las caras de tierra del casco (isfloor de caverna_hanwell.py): iban por otro camino, con su color de vértice (más oscuro, con trama) y sin alisar, y el borde entre unas y otras salía en dientes de sierra
        const ng = geo.index ? geo.toNonIndexed() : geo, pa = ng.attributes.position, na = ng.attributes.normal, up = [], rest = [];
        for (let i = 0; i + 2 < pa.count; i += 3) (na.getY(i) + na.getY(i + 1) + na.getY(i + 2) > 3 * 0.6 ? up : rest).push(i);
        const pick = (ids) => { const g2 = new THREE.BufferGeometry();
          for (const [k, a] of Object.entries(ng.attributes)) { const n = a.itemSize, a2 = new THREE.BufferAttribute(new (a.array.constructor)(ids.length * 3 * n), n, a.normalized); let j = 0;
            for (const i of ids) for (let v = 0; v < 3; v++, j++) { a2.setX(j, a.getX(i + v)); if (n > 1) a2.setY(j, a.getY(i + v)); if (n > 2) a2.setZ(j, a.getZ(i + v)); if (n > 3) a2.setW(j, a.getW(i + v)); }
            g2.setAttribute(k, a2); }
          return g2; };
        // el suelo pierde el color por vértice del casco (lo ensombrecía hasta el negro y la trama de sombra lo cubría de redes) y lleva
        // normales suavizadas entre sus triángulos (las aristas de cada faceta salían como líneas de tinta, una malla de alambre)
        // (v60) las normales se alisan después, sobre todo el suelo del casco ya fusionado (alisarSuelo): alisadas por separado, el borde
        // entre las caras de roca que miran arriba y las de tierra salía como una línea de tinta
        const suave = (g2) => { g2.deleteAttribute("color"); mojar(g2, true); return g2; };
        for (const [ids, nm] of [[rest, mname], [up, "suelo_caverna"]]) { if (!ids.length) continue; const g1 = pick(ids), g2 = nm === "suelo_caverna" ? suave(g1) : (g1.attributes.color ? mojar(g1) : g1), t2 = MAT_TEX[nm], vc = !!g2.attributes.color;
          boxMapUV(g2, new THREE.Matrix4(), t2 ? (t2[1] || 3) : 3, false, new THREE.Box3().setFromBufferAttribute(g2.attributes.position));
          (merged[nm + (vc ? "|vc" : "") + "|casco"] ||= { name: nm, capa: "", color: src.color ? src.color.clone() : new THREE.Color(0x888888), vc, geoms: [], alisar: nm === "suelo_caverna" }).geoms.push(g2); }
        return;
      }
      const hasColor = !!geo.attributes.color; const t = MAT_TEX[mname]; boxMapUV(geo, new THREE.Matrix4(), t ? (t[1] || 3) : 3, mname.startsWith("tapiz"), new THREE.Box3().setFromBufferAttribute(geo.attributes.position));
      const capa = /derrame/i.test(o.name) ? "derrame" : ""; const key = mname + (hasColor ? "|vc" : "") + (capa ? "|" + capa : ""); (merged[key] ||= { name: mname, capa, color: src.color ? src.color.clone() : new THREE.Color(0x888888), vc: hasColor, geoms: [] }).geoms.push(geo);
    });
    for (const gr of Object.values(merged)) { const mg = mergeGeometries(gr.geoms, false); gr.geoms = null; if (!mg) continue; if (gr.alisar) alisarSuelo(mg); const m = toonMaterial(gr.name, gr.color); if (gr.vc) m.vertexColors = true; fondoCoplanar(m, z.id, gr.name, gr.capa); if (RECORTE[z.id]) { m.clippingPlanes = RECORTE[z.id]; m.clipIntersection = true; } const mesh = new THREE.Mesh(mg, m); mesh.name = "zone_" + z.id + "_" + gr.name; grp.add(mesh); }
    world.add(grp); z._grp = grp;
    // (2.ª pasada) el perchero del rincón SE (estancia.py: poste en (17,05; 2,05), brazos y sombrero hasta 0,24 m del poste a 1,66 m): un
    // cilindro invisible de 0,26 m (de 0,6 a 1,8 m) no deja meterse bajo los brazos (allí el jugador se agachaba a 1,51–1,58 m y se quedaba así)
    if (z.id === "estancia" && z.collide !== false) { const pc = new THREE.CylinderGeometry(0.26, 0.26, 1.2, 16, 1, true).toNonIndexed(); pc.translate(17.05, 1.2, 2.05); const c = new THREE.BufferGeometry(); c.setAttribute("position", pc.attributes.position.clone()); colG.push(c);
      // y el hueco de 0,78 m entre las hojas abiertas de la puerta de la sala (estancia.py: x 13,6–15,2, z ±1,68) y los muros del corredor
      // (z ±2,5): el jugador que iba pegado al muro sur se metía detrás de la hoja hasta el fondo (x 13,9) y allí se quedaba
      for (const sg of [-1, 1]) { const bx = new THREE.BoxGeometry(1.6, 2.4, 0.76).toNonIndexed(); bx.translate(14.4, 1.2, sg * 2.11); const c2 = new THREE.BufferGeometry(); c2.setAttribute("position", bx.attributes.position.clone()); colG.push(c2); } }
    // (28-nov, caracol de la torre) junto al machón (r 0,22) la huella mide 0,12–0,15 m y el cuerpo (0,3) tocaba la contrahuella de dos peldaños
    // más arriba: subiendo pegado al machón el jugador se quedaba parado (sonda con la física real: 12 de 14 subidas a 0,58–0,62 m del eje). Un cilindro invisible de 0,42 m
    // alrededor del eje (torre.py: SX −11,15, SZ −8,45), del suelo del estudio (7,5) al rellano (15), lo mantiene a ≥ 0,72 m, donde ya se sube.
    if (z.id === "torre" && z.collide !== false) { const nc = new THREE.CylinderGeometry(0.42, 0.42, 7.5, 24, 1, true).toNonIndexed(); nc.translate(-11.15, 11.25, -8.45); const c3 = new THREE.BufferGeometry(); c3.setAttribute("position", nc.attributes.position.clone()); colG.push(c3); }
    // (29-nov) caverna: la hondonada en x 18–38, z 142–147,5 baja 1–3 m con labios de 1–2 m por el norte y el sur: quien la cruzaba hacia L15
    // (o volvía) se quedaba dentro. Un cuenco invisible y suave (fondo plano a −42,6 y faldas de ~13° hasta −41,85, por encima de los labios) deja entrar y
    // salir caminando por cualquier lado; donde el suelo real queda más alto (las rocas), manda el suelo.
    if (z.id === "caverna_hanwell" && z.collide !== false) { const x0 = 16.2, x1 = 39.2, z0 = 139.3, z1 = 148.8, yo = -41.85, a0 = 20.5, a1 = 35.5, c0 = 142.6, c1 = 146.4, yi = -42.6;
      const O = [[x0, yo, z0], [x1, yo, z0], [x1, yo, z1], [x0, yo, z1]], I = [[a0, yi, c0], [a1, yi, c0], [a1, yi, c1], [a0, yi, c1]], q = [I];
      for (let k = 0; k < 4; k++) q.push([O[k], O[(k + 1) % 4], I[(k + 1) % 4], I[k]]);
      const v = []; const tri = (A, B, C) => { const ny = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]); v.push(...A, ...(ny >= 0 ? B : C), ...(ny >= 0 ? C : B)); };
      for (const [A, B, C, D] of q) { tri(A, B, C); tri(A, C, D); }
      const cu = new THREE.BufferGeometry(); cu.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); colG.push(cu); }
    if (colG.length) { const cg = MOVIL ? fusionarCol(colG) : mergeGeometries(colG, false); cg.computeBoundsTree({ maxLeafTris: 8 }); const cm = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ visible: false })); cm.name = "col_" + z.id; scene.add(cm); colliders.push(cm); }
    if (camG.length) { const cg2 = MOVIL ? fusionarCol(camG) : mergeGeometries(camG, false); cg2.computeBoundsTree({ maxLeafTris: 8 }); const cm2 = new THREE.Mesh(cg2); cm2.name = "camcol_" + z.id; camColliders.push(cm2); }
    for (const L of z.lights || []) zoneLights.push(L);
  } catch (e) { console.warn("zona", z.id, e); }
  if (MOVIL) await respiro();
}
for (const p of BLOQUES) { try { crearBloque(p); } catch (e) { console.warn("bloque", p.id, e); } } // (v64) poyos de piedra (props.json: «bloque»)
// (v66) paja de verdad en las diez celdas sajonas: la calcomanía «estiércol» (pajas dibujadas como rayas) se veía falsa de cerca.
// Miles de briznas instanciadas (cintas planas de paja pisada, 7-13 mm de ancho), en manojos con una dirección dominante, más espesas hacia el fondo
// y las paredes; la calcomanía queda debajo, oscurecida, como tierra sucia. El sello antiguo del suelo (gruta_piezas) sobra:
// el del anillo está ahora en la mano del esqueleto de la celda 5.
function crearPaja() {
  // celdas: las mismas cuentas que gruta_piezas.py (calcomanías sajon_g_paja_i, fundidas en zone_gruta_estiercol)
  const cells = []; for (let i = 0; i < 10; i++) cells.push({ x0: -22.15 + 2.3 * i + 0.2, x1: Math.min(-22.15 + 2.3 * (i + 1) - 0.2, 1.6), z0: 101.65, z1: 104.55, y0: -39.9 });
  let host = null; scene.traverse((o) => { if (o.isMesh && o.name === "zone_gruta_estiercol") host = o; if (o.name === "zone_gruta_sello_bronce") o.visible = false; });
  if (!host) return;
  host.material = host.material.clone(); host.material.color.multiplyScalar(0.8); // las rayas pintadas retroceden: queda tierra sucia bajo la paja
  let seed = 1234567; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const items = [];
  for (const { x0, x1, z0, z1, y0 } of cells) {
    const W = x1 - x0, D = z1 - z0;
    const nClumps = Math.round(W * D * 11);
    for (let c = 0; c < nClumps; c++) {
      // manojos: más hacia el fondo (z0) y junto a las paredes laterales
      let cx, cz, ok = false;
      for (let t = 0; t < 8 && !ok; t++) { cx = x0 + rnd() * W; cz = z0 + rnd() * D; const fondo = 1 - (cz - z0) / D, pared = 1 - Math.min(cx - x0, x1 - cx) / (W / 2); ok = rnd() < 0.35 + 0.45 * fondo + 0.3 * pared; }
      const dir = rnd() * Math.PI, n = 12 + Math.floor(rnd() * 24), rad = 0.12 + rnd() * 0.22, alto = 0.004 + rnd() * 0.014 * (1 - (cz - z0) / D * 0.6);
      for (let k = 0; k < n; k++) {
        const a = rnd() * 6.283, rr = rad * Math.sqrt(rnd()), px = cx + Math.cos(a) * rr, pz = cz + Math.sin(a) * rr;
        if (px < x0 + 0.02 || px > x1 - 0.02 || pz < z0 + 0.02 || pz > z1 + 0.15) continue;
        const L = 0.06 + 0.3 * Math.pow(rnd(), 1.5), r = 0.0035 + rnd() * 0.003, yaw = dir + (rnd() - 0.5) * 1.1, pitch = (rnd() - 0.5) * (rnd() < 0.04 ? 0.3 : 0.05);
        const h = y0 + 0.002 + alto * Math.pow(rnd(), 1.4) * (1 - rr / (rad + 1e-6) * 0.6);
        const tono = rnd(), sucio = rnd();
        const col = sucio < 0.78 ? [0.84 - 0.14 * tono, 0.73 - 0.13 * tono, 0.48 - 0.1 * tono] : sucio < 0.95 ? [0.8 - 0.12 * tono, 0.69 - 0.1 * tono, 0.45 - 0.07 * tono] : [0.62, 0.55, 0.42];
        items.push([px, h, pz, yaw, pitch, L, r, col]);
      }
    }
    // briznas sueltas por toda la celda y algunas asomando bajo la reja
    const nSueltas = Math.round(W * D * 120);
    for (let k = 0; k < nSueltas; k++) {
      const px = x0 + rnd() * W, pz = z0 + rnd() * (D + 0.2), L = 0.04 + 0.2 * Math.pow(rnd(), 1.8), r = 0.003 + rnd() * 0.0025, tono = rnd();
      items.push([px, y0 + 0.0015 + rnd() * 0.006, pz, rnd() * 6.283, (rnd() - 0.5) * 0.08, L, r, [0.76 - 0.2 * tono, 0.66 - 0.18 * tono, 0.43 - 0.12 * tono]]);
    }
  }
  // cinta de paja pisada: largo 1 en x, ancho 1 en z, con un leve pliegue en V (la cara mira arriba: recibe luz y no se vuelve un trazo de tinta)
  const P = [], I = []; for (const sx of [-0.5, 0.5]) for (const [yy, zz] of [[0, -0.5], [0.16, 0], [0, 0.5]]) P.push(sx, yy, zz);
  I.push(0, 1, 3, 1, 4, 3, 1, 2, 4, 2, 5, 4);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  const m = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: grad, side: THREE.DoubleSide }); if (LOOK.patchMaterial) { try { LOOK.patchMaterial(m, "paja"); } catch (e) {} }
  const im = new THREE.InstancedMesh(g, m, items.length); im.name = "paja_celdas_nocol";
  const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, "YZX"), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
  items.forEach(([x, y, z, yaw, pitch, L, r, col], i) => { e.set(0, yaw, pitch); q.setFromEuler(e); v.set(x, y, z); sc.set(L, r, r * 2); M4.compose(v, q, sc); im.setMatrixAt(i, M4); im.setColorAt(i, c.setRGB(col[0], col[1], col[2])); });
  im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; im.computeBoundingSphere();
  host.updateWorldMatrix(true, false); im.applyMatrix4(host.matrixWorld.clone().invert()); host.add(im); // hereda la visibilidad de la zona
  window.__paja = { n: items.length };
}
try { crearPaja(); } catch (e) { console.warn("paja", e); }
// (6-dic) los cojines de los asientos de ventana de la gran estancia (malla «tela», color casi negro) se veían como losas negras con
// sombreado de trama; la lámina 02_estancia no tiene cojines y el ventanal norte y el del gato ya eran de piedra: se quitan los tres
function quitarCojines() {
  let m = null; scene.traverse((o) => { if (o.isMesh && o.name === "zone_estancia_tela") m = o; });
  if (!m || !m.geometry.index) { console.warn("cojines: sin malla zone_estancia_tela"); return; }
  const g = m.geometry, p = g.attributes.position, I = g.index, v = new THREE.Vector3(), en = new Uint8Array(p.count), keep = [];
  m.updateMatrixWorld(true);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); en[i] = v.y > 0.5 && v.y < 0.7 && v.z > 11.05 && v.z < 11.8 ? 1 : 0; }
  for (let t = 0; t < I.count; t += 3) { const a = I.getX(t), b = I.getX(t + 1), c = I.getX(t + 2); if (!(en[a] && en[b] && en[c])) keep.push(a, b, c); }
  if (keep.length < I.count) { g.setIndex(keep); window.__cojinesQuitados = (I.count - keep.length) / 3; }
}
try { quitarCojines(); } catch (e) { console.warn("cojines", e); }
// (6-dic, v69) cripta de los nichos (ruinas_c.py): los bloques de relleno de los muros («núcleo», casi negros) empiezan 2 cm detrás
// de la fachada y su cara delantera tapaba las 75 bocas de nicho, que se veían como agujeros negros. Se quita esa cara: detrás están
// las cavidades de piedra (52 cm). Los huesos de dentro los pone criaturas.js (osarioNichos).
function abrirNichos() {
  let m = null; scene.traverse((o) => { if (o.isMesh && o.name === "zone_ruinas_tierra") m = o; });
  if (!m || !m.geometry.index) { console.warn("nichos: sin malla zone_ruinas_tierra"); return; }
  const g = m.geometry, p = g.attributes.position, c = g.attributes.color, I = g.index, v = new THREE.Vector3(), keep = [];
  const PL = [["x", -3.62, "z", 76.8, 84.8], ["x", 6.72, "z", 74.9, 85.1], ["z", 75.28, "x", -4.6, 7.4], ["z", 84.72, "x", -4.6, 7.4]];
  m.updateMatrixWorld(true);
  const cara = new Int8Array(p.count).fill(-1);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
    if (v.y < -47.75 || v.y > -44.4 || (c && c.getX(i) + c.getY(i) + c.getZ(i) > 0.3)) continue;
    PL.forEach(([a, k, b, lo, hi], j) => { if (Math.abs(v[a] - k) < 0.006 && v[b] > lo && v[b] < hi) cara[i] = j; });
  }
  for (let t = 0; t < I.count; t += 3) { const a = I.getX(t), b = I.getX(t + 1), d = I.getX(t + 2); if (!(cara[a] >= 0 && cara[a] === cara[b] && cara[a] === cara[d])) keep.push(a, b, d); }
  if (keep.length < I.count) { g.setIndex(keep); window.__nichosAbiertos = (I.count - keep.length) / 3; }
}
try { abrirNichos(); } catch (e) { console.warn("nichos", e); }

// (v69) cocina inglesa de 1610 (blender/zones/ruinas_d.py), arreglada al cargar la zona (antes de fusionar y de la colisión):
// · por fuera, el forro de tablas oscuras de los muros largos se leía como rejas negras con malla (el sombreado cruza las superficies
//   oscuras): se quita y queda a la vista el entramado de madera con relleno de cal, como por dentro; en los hastiales solo se conserva
//   el tablado del triángulo, sobre la carrera superior;
// · los cuatro peñascos de fuera (esquinas este y oeste, y el del pie del muro sur) tapaban y atravesaban las fachadas: fuera;
// · por dentro, la roca de la esquina sureste no se aplanaba dentro del grosor del muro este y salía atravesando la pared encalada junto a
//   la puerta: ahora no pasa de los muros este y oeste y, por debajo de 2,75 m, se queda contra el muro sur (z ≥ 77,05), como el resto.
function componentesGeo(geo) {
  const p = geo.attributes.position, I = geo.index, n = p.count, id = new Int32Array(n), mapa = new Map();
  for (let i = 0; i < n; i++) { const k = Math.round(p.getX(i) * 1e4) + "," + Math.round(p.getY(i) * 1e4) + "," + Math.round(p.getZ(i) * 1e4); let j = mapa.get(k); if (j === undefined) { j = mapa.size; mapa.set(k, j); } id[i] = j; }
  const par = new Int32Array(mapa.size); for (let i = 0; i < par.length; i++) par[i] = i;
  const raiz = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  const nt = I ? I.count : n, gi = (t) => (I ? I.getX(t) : t);
  for (let t = 0; t < nt; t += 3) { const a = raiz(id[gi(t)]), b = raiz(id[gi(t + 1)]); if (a !== b) par[b] = a; const c = raiz(id[gi(t + 2)]); if (c !== a) par[c] = a; }
  const comp = new Int32Array(n); for (let i = 0; i < n; i++) comp[i] = raiz(id[i]);
  return { comp, nt, gi };
}
function arregloCocina(nombre, geo) {
  const X0 = 45, X1 = 55, Z0 = 71, Z1 = 78, TOP = -36.45, p = geo.attributes.position, { comp, nt, gi } = componentesGeo(geo);
  const caja = new Map(); // por pieza: [minx, maxx, cx, cy, cz, nVert]
  for (let i = 0; i < p.count; i++) { const k = comp[i], x = p.getX(i); let b = caja.get(k); if (!b) caja.set(k, b = [1e9, -1e9, 0, 0, 0, 0]);
    b[0] = Math.min(b[0], x); b[1] = Math.max(b[1], x); b[2] += x; b[3] += p.getY(i); b[4] += p.getZ(i); b[5]++; }
  const fuera = new Set(), keep = [];
  if (nombre === "ruinas_ing_forro") {
    for (const [k, b] of caja) if (b[1] - b[0] > 0.07) fuera.add(k); // tabla de muro largo (delgada en z): fuera; las del hastial son delgadas en x
    const col = geo.attributes.color; // el tablado del hastial, algo más claro (madera curtida): oscuro, el sombreado lo rayaba como una reja
    for (let i = 0; i < p.count; i++) if (!fuera.has(comp[i])) { if (p.getY(i) < TOP - 0.22) p.setY(i, TOP - 0.22); if (col) col.setXYZ(i, Math.min(1, col.getX(i) * 1.4), Math.min(1, col.getY(i) * 1.4), Math.min(1, col.getZ(i) * 1.4)); }
    if (col) col.needsUpdate = true;
  } else {
    // peñascos exteriores de ruinas_d.py (rock_blobs, lado 2, y la peña redondeada a z 79,3): centro y semiejes
    const PEN = [[55.75, -38.45, 73.0, 1.15, 2.25, 2.45], [44.30, -38.60, 77.8, 1.15, 2.15, 1.55], [44.20, -38.80, 71.2, 1.05, 1.95, 1.35], [49.20, -39.30, 79.30, 0.95, 0.95, 0.85]];
    const RESTO = [[53.55, -38.35, 78.05], [54.85, -37.85, 77.25], [54.55, -39.25, 79.35], [52.85, -39.15, 77.65], [53.8, -35.85, 77.35], [52.35, -36.15, 76.75], [51.2, -36.45, 77.25], [50.1, -36.6, 76.75], [49.15, -36.55, 77.35], [50.25, -38.3, 77.85], [50.45, -37.45, 77.3], [50.55, -38.65, 77.28], [50.48, -39.55, 77.12], [49.95, -39.68, 77.32], [46.05, -36.5, 77.85]];
    for (const [k, b] of caja) { if (b[5] < 30) continue; const c = [b[2] / b[5], b[3] / b[5], b[4] / b[5]];
      const d2 = (q) => (c[0] - q[0]) ** 2 + (c[1] - q[1]) ** 2 + (c[2] - q[2]) ** 2;
      let mejor = 1e9, esPen = false; for (const q of PEN) { const d = d2(q); if (d < mejor) { mejor = d; esPen = Math.hypot((c[0] - q[0]) / q[3], (c[1] - q[1]) / q[4], (c[2] - q[2]) / q[5]) < 1; } }
      for (const q of RESTO) if (d2(q) < mejor) { esPen = false; break; }
      if (esPen) fuera.add(k); }
    const ruido = (x, y, z) => Math.abs(Math.sin(x * 3.1 + y * 1.7) * Math.cos(z * 2.3 - y * 2.9));
    for (let i = 0; i < p.count; i++) { const k = comp[i]; if (fuera.has(k) || caja.get(k)[5] < 30) continue;
      let x = p.getX(i); const y = p.getY(i), z = p.getZ(i);
      if (z > Z0 - 0.15 && z < Z1 + 0.15) { if (x > X1 - 0.13) x = X1 - 0.13 - 0.04 * ruido(x, y, z); else if (x < X0 + 0.13) x = X0 + 0.13 + 0.04 * ruido(x, y, z); p.setX(i, x); }
      if (x > X0 && x < X1 && z < 77.05 && y < -37.25) p.setZ(i, 77.05 + 0.1 * ruido(x, y, z)); }
  }
  if (!fuera.size) { p.needsUpdate = true; return; }
  for (let t = 0; t < nt; t += 3) { const a = gi(t); if (!fuera.has(comp[a])) keep.push(a, gi(t + 1), gi(t + 2)); }
  if (!keep.length) return false;
  geo.setIndex(keep); p.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere();
  window.__cocina = Object.assign(window.__cocina || {}, { [nombre]: fuera.size });
}
// zonas visibles desde cada nivel (las demás no se dibujan; siguen colisionando)
const ZONA_VIS = {
  L0: ["exterior", "exterior_veg", "estancia", "estudio", "torre"], L1: ["estancia", "exterior", "exterior_veg", "estudio", "torre", "cripta"], L2: ["estudio", "estancia", "exterior", "exterior_veg", "torre"],
  L3: ["torre", "estudio", "estancia", "exterior", "exterior_veg"], L4: ["cripta", "estancia", "gruta"], L5: ["cripta", "gruta"], L6: ["gruta", "ruinas", "cripta", "caverna_hanwell"],
  L7: ["caverna_hanwell", "gruta", "ruinas"], L8: ["caverna_hanwell"] };
function zonasPara(lv) { const vis = ZONA_VIS[lv]; for (const z of ZONES) if (z._grp) z._grp.visible = !vis || vis.includes(z.id); }
// materiales emisivos: llamas y fisuras
for (const [n, m] of Object.entries(dyn)) { if (/llama|bujia|chimenea_fuego/.test(n)) m.material = new THREE.MeshBasicMaterial({ color: 0xffb060 }); if (/fisura/.test(n)) m.material = new THREE.MeshBasicMaterial({ color: 0xfff2c8 }); }

// ---------- luces de cada nivel ----------
const lights = [];
const DROP_BOXES = ZONES.flatMap(z => z.dropBaseLightsIn ? [z.dropBaseLightsIn] : []); // [x0,x1,y0,y1,z0,z1]
let _zoneLightPhase = false;
const addPoint = (x, y, z, color, intensity, dist, flicker = 0) => { const l = new THREE.PointLight(color, intensity, dist, 1.6); l.position.set(x, y, z); if (!_zoneLightPhase && DROP_BOXES.some(b => x >= b[0] && x <= b[1] && y >= b[2] && y <= b[3] && z >= b[4] && z <= b[5])) { return l; } l.userData.base = intensity; l.userData.flicker = flicker; scene.add(l); lights.push(l); return l; };
_zoneLightPhase = true; for (const L of zoneLights) { if (L.type === 'spot') { const sp = new THREE.SpotLight(new THREE.Color(L.color), L.intensity, L.dist || 40, L.angle || 0.5, L.penumbra ?? 0.6, L.decay ?? 1.2); sp.position.set(...L.pos); sp.target.position.set(...(L.target || [L.pos[0], L.pos[1] - 10, L.pos[2]])); scene.add(sp, sp.target); } else addPoint(L.pos[0], L.pos[1], L.pos[2], new THREE.Color(L.color).getHex(), L.intensity, L.dist || 12, L.flicker || 0); }
_zoneLightPhase = false; // luces base: se omiten las que caen dentro de dropBaseLightsIn de una zona
// gran estancia: chimenea y candelabros
addPoint(-11.5, 1.2, -4, 0xffa060, 2.5, 18, 0.5); addPoint(0, 5.5, 0, 0xffe0b0, 1.6, 22, 0.1); addPoint(15.5, 3.5, 0, 0xffe0b0, 0.9, 10, 0.1); addPoint(-15.5, 3, 7.5, 0xffd9a0, 0.8, 10, 0.2);
// estudio: lámpara de escritorio y luz del ventanal
addPoint(-12.5, 9.5, 0, 0xffe6c0, 1.6, 16, 0.08); addPoint(-16, 11, 0, 0xcfd8e8, 1.2, 14, 0);
// torre: seis bujías eléctricas
for (let k = 0; k < 6; k++) { const a = (30 + k * 60) * Math.PI / 180; addPoint(-20 + Math.cos(a) * 5.0, 17.6, -12 - Math.sin(a) * 5.0, 0xffd8a0, 0.9, 12, 0.25); }
addPoint(-11, 12, -8.5, 0xffe0b0, 0.8, 10, 0.1); addPoint(-12, 16.8, -11.5, 0xffe0b0, 0.8, 9, 0.1);
// bajada al sótano y cripta: faroles
addPoint(0, -2.5, 14.5, 0xffc080, 1.0, 10, 0.4); addPoint(-5, -9.5, 17, 0xffc080, 1.0, 10, 0.4);
const farol1 = addPoint(-17, -10.8, 10.5, 0xffb870, 2.4, 16, 0.6), farol2 = addPoint(-15, -10.8, 14.5, 0xffb870, 1.8, 14, 0.6); addPoint(-24, -9.5, 7, 0xffb870, 0.7, 10, 0.5); addPoint(-23, -9.5, 18, 0xffb870, 0.6, 10, 0.5);
// pasadizo: luz de las fisuras
addPoint(-26, -24, 22, 0xfff0c0, 1.4, 12, 0); addPoint(-26, -27, 30, 0xfff0c0, 1.2, 12, 0); addPoint(-25, -31, 37, 0xfff0c0, 1.2, 12, 0);
// gruta: luz filtrada de las tres fisuras (haces) + débil rebote
const fissureLights = [];
for (const f of [[-26, -24, 50], [-26, -22, 78], [-26, -28, 100]]) { const s = new THREE.SpotLight(0xfff4d6, 60, 90, 0.42, 0.6, 1.2); s.position.set(f[0], f[1], f[2]); s.target.position.set(f[0] + 40, -40, f[2] + 8); scene.add(s, s.target); fissureLights.push(s); }
addPoint(10, -30, 60, 0xa9b4c8, 1.2, 60, 0); addPoint(40, -30, 95, 0xa9b4c8, 0.9, 60, 0);
// (v56) cámara del túmulo de Trask: el farol de la expedición (props.json farol_3) alumbra los cráneos del poyo
addPoint(11.2, -39.55, 51.3, 0xffb870, 1.6, 6.5, 0.5); addPoint(0, -42.5, 80, 0xffc080, 0.6, 10, 0.5); addPoint(0, -46, 80, 0xffc080, 0.6, 9, 0.5);
// haces de luz visibles (planos aditivos) en la gruta
for (const f of [[-26, -24, 50, 1.4], [-26, -22, 78, 1.0], [-26, -28, 100, 1.6]]) {
  const geo = new THREE.PlaneGeometry(f[3] * 2.2, 46); const mat = new THREE.MeshBasicMaterial({ color: 0xfff3d0, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const beam = new THREE.Mesh(geo, mat); beam.position.set(f[0] + 18, f[1] - 10, f[2] + 3); beam.rotation.z = -0.95; beam.rotation.y = 0.4; scene.add(beam);
}
// hanwell: luz blanca fría
addPoint(300, 2.8, 0, 0xe8ecf4, 1.8, 8, 0);

// ---------- llamas vivas ----------
// (Las «bolas naranjas que suben y bajan»: farol_0_llama, esfera de 14 cm del modelo base, quedó suelta en la cripta cuando props.json
// cambió su farol por la pieza Meshy, a 1,1 m; y su parpadeo — scale.y de una malla cuya geometría está en coordenadas de mundo — escalaba
// desde y = 0: subía y bajaba entre −15,2 y −8,2 m tres veces por segundo, por el suelo, el pasadizo y las bóvedas. Ahora props.json quita
// farol_0_llama y farol_1_llama con su farol.)
// Cada malla de fuego (MeshBasic de llama, bujía o brasa) se parte en llamas sueltas (islas de vértices a menos de 1,5 cm). Cada llama
// tiembla sobre su base sin moverse de su mecha: se estira y se estrecha, se inclina un poco y cambia de brillo (colores de vértice, que
// paint.js pinta como calor); las brasas solo laten. Todo sale de un solo «factor de parpadeo» por llama, hecho con ruido suave (valores al
// azar interpolados, no una suma de senos que late con regularidad): aleteo de ~6–11 Hz, respiración de ~1 Hz, vaivén lento y alguna
// racha. La luz puntual que está junto a la llama (≤ 1,3 m) usa ese mismo factor —sumado si son varias, como en un hogar—: cuando la
// llama se aviva, el suelo se aclara.
// Faroles Meshy con "llama" en props.json: el globo de vidrio (islas UV del GLB dentro de llama.vidrio) se separa del farol y pasa a ser
// semitransparente, sin la llama pintada en su textura; dentro se ponen un mechero y una llama de tres planos en cruz que tiembla como las
// demás y de la que sale la luz del farol. El que está junto al altar oscila más («la llama del farol oscila») y más aún con el altar apartado.
const FLAMES = { list: [], lanterns: [], lights: [] };
const _fh = (i) => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
const vnoise = (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f), a = _fh(i); return 2 * (a + (_fh(i + 1) - a) * u) - 1; };   // ruido suave en [−1, 1]; vnoise(k·t): frecuencia mediana ≈ k/5 Hz
// factor de parpadeo (desviación típica ≈ 0,5·a). Varianza medida (t en s, a 240 Hz): 24 % por debajo de 0,5 Hz (vaivén), 40 % entre 0,5 y 4 Hz
// (respiración), 36 % por encima de 4 Hz (aleteo: vnoise a 30 y 55/s, ~6 y ~11 Hz); mediana 2 Hz. En el hogar (w = 0,6) todo más lento.
const flick = (t, s, w, a) => a * (0.4 * vnoise(t * 1.1 * w + s * 5.3) + 0.6 * vnoise(t * 6 * w + s * 7.9) + 0.5 * vnoise(t * 30 * w + s * 11.7) + 0.5 * vnoise(t * 55 * w + s * 13.1));
function addFlameMesh(o, opt = {}) {
  const g = o.geometry, P = g.attributes.position, n = P ? P.count : 0; if (!n || n > 30000) return null;
  // islas: vértices en la misma posición (±1 mm) unidos por triángulos
  const key = new Map(), id = new Int32Array(n); let k = 0;
  for (let i = 0; i < n; i++) { const s = Math.round(P.getX(i) * 1000) + "," + Math.round(P.getY(i) * 1000) + "," + Math.round(P.getZ(i) * 1000); let q = key.get(s); if (q === undefined) { q = k++; key.set(s, q); } id[i] = q; }
  const par = Int32Array.from({ length: k }, (_, i) => i), f = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  const I = g.index ? g.index.array : null, nt = Math.floor((I ? I.length : n) / 3);
  for (let t = 0; t < nt; t++) { const a = f(id[I ? I[3 * t] : 3 * t]); par[f(id[I ? I[3 * t + 1] : 3 * t + 1])] = a; par[f(id[I ? I[3 * t + 2] : 3 * t + 2])] = a; }
  const isl = new Map(); // raíz → {box, verts}
  for (let i = 0; i < n; i++) { const r = f(id[i]); let e = isl.get(r); if (!e) { e = { box: new THREE.Box3(), v: [] }; isl.set(r, e); } e.v.push(i); e.box.expandByPoint(new THREE.Vector3(P.getX(i), P.getY(i), P.getZ(i))); }
  // una llama hecha de varias piezas (planos en cruz, capas) se mueve entera: se juntan islas a menos de 1,5 cm
  const L = [...isl.values()], up = L.map((_, i) => i), fu = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let i = 0; i < L.length; i++) { const bi = L[i].box.clone().expandByScalar(0.015); for (let j = i + 1; j < L.length; j++) if (bi.intersectsBox(L[j].box)) up[fu(j)] = fu(i); }
  const grp = new Map(); L.forEach((e, i) => { const r = fu(i); const c = grp.get(r); if (!c) grp.set(r, { box: e.box.clone(), v: e.v.slice() }); else { c.box.union(e.box); for (const x of e.v) c.v.push(x); } });
  o.updateMatrixWorld(true);
  const ember = /brasa/i.test(o.name), cl = [];
  for (const c of grp.values()) { const h = Math.max(0.01, c.box.max.y - c.box.min.y), cx = (c.box.min.x + c.box.max.x) / 2, cz = (c.box.min.z + c.box.max.z) / 2;
    const wb = new THREE.Vector3(cx, c.box.min.y, cz).applyMatrix4(o.matrixWorld), tall = h > 0.3;   // llamas altas (hogar): más lentas, más vaivén
    cl.push({ v: Int32Array.from(c.v), b: [cx, c.box.min.y, cz], h, wb, s: wb.x * 3.1 + wb.z * 7.3 + wb.y * 1.7, ember, A: opt.A ?? (tall ? 1.6 : 1), w: tall ? 0.6 : 1, L: tall ? 1.8 : 1, k: null, a: 0, f: 0, br: 1 }); }
  // posiciones y colores propios (no entrelazados), para reescribirlos cada fotograma. El color de partida es el COLOR_0 del GLB solo si el
  // material ya lo usaba: las brasas de la estancia (gris 0,42–0,59) y las llamas de los faroles de las ruinas (ámbar) lo traen sin usar,
  // y aplicarlo cambiaba su color aprobado. Si no, blanco (= el color de siempre).
  const C = g.attributes.color, keepVC = !!(C && o.material.vertexColors);
  const p0 = new Float32Array(n * 3), c0 = new Float32Array(n * 3).fill(1);
  for (let i = 0; i < n; i++) { p0[3 * i] = P.getX(i); p0[3 * i + 1] = P.getY(i); p0[3 * i + 2] = P.getZ(i); if (keepVC) { c0[3 * i] = C.getX(i); c0[3 * i + 1] = C.getY(i); c0[3 * i + 2] = C.getZ(i); } }
  const PA = new THREE.BufferAttribute(p0.slice(), 3), CA = new THREE.BufferAttribute(c0.slice(), 3); PA.setUsage(THREE.DynamicDrawUsage); CA.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("position", PA); g.setAttribute("color", CA); o.material.vertexColors = true; o.material.needsUpdate = true;
  g.computeBoundingSphere(); if (g.boundingSphere) g.boundingSphere.radius += 0.05; g.boundingBox = null;
  const F = { o, PA, CA, p0, c0, cl, wc: g.boundingSphere ? g.boundingSphere.center.clone().applyMatrix4(o.matrixWorld) : new THREE.Vector3(1e9, 0, 0) };
  FLAMES.list.push(F); return F;
}
// llama de planos en cruz: silueta de gota (base redonda, punta fina); núcleo claro, base y bordes más oscuros (paint.js lo pinta como calor)
function flameGeo(H, W, planes = 3, seg = 8) {
  const pos = [], col = [], idx = [];
  for (let k = 0; k < planes; k++) { const an = k * Math.PI / planes, ca = Math.cos(an), sa = Math.sin(an), o = pos.length / 3;
    for (let i = 0; i <= seg; i++) { const y = i / seg, hw = 0.5 * W * Math.sin(Math.PI * Math.pow(y, 0.6)) * (1 - 0.3 * y), core = y < 0.15 ? 0.6 + 2.6 * y : 1 - 0.45 * Math.max(0, y - 0.45) / 0.55;
      for (const u of [-1, 0, 1]) { pos.push(u * hw * ca, y * H, u * hw * sa); const b = u ? 0.5 * core : core; col.push(b, b, b); } }
    for (let i = 0; i < seg; i++) for (let j = 0; j < 2; j++) { const a0 = o + i * 3 + j, a1 = a0 + 1, b0 = a0 + 3, b1 = b0 + 1; idx.push(a0, a1, b0, a1, b1, b0); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
}
// textura del vidrio sin la llama pintada: los píxeles claros se rellenan con el vidrio de alrededor (media ponderada que no cuenta la llama)
function glassTexture(map, th) {
  const img = map.image, W = 1024, H = 1024, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(img, 0, 0, W, H); const d = cx.getImageData(0, 0, W, H), a = d.data, N = W * H;
  const m = new Float32Array(N), S = [new Float32Array(N), new Float32Array(N), new Float32Array(N), new Float32Array(N)];
  for (let j = 0, i = 0; j < N; j++, i += 4) { const x = Math.min(1, Math.max(0, ((0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2]) / 255 - th + 0.12) / 0.2)); m[j] = x * x * (3 - 2 * x);
    const wgt = m[j] > 0.02 ? 0 : 1; S[0][j] = a[i] * wgt; S[1][j] = a[i + 1] * wgt; S[2][j] = a[i + 2] * wgt; S[3][j] = wgt; }
  const tmp = new Float32Array(N), R = 18, box = (A) => { for (let pass = 0; pass < 2; pass++) {   // caja separable, dos pasadas ≈ desenfoque suave
    for (let y = 0; y < H; y++) { let acc = 0; const r0 = y * W; for (let x = -R; x < W; x++) { if (x + R < W) acc += A[r0 + x + R]; if (x - R - 1 >= 0) acc -= A[r0 + x - R - 1]; if (x >= 0) tmp[r0 + x] = acc; } }
    for (let x = 0; x < W; x++) { let acc = 0; for (let y = -R; y < H; y++) { if (y + R < H) acc += tmp[(y + R) * W + x]; if (y - R - 1 >= 0) acc -= tmp[(y - R - 1) * W + x]; if (y >= 0) A[y * W + x] = acc; } } } };
  for (const A of S) box(A);
  for (let j = 0, i = 0; j < N; j++, i += 4) { const k = m[j]; if (k <= 0 || S[3][j] < 1e-3) continue; for (let c = 0; c < 3; c++) a[i + c] += (S[c][j] / S[3][j] - a[i + c]) * k; }
  cx.putImageData(d, 0, 0); const tex = new THREE.CanvasTexture(cv); tex.flipY = map.flipY; tex.colorSpace = THREE.SRGBColorSpace; tex.channel = map.channel; tex.anisotropy = map.anisotropy; return tex;
}
{
  // (las «bujías» de la torre son bombillas eléctricas «que tanto se asemejaban a bujías» — tools/personajes.md —: no tiemblan)
  const FIRE = /llama|bujia|fuego|brasa/i, NOFIRE = /fisura|cielo|ventana|haz|pantalla|lampara|vidrio|luz_bujias|bombilla/i;
  world.traverse(o => { if (o.isMesh && o.material && o.material.isMeshBasicMaterial && FIRE.test(o.name) && !NOFIRE.test(o.name)) addFlameMesh(o); });
  // faroles Meshy: globo de vidrio semitransparente, mechero y llama propia
  const texCache = {}, ac = dyn.altar_central ? new THREE.Box3().setFromObject(dyn.altar_central).getCenter(new THREE.Vector3()) : null;
  for (const p of PROPS) { const cfg = p.llama; if (!cfg) continue; const h = scene.getObjectByName("prop_" + p.id); if (!h) continue; h.updateMatrixWorld(true);
    const vc = Object.assign({ y: [-1e9, 1e9], r: [0, 1e9], area: 0.05 }, cfg.vidrio || {}), meshes = []; h.traverse(o => { if (o.isMesh && o.geometry.index && o.material && o.material.map) meshes.push(o); });
    for (const o of meshes) { try {
      const g = o.geometry, P = g.attributes.position, I = g.index.array, n = P.count, nt = I.length / 3;
      // islas UV (el GLB parte los vértices en las costuras): el globo son las islas grandes casi enteras dentro de llama.vidrio
      const par = Int32Array.from({ length: n }, (_, i) => i), f = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
      for (let t = 0; t < nt; t++) { const a = f(I[3 * t]); par[f(I[3 * t + 1])] = a; par[f(I[3 * t + 2])] = a; }
      const tri = new Int32Array(nt), isl = new Map(), X = (i) => P.getX(i), Y = (i) => P.getY(i), Z = (i) => P.getZ(i);
      for (let t = 0; t < nt; t++) { const a = I[3 * t], b = I[3 * t + 1], c = I[3 * t + 2];
        const ux = X(b) - X(a), uy = Y(b) - Y(a), uz = Z(b) - Z(a), wx = X(c) - X(a), wy = Y(c) - Y(a), wz = Z(c) - Z(a), ar = 0.5 * Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx);
        const cy = (Y(a) + Y(b) + Y(c)) / 3, r = Math.hypot((X(a) + X(b) + X(c)) / 3, (Z(a) + Z(b) + Z(c)) / 3), inside = cy >= vc.y[0] && cy <= vc.y[1] && r >= vc.r[0] && r <= vc.r[1];
        const k = f(a); tri[t] = k; let e = isl.get(k); if (!e) isl.set(k, e = { A: 0, In: 0 }); e.A += ar; if (inside) e.In += ar; }
      const glassIsl = new Set(); for (const [k, e] of isl) if (e.A >= vc.area && e.In >= 0.95 * e.A) glassIsl.add(k);
      if (!glassIsl.size) { console.warn("farol sin vidrio", p.id); continue; }
      const gi = [], bi = []; for (let t = 0; t < nt; t++) (glassIsl.has(tri[t]) ? gi : bi).push(I[3 * t], I[3 * t + 1], I[3 * t + 2]);
      const mk = (arr) => { const ng = new THREE.BufferGeometry(); for (const k in g.attributes) ng.setAttribute(k, g.attributes[k]); ng.setIndex(arr); ng.computeBoundingSphere(); ng.computeBoundingBox(); return ng; };
      o.geometry = mk(bi);
      if (texCache[p.file] === undefined) { texCache[p.file] = o.material.map; try { texCache[p.file] = glassTexture(o.material.map, cfg.umbral ?? 0.5); } catch (e) { console.warn("vidrio del farol", p.id, e); } }
      // vidrio algo ahumado y sin luces (la del farol está dentro y lo quemaba a blanco): oscurece lo que se ve detrás, así la llama destaca,
      // y toma un poco del color de la llama según su brillo (flamesTick)
      const gm = new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(cfg.tinte ?? 0.35), map: texCache[p.file], transparent: true, opacity: cfg.opacidad ?? 0.4, depthWrite: false, side: THREE.DoubleSide });
      gm.userData.lkGlow = true;   // look.js no lo trata como llama ni lo aviva
      const glass = new THREE.Mesh(mk(gi), gm); glass.name = "prop_" + p.id + "_vidrio"; glass.renderOrder = 2; o.add(glass);
      // mechero: plato que cierra el fondo del globo (el GLB lo deja abierto) y boquilla; encima, la llama
      const ws = new THREE.Vector3(); o.getWorldScale(ws); const u = 1 / ws.y, yb = cfg.base ?? vc.y[0], dark = toonMaterial("farol_mechero", new THREE.Color(0x4a3f33));
      const plato = new THREE.Mesh(new THREE.CylinderGeometry(cfg.plato ?? 0.12, cfg.plato ?? 0.12, 0.006 * u, 24), dark); plato.position.y = yb - 0.003 * u;
      const boca = new THREE.Mesh(new THREE.CylinderGeometry(0.011 * u, 0.014 * u, 0.014 * u, 16), dark); boca.position.y = yb + 0.007 * u; plato.name = boca.name = "prop_" + p.id + "_mechero"; o.add(plato, boca);
      const fg = flameGeo((cfg.alto ?? 0.055) * u, (cfg.ancho ?? 0.02) * u); fg.translate(0, yb + 0.0145 * u, 0);
      // la llama se pinta después del vidrio (transparente, renderOrder 3, pero sin mezcla: sustituye el color) para que el vidrio no la
      // apague; el armazón opaco la sigue tapando por profundidad. Por eso look.js no la recoge: se le dan aquí su color y su marca de fuego.
      const fc = new THREE.Color(cfg.color || "#ffb060"); fc.g = Math.min(fc.g, fc.r / 1.6); fc.b = Math.min(fc.b, fc.r * 0.25); if (LOOK.patchMaterial) fc.multiplyScalar(3.2);
      const fmat = new THREE.MeshBasicMaterial({ color: fc, vertexColors: true, side: THREE.DoubleSide, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
        blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor });
      fmat.userData.lkGlow = true; if (LOOK.patchMaterial) { fmat.userData.lkFire = true; fmat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <dithering_fragment>", "#include <dithering_fragment>\n  gl_FragColor.a = 0.0; // marca de llama (paint.js)"); }; fmat.customProgramCacheKey = () => "farolLlama"; }
      const fm = new THREE.Mesh(fg, fmat); fm.name = "prop_" + p.id + "_llama"; fm.renderOrder = 3; o.add(fm);
      const F = addFlameMesh(fm, { A: 0.75 });   // tras el vidrio: más quieta que una vela al aire
      if (F) FLAMES.lanterns.push({ id: p.id, F, gm, c0: gm.color.clone(), warm: new THREE.Color(cfg.color || "#ffb060"), glow: cfg.brillo ?? 0.15, dAltar: ac ? F.cl[0].wb.distanceTo(ac) : 1e9 });
    } catch (e) { console.warn("llama del farol", p.id, e); } } }
  // la corriente del pasadizo bajo el altar agita el farol más cercano (≤ 3 m): algo antes de apartarlo, mucho más después
  const nearL = FLAMES.lanterns.reduce((b, L) => (L.dAltar < 3 && (!b || L.dAltar < b.dAltar) ? L : b), null);
  if (nearL) for (const c of nearL.F.cl) { c.near = true; c.L = 1.8; c.k = () => (altarMoved ? 1.8 : 1.3); }   // se inclina con la corriente
  // luces con parpadeo: su intensidad sale del factor de las llamas que tiene a menos de 1,3 m; si no hay, de la llama más cercana (y sus
  // vecinas) si está a menos de 3 m (luces de relleno de un hogar o de un farol). Las demás no tienen llama visible: parpadeo propio.
  for (const l of lights) { const fl = l.userData.flicker; if (!fl) continue; const all = [];
    for (const F of FLAMES.list) for (const c of F.cl) all.push([c.wb.distanceTo(l.position), c]);
    let cl = all.filter(x => x[0] < 1.3).map(x => x[1]); const dmin = all.reduce((m, x) => Math.min(m, x[0]), 1e9);
    if (!cl.length && dmin < 3) cl = all.filter(x => x[0] < dmin + 0.6).map(x => x[1]);
    if (cl.length) { l.userData.llamas = cl.length; FLAMES.lights.push({ l, cl, fl0: fl, draft: cl.some(c => c.near) }); } }
}
function flamesTick(t) {
  const cam = camera.position;
  for (const F of FLAMES.list) {
    for (const c of F.cl) {   // factor de parpadeo de cada llama (también de las que no se ven: lo usa su luz)
      if (c.ember) { c.f = 0.65 * vnoise(t * 0.7 + c.s) + 0.35 * vnoise(t * 2.3 + c.s * 1.9); c.br = 1 + 0.3 * c.f; continue; }
      const gu = 0.5 + 0.5 * vnoise(t * 0.3 + c.s * 3.1); c.a = c.A * (c.k ? c.k() : 1) * (0.55 + 1.1 * gu * gu * gu);   // de vez en cuando, una racha
      c.f = flick(t, c.s, c.w, c.a); c.br = 1 + 0.07 * c.f; }
    const o = F.o; if (!o.visible || (o.parent && !o.parent.visible) || F.wc.distanceToSquared(cam) > 3600) continue;   // a más de 60 m no se distingue
    const p0 = F.p0, pa = F.PA.array, c0 = F.c0, ca = F.CA.array;
    for (const c of F.cl) { const v = c.v, br = c.br;
      if (c.ember) { for (let q = 0; q < v.length; q++) { const j = 3 * v[q]; ca[j] = c0[j] * br; ca[j + 1] = c0[j + 1] * br; ca[j + 2] = c0[j + 2] * br; } continue; }
      const s = c.s, w = c.w, a = c.a, f = c.f;
      const sy = 1 + 0.05 * f + a * 0.015 * vnoise(t * 23 * w + s * 2.2), sx = 1 - 0.03 * f;   // al avivarse, más alta y estrecha
      const lx = a * c.L * (0.035 * vnoise(t * 2.5 * w + s * 4.4) + 0.025 * vnoise(t * 8 * w + s * 2.9)), lz = a * c.L * (0.035 * vnoise(t * 2.7 * w + s * 6.1) + 0.025 * vnoise(t * 8.6 * w + s * 6.7));   // se inclina (~0,5 y ~1,6 Hz; la base no se mueve)
      const bx = c.b[0], by = c.b[1], bz = c.b[2], ih = 1 / (0.35 * c.h);
      for (let q = 0; q < v.length; q++) { const j = 3 * v[q], dy = p0[j + 1] - by, kx = 1 + (sx - 1) * Math.min(1, dy * ih);   // el ancho cambia arriba, no en la base
        pa[j] = bx + (p0[j] - bx) * kx + lx * dy; pa[j + 1] = by + dy * sy; pa[j + 2] = bz + (p0[j + 2] - bz) * kx + lz * dy;
        ca[j] = c0[j] * br; ca[j + 1] = c0[j + 1] * br; ca[j + 2] = c0[j + 2] * br; }
    }
    F.PA.needsUpdate = true; F.CA.needsUpdate = true;
  }
  // luz de cada llama: el mismo factor (sumado y normalizado si son varias: un hogar parpadea como el conjunto de sus llamas)
  for (const S of FLAMES.lights) { let n = 0; for (const c of S.cl) n += c.f; n /= Math.sqrt(S.cl.length);
    const fl = S.draft && altarMoved ? Math.min(0.9, S.fl0 * 1.5) : S.fl0; S.l.userData.flicker = fl;   // el farol del altar, con la corriente: 0,6 → 0,9
    S.l.intensity = S.l.userData.base * (1 + fl * 0.4 * Math.tanh(n)); }   // tanh: satura suave (±40 %·flicker como mucho)
  // el globo del farol brilla con su llama
  for (const L of FLAMES.lanterns) { const b = L.F.cl[0].br; L.gm.color.copy(L.warm).multiplyScalar(L.glow * b * b * b).add(L.c0); }
}

// ---------- módulo de aspecto ----------
const LOOK_CTX = { THREE, renderer, scene, camera, paint, sky, skyMat, hemi, sun, ambient, torch, lights, world, grad, ZONE_FOG: null, ZONE_AMB: null, toonMaterial, texFor, player: null };
// ---------- huesos (mar de huesos, G2) ----------
if (!CRIAT.replacesBones) {
  const bone = new THREE.CapsuleGeometry(0.03, 0.24, 3, 6); const skull = new THREE.SphereGeometry(0.1, 8, 6); skull.scale(1, 0.85, 1.15);
  const mat = new THREE.MeshToonMaterial({ color: 0xd9cfb6, gradientMap: grad, map: texFor("hueso") });
  const N = 9000, NS = 1600;
  const bones = new THREE.InstancedMesh(bone, mat, N), skulls = new THREE.InstancedMesh(skull, mat, NS);
  const dummy = new THREE.Object3D();
  const excl = [[-7, 7, 75, 85], [45, 55, 71, 78], [-22, 2, 102, 108]];
  const pits = [[56, 48, 4.5], [62, 60, 4.5], [58, 96, 4.5], [66, 108, 4.5], [20, 118, 4.5], [48, 118, 4.5], [-14, 80, 4.5], [-20, 60, 4.5], [64, 80, 4.5], [8, 120, 4.5], [40, 120, 4.5], [-8, 118, 4.5]];
  const ok = (x, z) => !excl.some(e => x > e[0] - 1 && x < e[1] + 1 && z > e[2] - 1 && z < e[3] + 1) && !pits.some(p => (x - p[0]) ** 2 + (z - p[1]) ** 2 < (p[2] + 0.5) ** 2) && !((x - 36) ** 2 + (z - 56) ** 2 < 10 * 10 && Math.random() < 0.6);
  let i = 0; while (i < N) { const x = -26 + Math.random() * 96, z = 22 + Math.random() * 104; if (!ok(x, z)) continue; const d = Math.hypot(x + 14, z - 46); const density = Math.min(1, 0.35 + 0.9 / (1 + d / 30)); if (Math.random() > density) continue; dummy.position.set(x, -39.85 + Math.random() * 0.25 + (Math.random() < 0.08 ? 0.3 : 0), z); dummy.rotation.set(Math.random() * 0.6 - 0.3 + (Math.random() < 0.5 ? Math.PI / 2 : 0), Math.random() * Math.PI, Math.random() * 0.4); dummy.scale.setScalar(0.6 + Math.random() * 0.7); dummy.updateMatrix(); bones.setMatrixAt(i++, dummy.matrix); }
  i = 0; while (i < NS) { const x = -26 + Math.random() * 96, z = 22 + Math.random() * 104; if (!ok(x, z)) continue; if (Math.random() > 0.5) continue; dummy.position.set(x, -39.82, z); dummy.rotation.set(Math.random() * 0.5, Math.random() * Math.PI * 2, Math.random() * 0.5); dummy.scale.setScalar(0.8 + Math.random() * 0.5); dummy.updateMatrix(); skulls.setMatrixAt(i++, dummy.matrix); }
  // montaña de huesos de Negrito y escalera bajo el altar y rim de los pozos
  bones.instanceMatrix.needsUpdate = true; skulls.instanceMatrix.needsUpdate = true; scene.add(bones, skulls);
  const st = new THREE.InstancedMesh(bone, mat, 700), sk2 = new THREE.InstancedMesh(skull, mat, 140);
  for (let k = 0; k < 700; k++) { const t = Math.random(); const x = -18 + (-22 + 18) * t + (Math.random() - 0.5) * 1.3, y = -12 + (-16.5 + 12) * t + 0.05 + Math.random() * 0.12, z = 12 + (Math.random() - 0.5) * 1.4; dummy.position.set(x, y, z); dummy.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3); dummy.scale.setScalar(0.8 + Math.random() * 0.7); dummy.updateMatrix(); st.setMatrixAt(k, dummy.matrix); }
  for (let k = 0; k < 140; k++) { const t = Math.random(); const x = -18 + (-22 + 18) * t + (Math.random() - 0.5) * 1.3, y = -12 + (-16.5 + 12) * t + 0.12, z = 12 + (Math.random() - 0.5) * 1.3; dummy.position.set(x, y, z); dummy.rotation.set(Math.random() * 1, Math.random() * 6, Math.random() * 1); dummy.scale.setScalar(0.9); dummy.updateMatrix(); sk2.setMatrixAt(k, dummy.matrix); }
  scene.add(st, sk2);
}

// ---------- ratas (sombras que corren por la base de los muros) ----------
const rats = (() => {
  const geo = new THREE.SphereGeometry(0.11, 7, 5); geo.scale(2.2, 0.8, 1); const mat = new THREE.MeshBasicMaterial({ color: 0x15110e });
  const N = 64; const m = new THREE.InstancedMesh(geo, mat, N); m.frustumCulled = false; scene.add(m);
  // caminos: [centro x, y, z, radio] círculo; o segmentos
  const paths = [
    { kind: "circle", c: [-20, 15.1, -12], r: 5.2, zone: "L3" }, { kind: "rect", x0: -12.6, x1: 12.6, z0: -10.6, z1: 10.6, y: 0.1, zone: "L1" },
    { kind: "rect", x0: -27.6, x1: -8.4, z0: 2.4, z1: 21.6, y: -11.9, zone: "L4" }, { kind: "rect", x0: -17.6, x1: -6.4, z0: -5.6, z1: 5.6, y: 7.6, zone: "L2" },
    { kind: "rect", x0: 298.2, x1: 301.8, z0: -1.8, z1: 1.8, y: 0.1, zone: "L8" },
  ];
  const state = Array.from({ length: N }, (_, i) => ({ p: paths[i % paths.length], t: Math.random(), speed: (0.05 + Math.random() * 0.09) * (Math.random() < 0.5 ? 1 : -1), hide: Math.random() * 4 }));
  const dummy = new THREE.Object3D();
  return { mesh: m, update(dt, zone, intensity) { let idx = 0; for (const s of state) { s.t += s.speed * dt * (0.7 + intensity); s.hide -= dt; if (s.hide < 0) { s.hide = 2 + Math.random() * 5; s.speed *= Math.random() < 0.3 ? -1 : 1; }
      let x, y, z, ang; const p = s.p; const vis = p.zone === zone && intensity > 0 && s.hide > 1.2;
      if (p.kind === "circle") { const a = s.t * Math.PI * 2; x = p.c[0] + Math.cos(a) * p.r; z = p.c[2] - Math.sin(a) * p.r; y = p.c[1]; ang = -a + Math.PI / 2; }
      else { const per = 2 * (p.x1 - p.x0 + p.z1 - p.z0); let d = ((s.t % 1) + 1) % 1 * per; const w = p.x1 - p.x0, h = p.z1 - p.z0; if (d < w) { x = p.x0 + d; z = p.z0; ang = 0; } else if (d < w + h) { x = p.x1; z = p.z0 + d - w; ang = Math.PI / 2; } else if (d < 2 * w + h) { x = p.x1 - (d - w - h); z = p.z1; ang = Math.PI; } else { x = p.x0; z = p.z1 - (d - 2 * w - h); ang = -Math.PI / 2; } y = p.y; }
      dummy.position.set(x, vis ? y : -500, z); dummy.rotation.set(0, ang, 0); dummy.scale.setScalar(vis ? 1 : 0.001); dummy.updateMatrix(); m.setMatrixAt(idx++, dummy.matrix); } m.instanceMatrix.needsUpdate = true; } };
})();
if (CRIAT.replacesRats) rats.mesh.visible = false;

// ---------- Negrito ----------
// Decisión del usuario (28 nov): Negrito no se puede animar con calidad realista (ni hay modelo animado ni bastaría un ciclo hecho a
// mano), así que YA NO SIGUE AL JUGADOR NI ANDA (se quitó el updateCat de seguir/andar/arañar; copia previa: js/main.pre_negrito2.js).
// Queda QUIETO, a escala real, solo donde lo pone el cuento:
//  · torre (L3): dormido y enroscado A LO ANCHO sobre la colcha, al pie de la cama («con el venerable gato en su habitual lugar a mis
//    pies»), la cara hacia la habitación. Modelo Meshy gato_tumbado en negro pardo liso, sin su textura atigrada (los ojos cerrados).
//  · cripta (L4): agazapado ante la cara este del gran altar (z 11,8, a 1 m del farol NE), con el hocico en la junta del zócalo con el
//    teselado: la rendija de la corriente que hace oscilar la llama (lámina 05: «Negrito araña la base del gran altar»). Es
//    assets/negrito.glb (ojos ámbar) con una postura agazapada hecha al cargar deformando la malla (patas recogidas, la delantera más
//    baja, cabeza gacha). Al apartarse el altar queda igual, asomado al borde del hueco (el altar se desliza hacia el norte sin rozarlo).
// Movimiento mínimo: respiración; nunca se desplaza. Se asienta con rayos contra la malla VISIBLE de su zona (bajo cada pata, o bajo
// toda la huella del enroscado) y se inclina lo justo para que no se hunda ni flote. QA: exham.catState.sitios (contacto por sitio).
const cat = new THREE.Group(); cat.name = "negrito"; scene.add(cat);
const catState = { mode: "quieto", hidden: false, sitios: {} }; // (tools/qa/parpadeo*.py ocultan exham.cat)
const NEGRITOS = [];
{
  const _rc = new THREE.Raycaster(), _ro = new THREE.Vector3(), _rd = new THREE.Vector3();
  const ss = (e0, e1, x) => { const k = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return k * k * (3 - 2 * k); };
  // primer impacto contra una superficie visible y opaca del grupo (sin vidrio, haces, calcos, llamas ni materiales sin luz)
  function visHit(grp, o, d, far) {
    _rc.set(_ro.copy(o), _rd.copy(d).normalize()); _rc.far = far;
    for (const h of _rc.intersectObject(grp, true)) {
      const ob = h.object, m = ob.material;
      if (!ob.isMesh || !m || Array.isArray(m) || m.visible === false || m.transparent || m.isMeshBasicMaterial || /haz|luz_|decal|vidrio|llama|fuego|negrito/i.test(ob.name)) continue;
      return h;
    }
    return null;
  }
  const visDown = (grp, x, y0, z, far = 1.5) => { const h = visHit(grp, new THREE.Vector3(x, y0, z), new THREE.Vector3(0, -1, 0), far); return h ? h.point.y : null; };
  // una sola geometría por GLB, en el espacio del modelo, con normales
  function geoOf(g) {
    g.scene.updateMatrixWorld(true); let geo = null, mat = null;
    g.scene.traverse(o => { if (!o.isMesh || geo) return; geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld); mat = o.material; });
    if (geo && !geo.attributes.normal) geo.computeVertexNormals();
    return { geo, mat };
  }
  // base en y = 0, centrado en XZ y a tamaño real (S = factor de escala)
  function normaliza(geo, S) {
    geo.computeBoundingBox(); const b = geo.boundingBox, c = b.getCenter(new THREE.Vector3());
    geo.translate(-c.x, -b.min.y, -c.z); geo.scale(S, S, S); geo.computeBoundingBox(); geo.computeBoundingSphere(); return geo;
  }
  // negrito.glb (gato andando, 0,76 de alto con la cola; eje del cuerpo en XZ (−0,681; 0,733) hacia la cabeza, centro (−0,122; 0,014)):
  // agazapado. Patas recogidas (la delantera más), cabeza gacha 25° sobre el cuello y la cola, que iba enhiesta, tendida hacia atrás
  // (como en la lámina 05); las almohadillas no se mueven (siguen en y = 0).
  function agazapar(geo) {
    const P = geo.attributes.position, N = geo.attributes.normal; geo.computeBoundingBox(); const y0 = geo.boundingBox.min.y;
    const AX = -0.68074, AZ = 0.73252, CX = -0.1218, CZ = 0.0137, HB = 0.29, DF = 0.15, DR = 0.08, TH = 0.44, A0 = 0.22, H0 = 0.47;
    const TT = -1.6, AT = -0.52, HT = 0.42; // cola: giro y arranque (ya agazapado)
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), a = (x - CX) * AX + (z - CZ) * AZ, h = y - y0;
      const d = DR + (DF - DR) * ss(-0.25, 0.10, a), u = Math.min(1, Math.max(0, h / HB));
      const k = Math.max(0.12, 1 - d * 6 * u * (1 - u) / HB); // dy'/dy en las patas (para las normales)
      const wt = ss(-0.50, -0.56, a) * ss(0.36, 0.44, h), p0 = wt > 0 ? AT : A0, q0 = wt > 0 ? HT : H0;
      const ang = TH * ss(0.20, 0.34, a) + TT * wt, c = Math.cos(ang), s = Math.sin(ang);
      const da = a - p0, dh = (h - d * ss(0, HB, h)) - q0, na = p0 + da * c + dh * s, nh = q0 - da * s + dh * c;
      P.setXYZ(i, x + AX * (na - a), y0 + nh, z + AZ * (na - a));
      if (N) { let nx = N.getX(i), ny = N.getY(i) / k, nz = N.getZ(i); const nA = nx * AX + nz * AZ, nA2 = nA * c + ny * s; ny = -nA * s + ny * c;
        nx += AX * (nA2 - nA); nz += AZ * (nA2 - nA); const L = Math.hypot(nx, ny, nz) || 1; N.setXYZ(i, nx / L, ny / L, nz / L); }
    }
    P.needsUpdate = true; if (N) N.needsUpdate = true;
    geo.rotateY(0.7486); // la cabeza a +Z local
    return geo;
  }
  // ojos ámbar: máscara de emisión con solo los píxeles amarillos de la textura (el pelaje y el rosa de orejas y nariz no brillan)
  function mascaraOjos(map) {
    try {
      const W = 1024, cv = document.createElement("canvas"); cv.width = cv.height = W; const cx = cv.getContext("2d", { willReadFrequently: true });
      cx.drawImage(map.image, 0, 0, W, W); const im = cx.getImageData(0, 0, W, W), p = im.data;
      for (let i = 0; i < p.length; i += 4) { const r = p[i], g = p[i + 1], b = p[i + 2]; if (!(r > 110 && g > 80 && b < 0.55 * g && r - b > 70)) { p[i] = p[i + 1] = p[i + 2] = 0; } }
      cx.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(cv); t.flipY = map.flipY; t.colorSpace = THREE.SRGBColorSpace; return t;
    } catch (e) { return null; }
  }
  // asienta un modelo: rayos hacia abajo en los puntos de apoyo (locales), ajuste de inclinación (cabeceo y alabeo, ±0,1 rad) y altura;
  // devuelve el contacto (residuo por punto: > 0 = el suelo queda por encima del apoyo → se hundiría; < 0 = flota).
  // r > 0 (apoyo rígido: almohadillas sobre losas): cada apoyo toma la losa más alta bajo un círculo de radio r (una junta no lo
  // hunde) y la altura se fija para que ninguna almohadilla entre en la piedra. r = 0 (blando: la colcha): media del plano − «hunde».
  function asienta(holder, grp, apoyos, y0, hunde = 0, r = 0) {
    holder.updateMatrixWorld(true); const yaw = holder.rotation.y, cy = Math.cos(yaw), sy = Math.sin(yaw);
    const pts = []; for (const [lx, lz] of apoyos) { const wx = holder.position.x + lx * cy + lz * sy, wz = holder.position.z - lx * sy + lz * cy; let g = null;
      for (const [ox, oz] of r > 0 ? [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]] : [[0, 0]]) { const v = visDown(grp, wx + ox, y0, wz + oz, 2.5); if (v !== null && (g === null || v > g)) g = v; }
      if (g !== null) pts.push({ lx, lz, g }); }
    if (pts.length < 3) return { ok: false, n: pts.length };
    // plano g = A + B·lx + C·lz (mínimos cuadrados en el marco local del gato)
    let n = pts.length, sx = 0, sz = 0, sg = 0, sxx = 0, szz = 0, sxz = 0, sxg = 0, szg = 0;
    for (const p of pts) { sx += p.lx; sz += p.lz; sg += p.g; sxx += p.lx * p.lx; szz += p.lz * p.lz; sxz += p.lx * p.lz; sxg += p.lx * p.g; szg += p.lz * p.g; }
    const mx = sx / n, mz = sz / n, mg = sg / n, vxx = sxx / n - mx * mx, vzz = szz / n - mz * mz, vxz = sxz / n - mx * mz, vxg = sxg / n - mx * mg, vzg = szg / n - mz * mg;
    const det = vxx * vzz - vxz * vxz; let B = 0, C = 0; if (Math.abs(det) > 1e-9) { B = (vxg * vzz - vzg * vxz) / det; C = (vzg * vxx - vxg * vxz) / det; }
    const pitch = Math.max(-0.1, Math.min(0.1, Math.atan(-C))), roll = Math.max(-0.1, Math.min(0.1, Math.atan(B)));
    holder.rotation.order = "YXZ"; holder.rotation.x = pitch; holder.rotation.z = roll;
    // altura: el apoyo i queda en y + (−sin(pitch)·lz + sin(roll)·lx); se cuadra con la media de los suelos y se hunde «hunde» m
    let acc = 0, top = -Infinity; for (const p of pts) { const v = p.g - (-Math.sin(pitch) * p.lz + Math.sin(roll) * p.lx); acc += v; top = Math.max(top, v); }
    holder.position.y = (r > 0 ? top : acc / n) - hunde;
    const res = pts.map(p => +(p.g - (holder.position.y - Math.sin(pitch) * p.lz + Math.sin(roll) * p.lx)).toFixed(4));
    return { ok: true, n, pitch: +pitch.toFixed(4), roll: +roll.toFixed(4), y: +holder.position.y.toFixed(4), min: Math.min(...res), max: Math.max(...res), res };
  }
  const zona = id => ZONES.find(z => z.id === id && z._grp);

  // 1) cripta: agazapado ante la base del altar
  try {
    const Zc = zona("cripta"), grp = Zc ? Zc._grp : world;
    const g = await loadGLB("assets/negrito.glb"); const { geo: g0, mat: src } = geoOf(g);
    const geo = normaliza(agazapar(g0), 0.5); // 0,5: unos 0,50 m del hocico a la grupa y 0,30 m a la cruz de pie (gato macho grande)
    const map = src && src.map ? src.map : null; if (map) map.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshToonMaterial({ color: 0xf6e8d8, gradientMap: grad, map }); // el pelaje del modelo es negro algo azulado: un punto cálido
    const em = map ? mascaraOjos(map) : null; if (em) { m.emissive = new THREE.Color(0xffd27a); m.emissiveMap = em; m.emissiveIntensity = 0.6; }
    if (LOOK.patchMaterial) { try { LOOK.patchMaterial(m, "negrito"); } catch (e) {} }
    const mesh = new THREE.Mesh(geo, m); mesh.name = "negrito_cripta_malla";
    const holder = new THREE.Group(); holder.name = "negrito_cripta"; holder.add(mesh); cat.add(holder);
    // apoyos: las cuatro almohadillas (vértices a menos de 1,2 cm del suelo, agrupados por cercanía: anda casi en línea)
    const P = geo.attributes.position, cl = []; geo.computeBoundingBox(); const bb = geo.boundingBox;
    for (let i = 0; i < P.count; i++) { if (P.getY(i) > 0.012) continue; const x = P.getX(i), z = P.getZ(i); let c = cl.find(c => Math.hypot(c[0] / c[2] - x, c[1] / c[2] - z) < 0.05); if (!c) cl.push(c = [0, 0, 0]); c[0] += x; c[1] += z; c[2]++; }
    const apoyos = cl.filter(v => v[2] > 8).map(v => [v[0] / v[2], v[1] / v[2]]);
    // cara del zócalo: rayos horizontales hacia el oeste a 3, 8 y 13 cm del suelo en la franja del gato
    // z 11,80: el tramo de la cara este libre de los huesos de la escalera (criaturas.js, región «escalera» de huesos2_plan.json,
    // que asoman del contorno del altar en z 11,1–11,7 y 12,1–12,7); a 11,45 el gato se metía entre un cráneo, un fémur y una tibia
    const Z0 = 11.80, FL = -12.0; let faceX = -16.66;
    { let best = -Infinity; for (const dz of [-0.12, 0, 0.12]) for (const dy of [0.03, 0.08, 0.13]) { const h = visHit(grp, new THREE.Vector3(-15.2, FL + dy, Z0 + dz), new THREE.Vector3(-1, 0, 0), 3); if (h && /altar/.test(h.object.name)) best = Math.max(best, h.point.x); } if (best > -Infinity) faceX = best; }
    holder.rotation.y = -Math.PI / 2; // cabeza (+Z local) hacia −X: de cara al altar
    holder.position.set(faceX + 0.012 + bb.max.z, FL, Z0); // el punto más adelantado (bigotes incluidos) a 1,2 cm de la piedra
    const c = asienta(holder, grp, apoyos, FL + 0.4, 0.002, 0.016); // 2 mm de asiento en la piedra (sin rendija de luz bajo las almohadillas)
    NEGRITOS.push({ id: "cripta", holder, zona: Zc, f: 3.4, fase: 0.7, amp: 0.010 });
    catState.sitios.cripta = { pos: holder.position.toArray().map(v => +v.toFixed(3)), faceX: +faceX.toFixed(3), contacto: c };
  } catch (e) { console.warn("negrito cripta", e); }

  // 2) torre: dormido al pie de la cama (torre_cama.py: BED_C = (−20,3; −11,85) corrido 0,11 m hacia +u; pie hacia el sureste)
  try {
    const Zt = zona("torre"), grp = Zt ? Zt._grp : world;
    const g = await loadGLB("assets/props/gato_tumbado.glb"); const { geo: g0, mat: src } = geoOf(g);
    g0.computeBoundingBox(); const geo = normaliza(g0, 0.5 / (g0.boundingBox.max.x - g0.boundingBox.min.x)); // 0,50 m de largo enroscado
    const map = src && src.map ? src.map : null; if (map) map.colorSpace = THREE.SRGBColorSpace;
    const ao = texLoader.load("assets/props/ao/gato_tumbado_ao.png"); ao.flipY = false;
    // sin la textura atigrada (teñida salía negro puro, una mancha sin volumen bajo el dosel): negro pardo liso; el sombreado del
    // gradiente y la oclusión dibujan el enroscado y la cabeza
    const m = new THREE.MeshToonMaterial({ color: 0x45403b, gradientMap: grad, aoMap: ao, aoMapIntensity: 0.9 });
    if (LOOK.patchMaterial) { try { LOOK.patchMaterial(m, "negrito"); } catch (e) {} }
    const mesh = new THREE.Mesh(geo, m); mesh.name = "negrito_torre_malla";
    const holder = new THREE.Group(); holder.name = "negrito_torre"; holder.add(mesh); cat.add(holder);
    const FD = [0.616, 0.788], SD = [0.788, -0.616], BC = [-20.3 + SD[0] * 0.11, -11.85 + SD[1] * 0.11], T = 0.6, U = 0.06;
    holder.rotation.y = Math.atan2(SD[1] * -1, SD[0]); // cabeza (+X local) hacia +u (el lado de la puerta); la cara (+Z local) hacia el pie
    holder.position.set(BC[0] + SD[0] * U + FD[0] * T, 15.8, BC[1] + SD[1] * U + FD[1] * T);
    // huella: elipse de 0,46 × 0,36 m (los rayos salen de 1,5 m sobre el suelo de la torre, por debajo del cielo de la cama)
    const apoyos = []; for (const fx of [-0.21, -0.1, 0, 0.1, 0.21]) for (const fz of [-0.16, -0.08, 0, 0.08, 0.16]) if ((fx / 0.23) ** 2 + (fz / 0.18) ** 2 <= 1) apoyos.push([fx, fz]);
    const c = asienta(holder, grp, apoyos, 16.6, 0.012); // se hunde 1,2 cm en el plumón
    NEGRITOS.push({ id: "torre", holder, zona: Zt, f: 2.0, fase: 2.1, amp: 0.014 });
    catState.sitios.torre = { pos: holder.position.toArray().map(v => +v.toFixed(3)), contacto: c };
  } catch (e) { console.warn("negrito torre", e); }
}
// respiración (sin desplazamientos) y visibilidad con su zona
function updateCat(dt, t) {
  for (const n of NEGRITOS) {
    n.holder.visible = !n.zona || n.zona._grp.visible !== false; if (!n.holder.visible) continue;
    const b = Math.sin(t * n.f + n.fase); n.holder.scale.set(1 + n.amp * 0.45 * b, 1 + n.amp * b, 1 + n.amp * 0.45 * b);
  }
}

// ---------- jugador ----------
const controls = new PointerLockControls(camera, document.body);
// requestPointerLock() devuelve una promesa en Chrome y la rechaza si el documento no puede bloquear el puntero (ventana sin foco,
// sin ventana, iframe): sin este catch, cada entrada dejaba un error no capturado en la consola. El recorrido sigue igual.
controls.lock = function () { try { const r = this.domElement.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) {} };
controls.minPolarAngle = 0.12; controls.maxPolarAngle = Math.PI - 0.12; // ±83°: sin volteo al mirar en vertical
const player = { pos: new THREE.Vector3(70, 1.7, 0), vel: new THREE.Vector3(), eye: 1.7, onGround: true, fallSpeed: 0, level: "L0" };
camera.position.copy(player.pos);
const keys = {}; addEventListener("keydown", e => { keys[e.code] = true; }); addEventListener("keyup", e => { keys[e.code] = false; });
const ray = new THREE.Raycaster(); ray.firstHitOnly = true;
const DOWN = new THREE.Vector3(0, -1, 0);
function groundAt(x, y, z, maxDown = 3.2) { ray.set(new THREE.Vector3(x, y, z), DOWN); ray.far = maxDown; const h = ray.intersectObjects(colliders, false); return h.length ? h[0].point.y : null; }
const _vO = new THREE.Vector3(), _vD = new THREE.Vector3();
function blocked(from, dir, dist) { ray.set(from, dir); ray.far = dist; return ray.intersectObjects(colliders, false).length > 0; }
// rodilla (final, QA a pie): en interiores un peldaño no es un muro. En el caracol de la torre (peldaños en abanico de 0,21 m, huella de
// 0,13–0,3 m) el rayo de rodilla veía dos o tres peldaños por delante (0,62 m) y bloqueaba subiendo por el lado del machón. Si lo que toca
// tiene la huella a una altura que se sube andando (≤ 0,42 m más 0,6 × la distancia), no bloquea: el suelo (peldaño ≤ 0,42 m) y el cilindro
// del cuerpo siguen mandando. Fuera (borde del precipicio, pretiles) no cambia nada.
const _kD = new THREE.Vector3();
function kneeBlocked(from, dir, dist, feet) {
  ray.set(from, dir); ray.far = dist; const h = ray.intersectObjects(colliders, false)[0]; if (!h) return false;
  if (!PELDANO_INT.has(player.level) && player.level !== "L5") return true; // (L5: el pasadizo sube a 56° tras la escalera de huesos)
  // (28-nov, modo ahorro) caracol de la torre (eje −11,15; −8,45; caja de 1,6 m): junto al machón la línea de paso sube a 50–60° y la regla
  // de 0,6 × distancia paraba al que subía pegado a él (se quedaba al final de un peldaño). Dentro de la caja se admiten 1,8 × distancia, y
  // el cilindro invisible del machón (r 0,42) no frena la rodilla: de él se aparta el cuerpo (pushOut). El suelo sigue sin subir > 0,42 m.
  const rc = (player.level === "L2" || player.level === "L3") ? Math.hypot(h.point.x + 11.15, h.point.z + 8.45) : 9;
  if (rc < 0.45) return false;
  const t = groundAt(h.point.x + dir.x * 0.04, feet + 1.45, h.point.z + dir.z * 0.04, 1.5); // desde por encima de un pretil (≤ 1,45 m)
  return t === null || t - feet < 0.05 || t - feet > 0.42 + (rc < 1.5 ? 1.8 : 0.6) * h.distance;
}
// ---- radio del jugador, agacharse y suavizado vertical de la cámara (QA: tools/qa/camara.py · tools/qa/camara_grietas.md) ----
// Antes el jugador era un punto con dos rayos hacia delante (rodilla 0,55 y pecho 1,4 m, 0,45 m): de lado, en esquinas y contra salientes
// a la altura de los ojos la cámara llegaba a 2 mm del muro y el plano near (0,08 m) lo cortaba: se veía a través.
const P_RADIO = 0.3, HEAD_RADIO = 0.22, CAM_RADIO = 0.2, EYE_STAND = 1.7, EYE_MIN = 1.05, UPV = new THREE.Vector3(0, 1, 0);
const PELDANO_INT = new Set(["L1", "L2", "L3", "L4"]), V_ESCALERA = 2.2; // interiores: peldaño ≤ 0,42 m (los de verdad no pasan de 0,41; bancos, asientos de ventana y sofás, 0,45–0,58)
const _pO = new THREE.Vector3(), _pN = new THREE.Vector3();
// 3.ª pasada (28-nov, crítico): los rayos de pushOut (4 alturas × 12 rumbos) no veían las piezas finas que quedan entre ellos (brazos del
// perchero a 1,66 m, cantos de las baldas del estudio, el tapiz de la torre) y el empuje no se comprobaba: en el rincón SE del corredor,
// junto a la puerta principal, el perchero y el cerco empujaban hacia el muro sur (z 2,5, de una sola cara) y el jugador lo cruzaba y caía
// a la ranura de la fachada. Ahora el cuerpo es un CILINDRO vertical (de pies+0,6 hasta el ojo+0,12, lo que ocupa el plano near) contra
// los triángulos casi verticales de la colisión (three-mesh-bvh shapecast), resuelto en varias pasadas (sin temblor en los rincones); un
// rincón más estrecho que el cuerpo no deja avanzar (la penetración nunca crece) y el paso final nunca cruza una cara de colisión.
// La cámara, además, se aparta CAM_RADIO de las piezas visibles sin colisión (libros, flecos del dosel, papeles: camColliders).
const _cyT = [], _cyBox = new THREE.Box3(), _cyInv = new THREE.Matrix4(), _cyV = new THREE.Vector3(), _cyP = new Float64Array(30), _cyQ = new Float64Array(30), _cyO = [0, 0], _cyR = [0, 0];
function cylGather(list, x, z, y0, y1, R, M = 0.45, nyMax = 0.7) { // añade a _cyT los triángulos (mundo) casi verticales que cortan la losa [y0, y1] cerca de (x, z)
  for (const c of list) {
    const bt = c.geometry.boundsTree; if (!bt) continue;
    const mw = c.matrixWorld, e = mw.elements, id = e[12] === 0 && e[13] === 0 && e[14] === 0 && e[0] === 1 && e[5] === 1 && e[10] === 1;
    _cyBox.min.set(x - R - M, y0, z - R - M); _cyBox.max.set(x + R + M, y1, z + R + M); if (!id) _cyBox.applyMatrix4(_cyInv.copy(mw).invert());
    bt.shapecast({ intersectsBounds: b => b.intersectsBox(_cyBox), intersectsTriangle: tri => {
      let ax = tri.a.x, ay = tri.a.y, az = tri.a.z, bx = tri.b.x, by = tri.b.y, bz = tri.b.z, cx = tri.c.x, cy = tri.c.y, cz = tri.c.z;
      if (!id) { _cyV.set(ax, ay, az).applyMatrix4(mw); ax = _cyV.x; ay = _cyV.y; az = _cyV.z; _cyV.set(bx, by, bz).applyMatrix4(mw); bx = _cyV.x; by = _cyV.y; bz = _cyV.z; _cyV.set(cx, cy, cz).applyMatrix4(mw); cx = _cyV.x; cy = _cyV.y; cz = _cyV.z; }
      if (Math.max(ay, by, cy) < y0 || Math.min(ay, by, cy) > y1) return false;
      const ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx - ax, wy = cy - ay, wz = cz - az, nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, nl = Math.hypot(nx, ny, nz);
      if (nl < 1e-12 || Math.abs(ny) > nyMax * nl) return false; // suelos, peldaños, tableros y techos no empujan de lado
      _cyT.push(ax, ay, az, bx, by, bz, cx, cy, cz, nx / nl, nz / nl, R, y0, y1); return false; } });
  }
}
function clipY(src, n, dst, lim, above) { // Sutherland–Hodgman en y: conserva y ≥ lim (above) o y ≤ lim
  let m = 0;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, ay = src[i * 3 + 1], by = src[j * 3 + 1], ia = above ? ay >= lim : ay <= lim, ib = above ? by >= lim : by <= lim;
    if (ia) { dst[m * 3] = src[i * 3]; dst[m * 3 + 1] = ay; dst[m * 3 + 2] = src[i * 3 + 2]; m++; }
    if (ia !== ib) { const t = (lim - ay) / (by - ay); dst[m * 3] = src[i * 3] + (src[j * 3] - src[i * 3]) * t; dst[m * 3 + 1] = lim; dst[m * 3 + 2] = src[i * 3 + 2] + (src[j * 3 + 2] - src[i * 3 + 2]) * t; m++; } }
  return m;
}
function cylPen(k, x, z) { // penetración del cilindro en el triángulo k de _cyT (cortado a su losa, proyectado en planta); _cyO = dirección de salida
  const T = _cyT, R = T[k + 11]; for (let i = 0; i < 9; i++) _cyP[i] = T[k + i];
  let m = clipY(_cyP, 3, _cyQ, T[k + 12], true); if (!m) return 0; m = clipY(_cyQ, m, _cyP, T[k + 13], false); if (!m) return 0;
  let best = Infinity, qx = 0, qz = 0, inside = false;
  for (let i = 0, j = m - 1; i < m; j = i++) {
    const ax = _cyP[j * 3], az = _cyP[j * 3 + 2], ex = _cyP[i * 3] - ax, ez = _cyP[i * 3 + 2] - az, L2 = ex * ex + ez * ez;
    let t = L2 > 1e-12 ? ((x - ax) * ex + (z - az) * ez) / L2 : 0; t = t < 0 ? 0 : (t > 1 ? 1 : t);
    const cx = ax + ex * t, cz = az + ez * t, d2 = (x - cx) * (x - cx) + (z - cz) * (z - cz); if (d2 < best) { best = d2; qx = cx; qz = cz; }
    if ((az > z) !== (az + ez > z) && x < ax + ex * (z - az) / ez) inside = !inside;
  }
  const nh = Math.hypot(T[k + 9], T[k + 10]) || 1, d = Math.sqrt(best);
  if (inside) { _cyO[0] = T[k + 9] / nh; _cyO[1] = T[k + 10] / nh; return Math.min(R, R * 0.5 + d); } // dentro de una cara inclinada: hacia su lado de fuera
  if (d >= R) return 0;
  if (d > 1e-5) { _cyO[0] = (x - qx) / d; _cyO[1] = (z - qz) / d; } else { _cyO[0] = T[k + 9] / nh; _cyO[1] = T[k + 10] / nh; }
  return R - d;
}
function cylResolve(x, z, iters) { // aparta (x, z) de los triángulos reunidos, uno tras otro y en varias pasadas (converge en los rincones);
  // empujes pequeños (≤ 0,12 m por triángulo, ≤ 0,35 m por fotograma): uno grande podía saltar al otro lado de un pilar fino
  const x0 = x, z0 = z;
  for (let it = 0; it < iters; it++) { let mv = 0;
    for (let k = 0; k < _cyT.length; k += 14) { let p = cylPen(k, x, z); if (p > 1e-4) { p = Math.min(p, 0.12); x += _cyO[0] * p; z += _cyO[1] * p; mv += p; } }
    if (mv < 1e-4 || Math.hypot(x - x0, z - z0) > 0.35) break; }
  _cyR[0] = x; _cyR[1] = z; return _cyR;
}
function cylMaxPen(x, z) { let m = 0; for (let k = 0; k < _cyT.length; k += 14) m = Math.max(m, cylPen(k, x, z)); return m; }
// (28-nov, caracol de la torre, modo ahorro) subiendo deprisa los pies suavizados van hasta 0,3 m por detrás del peldaño en que se apoya
// (player.gnd): el cilindro del cuerpo (desde pies + 0,6), los rayos de ok() (pies + 0,65) y el de rodilla (pies + 0,55) daban con la
// contrahuella de dos peldaños más arriba y, por la línea del machón (huella de 0,17 m a 0,72 m del eje), el jugador se quedaba parado.
// Para la colisión de lado los pies son el suelo en que se apoya (como el peldaño de «suelo»), como mucho 0,3 m sobre los suavizados.
function feetBase() { const f = player.pos.y - player.eye; return (player.onGround && player.gnd !== undefined && player.gnd > f) ? f + Math.min(0.3, player.gnd - f) : f; }
function pushOut(x0, z0, ix, iz) { // x0, z0: la posición del fotograma anterior (ya resuelta); ix, iz: la marcha pedida (antes de deslizar por los muros)
  // (final: la cabeza llega hasta el ojo + 0,12, no hasta la cámara: bajando, la cámara va hasta 0,18 m por encima del ojo y la cabeza rozaba el
  // borde de las losas sobre la escalera de huesos, 1,26 m sobre el peldaño, aunque el jugador ya iba agachado; la cámara la protege hc0)
  // (final, 2: hasta el ojo + 0,06 — el plano near sube 0,054 —, y en la cabeza los techos inclinados — el de un túnel de escalera empinada,
  // 48°, |ny| 0,67 — ya no cuentan como muro: de eso se encarga agacharse; por eso se atascaba bajando a L5 y a la gruta)
  const feet = feetBase(), top = player.pos.y + 0.06, cx = player.pos.x, cz = player.pos.z;
  // cuerpo 0,3 m hasta los hombros; la cabeza (y el plano near, que pide 0,14) 0,22 m: un candelabro de pie o el perchero se rodean
  const hs = feet + Math.min(1.45, player.eye - 0.25); _cyT.length = 0; cylGather(colliders, cx, cz, feet + 0.6, hs, P_RADIO); cylGather(colliders, cx, cz, hs, top, HEAD_RADIO, 0.45, 0.5);
  if (camColliders.length) cylGather(camColliders, cx, cz, Math.min(player.pos.y, camY) - 0.15, top, CAM_RADIO);
  if (!_cyT.length) return;
  const r = cylResolve(cx, cz, 6); let x = r[0], z = r[1];
  if (x0 !== undefined) {
    // se acepta si la penetración no crece (un rincón más estrecho que el cuerpo no deja avanzar) y si el paso del fotograma no cruza
    // ninguna cara de colisión (rodilla alta, pecho y ojo); si no, el movimiento sin empuje; si tampoco, quieto
    const p0 = cylMaxPen(x0, z0), ok = (px, pz, lim = 0.012) => {
      if (cylMaxPen(px, pz) > Math.max(lim, p0 + 0.002)) return false; // (final: antes 0,03 / +0,005: el paso sin empuje entraba 3 cm y el siguiente fotograma lo devolvía)
      const dx = px - x0, dz = pz - z0, L = Math.hypot(dx, dz); if (L < 1e-5) return true; _pN.set(dx / L, 0, dz / L);
      for (const h of [0.65, Math.min(1.2, player.eye - 0.15), player.eye - 0.06]) { /* (final: relativo al ojo agachado) */ _pO.set(x0, feet + h, z0); ray.set(_pO, _pN); ray.far = L + 0.02; if (ray.intersectObjects(colliders, false).length) return false; }
      return true; };
    if (!ok(x, z)) { if (ok(cx, cz, 0.004)) { x = cx; z = cz; } else { x = x0; z = z0; } }
    // (final: sin temblor en los rincones) si el empuje deja al jugador DETRÁS de donde estaba, en contra de la marcha, se queda quieto:
    // en el rincón SE (perchero + cerco) un fotograma entraba 0,12 m, el siguiente lo devolvía 6 cm atrás y en diagonal, y así cada 4
    // fotogramas (la cámara oscilaba 5–6 cm). Solo si ya estaba dentro de algo (p0 > 0,02) se acepta un empuje hacia atrás.
    const mx = ix !== undefined ? ix : cx - x0, mz = iz !== undefined ? iz : cz - z0, ml = Math.hypot(mx, mz);
    if (ml > 1e-5 && p0 < 0.02 && ((x - x0) * mx + (z - z0) * mz) / ml < -0.002) { x = x0; z = z0; }
  }
  player.pos.x = x; player.pos.z = z;
}
// En las cuevas y túneles de roca (L5–L7) se usa el empuje por rayos de la 2.ª pasada: en el recodo del pasadizo de L5 los pliegues de la
// pared de roca (anillos del barrido que se cruzan en el lado de dentro) atrapaban el cilindro entre dos capas. Allí no hay muebles,
// libros ni rincones finos, que es para lo que hace falta el cilindro.
const P_DIRS = Array.from({ length: 12 }, (_, i) => new THREE.Vector3(Math.sin(i * Math.PI / 6), 0, Math.cos(i * Math.PI / 6))), _pS = [];
function pushOutRays() {
  const feet = player.pos.y - player.eye; _pS.length = 0;
  for (const h of [0.55, Math.min(1.2, player.eye - 0.15), player.eye - 0.06]) {
    _pO.set(player.pos.x, feet + h, player.pos.z);
    for (const d of P_DIRS) {
      ray.set(_pO, d); ray.far = P_RADIO; const x = ray.intersectObjects(colliders, false)[0]; if (!x || !x.face) continue;
      _pN.copy(x.face.normal).transformDirection(x.object.matrixWorld); if (Math.abs(_pN.y) > 0.7) continue;
      _pN.y = 0; _pN.normalize(); if (_pN.dot(d) > 0) _pN.negate();
      const pen = P_RADIO - x.distance * -_pN.dot(d); if (pen <= 0) continue;
      const s = _pS.find(s => s.n.dot(_pN) > 0.97); if (s) s.pen = Math.max(s.pen, pen); else _pS.push({ n: _pN.clone(), pen });
    }
  }
  let px = 0, pz = 0; for (const s of _pS) { px += s.n.x * s.pen; pz += s.n.z * s.pen; }
  const L = Math.hypot(px, pz); if (L > 0.35) { px *= 0.35 / L; pz *= 0.35 / L; }
  player.pos.x += px; player.pos.z += pz;
}
const CUEVAS = new Set(["L5", "L6", "L7"]);
function bodyPen(x, z, feet, eye = EYE_STAND) { // ¿cabe el jugador ahí? (penetración máxima del cuerpo; para QA: tools/qa/qa_lib.js)
  const hs = feet + Math.min(1.45, eye - 0.25); _cyT.length = 0; cylGather(colliders, x, z, feet + 0.6, hs, P_RADIO); cylGather(colliders, x, z, hs, feet + eye + 0.06, HEAD_RADIO, 0.45, 0.5); return cylMaxPen(x, z);
}
function groundCol(x, y, z) { ray.set(_pO.set(x, y, z), DOWN); ray.far = 4; const h = ray.intersectObjects(colliders, false)[0]; return h ? h.object.name : null; }
function slopeK(mx, mz, speed) { // en escaleras empinadas se anda más despacio: la cámara no pasa de V_ESCALERA m/s en vertical (antes 5–6 m/s bajando la torre)
  if (!player.onGround) return 1; const L = Math.hypot(mx, mz); if (L < 1e-6) return 1;
  const vy = Math.abs(player.vyF || 0), ke = player.kEsc || 1, kfb = vy > V_ESCALERA ? Math.max(0.3, ke * V_ESCALERA / vy) : Math.min(1, ke * 1.15); // caracol: la predicción no ve los peldaños en abanico
  const ux = mx / L, uz = mz / L, f = player.pos.y - player.eye, g0 = player.gnd !== undefined ? player.gnd : f;
  const g1 = groundAt(player.pos.x + ux * 0.3, f + 0.75, player.pos.z + uz * 0.3, 1.6), g2 = groundAt(player.pos.x + ux * 0.6, f + 1.1, player.pos.z + uz * 0.6, 2.2);
  if (g1 === null || g2 === null) return (player.kEsc = kfb);
  const s1 = (g1 - g0) / 0.3, s2 = (g2 - g1) / 0.3; if (s1 * s2 <= 0) return (player.kEsc = kfb); // un mueble o un borde, no una escalera
  const s = Math.min(Math.abs(s1), Math.abs(s2)); if (s < 0.25) return (player.kEsc = kfb);
  return (player.kEsc = Math.min(kfb, Math.max(0.3, Math.min(1, V_ESCALERA / (speed * s)))));
}
function headroom(x, z) { // altura libre sobre los pies en (x, z): techos y dinteles entre 1,2 y 2,0 m (los muebles más bajos no cuentan)
  // (final: desde 0,95 m, no 1,2: bajando la escalera de huesos el canto de las losas quedaba a 1,22 m de los pies y el rayo nacía por encima)
  const feet = player.pos.y - player.eye; _pO.set(x, feet + 0.95, z); ray.set(_pO, UPV); ray.far = 1.05; const h = ray.intersectObjects(colliders, false)[0]; return h ? 0.95 + h.distance : 9;
}
function reach(ox, oz) { // ¿se llega hasta ese punto a la altura del pecho? (un pilarote de baranda o un candelabro al lado no son un dintel)
  const L = Math.hypot(ox, oz); if (L < 1e-3) return true;
  _pO.set(player.pos.x, player.pos.y - player.eye + 0.8, player.pos.z); ray.set(_pO, _pN.set(ox / L, 0, oz / L)); ray.far = L + 0.05; return !ray.intersectObjects(colliders, false).length; // (final: a 0,8 m; a 1,2 m el propio dintel bajo — las losas sobre la escalera de huesos — tapaba la sonda)
}
function crouch(dt, mx, mz) { // se agacha bajo dinteles y techos bajos (y un poco antes de llegar) para que la cámara no los atraviese
  // sondas: el sitio, tres por delante en la marcha y cuatro a 0,12 m (lo que ocupa el plano near); solo cuentan las alcanzables
  // (antes, cuatro a 0,3 m sin más: el remate del pilarote de la escalera de roble o un candelabro de pie lo agachaban a 1,15 m)
  // (3.ª pasada: un sondeo por delante solo cuenta si el CUERPO cabe allí; junto a una librería del estudio las baldas, entre libros sin
  // colisión, contaban como dintel y el jugador se agachaba a 1,3 m al acercarse)
  let hc = headroom(player.pos.x, player.pos.z), gat = false; const feet = player.pos.y - player.eye; player.hc0 = hc; // hc0: techo aquí mismo (para la cámara)
  for (const [ox, oz] of [[0.12, 0], [-0.12, 0], [0, 0.12], [0, -0.12], [mx * 0.35, mz * 0.35], [mx * 0.7, mz * 0.7], [mx * 1.05, mz * 1.05]]) {
    const h = headroom(player.pos.x + ox, player.pos.z + oz); if (h >= hc || !reach(ox, oz)) continue;
    if (Math.abs(ox) + Math.abs(oz) <= 0.2) player.hc0 = Math.min(player.hc0, h); else { if (!gat) { _cyT.length = 0; cylGather(colliders, player.pos.x, player.pos.z, feet + 0.6, feet + 0.95, P_RADIO, 1.2); gat = true; } if (cylMaxPen(player.pos.x + ox, player.pos.z + oz) > 0.06) continue; }
    hc = h;
  }
  let want = Math.max(EYE_MIN, Math.min(EYE_STAND, hc - 0.22));
  // (2.ª pasada) subiendo la escalera de huesos el canto de las losas del foso (x −19,31) cuelga 0,18 m por debajo del techo del túnel: los
  // rayos verticales no lo ven (es una cara vertical) y la cabeza chocaba con él a 1,36 m del peldaño: el jugador se quedaba clavado en
  // x −19,53. En la cripta y bajo ella (L4, L5), si por delante la cabeza no cabe pero agachado sí, se agacha lo justo.
  if ((player.level === "L4" || player.level === "L5") && (mx || mz)) {
    for (const d of [0.22, 0.4]) { const ax = player.pos.x + mx * d, az = player.pos.z + mz * d, ga = groundAt(ax, feet + 0.9, az, 1.6);
      if (ga === null || Math.abs(ga - feet) > 0.6 || bodyPen(ax, az, ga, want) <= 0.01 || bodyPen(ax, az, ga, EYE_MIN) > 0.01) continue;
      let e = want - 0.06; while (e > EYE_MIN && bodyPen(ax, az, ga, e) > 0.01) e -= 0.06; want = Math.max(EYE_MIN, e); }
  }
  // (final) no se levanta si al levantarse la cabeza se metería en algo (los brazos del perchero del rincón SE): antes se ponía de pie,
  // la cabeza chocaba, el empuje lo echaba 8 cm atrás, allí volvía a agacharse y así cada medio segundo
  if (want > player.eye + 0.005) { _cyT.length = 0; cylGather(colliders, player.pos.x, player.pos.z, feet + Math.min(1.45, player.eye - 0.25), feet + want + 0.06, HEAD_RADIO, 0.45, 0.5); if (cylMaxPen(player.pos.x, player.pos.z) > 0.005) want = player.eye; }
  // se agacha a 2,4 m/s como mucho (antes de golpe: bajo la galería, al bajar la escalera de roble, la cámara caía 0,15 m en un fotograma)
  const ne = player.eye + Math.max(-2.4 * dt, (want - player.eye) * Math.min(1, dt * (want < player.eye ? 16 : 5))); player.pos.y += ne - player.eye; player.eye = ne;
}
let camY = player.pos.y; // altura de la cámara: sigue al ojo con un segundo suavizado en los peldaños (la física no cambia)
function spawnView(yaw) { // si el spawn mira a una pared a menos de 1,6 m: primero bajar la vista; si no basta, girar lo mínimo
  const free = (yw, pt) => { ray.set(player.pos, new THREE.Vector3(-Math.sin(yw) * Math.cos(pt), Math.sin(pt), -Math.cos(yw) * Math.cos(pt))); ray.far = 30; const h = ray.intersectObjects(colliders, false)[0]; return h ? h.distance : 30; };
  if (free(yaw, 0) >= 1.6) return [yaw, 0];
  for (const pt of [-0.32, -0.45, -0.6]) if (free(yaw, pt) >= 2.6) return [yaw, pt]; // L5: la escalera de huesos baja en picado (a −0,45 se ve 3,2 m)
  for (const o of [0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4]) if (free(yaw + o, 0) >= 2.6) return [yaw + o, 0];
  return [yaw, 0];
}
const ui = new UI({ teleport, onLaminaOpen, onLaminaClose, onMapClose });
function setYaw(yaw) { camera.rotation.set(0, yaw, 0, "YXZ"); }
function teleport(lv) { const s = SPAWNS[lv]; if (!s) return; if (/^L[5-7]$/.test(lv) && !altarMoved) { altarMoved = true; altarAnim = 0.0001; } /* (2.ª pasada) bajo la cripta el altar ya está apartado: si no, la vuelta por la escalera de huesos topaba con él */ player.pos.set(s.pos[0], s.pos[1], s.pos[2]); player.fallSpeed = 0; player.eye = EYE_STAND; player.gnd = undefined; player._fPrev = undefined; player.vyF = 0; player.kEsc = 1; camY = player.pos.y; const [yw, pt] = spawnView(s.yaw); camera.rotation.set(pt, yw, 0, "YXZ"); camera.position.copy(player.pos); if (!isTouch) controls.lock(); }
// ---- paso al sótano, L1 ↔ L4 (final, QA a pie) ----
// La escalera de exham.glb que sale del vestíbulo del sótano pasa bajo el zócalo sur con 1,15 m de altura libre sobre peldaños de 51° y un
// muro (caja_rellano_pared_b) le corta el primer tramo: no se podía bajar andando. La puerta del sótano (cerrada, como en el cuento, §40)
// hace de paso: al empujarla se funde a negro y se aparece al pie de la escalera, dentro de la cripta, junto a la puerta este; desde esa
// puerta, andando hacia el este, se vuelve al vestíbulo. (tools/qa/qa_lib.js añade estos pasos a la rejilla del recorrido)
const PORTALES = [
  { id: "sotano_baja", de: "L1", caja: [-0.9, 0.9, 13.85, 14.3, -1.0, 0.3], dir: [0, 1], a: "L4", pos: [-9.4, -12.06 + EYE_STAND, 16.575], yaw: Math.PI / 2, texto: "Bajas a oscuras por la escalera de piedra del sótano…" },
  { id: "sotano_sube", de: "L4", caja: [-9.05, -6.0, 15.95, 18.05, -12.4, -9.0], dir: [1, 0], a: "L1", pos: [0, EYE_STAND, 10.2], yaw: 0, texto: "Subes por la escalera del sótano hasta el vestíbulo…" }];
let portalT = -9;
function placeAt(pos, yaw) { player.pos.set(pos[0], pos[1], pos[2]); player.fallSpeed = 0; player.eye = EYE_STAND; player.gnd = undefined; player._fPrev = undefined; player.vyF = 0; player.kEsc = 1; camY = player.pos.y; camera.rotation.set(0, yaw, 0, "YXZ"); camera.position.copy(player.pos); }
function portales(t, mx, mz) {
  if (t - portalT < 3 || ui.open || ui.mapOpen) return; const f = player.pos.y - player.eye;
  for (const p of PORTALES) { const c = p.caja;
    if (player.level !== p.de || player.pos.x < c[0] || player.pos.x > c[1] || player.pos.z < c[2] || player.pos.z > c[3] || f < c[4] || f > c[5] || mx * p.dir[0] + mz * p.dir[1] < 0.3) continue;
    portalT = t; window.exham.portalT = performance.now(); ui.fade(p.texto, 1500).then(() => { placeAt(p.pos, p.yaw); ui.unfade(); }); return; }
}
function onLaminaOpen() { if (document.exitPointerLock) controls.unlock(); } // (11-dic) Safari de iPhone no tiene exitPointerLock: unlock() lanzaba un error al abrir cada lámina
function onLaminaClose(l) {
  if (l && l.id === "L15") { // Hanwell
    ui.codice.precargar(LAMINAS.find(x => x.id === "L16"));
    ui.fade("«Estas cosas y otras, según cuentan, decía yo cuando me encontraron en medio de las tinieblas tres horas después.»<br><br>Exham Priory ha volado por los aires. Me han encerrado en esta enrejada habitación de Hanwell.", 5200).then(() => { teleport("L8"); setTimeout(() => ui.unfade(), 300); }); // (6-dic) la lámina XVI ya no se abre sola: el aviso «E · Abrir la lámina XVI» deja elegir
    return;
  }
  if (!isTouch) controls.lock();
}
function onMapClose() { if (!isTouch) controls.lock(); }
addEventListener("keydown", (e) => {
  if (e.code === "KeyN" && SON.silenciar) { SON.__mudo = !SON.__mudo; SON.silenciar(SON.__mudo); ui.hint(SON.__mudo ? "Sonido silenciado (N para volver a oír)" : "", SON.__mudo); if (!SON.__mudo) ui.hint("", false); }
  // (11-dic) igual que onLaminaOpen: sin exitPointerLock (iPhone), unlock() lanzaba un error y el botón del mapa no abría nada
  if (e.code === "KeyM") { if (ui.open) return; ui.mapOpen ? ui.closeMap() : (document.exitPointerLock && controls.unlock(), ui.openMap(player.level)); }
  if (e.code === "KeyE" && !ui.open && !ui.mapOpen) interact();
  if (e.code === "KeyP" && e.shiftKey && running) { const P = player.pos; ui.hint(`Posición: x ${P.x.toFixed(1)} · y ${(P.y - player.eye).toFixed(1)} · z ${P.z.toFixed(1)} (${player.level})`, true); setTimeout(() => ui.hint("", false), 8000); }
});

// (30-nov) zona caminable del exterior: los campos cercados por los muros de piedra seca (exterior.py, build_fields: x = 190 con dos
// cancelas cerradas, z = −150 y z = 200). Al oeste manda el borde del precipicio.
// (3-dic, noche) si el jugador se queda atascado (en una repisa, entre rocas…), R lo devuelve al comienzo de la estación; si empuja
// 3,5 s sin moverse más de 1,2 m, un aviso se lo recuerda (y el mapa, M, también lleva a cualquier estación).
// (3-dic, noche) rescate automático: si el jugador lleva 2,5 s empujando sin alejarse 1,2 m Y ha probado direcciones casi opuestas (empujar
// una pared en una sola dirección no cuenta), está en un rincón sin salida: el juego lo devuelve solo al último punto por el que pasó andando
// a más de 2,5 m (migas cada metro); si no hay miga (recién llegado a la estación), al comienzo de la estación. Sin tecla: el usuario
// pidió quitar la R cuando dejó de hacer falta.
const atasco = { t: 0, x: 0, z: 0, oct: 0, aviso: -1e9 }, migas = [];
function vigilarAtasco(dt, mv) {
  if (ui.open || ui.mapOpen || window.__capFreeze) { atasco.t = 0; atasco.oct = 0; return; }
  const p = player.pos, ult = migas[migas.length - 1];
  if (player.onGround && (!ult || ult.lv !== player.level || Math.hypot(p.x - ult.x, p.z - ult.z) > 1)) { migas.push({ x: p.x, y: p.y - player.eye, z: p.z, lv: player.level }); if (migas.length > 40) migas.shift(); }
  if (atasco.t === 0) { atasco.x = p.x; atasco.z = p.z; atasco.oct = 0; }
  if (Math.hypot(p.x - atasco.x, p.z - atasco.z) > 1.2) { atasco.t = 0; return; }
  if (!mv || mv.lengthSq() === 0) return;
  atasco.t += dt; atasco.oct |= 1 << ((Math.round(Math.atan2(mv.z, mv.x) / (Math.PI / 4)) + 8) % 8);
  let opuestas = false; for (let i = 0; i < 8; i++) if (atasco.oct & (1 << i) && atasco.oct & ((1 << ((i + 3) % 8)) | (1 << ((i + 4) % 8)) | (1 << ((i + 5) % 8)))) opuestas = true;
  if (atasco.t < 2.5 || !opuestas) return;
  atasco.t = 0;
  let k = migas.length - 1; while (k >= 0 && (migas[k].lv !== player.level || Math.hypot(p.x - migas[k].x, p.z - migas[k].z) < 2.5)) k--;
  if (k < 0) {
    ui.fade("Por ahí no había salida: vuelves al comienzo de esta estación.", 900).then(() => { teleport(player.level); ui.unfade(); });
    return;
  }
  const c = migas[k]; migas.length = k + 1;
  ui.fade("", 350).then(() => { player.pos.set(c.x, c.y + player.eye, c.z); player.fallSpeed = 0; player.gnd = undefined; player._fPrev = undefined; camY = player.pos.y; ui.unfade(); ui.hint("Por ahí no había salida: vuelves unos pasos atrás.", true); setTimeout(() => ui.hint("", false), 4000); });
}
function dentroDelMundo(x, z) { return x < 188.6 && z > -148.6 && z < 198.6; }
let _avisoLimite = 0;
function avisoLimite() {
  const t = performance.now(); if (t - _avisoLimite < 7000) return; _avisoLimite = t;
  ui.hint("Los muros de piedra seca cierran los campos del priorato; más allá solo hay páramo hasta Anchester. Vuelve hacia el oeste.", true);
  setTimeout(() => { if (performance.now() - _avisoLimite >= 4900) ui.hint("", false); }, 5000);
}
// nivel según posición
function levelAt(p) {
  if (p.x > 250) return "L8";
  if (p.y < -30) return p.z > 126 ? "L7" : "L6";
  // (30-nov) en la superficie, fuera de la planta del priorato, siempre es el exterior: antes, en una loma de más de 6 m se contaba
  // como el segundo piso (y a más de 14 como la torre), y por debajo de −4 como la cripta, que apagaba el exterior: pantalla negra
  if (p.y > -8 && !(p.x > -36 && p.x < 26 && p.z > -26 && p.z < 26)) return "L0";
  if (p.y < -13 && p.x < -17.5) return "L5";
  if (p.y < -4) return "L4";
  if (p.y > 14) return "L3";
  if (p.y > 6) return "L2";
  if (p.x > -19 && p.x < 19 && p.z > -15 && p.z < 15) return "L1";
  return "L0";
}
const ZONE_FOG = { L0: [0x9aa0a6, 0.0022], L1: [0x3a3028, 0.02], L2: [0x3a3028, 0.02], L3: [0x2a2420, 0.03], L4: [0x151210, 0.06], L5: [0x100e0c, 0.07], L6: [0x14161c, 0.012], L7: [0x030304, 0.05], L8: [0xd8d8d2, 0.03] };
const ZONE_AMB = { L0: 0.85, L1: 0.9, L2: 0.85, L3: 0.7, L4: 0.35, L5: 0.3, L6: 0.3, L7: 0.02, L8: 0.9 };
let fogTarget = new THREE.Color(0x9aa0a6), fogDens = 0.0022, ambTarget = 0.8;
LOOK_CTX.ZONE_AMB = ZONE_AMB; LOOK_CTX.ZONE_FOG = ZONE_FOG; LOOK_CTX.ZONES = ZONES; LOOK_CTX.player = player; LOOK_CTX.dyn = dyn; LOOK_CTX.colliders = colliders;
if (LOOK.init) { try { await LOOK.init(LOOK_CTX); } catch (e) { console.warn("look.init", e); } }
if (PINT.init) { try { await PINT.init({ ...LOOK_CTX, LOOK, groundAt, levelAt, loadGLB, texLoader }); } catch (e) { console.warn("pinturas.init", e); } }
if (CRIAT.init) { try { await CRIAT.init({ ...LOOK_CTX, LOOK, groundAt, levelAt, loadGLB, texLoader, cat, ui }); } catch (e) { console.warn("criaturas.init", e); } }
if (GRAJ.init) { try { await GRAJ.init({ ...LOOK_CTX }); } catch (e) { console.warn("grajos.init", e); } }
if (LIBR.init) { try { await LIBR.init({ ...LOOK_CTX, LOOK, loadGLB }); } catch (e) { console.warn("libreros.init", e); } }
if (MOVIL) aligerarEscena(scene); // (12-dic) antes de la vegetación, que es el otro pico de memoria de la carga
if (VEGE.init) { try { status("Plantando setos y árboles…"); await VEGE.init({ ...LOOK_CTX, LOOK, loadGLB }); } catch (e) { console.warn("vegetacion.init", e); } }

// altar (interacción E en L07)
let altarMoved = false, altarAnim = 0;
function interact() {
  // lámina cercana
  let best = null, bd = 1e9; for (const l of LAMINAS) { const d = Math.hypot(player.pos.x - l.pos[0], player.pos.z - l.pos[2]); if (Math.abs(player.pos.y - l.pos[1]) < 6 && d < l.r + 1 && d < bd) { best = l; bd = d; } }
  if (best && best.id === "L07" && !altarMoved) { altarMoved = true; altarAnim = 0.0001; setTimeout(() => ui.openLamina(best), 2300); return; }
  if (best) ui.openLamina(best);
}

// ---------- audio (ambiente sintetizado) ----------
const audio = (() => {
  let ctx, master, wind, skitter, flutes, started = false;
  function start() { if (started) return; started = true; ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    const noise = (len) => { const b = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; };
    // viento del valle
    const ws = ctx.createBufferSource(); ws.buffer = noise(4); ws.loop = true; const wf = ctx.createBiquadFilter(); wf.type = "bandpass"; wf.frequency.value = 320; wf.Q.value = 0.6; const wg = ctx.createGain(); wg.gain.value = 0; ws.connect(wf).connect(wg).connect(master); ws.start(); wind = { g: wg, f: wf };
    // corretear de ratas: ráfagas de ruido agudo
    const ss = ctx.createBufferSource(); ss.buffer = noise(2); ss.loop = true; const sf = ctx.createBiquadFilter(); sf.type = "highpass"; sf.frequency.value = 2600; const sg = ctx.createGain(); sg.gain.value = 0; ss.connect(sf).connect(sg).connect(master); ss.start(); skitter = { g: sg, t: 0 };
    // dos flautistas amorfos
    const fg = ctx.createGain(); fg.gain.value = 0; fg.connect(master); const oscs = [];
    for (const f0 of [196, 207.6]) { const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.value = f0; const lfo = ctx.createOscillator(); lfo.frequency.value = 0.17 + Math.random() * 0.2; const lg = ctx.createGain(); lg.gain.value = 9; lfo.connect(lg).connect(o.frequency); const og = ctx.createGain(); og.gain.value = 0.5; o.connect(og).connect(fg); o.start(); lfo.start(); oscs.push(o); }
    flutes = { g: fg, oscs };
  }
  return { start, update(dt, zone, ratInt, t) { if (!started) return; const target = (z, v) => { z.gain.value += (v - z.gain.value) * Math.min(1, dt * 2); };
      target(wind.g, zone === "L0" ? 0.16 : 0.02); wind.f.frequency.value = 250 + 150 * (0.5 + 0.5 * Math.sin(t * 0.3));
      skitter.t -= dt; const burst = skitter.t > 0 && skitter.t < 0.35; if (skitter.t <= 0) skitter.t = 1.5 + Math.random() * 4; target(skitter.g, burst ? 0.06 * ratInt : 0);
      target(flutes.g, zone === "L7" ? 0.09 : (zone === "L6" ? 0.015 : 0)); } };
})();

// ---------- entrada ----------
const portadaLista = () => { if (portadaLista.ya) return; portadaLista.ya = true; status("Listo. Pulsa «Entrar en el priorato».");
  if (window.portada) window.portada.listo(); else { enterBtn.removeAttribute("aria-disabled"); enterBtn.removeAttribute("aria-busy"); } };
// (12-dic) en el teléfono se entra cuando las texturas ya están comprimidas (unos segundos más de portada): entrar antes las subía a
// tamaño completo justo al arrancar, que es cuando iOS cerraba la página. Como mucho se esperan 20 s
if (MOVIL) { status("Aligerando las texturas para el teléfono…"); window.__aligerado = aligerarEscena(scene); setTimeout(portadaLista, 20000); } else portadaLista();
// (11-dic) con la portada a la vista: texturas, shaders y zonas preparados de antemano, para que ninguna sala se congele al entrar (precalentar.js)
{ const orden = [...new Set(["L0", "L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8"].flatMap(l => ZONA_VIS[l] || []))].concat(ZONES.map(z => z.id));
  // al terminar, la carga ya no cuenta como arranque fallido (el contador está en index.html)
  try { precalentar({ renderer, scene, camera, paint, zonas: ZONES, orden: [...new Set(orden)], enJuego: () => running, soltarCopias: MOVIL, ligero: BAJO, alTenerTexturas: portadaLista,
    alTerminar: () => { try { localStorage.setItem("exham.arranques", "0"); } catch (e) {} } }); } catch (e) { console.warn("precalentado", e); } }
let running = false;
// (29-nov) con progreso guardado (láminas leídas en localStorage), la portada ofrece «Continuar el recorrido» y «Empezar de nuevo»;
// este borra el progreso (pide confirmación con un segundo clic) y entra desde el principio
const reiniciarBtn = document.getElementById("reiniciar");
function prepararPortada() {
  const hay = ui.visited.size > 0, sp = enterBtn.querySelector("span");
  if (sp) sp.textContent = hay ? "Continuar el recorrido" : "Entrar en el priorato";
  if (reiniciarBtn) { reiniciarBtn.hidden = !hay; reiniciarBtn.textContent = "Empezar de nuevo"; reiniciarBtn.classList.remove("aviso"); }
}
prepararPortada();
if (reiniciarBtn) {
  let armado = 0;
  reiniciarBtn.onclick = () => {
    if (running || enterBtn.getAttribute("aria-disabled") === "true") return;
    if (!armado) {
      reiniciarBtn.textContent = `¿Borrar el progreso (${ui.visited.size} / ${LAMINAS.length})? Pulsa otra vez`; reiniciarBtn.classList.add("aviso");
      armado = setTimeout(() => { armado = 0; prepararPortada(); }, 4500); return;
    }
    clearTimeout(armado); armado = 0;
    try { for (const k of Object.keys(localStorage)) if (k.startsWith("exham.")) localStorage.removeItem(k); } catch (e) {}
    ui.visited.clear(); ui.renderProgress(); prepararPortada();
    enterBtn.click();
  };
}
enterBtn.onclick = () => {
  if (running) return; // la portada tarda 0,7 s en fundirse: un segundo clic no debe arrancar el sonido dos veces
  if (!SON.replacesAudio) audio.start(); if (SON.start) { try { SON.start({ THREE, camera, player, ui, lights }); } catch (e) { console.warn("sonido.start", e); } } try { introFilm.pause(); } catch (e) {}
  if (window.portada) window.portada.salir(); else intro.style.display = "none";
  document.body.classList.add("jugando");
  running = true; window.__introHasta = performance.now() + 6500; teleport("L0"); zonasPara("L0"); ui.setLevel("L0");
  const oeste = "Camina hacia el oeste, entre los huertos, hasta la puerta del priorato.";
  if (isTouch) { ui.hint("Arrastra para mirar y camina con el mando de la esquina. Junto a una lámina, toca su aviso para abrirla.", true); setTimeout(() => ui.hint(oeste, true), 5500); setTimeout(() => ui.hint("", false), 12500); } // en el teléfono la portada no da la indicación táctil
  else { ui.hint(oeste, true); setTimeout(() => ui.hint("", false), 7000); }
};
controls.addEventListener("unlock", () => { if (running && !ui.open && !ui.mapOpen && !isTouch) ui.hint("Haz clic para seguir caminando", true); });
controls.addEventListener("lock", () => { ui.hint("", false); });
document.body.addEventListener("click", (e) => { if (running && !controls.isLocked && !ui.open && !ui.mapOpen && !isTouch && !e.target.closest("button")) controls.lock(); });

// control táctil mínimo: joystick + arrastre para mirar
const touchMove = new THREE.Vector2(); let lookYaw = 0, lookPitch = 0;
if (isTouch) {
  const joy = document.getElementById("joy"), knob = joy.querySelector(".knob"); let jid = null; const c = { x: 60, y: 60 };
  joy.addEventListener("pointerdown", e => { jid = e.pointerId; joy.setPointerCapture(jid); });
  joy.addEventListener("pointermove", e => { if (e.pointerId !== jid) return; const r = joy.getBoundingClientRect(); const dx = Math.max(-50, Math.min(50, e.clientX - r.left - c.x)), dy = Math.max(-50, Math.min(50, e.clientY - r.top - c.y)); touchMove.set(dx / 50, dy / 50); knob.style.left = (40 + dx) + "px"; knob.style.top = (40 + dy) + "px"; });
  const end = e => { if (e.pointerId !== jid) return; jid = null; touchMove.set(0, 0); knob.style.left = "40px"; knob.style.top = "40px"; }; joy.addEventListener("pointerup", end); joy.addEventListener("pointercancel", end);
  let lid = null, lx = 0, ly = 0; renderer.domElement.addEventListener("pointerdown", e => { if (lid === null) { lid = e.pointerId; lx = e.clientX; ly = e.clientY; const eu = new THREE.Euler().setFromQuaternion(camera.quaternion, "YXZ"); lookYaw = eu.y; lookPitch = eu.x; } });
  renderer.domElement.addEventListener("pointermove", e => { if (e.pointerId !== lid) return; lookYaw -= (e.clientX - lx) * 0.004; lookPitch = Math.max(-1.3, Math.min(1.3, lookPitch - (e.clientY - ly) * 0.004)); lx = e.clientX; ly = e.clientY; camera.rotation.set(lookPitch, lookYaw, 0, "YXZ"); });
  // (11-dic) doble toque propio: Safari de iPhone no da «dblclick» fiable sobre el lienzo. Dos toques cortos (sin arrastrar) a menos
  // de 0,35 s y 40 px abren la lámina cercana; el aviso «Toca aquí…» también la abre (#hint.accion)
  let dn = null, t0 = 0, x0 = 0, y0 = 0;
  renderer.domElement.addEventListener("pointerdown", e => { if (e.isPrimary) dn = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  renderer.domElement.addEventListener("pointerup", e => { if (e.pointerId === lid) lid = null; if (!dn || !e.isPrimary) return;
    const corto = performance.now() - dn.t < 300 && Math.hypot(e.clientX - dn.x, e.clientY - dn.y) < 14; dn = null; if (!corto) return;
    const ahora = performance.now(); if (ahora - t0 < 350 && Math.hypot(e.clientX - x0, e.clientY - y0) < 40) { t0 = 0; interact(); } else { t0 = ahora; x0 = e.clientX; y0 = e.clientY; } });
  const hintEl = document.getElementById("hint"); if (hintEl) hintEl.addEventListener("click", () => { if (hintEl.classList.contains("accion") && !ui.open && !ui.mapOpen) interact(); });
}

// ---------- bucle ----------
const clock = new THREE.Clock(); let hintTimer = 0; let poiTimer = 0; const fwd = new THREE.Vector3(), right = new THREE.Vector3(), move = new THREE.Vector3();
function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, clock.getDelta()); const t = clock.elapsedTime;
  if (running && !ui.open && !ui.mapOpen) {
    // movimiento
    camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize(); right.crossVectors(fwd, new THREE.Vector3(0, 1, 0));
    move.set(0, 0, 0);
    if (keys.KeyW || keys.ArrowUp) move.add(fwd); if (keys.KeyS || keys.ArrowDown) move.sub(fwd); if (keys.KeyD || keys.ArrowRight) move.add(right); if (keys.KeyA || keys.ArrowLeft) move.sub(right);
    if (isTouch) { move.addScaledVector(fwd, -touchMove.y).addScaledVector(right, touchMove.x); }
    const speed = (keys.ShiftLeft || keys.ShiftRight) ? 7.5 : 4.2;
    const mag = Math.min(1, move.length()); if (mag < 0.12) move.set(0, 0, 0); // joystick: velocidad proporcional a la inclinación (con teclado, 1)
    const px0 = player.pos.x, pz0 = player.pos.z;
    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar(speed * dt * mag * slopeK(move.x, move.z, speed * mag));
      const feetY = feetBase();
      // colisión con muros: rayos a la altura de la rodilla y del pecho (los peldaños de <0.5 m no bloquean)
      // (final: el rayo del pecho baja con el jugador agachado — 0,3 m bajo el ojo —: bajo la boca de la escalera de huesos, con el ojo a 1,05 m,
      // el pecho a 1,4 m chocaba con el canto de las losas y no se podía bajar a L5)
      const from1 = new THREE.Vector3(player.pos.x, feetY + 0.55, player.pos.z), from2 = new THREE.Vector3(player.pos.x, feetY + Math.min(1.4, player.eye - 0.3), player.pos.z);
      const dir = move.clone().normalize();
      const tryAxis = (mx, mz) => { const d = new THREE.Vector3(mx, 0, mz); const len = d.length(); if (len < 1e-6) return; d.normalize(); if (!kneeBlocked(from1, d, 0.45, feetY) && !blocked(from2, d, 0.45)) { player.pos.x += mx; player.pos.z += mz; } };
      if (!kneeBlocked(from1, dir, 0.45, feetY) && !blocked(from2, dir, 0.45)) { player.pos.x += move.x; player.pos.z += move.z; } else { tryAxis(move.x, 0); tryAxis(0, move.z); }
    }
    { const ml = move.length(); crouch(dt, ml ? move.x / ml : 0, ml ? move.z / ml : 0); if (ml) { if (CUEVAS.has(player.level)) pushOutRays(); else pushOut(px0, pz0, move.x, move.z); portales(t, move.x / ml, move.z / ml); } }
    // borde de un precipicio (QA: el acantilado de L0 dejaba bajar 50 m por la ladera hasta la gruta): dentro, sin suelo a menos de 3,1 m
    // no se avanza; fuera (L0, sin escaleras empinadas) tampoco si a 1 m por delante el suelo cae más de 1,2 m. Se resbala a lo largo
    // del borde. No rige en la gruta ni en la caverna (L6, L7), donde las simas son parte del cuento.
    // (3.ª pasada: también en el aire — colocado o cayendo junto al borde se cruzaba — y en toda la ladera exterior, col_exterior, aunque
    // levelAt la cuente como L4/L5 por la altura: desde ahí se bajaba a la ladera del oeste, que no se dibuja, sin vuelta)
    if (move.lengthSq() > 0 && player.level !== "L6" && player.level !== "L7") {
      const fy = player.pos.y - player.eye, out = player.level === "L0" || groundCol(px0, fy + 0.9, pz0) === "col_exterior", lim = out ? 1.2 : 3.1, ahead = out ? 1.0 : 0;
      // (final: fuera, además, el propio paso no puede bajar más de 0,6 m de golpe — un escalón que no se vuelve a subir o una grieta entre el
      // labio de roca y la meseta: la rejilla del QA encontraba caídas de 3–14 m al valle por grietas de medio metro y bajadas sin vuelta)
      const hole = (x, z) => { const dx = x - px0, dz = z - pz0, d = Math.hypot(dx, dz); if (d < 1e-6) return false; const k = ahead / d;
        return groundAt(x + dx * k, fy + 0.9, z + dz * k, 0.9 + lim) === null || (out && groundAt(x, fy + 0.9, z, 1.5) === null); };
      if (hole(player.pos.x, player.pos.z)) { const nx = player.pos.x, nz = player.pos.z; player.pos.z = pz0; if (hole(nx, pz0)) { player.pos.x = px0; player.pos.z = nz; if (hole(px0, nz)) player.pos.z = pz0; } }
      // (3-dic, noche) fuera no se baja por donde no se podría volver a subir: el paso se deshace si baja más de 0,53 m (se suben 0,55) o si,
      // ya abajo, la rodilla o el pecho mirando hacia atrás chocan con algo que no estaba a esa altura junto al punto de partida (el canto de un
      // escalón, una ladera empinada, el hueco entre dos bloques de la cresta). Una pared que ya estaba detrás no cuenta. Así no quedan
      // rincones sin salida y no hace falta la tecla R. (QA: tools/qa/qa_lib.js hace lo mismo en la rejilla)
      if (out && player.onGround && player.gnd !== undefined && Math.abs(player.gnd - fy) < 0.6) {
        const g0 = player.gnd, alturas = [0.55, Math.min(1.4, player.eye - 0.3)];
        const sinVuelta = (x, z) => {
          const dx = px0 - x, dz = pz0 - z, d = Math.hypot(dx, dz); if (d < 1e-6) return false;
          const g = groundAt(x, g0 + 0.9, z, 1.5); if (g === null || g > g0 - 0.01) return false;
          if (g0 - g > 0.53) return true;
          _vD.set(dx / d, 0, dz / d);
          for (const hh of alturas) {
            _vO.set(x, g + hh, z); ray.set(_vO, _vD); ray.far = 0.45; const h = ray.intersectObjects(colliders, false)[0]; if (!h) continue;
            _vO.set(px0, g0 + hh, pz0); ray.set(_vO, _vD); ray.far = Math.max(0.05, h.distance - d + 0.05);
            if (!ray.intersectObjects(colliders, false).length) return true;
          }
          return false;
        };
        if (sinVuelta(player.pos.x, player.pos.z)) { const nx = player.pos.x, nz = player.pos.z; player.pos.z = pz0; if (sinVuelta(nx, pz0)) { player.pos.x = px0; player.pos.z = nz; if (sinVuelta(px0, nz)) player.pos.z = pz0; } }
      }
    }
    // (30-nov) límite del mundo exterior: más allá de los huertos, muros de piedra seca y árboles solo hay meseta sin detalle (lomas de
    // hasta 69 m) y, hacia x ≈ 300, la celda de Hanwell. Se resbala a lo largo del borde, como en el precipicio, y un aviso lo explica.
    if (player.level === "L0" && !dentroDelMundo(player.pos.x, player.pos.z)) {
      const nx = player.pos.x, nz = player.pos.z;
      if (dentroDelMundo(nx, pz0)) player.pos.z = pz0; else if (dentroDelMundo(px0, nz)) player.pos.x = px0; else { player.pos.x = px0; player.pos.z = pz0; }
      if (!dentroDelMundo(player.pos.x, player.pos.z)) { const dx = 70 - player.pos.x, dz = 0 - player.pos.z, d = Math.hypot(dx, dz) || 1; player.pos.x += dx / d * 0.6; player.pos.z += dz / d * 0.6; }
      avisoLimite();
    }
    vigilarAtasco(dt, move);
    // suelo
    // peldaño medido desde el suelo en que se apoya (player.gnd), no desde los pies suavizados: subiendo deprisa los pies van hasta 0,3 m por
    // detrás; en interiores, como mucho 0,42 m (un banco, el asiento de una ventana o un sofá ya no se suben andando: la cámara subía 0,5–0,63 m)
    const feetY = player.pos.y - player.eye, stepMax = PELDANO_INT.has(player.level) ? 0.42 : 0.55, base = (player.onGround && player.gnd !== undefined && Math.abs(player.gnd - feetY) < 0.6) ? Math.max(feetY, player.gnd) : feetY; // (un gnd lejano es de antes de un teleport)
    const g = groundAt(player.pos.x, base + 0.9, player.pos.z, 1.6 + Math.max(0, -player.fallSpeed) * dt + 0.9 + (base - feetY));
    if (g !== null && g <= base + stepMax + 1e-3) { // apoyado o subiendo peldaño
      // (bajando un peldaño alto — el caracol de la torre, 0,6 m — los pies bajan a 3,2 m/s como mucho; antes, de golpe a 6 m/s: tirones de 0,1 m por fotograma)
      const targetFeet = g; const dy = targetFeet - feetY; player.pos.y += dy > 0 ? dy * Math.min(1, dt * 14) : Math.max(dy * Math.min(1, dt * 10), -3.2 * dt); player.fallSpeed = 0; player.onGround = true; player.gnd = g;
    } else if (g !== null && g > base + stepMax) { if (player.pos.x !== px0 || player.pos.z !== pz0) { player.pos.x = px0; player.pos.z = pz0; } else if (!move.lengthSq()) { player.pos.y = g + player.eye; player.fallSpeed = 0; player.gnd = g; } } // un mueble (mesa, cama, banco), no un peldaño: bloquea; solo si está quieto DENTRO de algo sube encima (antes también al empujar: trepaba las baldas del estudio)
    else if (!window.__capFreeze) { player.fallSpeed += 9.8 * dt; player.pos.y -= player.fallSpeed * dt; player.onGround = false; }
    // caída a un pozo
    const lv = levelAt(player.pos);
    if ((lv === "L6" || lv === "L7") && player.pos.y < -47 && !ui.open && !window.__capFreeze) { ui.fade("«En cierta ocasión mi pie casi se introdujo en un horrible foso abierto, haciéndome pasar unos instantes de terror extático.»", 2600).then(() => { teleport(lv); ui.unfade(); }); }
    if (player.pos.y < -120 && !window.__capFreeze) teleport(player.level);
    // cámara: segundo suavizado solo de la altura en los peldaños (la física no cambia); como mucho 0,22 m por debajo y 0,1 por encima del ojo
    // (también en el primer instante de una bajada, fallSpeed < 3: al pasar del rellano al primer peldaño la cámara ya no salta)
    { const fN = player.pos.y - player.eye; if (player._fPrev !== undefined && dt > 0 && Math.abs(fN - player._fPrev) < 1) player.vyF = (player.vyF || 0) + ((fN - player._fPrev) / dt - (player.vyF || 0)) * Math.min(1, dt * 8); else player.vyF = 0; player._fPrev = fN; }
    // (3.ª pasada: bajando una escalera la cámara puede ir 0,18 m por encima del ojo — antes 0,1 y, al topar, seguía cada peldaño a tirones —,
    // pero nunca a menos de 0,12 m del techo o dintel que mide crouch)
    if ((player.onGround || player.fallSpeed < 3) && Math.abs(player.pos.y - camY) < 0.6) camY = Math.min(player.pos.y + 0.18, player.pos.y - player.eye + (player.hc0 || 9) - 0.12, Math.max(player.pos.y - 0.22, camY + (player.pos.y - camY) * Math.min(1, dt * 12))); else camY = player.pos.y;
    camera.position.set(player.pos.x, camY, player.pos.z);
    // nivel, niebla, luz
    if (lv !== player.level) { player.level = lv; zonasPara(lv); ui.setLevel(lv); fogTarget = new THREE.Color(ZONE_FOG[lv][0]); fogDens = ZONE_FOG[lv][1]; ambTarget = ZONE_AMB[lv]; }
    scene.fog.color.lerp(fogTarget, dt * 1.5); scene.fog.density += (fogDens - scene.fog.density) * dt * 1.5; skyMat.uniforms.dark.value += (((lv === "L0" || lv === "L1" || lv === "L2" || lv === "L3") ? 0 : 1) - skyMat.uniforms.dark.value) * dt;
    hemi.intensity += (ambTarget * 0.9 - hemi.intensity) * dt * 1.5; ambient.intensity += (ambTarget * 0.4 - ambient.intensity) * dt * 1.5;
    torch.decay = lv === "L5" ? 1.0 : 1.8; /* (v61) en el túnel estrecho de la escalera de huesos (L5) la roca a 0,3–0,6 m de la linterna salía blanca y quemada («más blanca y brillante que el resto»): caída más suave, igual luz a 2 m y algo más al fondo */ const torchWanted = lv === "L5" ? 0.9 : (lv === "L6" || lv === "L4") ? 1.6 : (lv === "L7" ? (ui.visited.has("L14") ? 0.15 + 0.1 * Math.sin(t * 40) * (Math.random() < 0.3 ? 1 : 0) : 1.2) : 0); torch.intensity += (torchWanted - torch.intensity) * dt * 3;
    // brújula: yaw de la cámara
    const e = new THREE.Euler().setFromQuaternion(camera.quaternion, "YXZ"); ui.setCompass(e.y);
    // láminas: apertura automática al entrar en la zona
    hintTimer -= dt; let near = null;
    // 29-nov: las láminas ya no se abren solas al entrar en su zona (saltaban de golpe, sobre todo la I al empezar): se invita a abrirlas
    // con E (o doble toque) y el aviso late suavemente mientras no se han leído. Los primeros segundos tras «Entrar» quedan para las indicaciones.
    for (const l of LAMINAS) { const d = Math.hypot(player.pos.x - l.pos[0], player.pos.z - l.pos[2]), dy = Math.abs(player.pos.y - l.pos[1]); if (dy < 6 && d < l.r) { near = l; }
      const cerca = dy < 9 && d < l.r + 14; if (cerca && !l._pre) ui.codice.precargar(l); l._pre = cerca; } // (6-dic) dibujo y capas precargados al acercarse
    const hintEl = document.getElementById("hint"), enIntro = performance.now() < (window.__introHasta || 0);
    if (near && !enIntro) {
      const nueva = !ui.visited.has(near.id) && !(near.id === "L07" && !altarMoved);
      if (hintEl) { hintEl.classList.toggle("nueva", nueva); hintEl.classList.add("accion"); }
      if (near.id === "L07" && !altarMoved) ui.hint(`${isTouch ? "Toca aquí para examinar" : "Examinar"} el altar central · la llama del farol oscila`, true);
      else ui.hint(`${isTouch ? (nueva ? "Toca aquí para abrir" : "Toca aquí para releer") : (nueva ? "Abrir" : "Releer")} la lámina ${near.numeral}: ${near.titulo}`, true);
    } else { if (hintEl) hintEl.classList.remove("nueva", "accion"); if (!near && hintTimer <= 0) ui.hint("", false); }
    // puntos de interés
    poiTimer -= dt; let poi = null; for (const p of PUNTOS) { if (p.nivel !== lv) continue; const d = Math.hypot(player.pos.x - p.pos[0], player.pos.z - p.pos[2]); if (d < p.r && Math.abs(player.pos.y - p.pos[1]) < 5) { poi = p; break; } } ui.poi(poi ? poi.texto : null);
    // ratas: intensidad por zona
    const ratInt = lv === "L3" ? 1 : (lv === "L1" || lv === "L4" ? 0.6 : (lv === "L2" ? 0.4 : (lv === "L8" ? 0.8 : 0)));
    rats.update(dt, lv, ratInt); if (!SON.replacesAudio) audio.update(dt, lv, ratInt, t); if (SON.update) { try { SON.update(dt, lv, ratInt, t, { altarMoved, laminaAbierta: ui.open }); } catch (e) { if (!tick._sw) { console.warn("sonido.update", e); tick._sw = 1; } } }
    // tapiz que se agita (D3) en la torre
    if (dyn.tapiz_oeste) { const s = 1 + Math.sin(t * 11) * 0.004 * ratInt + Math.sin(t * 23.7) * 0.003 * ratInt; dyn.tapiz_oeste.scale.set(1, 1, s); dyn.tapiz_oeste.position.x = Math.sin(t * 9) * 0.02 * ratInt; }
    // Negrito (quieto en la torre y en la cripta): respiración y visibilidad con su zona
    updateCat(dt, t);
  }
  // parpadeo de llamas y luces
  for (const l of lights) if (l.userData.flicker && !l.userData.llamas) { const s = l.position.x * 3.1 + l.position.z * 7.3 + l.position.y * 1.7; l.intensity = l.userData.base * (1 + l.userData.flicker * 0.4 * Math.tanh(flick(t, s, 1, 0.9))); } // luces sin llama a su lado (las que la tienen las mueve flamesTick con el factor de su llama)
  if (altarMoved && dyn.altar_central && altarAnim < 1) { altarAnim = Math.min(1, altarAnim + dt / 2.2); const k = altarAnim * altarAnim * (3 - 2 * altarAnim); for (const [n, o] of Object.entries(dyn)) if (/^altar_central/.test(n)) { if (o.userData.z0 === undefined) o.userData.z0 = o.position.z; o.position.z = o.userData.z0 - 1.9 * k; } /* desplazamiento relativo: el altar puede ser un grupo ya colocado */
    for (const c of colliders) if (c.name === "col_altar_central") c.position.z = -1.9 * k; /* su colisión se mueve con él */
    } // (la luz del farol junto al altar se aviva en flamesTick; farol1, luz base dentro de dropBaseLightsIn, no está en la escena)
  flamesTick(t); // llamas que tiemblan sobre su mecha y faroles que oscilan (antes: dyn.farol_0_llama.scale.y, que hacía subir y bajar la bola 7 m)
  sky.position.copy(camera.position);
  // con una lámina abierta el 3D queda detrás, desenfocado: basta 1 de cada 3 fotogramas, y ninguno mientras entra (6-dic: daba tirones
  // a la entrada). (v69) Con el cuaderno abierto (o abriéndose, pasando hoja o cerrándose) queda QUIETO: en la gruta y la caverna cada
  // fotograma costaba 60-80 ms y, bajo el velo desenfocado, el libro daba tirones. Congelarlo también con la lámina sola hacía que, al
  // cerrar, el primer fotograma tras despertar tardara 170-380 ms. Tras cambiar el tamaño de la ventana se pinta uno (`_repinta`).
  if (ui.open) { const quieto3D = !!(ui.codice && ui.codice.L) || (tick._skip = ((tick._skip || 0) + 1) % 3) !== 0 || performance.now() - ui.openT < 650;
    if (quieto3D && !tick._repinta) return; tick._repinta = false; }
  if (PINT.update) { try { PINT.update(dt, t, player.level); } catch (e) { if (!tick._pw) { console.warn("pinturas.update", e); tick._pw = 1; } } }
  if (CRIAT.update) { try { CRIAT.update(dt, t, player.level); } catch (e) { if (!tick._cw) { console.warn("criaturas.update", e); tick._cw = 1; } } }
  if (GRAJ.update) { try { GRAJ.update(dt, t); } catch (e) { if (!tick._gw) { console.warn("grajos.update", e); tick._gw = 1; } } }
  if (VEGE.update) { try { VEGE.update(dt, t); } catch (e) { if (!tick._vw) { console.warn("vegetacion.update", e); tick._vw = 1; } } }
  if (LOOK.update) { try { LOOK.update(dt, t, player.level); } catch (e) { if (!tick._lw) { console.warn("look.update", e); tick._lw = 1; } } }
  // (11-dic) si el navegador ha perdido el contexto gráfico (el teléfono se quedó sin memoria), no se dibuja hasta que lo devuelva:
  // three lo rehace solo al recuperarlo; dibujar entretanto solo llenaba la consola de errores
  if (renderer.getContext().isContextLost()) return;
  if (LOOK.render) { try { LOOK.render(t); } catch (e) { if (!tick._lr) { console.warn("look.render", e); tick._lr = 1; } paint.render(t); } } else paint.render(t);
}
tick();
window.THREE = THREE; window.exham = { catState, cat, paint, LOOK, ZONES, lights, teleport, ray, player, camera, ui, scene, dyn, groundAt, colliders, camColliders, bodyPen, PORTALES, portalT: -1e9, get level() { return player.level; }, get altarMoved() { return altarMoved; }, start() { if (!running) document.getElementById('enter').click(); }, setYaw };

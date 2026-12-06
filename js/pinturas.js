// Exham Priory · piezas pintadas (Gemini, con el estilo de las láminas) colocadas en el recorrido.
// Retratos de los de la Poer y vidrieras emplomadas en la gran estancia, lomos de libros en las librerías del estudio,
// la estela del sol en la cripta, las dos inscripciones romanas del cuento en la capilla de las ruinas, la alacena de peltre de la cocina de 1610 y tres telones de fondo (valle, gruta, caverna nocturna).
// Todo es visual: planos o volúmenes finos con material toon + LOOK.patchMaterial, sin colisión, a 1–2 cm de la superficie
// que tapan. Las medidas salen de sondeos con rayos sobre la escena (tools/views/pinturas.json para comprobarlo).
// Imágenes preparadas por assets/pinturas/procesar.py a partir de assets/gemini_ag/piezas/.
//   export async function init(ctx)      ctx = { THREE, scene, grad, LOOK, texLoader, ... } (lo llama main.js)
//   export function update(dt, t, nivel) muestra solo los grupos del nivel actual y sus vecinos
let THREE = null, C = null;
const DIR = "assets/pinturas/";
const GROUPS = {};     // nombre -> { group, niveles:Set }
const TEX = {};

// ---------------------------------------------------------------- utilidades
function tex(file, opts = {}) {
  const key = file + (opts.repeat ? "|r" : "");
  if (TEX[key]) return TEX[key];
  // hasta 5 reintentos espaciados si el servidor corta la conexión (pasa con muchas cargas simultáneas)
  const retry = (n) => setTimeout(() => C.texLoader.load(DIR + file + "?r=" + n + "_" + Date.now(),
    (t2) => { t.image = t2.image; t.needsUpdate = true; }, undefined, () => { if (n < 5) retry(n + 1); }), 1500 * n);
  const t = C.texLoader.load(DIR + file, undefined, undefined, () => retry(1));
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (opts.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  TEX[key] = t; return t;
}
// material toon con la imagen; emis = cuánto se ilumina por sí misma (telones); fog = fracción de niebla que recibe
function mat(name, map, o = {}) {
  const m = new THREE.MeshToonMaterial({ color: new THREE.Color(o.color ?? 0xffffff), gradientMap: C.grad, map: map || null, side: o.side ?? THREE.FrontSide });
  if (map && o.emis) { m.emissive = new THREE.Color(o.emisColor ?? 0xffffff); m.emissiveMap = map; m.emissiveIntensity = o.emis; }
  if (o.alpha) { m.transparent = true; m.alphaTest = o.alphaTest ?? 0.3; m.depthWrite = o.depthWrite ?? true; }
  if (o.fog !== undefined && o.fog !== 1) {
    const k = Number(o.fog).toFixed(3);
    if (o.fog === 0) m.fog = false;
    else m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <fog_fragment>",
      `#ifdef USE_FOG\n#ifdef FOG_EXP2\n float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );\n#else\n float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );\n#endif\n gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor * ${k} );\n#endif`); };
    m.customProgramCacheKey = () => "pintura_fog_" + k;   // programa propio: no compartirlo con materiales sin este cambio
  }
  m.name = "pintura_" + name;
  if (C.LOOK && C.LOOK.patchMaterial) { try { C.LOOK.patchMaterial(m, m.name); } catch (e) { console.warn("pinturas: patchMaterial", e); } }
  return m;
}
function group(name, niveles) { const g = new THREE.Group(); g.name = "pinturas_" + name; C.scene.add(g); GROUPS[name] = { group: g, niveles: new Set(niveles) }; return g; }
// orienta un objeto cuya cara frontal es +z local hacia la normal n (en el plano horizontal)
function place(o, pos, n) { o.position.set(pos[0], pos[1], pos[2]); o.lookAt(pos[0] + n[0], pos[1] + n[1], pos[2] + n[2]); o.updateMatrixWorld(true); return o; }
// volumen fino: cara frontal con la imagen, cantos de otro material
function slab(w, h, d, front, side) { const g = new THREE.BoxGeometry(w, h, d); const m = new THREE.Mesh(g, [side, side, side, side, front, side]); m.frustumCulled = true; return m; }

// ---------------------------------------------------------------- 1. retratos (gran estancia)
// Muros: oeste x = -13.0, este x = +13.0, norte z = -11.0. Los marcos viejos sobresalen 7 cm del muro; el volumen
// nuevo va de 1 cm a 8.5 cm del muro (1.5 cm por delante del marco viejo) y es mayor que él en todo su contorno.
function retratos() {
  const g = group("estancia", ["L0", "L1", "L2"]);
  const canto = mat("marco_canto", null, { color: 0x2e2419 });
  const D = 0.075, OFF = 0.0475; // grosor y distancia del centro al muro
  const P = [
    // [imagen, muro, centro (z o x), y, ancho, alto]
    ["retrato_3.jpg", "W", -0.145, 3.905, 1.125, 1.5],    // s. XVIII, peluca (sustituye a «retrato_busto»)
    ["retrato_1.jpg", "W", 2.555, 4.405, 2.175, 2.9],     // s. XVI, gorguera: el gran retrato (sustituye a «retrato_cuerpo»)
    ["retrato_2.jpg", "W", 5.0, 3.83, 1.0875, 1.45],      // dama s. XVII (sustituye a «retrato_busto2»)
    ["retrato_5.jpg", "N", -7.895, 3.95, 1.125, 1.5],     // la dama, otro encuadre, en el marco del caballero
    ["retrato_4.jpg", "E", 5.305, 3.855, 1.125, 1.5],     // el caballero, otro encuadre, en el marco de la dama
  ];
  for (const [file, wall, c, y, w, h] of P) {
    const m = slab(w, h, D, mat(file.replace(".jpg", ""), tex(file)), canto);
    if (wall === "W") place(m, [-13.0 + OFF, y, c], [1, 0, 0]);
    else if (wall === "E") place(m, [13.0 - OFF, y, c], [-1, 0, 0]);
    else place(m, [c, y, -11.0 + OFF], [0, 0, 1]);
    m.name = "pintura_" + file; g.add(m);
  }
}

// ---------------------------------------------------------------- 1b. vidrieras de la gran estancia
// Emplomado en rombos con la luz del atardecer (vidriera.png, solo las dos luces): plano 1.5 cm por delante del vidrio
// liso de cada ventanal (vidriera_sur z = 11.84, vidriera_norte z = -11.79); el parteluz y los travesaños de piedra quedan delante.
function vidrieras() {
  const g = group("vidrieras", ["L0", "L1", "L2"]);
  const m = mat("vidriera", tex("vidriera_vidrio.jpg"), { color: 0xf4e2c4, emis: 1.0, emisColor: 0xffcf94 });
  const V = [
    // [x0, x1, y0, y1, z, normal z]
    [-11.75, -9.75, 1.22, 4.561, 11.825, -1], [-6.9, -4.6, 1.22, 4.982, 11.825, -1],
    [4.6, 6.9, 1.22, 4.982, 11.825, -1], [9.75, 11.75, 1.22, 4.561, 11.825, -1],
    [-11.65, -9.85, 1.25, 5.15, -11.775, 1],
  ];
  for (const [x0, x1, y0, y1, z, nz] of V) {
    const w = x1 - x0 - 0.02, h = y1 - y0 - 0.02;
    const q = new THREE.Mesh(geoVidriera(w, h), m);
    place(q, [(x0 + x1) / 2, (y0 + y1) / 2, z], [0, 0, nz]); q.name = "pintura_vidriera"; g.add(q);
  }
}

// (6-dic) vidriera_vidrio.jpg (448×960) trae, bajo el vidrio, un alféizar de piedra pintado y 150 px de relleno negro: antes la imagen
// entera se estiraba sobre el vano y ese tercio bajo salía como una franja de piedra y dos paños negros sobre el asiento. Ahora solo se usa
// el vidrio (filas 0-613) y cada luz toma su trozo con el mismo paso en ancho y en alto (los rombos no se deforman); el parteluz pintado
// (columnas 198-237) cae justo detrás del de piedra, de 11 cm y en el centro del vano (medido con rayos en los cinco ventanales).
function geoVidriera(w, h) {
  const IW = 448, IH = 960, VH = 613, ML = 198, MR = 237, PL = 0.055;
  const pxm = VH / h, px = Math.min((w / 2 - PL) * pxm, ML - 2, IW - 2 - MR);
  const xs = [-w / 2, -PL, PL, w / 2], us = [ML - px, ML, MR, MR + px].map((c) => c / IW), v0 = 1 - VH / IH;
  const pos = [], uv = [], nor = [], idx = [];
  for (const [y, v] of [[-h / 2, v0], [h / 2, 1]]) for (let i = 0; i < 4; i++) { pos.push(xs[i], y, 0); uv.push(us[i], v); nor.push(0, 0, 1); }
  for (let i = 0; i < 3; i++) idx.push(i, i + 1, i + 5, i, i + 5, i + 4);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------- 2. estudio: lomos de libros y el cuadro pequeño
// Cada hueco de librería (entre montantes, del zócalo a la cornisa) se tapa con la tira de 4 baldas pintada,
// alineando sus baldas con las de madera (yb0 = canto superior de la balda baja, paso = distancia entre baldas).
function estudio() {
  const g = group("estudio", ["L1", "L2", "L3"]);
  const t = tex("estanteria_tira.jpg", { repeat: true });
  const m = mat("estanteria", t);
  const PX_ROW = 208, PX_W = 1122;   // filas de la tira original (px) y ancho útil
  // (3-dic) sin tiras: las librerías del estudio son ahora modelos de Meshy con su textura (js/libreros.js) y las de la antesala se
  // quitaron a pedido del usuario; las tiras pintadas se veían como imágenes recortadas
  const B = [];
  for (const [ax, p, n, c, w, y0, y1, yb0, paso, du] of B) {
    const h = y1 - y0, geo = new THREE.PlaneGeometry(w, h, 1, 1); const uv = geo.attributes.uv, pos = geo.attributes.position;
    const uPerM = (PX_ROW / paso) / PX_W;
    for (let i = 0; i < uv.count; i++) { const lx = pos.getX(i), ly = pos.getY(i); const wy = (y0 + y1) / 2 + ly; uv.setXY(i, du + (lx + w / 2) * uPerM, (wy - yb0) / (4 * paso)); }
    const mesh = new THREE.Mesh(geo, m);
    place(mesh, ax === "z" ? [c, (y0 + y1) / 2, p] : [p, (y0 + y1) / 2, c], n); mesh.name = "pintura_libros"; g.add(mesh);
  }
  // cuadro pequeño sobre la chimenea: el lienzo tosco se cubre con un retrato (el marco de madera se queda)
  const q = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.72), mat("retrato_estudio", tex("retrato_estudio.jpg")));
  place(q, [-14.05, 9.70, -5.605], [0, 0, 1]); q.name = "pintura_retrato_estudio"; g.add(q);
}

// ---------------------------------------------------------------- 3. cripta: estela con el sol de rayos
// «una especie de sol del que salían unos rayos en todas las direcciones»: estela de 1.41 m delante del relieve viejo
// (que queda dentro del volumen), junto al muro oeste entre dos pilares.
function cripta() {
  const g = group("cripta", ["L4", "L5"]);
  const piedra = mat("estela_canto", null, { color: 0x8a8270 });
  const s = slab(1.41, 1.41, 0.30, mat("disco_solar", tex("disco_solar.jpg"), { color: 0xcfc6b0 }), piedra);
  place(s, [-23.485, -11.325, 7.325], [1, 0, 0]); s.name = "pintura_estela_sol"; g.add(s);
}

// ---------------------------------------------------------------- 3b. capilla romana (ruinas): las inscripciones del cuento
// «P. GETAE. PROP… TEMP… DONA» y «L. PRAEC… VS… PONTIFI… ATYS», dos sillares labrados (recortes de inscripcion_romana.png)
// empotrados en el muro norte (z ≈ 75.43–75.48, normal +z) a ambos lados del vano de entrada (x -1.5…1.5).
function capilla() {
  const g = group("capilla", ["L6", "L7"]);
  const piedra = mat("sillar_canto", null, { color: 0x7d7766 });
  const S = [["inscripcion_a.jpg", -3.3, -38.05], ["inscripcion_b.jpg", 3.3, -38.45]];
  for (const [file, x, y] of S) {
    const w = 1.5, h = w * 139 / 491;
    const s = slab(w, h, 0.10, mat(file.replace(".jpg", ""), tex(file), { color: 0xd8d2c4 }), piedra);
    place(s, [x, y, 75.48], [0, 0, 1]); s.name = "pintura_" + file; g.add(s);
  }
}

// ---------------------------------------------------------------- 4. cocina de 1610: alacena con peltre
function cocina() {
  const g = group("cocina", ["L6"]);
  const roble = mat("alacena_canto", null, { color: 0x3b2c1f });
  const a = slab(1.6, 1.2, 0.22, mat("alacena_peltre", tex("alacena_peltre.jpg")), roble);
  place(a, [45.21, -37.62, 72.0], [1, 0, 0]); a.name = "pintura_alacena"; g.add(a);
}

// ---------------------------------------------------------------- 5. telones de fondo
// arco vertical (cilindro abierto) visto desde su centro; u crece hacia la derecha del que mira
function arc(cx, cz, R, aMid, span, y0, y1, N = 48) {
  const pos = [], uv = [], nor = [], idx = [];
  for (let i = 0; i <= N; i++) { const a = aMid - span / 2 + span * i / N; const x = cx + R * Math.cos(a), z = cz + R * Math.sin(a);
    for (const [y, v] of [[y0, 0], [y1, 1]]) { pos.push(x, y, z); uv.push(i / N, v); nor.push(-Math.cos(a), 0, -Math.sin(a)); } }
  for (let i = 0; i < N; i++) { const a = 2 * i, b = a + 1, c = a + 2, d = a + 3; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
function telones() {
  // valle: ya no es el cuadro entero del valle (a 195 m se veía de canto como un rectángulo de esquinas redondas y chocaba con
  // las laderas en terrazas, que ahora llegan en 3D hasta x ≈ -800), sino solo la franja de lomas lejanas (valle_horizonte.png,
  // de assets/pinturas/valle_horizonte.py) muy lejos, detrás de la cresta del terreno: arco de 120° a 640 m del castillo, cresta
  // pintada a ~13–15° sobre el horizonte del risco (la del terreno queda a 8–12°), base tapada por el terreno y fundida.
  // Mezcla transparente sin escribir profundidad: el posproceso lo toma por cielo (sin contorno de tinta alrededor del telón).
  const gv = group("valle", ["L0", "L1", "L2", "L3"]);
  const R = 640, SPAN = 2.1, Y0 = 70, Y1 = 190;
  const mv = mat("valle_horizonte", tex("valle_horizonte.png"), { color: 0x4a4740, emis: 0.78, alpha: true, alphaTest: 0.02, depthWrite: false, side: THREE.DoubleSide, fog: 0.55 });
  const v = new THREE.Mesh(arc(-20, 30, R, Math.PI, SPAN, Y0, Y1, 72), mv); v.name = "pintura_valle"; v.renderOrder = -1; gv.add(v);
  // gruta: «donde la cueva sigue», la boca del extremo sur (z = 133.6, x 17.2–46.8, techo ≈ -27). (28-nov) Ya NO hay telón pintado
  // (fondo_cueva.jpg): detrás está la caverna de verdad (caverna_hanwell, que se dibuja desde L6), el cartel claro y recortado se veía como un
  // póster y quedaba en mitad del suelo (se atravesaba al bajar a L7). En su lugar, racimos de estalactitas (assets/props/estalagmitas.glb)
  // colgados del dintel de la boca y, más al fondo, del techo de la caverna: siluetas oscuras, sin luz propia y con toda la niebla, que se
  // pierden en la oscuridad. Todas a ≥ 4 m del suelo (no estorban al paso) y unas pocas estalagmitas sobre rocas a las que no se sube.
  const gg = group("gruta", ["L6", "L7"]);
  estalactitasBoca(gg);
  rocasBoca(gg);
  // velosBoca();   // (29-nov) quitados: desde la gruta se leían como una sombra negra plana que se comía el suelo y la boca
  // caverna nocturna: la sima, el puente de roca y el agua negra al fondo (muro sur z ≈ 204.9, detrás del agua)
  const gc = group("caverna", ["L6", "L7"]);
  // (28-nov) más oscuro y con algo de niebla: sin ella, a 70 m, el fondo pintado brillaba más que la propia caverna
  const ab = new THREE.Mesh(new THREE.PlaneGeometry(34, 19.1), mat("abismo_fondo", tex("abismo_fondo.jpg"), { color: 0x24231f, emis: 0.3, fog: 0.45 }));
  place(ab, [30.0, -33.95, 204.6], [0, 0, -1]); ab.name = "pintura_abismo"; gc.add(ab);
}

// (29-nov, v2) masas de roca irregulares que rompen los cantos rectos de la boca (lados y dintel), con el material de la propia gruta
// (sin brillo), y 3 velos oscuros de borde difuso a distintas hondas que oscurecen el interior con la distancia
let VELOS = [];
function rocasBoca(gg) {
  let tries = 0;
  const go = () => {
    const src = C.scene.getObjectByName("zone_gruta_piedra_gruta");
    if (!src && tries++ < 40) return setTimeout(go, 500);
    const m = src ? src.material.clone() : mat("roca_boca", null, { color: 0x3a372f });
    if (m.emissive) m.emissive.setScalar(0);
    let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // [x, y, z, rx, ry, rz]
    const B = [[19.3, -41.5, 132.6, 1.9, 2.6, 2.2], [19.0, -37.0, 133.4, 1.6, 2.4, 1.9], [19.6, -33.4, 132.2, 2.0, 1.8, 2.3], [20.8, -30.6, 132.0, 2.6, 1.5, 2.2],
      [44.7, -41.6, 132.4, 1.8, 2.4, 2.1], [45.0, -37.4, 133.2, 1.7, 2.6, 2.0], [44.4, -33.2, 132.4, 2.0, 1.9, 2.4], [43.2, -30.6, 132.1, 2.7, 1.5, 2.3],
      [25.5, -30.2, 132.3, 3.4, 1.4, 1.9], [32.0, -29.8, 132.0, 3.8, 1.5, 2.1], [38.6, -30.3, 132.4, 3.2, 1.4, 1.9]];
    for (const [x, y, z, rx, ry, rz] of B) {
      const g = new THREE.IcosahedronGeometry(1, 3), P = g.attributes.position, v = new THREE.Vector3(), ph = rnd() * 9;
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const n = v.clone().normalize();
        const d = 1 + 0.28 * Math.sin(n.x * 4.1 + ph) * Math.cos(n.y * 3.7 + ph * 1.3) + 0.16 * Math.sin(n.z * 7.3 + n.x * 5.1 + ph) + 0.07 * Math.sin(n.y * 13 + n.x * 11 + ph);
        P.setXYZ(i, n.x * d * rx, n.y * d * ry, n.z * d * rz); }
      g.computeVertexNormals();
      // el uv por proyección, para que lleve la textura de la roca
      const uv = new Float32Array(P.count * 2); for (let i = 0; i < P.count; i++) { uv[2 * i] = (P.getX(i) + P.getZ(i)) / 4; uv[2 * i + 1] = P.getY(i) / 4; } g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rnd() * 0.5, rnd() * 6, rnd() * 0.5); o.name = "roca_boca"; gg.add(o);
    }
  };
  go();
}
function veloTex() {
  const c = document.createElement("canvas"); c.width = 256; c.height = 128; const x = c.getContext("2d");
  const g = x.createRadialGradient(128, 64, 6, 128, 64, 126); g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(0.55, "rgba(0,0,0,0.85)"); g.addColorStop(0.85, "rgba(0,0,0,0.3)"); g.addColorStop(1, "rgba(0,0,0,0)");
  x.save(); x.scale(1, 0.5); x.translate(0, 64); x.fillStyle = g; x.fillRect(0, -64, 256, 256); x.restore();
  // borde irregular: grumos de ruido
  for (let i = 0; i < 90; i++) { const a = Math.random() * 6.283, r = 52 + Math.random() * 12; x.fillStyle = "rgba(0,0,0," + (0.05 + Math.random() * 0.12) + ")"; x.beginPath(); x.arc(128 + Math.cos(a) * r * 2.0, 64 + Math.sin(a) * r, 5 + Math.random() * 10, 0, 6.283); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function velosBoca() {
  const gv = group("velos", ["L6", "L7"]); const t = veloTex();
  for (const [z, w, h, op] of [[137.5, 26, 13, 0.42], [147, 36, 16, 0.5], [160, 50, 20, 0.6]]) {
    const m = new THREE.MeshBasicMaterial({ map: t, color: 0x040403, transparent: true, opacity: op, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); q.position.set(32, -36.2, z); q.rotation.y = Math.PI; q.renderOrder = 5; q.name = "velo_boca"; q.userData.op = op; gv.add(q); VELOS.push(q);
  }
}

// la textura de las estalactitas trae alfa < 1: paint.js lo toma por llama (alfa 0) y pinta un halo blanco; se fuerza alfa 1
function opaca(m) { const prev = m.onBeforeCompile, k0 = m.customProgramCacheKey ? m.customProgramCacheKey() : "";
  m.onBeforeCompile = function (sh, r) { if (prev) prev.call(this, sh, r); sh.fragmentShader = sh.fragmentShader.replace("#include <dithering_fragment>", "#include <dithering_fragment>\n gl_FragColor.a = 1.0;"); };
  m.customProgramCacheKey = () => k0 + "_a1"; m.needsUpdate = true; return m; }
// sin respuesta a la luz: la luz de la caverna que hay justo encima las sobreiluminaba y el posproceso les pintaba un halo blanco
function basica(map) { const m = new THREE.MeshBasicMaterial({ map: map || null, color: 0x15130f, fog: false }); m.name = "estalactitas_basica"; m.customProgramCacheKey = () => "estal_basica"; return m; }
function estalactitasBoca(gg) {
  if (!C.loadGLB) return;
  C.loadGLB("assets/props/estalagmitas.glb").then((g) => {
    let src = null; g.scene.traverse((o) => { if (o.isMesh && !src) src = o; }); if (!src) return;
    const geo = src.geometry.clone(); geo.computeBoundingBox(); const bb = geo.boundingBox, h0 = bb.max.y - bb.min.y;
    const m = basica(src.material && src.material.map ? src.material.map : null);
    const cols = ["col_gruta", "col_caverna_hanwell"].map((n) => C.scene.getObjectByName(n)).filter(Boolean);
    const rc = new THREE.Raycaster(); rc.firstHitOnly = true;
    const cast = (x, y, z, dy, far) => { rc.set(new THREE.Vector3(x, y, z), new THREE.Vector3(0, dy, 0)); rc.far = far; const h = rc.intersectObjects(cols, false)[0]; return h ? h.point.y : null; };
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const M = [], dummy = new THREE.Object3D();
    // [x, z, escala, colgada]: el dintel de la boca (z 132–134) y el techo de la caverna detrás (z 137–150), escalonados en hondura
    // (en el dintel, pocas y a saltos: en fila regular parecían una hilera de colgajos)
    const spots = [[18.8, 133.0, 3.0, 1], [26.5, 132.3, 4.6, 1], [35.2, 133.3, 3.3, 1], [45.0, 132.5, 4.1, 1],
      [21.0, 138.5, 5.2, 1], [29.5, 139.5, 4.4, 1], [38.5, 138.0, 5.0, 1], [24.5, 136.2, 3.6, 1], [33.0, 136.8, 4.0, 1], [42.0, 137.2, 3.8, 1], [25.0, 143.0, 4.8, 1], [37.0, 142.5, 4.4, 1], [30.0, 149.0, 5.2, 1], [21.5, 148.5, 4.6, 1], [39.0, 151.0, 5.0, 1], [17.0, 144.0, 4.6, 1], [33.5, 147.0, 5.4, 1], [43.0, 146.0, 4.2, 1], [26.0, 151.0, 5.0, 1],
      [19.6, 131.8, 4.2, 1], [22.8, 132.6, 2.6, 1], [28.6, 131.9, 3.4, 1], [31.2, 133.4, 5.4, 1], [33.4, 132.0, 2.4, 1], [37.4, 132.7, 4.8, 1], [42.6, 133.2, 3.6, 1], [44.4, 131.6, 4.4, 1], [24.2, 134.2, 2.8, 1], [34.6, 134.4, 3.0, 1], [40.8, 134.6, 2.6, 1],
      [19.4, 130.6, 3.4, 0], [44.6, 130.4, 3.6, 0], [20.4, 134.6, 2.8, 0], [43.8, 135.2, 3.0, 0],
      [16.0, 128.2, 3.0, 0], [47.5, 125.8, 3.2, 0], [20.2, 131.2, 2.4, 0]];
    for (const [x, z, sc, hang] of spots) {
      const s = sc * (0.85 + rnd() * 0.3), yaw = rnd() * Math.PI * 2;
      if (hang) { const c = cast(x, -39, z, 1, 30); if (c === null) continue; const tip = c - h0 * s; if (tip < -36.5) continue; // nada por debajo de 4 m del suelo
        dummy.position.set(x, c + bb.min.y * s * -1 - h0 * s + 0.15 * s, z); dummy.rotation.set(Math.PI, yaw, 0); }
      else { const gy = cast(x, -30, z, -1, 14); if (gy === null || gy < -39.2) continue; dummy.position.set(x, gy - bb.min.y * s - 0.1 * s, z); dummy.rotation.set(0, yaw, 0); }
      dummy.scale.setScalar(s); dummy.updateMatrix(); M.push([dummy.matrix.clone(), !hang ? 0 : z < 135.2 ? 1 : z < 141 ? 2 : 3]);
    }
    if (!M.length) return;
    // (2.ª vuelta) sin luz en la caverna vista desde L6 las colgadas no se veían y la boca era un arco negro plano, como un decorado. Una
    // luz propia mínima y escalonada por hondura (sin luces nuevas): el dintel se lee, las de detrás apenas, y se pierden en lo oscuro
    const EMIS = [0, 0, 0, 0]; // (29-nov) sin luz propia: las estalactitas no brillan // el dintel ya lo alumbra la gruta (con más, sus racimos se veían pálidos)
    for (let band = 0; band < 4; band++) {
      const Mb = M.filter((e) => e[1] === band); if (!Mb.length) continue;
      const mb = band ? basica(src.material && src.material.map ? src.material.map : null) : m;
      
      const im = new THREE.InstancedMesh(geo, mb, Mb.length); Mb.forEach((e, i) => im.setMatrixAt(i, e[0])); im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere && im.computeBoundingSphere(); im.name = band ? "estalactitas_boca_" + band : "estalactitas_boca"; gg.add(im);
    }
  }).catch((e) => console.warn("pinturas: estalagmitas", e));
}

// ---------------------------------------------------------------- API
export async function init(ctx) {
  C = ctx; THREE = ctx.THREE;
  if (!C.texLoader) C.texLoader = new THREE.TextureLoader();
  for (const f of [retratos, vidrieras, estudio, cripta, capilla, cocina, telones]) { try { f(); } catch (e) { console.warn("pinturas:", f.name, e); } }
  window.__pinturas = { GROUPS };
}
let lastLv = null;
export function update(dt, t, nivel) {
  if (VELOS.length && C.camera) { const f = Math.max(0, Math.min(1, (133 - C.camera.position.z) / 14)); for (const q of VELOS) { q.material.opacity = q.userData.op * f; q.visible = f > 0.01; } }
  if (!nivel || nivel === lastLv) return; lastLv = nivel;
  for (const k in GROUPS) { const G = GROUPS[k]; G.group.visible = G.niveles.has(nivel); }
}

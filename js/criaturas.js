// Exham Priory · criaturas y huesos (ratas, mar de huesos, montones óseos, gatos de la estancia).
// Cargado dinámicamente por js/main.js.

export const replacesRats = true;
// «En la casa nadie las ve» (tools/personajes.md §2.6): las ratas solo se oyen tras los muros. Pon true para volver a verlas.
const RATAS_VISIBLES = false;
export const replacesBones = true;

// PRNG determinista (Mulberry32) para que huesos, montones y ratas sean reproducibles.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Intensidad de ratas por nivel (igual que main.js).
function ratIntensityFor(lv) {
  if (lv === "L3") return 1.0;
  if (lv === "L1" || lv === "L4") return 0.6;
  if (lv === "L2") return 0.4;
  if (lv === "L8") return 0.8;
  return 0;
}

// Extrae mallas por nombre (con transformaciones de nodo aplicadas).
function extractMeshes(gltf) {
  const out = {};
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const key = (o.name || "").replace(/\.\d+$/, "");
    const geo = o.geometry.clone();
    geo.applyMatrix4(o.matrixWorld);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    out[key] = { geometry: geo, material: o.material };
  });
  return out;
}

// Calcula esfera envolvente real de un InstancedMesh para que frustumCulled funcione bien.
function computeInstancedBounds(THREE, instMesh, matricesCount, localRadius) {
  if (matricesCount <= 0) {
    instMesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -999, 0), 0.1);
    return;
  }
  const box = new THREE.Box3();
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  let maxScale = 1;
  for (let i = 0; i < matricesCount; i++) {
    instMesh.getMatrixAt(i, m);
    p.setFromMatrixPosition(m);
    s.setFromMatrixScale(m);
    const ms = Math.max(s.x, s.y, s.z);
    if (ms > maxScale) maxScale = ms;
    box.expandByPoint(p);
  }
  const sph = new THREE.Sphere();
  box.getBoundingSphere(sph);
  sph.radius += localRadius * maxScale + 0.25;
  instMesh.boundingSphere = sph;
  instMesh.boundingBox = box.expandByScalar(localRadius * maxScale + 0.25);
}

// Modula el atributo de color de vértice (AO horneado) para pelajes con patrón sutil (atigrado / bicolor).
function makePatternedCatGeometry(THREE, baseGeo, pattern) {
  if (!pattern) return baseGeo;
  const geo = baseGeo.clone();
  const pos = geo.attributes.position;
  const col = geo.attributes.color;
  if (!col) return geo;
  const arr = new Float32Array(col.array.length);
  const itemSize = col.itemSize;
  const bb = geo.boundingBox || (geo.computeBoundingBox(), geo.boundingBox);
  const h = Math.max(0.05, bb.max.y - bb.min.y);
  const len = Math.max(0.05, bb.max.x - bb.min.x);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = (y - bb.min.y) / h;
    const nx = (x - bb.min.x) / len;
    let r = col.getX(i);
    let g = col.getY(i);
    let b = col.getZ(i);

    if (pattern === "atigrado") {
      // Rayas atigradas pardas más oscuras en el lomo y flancos, vientre algo más claro.
      const wave = 0.5 + 0.5 * Math.sin(x * 46.0 + Math.abs(z) * 18.0 + Math.sin(y * 16.0) * 1.4);
      const dorsal = Math.max(0, Math.min(1, (ny - 0.18) / 0.55));
      const stripe = 1.0 - dorsal * 0.42 * (wave > 0.45 ? 1.0 : 0.15);
      const belly = 1.0 + (1.0 - dorsal) * 0.16;
      const k = stripe * belly;
      r *= k;
      g *= k * 0.96;
      b *= k * 0.88;
    } else if (pattern === "blanconegro") {
      // Manto oscuro (carbón apagado) sobre dorso, coronilla y cola; pecho, vientre y patas claros.
      const patchNoise = Math.sin(x * 11.0 + 0.7) * Math.cos(z * 14.0 - 0.4);
      const isDark =
        (ny > 0.42 + 0.14 * patchNoise && nx < 0.86) ||
        (nx < 0.22 && ny > 0.18) ||
        (ny > 0.72 && Math.abs(z) < 0.045);
      const k = isDark ? 0.23 : 1.0;
      r *= k;
      g *= k * 0.99;
      b *= k * 0.97;
    }

    const base = i * itemSize;
    arr[base] = Math.min(1, r);
    arr[base + 1] = Math.min(1, g);
    arr[base + 2] = Math.min(1, b);
    if (itemSize === 4) arr[base + 3] = col.getW(i);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(arr, itemSize));
  return geo;
}

// =========================================================================
// HUESOS v2 · mar de huesos, montones, esqueletos (assets/criaturas/huesos2.glb + huesos2_plan.json)
//   Las piezas (cráneos con cuencas y dientes, mandíbulas, cajas torácicas, pelvis, huesos largos, manos…) salen de un
//   campo de distancia (blender/criaturas/huesos2_sdf.py) con AO y «tinta» horneadas en el color de vértice; la
//   colocación (apilado por mapa de alturas sobre la geometría real de cada zona, montones con núcleo oscuro, esqueletos
//   en posturas de pánico) la hace blender/criaturas/huesos2_colocar.py. Aquí: un InstancedMesh por tipo de pieza y
//   nivel de detalle; cada fotograma se eligen los trozos de 8 m visibles (frustum) y su LOD por distancia:
//   L0 de cerca, L1 a media distancia (sin las piezas diminutas), L2 lejos (solo las piezas que asoman: se descartan
//   primero las hundidas y oscuras). Cada pieza lleva un color de instancia = tinte × sombra (las que quedan entre
//   otras salen oscuras: la tinta entre los huesos de las láminas 06/07/10).
// =========================================================================
const H2_CHUNK = 8.0;
// v57: la gruta tenía ~63 000 huesos sueltos encima de un suelo también pintado de huesos; el usuario lo veía recargado y de poca calidad.
// Fuera de los montones se conservan racimos (ruido de baja frecuencia) con calvas de tierra entre ellos y una pizca dispersa.
const h2Hash = (i) => { let h = Math.imul((i | 0) ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
function h2Noise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const v = (a, b) => h2Hash(Math.imul(a, 73856093) ^ Math.imul(b, 19349663));
  return (v(xi, zi) * (1 - sx) + v(xi + 1, zi) * sx) * (1 - sz) + (v(xi, zi + 1) * (1 - sx) + v(xi + 1, zi + 1) * sx) * sz;
}
function h2Keep(i, x, z, cores) {
  for (const [cx, , cz, rx, rz, , yaw] of cores || []) {
    if (Math.abs(x - cx) > rx * 1.5 || Math.abs(z - cz) > rx * 1.5) continue;
    const c = Math.cos(yaw), s = Math.sin(yaw), u = (x - cx) * c - (z - cz) * s, v = (x - cx) * s + (z - cz) * c;
    if ((u / (rx * 1.35)) ** 2 + (v / (rz * 1.35)) ** 2 < 1) return true; // el montón y su falda
  }
  const n = 0.65 * h2Noise(x / 7, z / 7) + 0.35 * h2Noise(x / 2.6 + 17.3, z / 2.6 - 5.1);
  const p = 0.08 + 0.6 * Math.min(1, Math.max(0, (n - 0.45) / 0.28));   // ~27 % de los sueltos (11 300 de 41 000)
  return h2Hash(i * 7919 + 13) < p;
}
const H2_TINY = new Set(["vertebra", "clavicula", "mano", "pie", "perone"]);
const H2_SMALL = new Set(["costilla", "mandibula", "escapula", "radio"]);
// claros sin huesos sueltos alrededor de los esqueletos completos de Meshy (props.json: esq_gruta_*, esq_sima_a, esq_cripta_a), para que se lean como figuras
// puntos desde donde se miran los huesos (posiciones de pie habituales, x/z); los cráneos sueltos cercanos les dan la cara
const H2_MIRADORES = {
  gruta: [[-13, 46], [6, 60], [17, 81], [22, 84.5], [40, 64], [24, 100], [17, 56], [24, 71.5], [36.7, 47.7], [19.2, 117.5], [30, 135]],
  celdas: [[1.5, 106.8], [0.6, 84.2], [1, 95]],
  escalera: [[-13.5, 9], [-17.6, 15.5], [-19.85, 11.55], [-22.4, 12.3], [-17.0, 12.1]], // (v61) + el borde del orificio, desde donde se mira la escalera
};
// (v61) escalera de huesos (L5): línea de las narices de los peldaños (cripta.py: stair_y) y suelo del pasadizo al pie (PASSAGE).
// Los núcleos de sus montones eran domos de base horizontal (y0) sobre un tramo que cae 1,1 m por metro: cuesta arriba quedaban
// enterrados y cuesta abajo flotaban hasta 1,5 m sobre los peldaños, una losa lenticular pintada con huesos («papel recortado»).
function escSuelo(x) {
  if (x >= -18) return -12.2;
  if (x >= -20.2) return -12.2 + (-14.475 + 12.2) * (-18 - x) / 2.2;
  if (x >= -22) return -12 - 1.125 * (-18 - x);
  if (x >= -22.6) return -16.5 - 0.1 * (-22 - x) / 0.6;
  return -16.6 + (-18.15 + 16.6) * Math.min(1, (-22.6 - x) / 2.4);
}
// (v64) solo quedan los claros de los dos esqueletos de la gruta (esq_gruta_a, esq_gruta_c): los demás se retiraron (un ejemplar por modelo)
const H2_CLAROS = [[-8.5, 51.5, 1.35], [-10.5, 57.5, 1.25],
  [-4.5, 56.0, 1.1], [14.0, 72.0, 1.3], [21.5, 75.5, 1.1], [25.0, 79.5, 1.0], [-23.8, 11.8, 1.2], // (v65) esqueletos nuevos: defensa, pareja, cuadrúpedo, de rodillas, huida (pie de la escalera)
  [10.34, 51.36, 2.15], [10.86, 53.5, 0.85], [11.18, 54.76, 0.85]]; // (v56) cámara y corredor del túmulo de Trask (gruta_piezas.py: build_camara_trask)

// RAMPAS DE HUESOS (28-nov, barrido de bolsillos con la física real): taludes de huesos que sacan de hoyos sin salida. a = pie (en el
// fondo), b = cabeza (ya en el borde), w = ancho de la cresta, y = altura desde la que se busca el suelo. Se ven (núcleo pardo de
// aguada como los montones + huesos sueltos encima) y colisionan (col_rampas_huesos, se añade a exham.colliders en el primer fotograma).
const H2_RAMPAS = [
  { a: [28.5, 144.5], b: [42.5, 144.5], w: 4.2, y: -39.5 }, // foso abierto junto a la lámina XIV (caverna, L7): 4–5,5 m de hondo; sale al este
  { a: [25.5, 145.0], b: [21.5, 137.9], w: 3.6, y: -39.5 }, //   mitad oeste del foso (las rocas del fondo la separan de la rampa este): sale al norte; la cabeza, 0,4 m
                                                            //   detrás del labio (si va más allá, el labio queda 0,9 m por encima de la cresta)
  { a: [14.5, 142.0], b: [13.0, 134.8], w: 2.6, y: -39.5 }, //   lóbulo del oeste (x 12,5–15): sale al norte
  { a: [21.0, 145.2], b: [21.0, 138.1], w: 3.0, y: -39.5 }, //   hoya central-oeste (x 17,5–27, z 138–145, 1,5 m más honda): sale al norte, cabeza en el labio
  { a: [33.0, 142.0], b: [30.5, 137.6], w: 2.6, y: -39.5 }, //   hoya del centro, al norte de la rampa este (x 30–32, z 139–141)
  // pozos de cráneos de la gruta (L6) junto a la boca de la caverna: cuencos de 3 m de radio llenos de huesos cuyo bordillo sube 0,8–1 m por
  // dentro; se bajaba de un paso y no se salía (es el sitio de la queja del usuario). Un talud de huesos que monta sobre el bordillo, al norte
  { a: [20.0, 117.0], b: [20.0, 114.6], w: 1.8, y: -37.0 },
  { a: [8.0, 119.0], b: [8.0, 116.3], w: 1.8, y: -37.0 },
];
// RELLENOS: en el fondo pedregoso del foso y en dos repisas, grietas de 0,5–2 m entre rocas donde el jugador caía y no salía. Se rellenan
// de huesos con un cierre morfológico del suelo (dilatar y erosionar con un disco de radio R), como mucho `cap` m por encima del suelo de
// cada punto: las grietas estrechas quedan a ras de sus bordes y las rocas y el foso ancho siguen igual. [x0, x1, z0, z1, yBusca, R, cap]
const H2_RELLENOS = [
  [11.0, 42.5, 135.5, 151.0, -41.0, 0.9, 1.3], // fondo del foso abierto (L7); con un disco mayor el foso se llenaba y dejaba escalones sobre las rampas
  [31.0, 38.5, 154.0, 160.5, -41.0, 1.25, 2.0], // repisa sobre la sima, al sur del foso
  [1.0, 9.5, 145.0, 156.5, -36.0, 1.25, 2.0],  // repisa alta del oeste
  // hoyas algo más anchas (2–3 m) entre las rocas del fondo del foso y de la repisa sur: disco mayor, solo alrededor de cada una
  [32.5, 37.5, 155.0, 160.0, -41.0, 2.0, 3.0],
  // (2.ª vuelta) grietas de 1–1,5 m y 1,5 m de hondo entre las rocas del sur del foso (x 19–26, z 146–148,5) y junto a la rampa este
  // (8.º campo: el tope se mide desde lo más alto a ±0,5 m; ver abajo. No en el relleno grande: junto al labio subía hasta él y cortaba
  // la rampa del lóbulo oeste)
  [18.0, 27.5, 145.0, 149.5, -41.0, 1.25, 3.5, true],
  [28.5, 33.5, 147.0, 151.0, -41.0, 1.25, 3.5, true],
  [16.0, 19.5, 137.8, 141.8, -41.0, 1.0, 3.0, true], // hoyo de 0,7 m entre rocas al este del lóbulo oeste
];
const H2_RAMPA_TIPOS = ["costilla", "costilla", "costilla", "costilla", "femur", "femur", "tibia", "tibia", "humero", "humero", "radio", "radio", "perone",
  "vertebra", "vertebra", "vertebra", "pelvis", "escapula", "mandibula", "clavicula", "clavicula", "mano", "pie", "craneo", "craneo_roto", "craneo_mand"];
// (v63) MONTONES DE LA ESCALERA DE HUESOS (L5): el núcleo de cada montón era un domo con huesos PINTADOS en la textura
// (monton_huesos3.jpg); de cerca, desde los peldaños, se leía como una manta oscura estampada con huesos («papel recortado»).
// Ahora no hay domo: el montón es solo de huesos 3D (los del plan más ~60 por m² de estos), en un túmulo bajo sobre los peldaños
// (escY lo deja en un cuarto de la altura del domo), en capas sueltas y tumbados según la pendiente. Se añaden al plan de la región
// como piezas extra (R.nPlan marca dónde empiezan); escY las sube a los peldaños igual que a las del plan.
function escMontones(THREE, R, TYPES) {
  if (!R || !R.cores || !R.cores.length) return;
  const st = R.stride, enc = R.enc || [1000, 1000, 1000, 1000, 100, 100], d = R.data, rr = mulberry32(6203), out = [];
  const quats = TYPES.map(() => []);
  for (let i = 0; i < R.n; i++) { const o = i * st; if (d[o + 9] / enc[5] > 0.6 && quats[d[o]].length < 40) quats[d[o]].push([d[o + 4] / enc[3], d[o + 5] / enc[3], d[o + 6] / enc[3], d[o + 7] / enc[3]]); }
  const MIX = ["craneo", "craneo", "craneo_mand", "craneo_roto", "femur", "femur", "tibia", "humero", "humero", "radio", "perone", "costilla", "costilla", "costilla",
    "vertebra", "vertebra", "pelvis", "escapula", "clavicula", "mandibula"].map((t) => TYPES.indexOf(t)).filter((t) => t >= 0 && quats[t].length);
  if (!MIX.length) return;
  const q = new THREE.Quaternion(), qt = new THREE.Quaternion(), qy = new THREE.Quaternion(), n = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  for (const [cx, y0, cz, rx, rz, h, yaw, k] of R.cores) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const Yo = (x, z) => { const u = (x - cx) * c - (z - cz) * s, v = (x - cx) * s + (z - cz) * c, dd = Math.hypot(u / rx, v / rz), prof = Math.pow(Math.max(0, 1 - Math.min(1, dd) ** 2), k);
      return [prof, y0 + (h * 0.93 + 0.06) * prof - 0.03 + 0.07 * prof * Math.sin(x * 7.3 + z * 5.1) * Math.sin(z * 6.7 - x * 3.9)]; }; // como el domo (con sus bultos)
    const Ya = (x, z) => Yo(x, z)[1] + escSuelo(x) - 0.04 - y0; // superficie real, sobre los peldaños
    const K = Math.round(Math.PI * rx * rz * 60);
    for (let m = 0; m < K; m++) {
      const dd = 0.97 * Math.sqrt(rr()), a = rr() * Math.PI * 2, u = dd * Math.cos(a) * rx, v = dd * Math.sin(a) * rz, x = cx + u * c + v * s, z = cz - u * s + v * c, e = 0.08;
      n.set(-(Ya(x + e, z) - Ya(x - e, z)) / (2 * e), 1, -(Ya(x, z + e) - Ya(x, z - e)) / (2 * e)).normalize();
      const t = MIX[Math.floor(rr() * MIX.length)], qs = quats[t]; q.set(...qs[Math.floor(rr() * qs.length)]).normalize();
      qt.setFromUnitVectors(UP, n); qy.setFromAxisAngle(n, rr() * Math.PI * 2); q.premultiply(qt).premultiply(qy);
      const [prof, y] = Yo(x, z), sc = 0.85 + rr() * 0.3, sh = (0.45 + 0.55 * Math.min(1, prof * 1.3)) * (0.75 + 0.25 * rr());
      out.push(t, Math.round(x * enc[0]), Math.round((y + 0.015 + 0.07 * prof * rr()) * enc[1]), Math.round(z * enc[2]), Math.round(q.x * enc[3]), Math.round(q.y * enc[3]), Math.round(q.z * enc[3]), Math.round(q.w * enc[3]),
        Math.round(sc * enc[4]), Math.round(sh * enc[5]), Math.floor(rr() * 5));
      for (let p = 11; p < st; p++) out.push(0);
    }
  }
  R.nPlan = R.n; R.data = R.data.concat(out); R.n += out.length / st;
}
function buildRampas(THREE, groundAt0, geos, TYPES, R, scene) {
  if (!groundAt0 || !H2_RAMPAS.length || !R) return null;
  const P = [], C = [], I = [], items = [], rr = mulberry32(9157);
  const enc = R.enc || [1000, 1000, 1000, 1000, 100, 100], st = R.stride, d = R.data;
  const quats = TYPES.map(() => []); // orientaciones de piezas sueltas y claras del plan (ya yacen bien)
  for (let i = 0; i < R.n; i += 5) { const o = i * st; if (d[o + 9] / enc[5] > 0.7 && quats[d[o]].length < 60) quats[d[o]].push([d[o + 4] / enc[3], d[o + 5] / enc[3], d[o + 6] / enc[3], d[o + 7] / enc[3]]); }
  let tIdx = H2_RAMPA_TIPOS.map((n) => TYPES.indexOf(n)).filter((t) => t >= 0);
  const q = new THREE.Quaternion(), qt = new THREE.Quaternion(), qy = new THREE.Quaternion(), n = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0), v3 = new THREE.Vector3();
  const cols = ["col_gruta", "col_caverna_hanwell"].map((n) => scene && scene.getObjectByName(n)).filter(Boolean);
  const rc = new THREE.Raycaster(), DN = new THREE.Vector3(0, -1, 0), O = new THREE.Vector3(); rc.firstHitOnly = true;
  const groundAt = cols.length === 2 ? (x, y, z, far) => { O.set(x, y, z); rc.set(O, DN); rc.far = far; const h = rc.intersectObjects(cols, false); return h.length ? h[0].point.y : null; } : groundAt0;
  const sprinkle = (x, y, z, n, sink = 0.22) => { // un hueso suelto en (x, y, z) sobre una superficie de normal n, hundido `sink` de su grosor
    const t = tIdx[Math.floor(rr() * tIdx.length)], qs = quats[t];
    if (qs.length) q.set(...qs[Math.floor(rr() * qs.length)]).normalize(); else q.identity();
    qt.setFromUnitVectors(UPV, n); qy.setFromAxisAngle(n, rr() * Math.PI * 2); q.premultiply(qt).premultiply(qy);
    const sc = 0.85 + rr() * 0.3, bb = geos[t][0].boundingBox || (geos[t][0].computeBoundingBox(), geos[t][0].boundingBox);
    let mn = 1e9, mx = -1e9;
    for (let m = 0; m < 8; m++) { v3.set(m & 1 ? bb.max.x : bb.min.x, m & 2 ? bb.max.y : bb.min.y, m & 4 ? bb.max.z : bb.min.z).applyQuaternion(q).multiplyScalar(sc); const dd = v3.dot(n); mn = Math.min(mn, dd); mx = Math.max(mx, dd); }
    const off = -mn - sink * (mx - mn);
    items.push(t, Math.round((x + n.x * off) * enc[0]), Math.round((y + n.y * off) * enc[1]), Math.round((z + n.z * off) * enc[2]),
      Math.round(q.x * enc[3]), Math.round(q.y * enc[3]), Math.round(q.z * enc[3]), Math.round(q.w * enc[3]), Math.round(sc * enc[4]), Math.round((0.55 + rr() * 0.45) * enc[5]), Math.floor(rr() * 5));
    for (let m = 11; m < st; m++) items.push(0);
  };
  for (const r of H2_RAMPAS) {
    const [ax, az] = r.a, [bx, bz] = r.b, L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, vx = -uz, vz = ux;
    const gA = groundAt(ax, r.y, az, 14), gB = groundAt(bx, r.y, bz, 14);
    if (gA === null || gB === null) { console.warn("criaturas: rampa sin suelo", r); continue; }
    const yA = gA - 0.2, yB = gB + 0.05, c = r.w / 2, SIDE = 0.8, M = 6.5, STEP = 0.3;
    const surf = (u, v) => { let top = yA + (yB - yA) * Math.min(1, Math.max(0, u / L)); if (u > L) top -= (u - L) * 0.9; if (u < 0) top += u * 0.9;
      const av = Math.abs(v), drop = av <= c ? 0.25 * (av / c) ** 2 : 0.25 + SIDE * (av - c);
      return top - drop + 0.05 * Math.sin(u * 3.7 + v * 1.3) * Math.sin(v * 4.1 - u * 0.7); };
    const nu = Math.ceil((L + 1.2) / STEP), nv = Math.ceil((2 * (c + M)) / STEP), base = P.length / 3, vis = [];
    const NR = (nu + 1) * (nv + 1), Yr = new Float32Array(NR), XZ = new Float32Array(2 * NR), libre = new Uint8Array(NR), sinS = new Uint8Array(NR);
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const u = -0.6 + i * STEP, v = -(c + M) + j * STEP, x = ax + ux * u + vx * v, z = az + uz * u + vz * v;
      // (2.ª vuelta) el borde de la malla baja siempre al suelo: si quedaba en el aire (pie de la rampa sobre una hoya), por debajo del
      // flanco se abría un túnel de 1,4 m sobre los rellenos y el cuerpo se metía y se encajaba
      const brd = i === 0 || j === 0 || j === nv; // la cabeza no: allí la malla entra en el labio
      const sY = surf(u, v), g = groundAt(x, r.y, z, 14), up = !brd && (g === null || sY > g + 0.02);
      const o = i * (nv + 1) + j; Yr[o] = up ? sY : g === null ? sY - 4 : g - 0.1; XZ[2 * o] = x; XZ[2 * o + 1] = z; libre[o] = up ? 1 : 0; sinS[o] = g === null ? 1 : 0; vis.push(up);
    }
    // (v61) los vértices fijos van 0,1 m bajo el suelo, pero contra una estalagmita o una roca delgada el «suelo» de la celda es su cima
    // y la malla subía a tocarla: la forraba de tierra clara (aletas y columnas con parches). Junto a la rampa se quedan a su altura,
    // metidos en la roca; entre fijos no suben más que el talud.
    { const ni = nu + 1, nj = nv + 1, d = 1.1 * STEP, dd = d * Math.SQRT2;
      for (let pass = 0; pass < 60; pass++) { let ch = 0;
        for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) { const o = i * nj + j; if (libre[o] || sinS[o]) continue; let m = Yr[o];
          for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { if (!a && !b) continue; const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii >= ni || jj >= nj) continue;
            const q = ii * nj + jj; if (sinS[q]) continue; m = Math.min(m, libre[q] ? Yr[q] - 0.02 : Yr[q] + (a && b ? dd : d)); }
          if (m < Yr[o] - 1e-4) { Yr[o] = m; ch++; } }
        if (!ch) break; } }
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const o = i * (nv + 1) + j, x = XZ[2 * o], z = XZ[2 * o + 1]; P.push(x, Yr[o], z);
      const nz = 0.75 + 0.25 * Math.sin(x * 3.1 + z * 2.3) * Math.sin(z * 1.7 - x * 0.9); C.push(0.12 * nz, 0.092 * nz, 0.062 * nz);
      if (i && j) { const a0 = base + (i - 1) * (nv + 1) + (j - 1), a1 = a0 + 1, b0 = base + i * (nv + 1) + (j - 1), b1 = b0 + 1; I.push(a0, a1, b0, a1, b1, b0); }
    }
    // huesos sueltos sobre la parte que asoma (≈ 12 por m²), tumbados según la pendiente y algo hundidos
    const area = (L + 1.2) * 2 * (c + 2.5), K = Math.round(area * 12);
    for (let k = 0; k < K; k++) {
      const u = -0.3 + rr() * (L + 0.6), v = (rr() * 2 - 1) * (c + 2.5);
      const gi = Math.round((u + 0.6) / STEP), gj = Math.round((v + c + M) / STEP);
      const vi = (a, b) => a >= 0 && b >= 0 && a <= nu && b <= nv && vis[a * (nv + 1) + b];
      if (!vi(gi, gj) || !vi(gi - 1, gj) || !vi(gi + 1, gj) || !vi(gi, gj - 1) || !vi(gi, gj + 1)) continue; // (2.ª vuelta) lejos del borde, que cae en vertical
      const x = ax + ux * u + vx * v, z = az + uz * u + vz * v, y = surf(u, v);
      const e = 0.15, du = (surf(u + e, v) - surf(u - e, v)) / (2 * e), dv = (surf(u, v + e) - surf(u, v - e)) / (2 * e);
      n.set(-(du * ux + dv * vx), 1, -(du * uz + dv * vz)).normalize();
      sprinkle(x, y, z, n);
    }
  }
  // rellenos de grietas (cierre morfológico del suelo, rejilla de 0,25 m)
  for (const [x0, x1, z0, z1, yb, Rr, cap, conG2] of H2_RELLENOS) {
    const S = 0.25, nx = Math.round((x1 - x0) / S) + 1, nz = Math.round((z1 - z0) / S) + 1, k = Math.round(Rr / S), N = nx * nz;
    const g = new Float32Array(N), Dl = new Float32Array(N), F = new Float32Array(N);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const h = groundAt(x0 + i * S, yb, z0 + j * S, 14); g[i * nz + j] = h === null ? -1e4 : h; }
    const disk = []; for (let a = -k; a <= k; a++) for (let b = -k; b <= k; b++) if (a * a + b * b <= k * k) disk.push([a, b]);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { let m = -1e9; for (const [a, b] of disk) { const ii = i + a, jj = j + b; if (ii >= 0 && ii < nx && jj >= 0 && jj < nz) m = Math.max(m, g[ii * nz + jj]); } Dl[i * nz + j] = m; }
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { let m = 1e9; for (const [a, b] of disk) { const ii = i + a, jj = j + b; if (ii >= 0 && ii < nx && jj >= 0 && jj < nz) m = Math.min(m, Dl[ii * nz + jj]); } F[i * nz + j] = m; }
    // (2.ª vuelta) el tope `cap` se mide desde lo más alto a ±0,5 m, no desde el propio punto: si no, cada grieta vertical del casco más
    // estrecha que la rejilla dejaba en el relleno un agujero de 0,25–0,8 m y 1 m de hondo donde el cuerpo caía y se encajaba
    const G2 = new Float32Array(N);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { let m = -1e9; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const ii = i + a, jj = j + b; if (ii >= 0 && ii < nx && jj >= 0 && jj < nz) m = Math.max(m, g[ii * nz + jj]); } G2[i * nz + j] = m; }
    const base = P.length / 3, up = new Uint8Array(N), Fv = new Float32Array(N);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const o = i * nz + j, x = x0 + i * S, z = z0 + j * S, gg = g[o];
      // en el borde de la caja no se rellena (se funde con el suelo)
      const edge = i === 0 || j === 0 || i === nx - 1 || j === nz - 1;
      let f = gg < -9e3 ? gg : Math.min(F[o], (conG2 ? Math.max(gg, G2[o]) : gg) + cap) + 0.03 * Math.sin(x * 5.3 + z * 3.1) * Math.sin(z * 4.7 - x * 2.2) + (Rr > 1.5 ? 0.03 : 0);
      // (v60) junto al borde de la caja el relleno baja suave hasta el suelo: con el suelo alisado (v58) quedaba como una losa plana que
      // acababa en un corte recto y vertical sobre el suelo (el usuario lo vio como un error de intersección en la caverna)
      if (gg > -9e3 && f > gg) { const db = Math.min(i, j, nx - 1 - i, nz - 1 - j) * S, w = Math.min(1, db / 1.0); f = gg + (f - gg) * w * w * (3 - 2 * w); }
      up[o] = !edge && gg > -9e3 && f > gg + 0.05 ? 1 : 0; Fv[o] = f;
    }
    const Yv = new Float32Array(N);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const o = i * nz + j, x = x0 + i * S, z = z0 + j * S, gg = g[o]; let y = up[o] ? Fv[o] : (gg > -9e3 ? gg - 0.1 : yb - 14);
      // (v61) el borde que da contra una roca más alta que el relleno se queda a la altura del relleno (metido en la roca): antes subía
      // hasta el suelo de la celda vecina, encima de la roca, y el triángulo trepaba por su cara (manchas de tierra clara en una columna)
      if (!up[o]) { let fm = 1e9; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const ii = i + a, jj = j + b; if (ii >= 0 && ii < nx && jj >= 0 && jj < nz && up[ii * nz + jj]) fm = Math.min(fm, Fv[ii * nz + jj]); }
        if (fm < 1e8 && y > fm - 0.02) y = fm - 0.02; }
      Yv[o] = y;
    }
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const o = i * nz + j, x = x0 + i * S, z = z0 + j * S; P.push(x, Yv[o], z);
      const nzc = 0.75 + 0.25 * Math.sin(x * 3.1 + z * 2.3) * Math.sin(z * 1.7 - x * 0.9); C.push(0.12 * nzc, 0.092 * nzc, 0.062 * nzc);
    }
    for (let i = 1; i < nx; i++) for (let j = 1; j < nz; j++) {
      const a0 = (i - 1) * nz + (j - 1), a1 = a0 + 1, b0 = i * nz + (j - 1), b1 = b0 + 1;
      if (!(up[a0] || up[a1] || up[b0] || up[b1])) continue; // solo donde hay relleno
      I.push(base + a0, base + a1, base + b0, base + a1, base + b1, base + b0);
    }
    // huesos sobre lo rellenado (≈ 10 por m²)
    for (let o = 0; o < N; o++) if (up[o] && rr() < 10 * S * S) {
      const i = Math.floor(o / nz), j = o % nz, x = x0 + i * S + (rr() - 0.5) * S, z = z0 + j * S + (rr() - 0.5) * S, yo = P[(base + o) * 3 + 1];
      // (2.ª vuelta) solo en el interior llano: junto al borde la malla cae en vertical (sobre la sima, hasta 3 m) y la pieza quedaba en el aire
      if (i < 1 || j < 1 || i >= nx - 1 || j >= nz - 1 || [o - 1, o + 1, o - nz, o + nz].some((q) => !up[q] || Math.abs(P[(base + q) * 3 + 1] - yo) > 0.2)) continue;
      sprinkle(x, yo, z, n.set(0, 1, 0));
    }
  }
  // FALDAS DE LOS MONTONES (2.ª vuelta): el plan de Blender dejaba los cráneos en la mitad alta del domo y el flanco bajo del núcleo pardo
  // quedaba al aire (se leía como una olla o un casco con cráneos encima). Se reparten piezas por el flanco bajo (dd 0,5–1, sobre la
  // superficie analítica del domo, tumbadas según su pendiente y algo hundidas) y por un anillo del suelo alrededor (dd 1–1,5, cada vez
  // más ralas), con más cráneos y huesos largos: el montón se derrama sobre el suelo como en las láminas.
  const FALDA = ["craneo", "craneo", "craneo_roto", "craneo_mand", "femur", "femur", "tibia", "humero", "costilla", "costilla", "pelvis", "mandibula", "radio", "escapula", "vertebra"]
    .map((t) => TYPES.indexOf(t)).filter((t) => t >= 0);
  for (const [cx, y0, cz, rx, rz, h, yaw, kk] of R.cores || []) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const dome = (x, z) => { const u = (x - cx) * c - (z - cz) * s, v = (x - cx) * s + (z - cz) * c, dd = Math.hypot(u / rx, v / rz);
      return y0 + h * Math.pow(Math.max(0, 1 - dd * dd), kk) * 0.93 - 0.03; };
    const K = Math.round(Math.PI * rx * rz * 9);
    for (let k = 0; k < K; k++) {
      const band = rr(), dd = band < 0.62 ? 0.5 + 0.5 * Math.sqrt(rr()) : 1.0 + 0.5 * (1 - Math.sqrt(1 - rr())); // flanco bajo / anillo del suelo
      const a = rr() * Math.PI * 2, u = dd * Math.cos(a) * rx, v = dd * Math.sin(a) * rz, x = cx + u * c + v * s, z = cz - u * s + v * c;
      if (H2_CLAROS.some((q) => (x - q[0]) ** 2 + (z - q[1]) ** 2 < q[2] * q[2])) continue;
      let y, e = 0.12; if (dd <= 1) { y = dome(x, z); n.set(-(dome(x + e, z) - dome(x - e, z)) / (2 * e), 1, -(dome(x, z + e) - dome(x, z - e)) / (2 * e)); if (n.x * n.x + n.z * n.z > 2.0) continue; n.normalize(); } // ≤ 55° (más empinado no se sostiene); en lo empinado, más hundidas
      else { y = groundAt(x, y0 + 1.2, z, 3); if (y === null || Math.abs(y - y0) > 0.6) continue; e = 0.2;
        const gx0 = groundAt(x - e, y + 0.6, z, 1.5), gx1 = groundAt(x + e, y + 0.6, z, 1.5), gz0 = groundAt(x, y + 0.6, z - e, 1.5), gz1 = groundAt(x, y + 0.6, z + e, 1.5);
        if (gx0 === null || gx1 === null || gz0 === null || gz1 === null) continue; n.set(-(gx1 - gx0) / (2 * e), 1, -(gz1 - gz0) / (2 * e)); if (n.x * n.x + n.z * n.z > 0.5) continue; n.normalize(); }
      const t0 = tIdx; tIdx = FALDA; sprinkle(x, y, z, n, n.y < 0.74 ? 0.4 : 0.32); tIdx = t0;
    }
  }
  if (!I.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
  geo.setIndex(I); geo.computeVertexNormals(); geo.computeBoundingSphere();
  if (geo.computeBoundsTree) geo.computeBoundsTree();
  // (2.ª vuelta) control final de apoyo: cada pieza añadida tiene que tener debajo, a ≤ 0,3 m de su centro, la superficie de rampas,
  // rellenos o el casco (por las dos caras); si no (bordes en vertical, solapes de rellenos sobre la sima), se quita
  const tmp = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), sop = [tmp, ...cols], kept = [];
  for (let o = 0; o < items.length; o += st) {
    O.set(items[o + 1] / enc[0], items[o + 2] / enc[1] + 0.6, items[o + 3] / enc[2]); rc.set(O, DN); rc.far = 3;
    const h = rc.intersectObjects(sop, false)[0];
    if (h && O.y - 0.6 - h.point.y <= 0.3) for (let m = 0; m < st; m++) kept.push(items[o + m]);
  }
  return { geo, items: kept };
}

async function buildBonesV2(ctx) {
  const { THREE, scene, grad, LOOK, groundAt, loadGLB, camera } = ctx;
  const [libG, plan] = await Promise.all([
    loadGLB("assets/criaturas/huesos2.glb"),
    fetch("assets/criaturas/huesos2_plan.json").then((r) => {
      if (!r.ok) throw new Error("huesos2_plan.json " + r.status);
      return r.json();
    }),
  ]);
  const src = extractMeshes(libG);
  const TYPES = plan.types;
  const geos = TYPES.map((t) => [0, 1, 2].map((l) => {
    const g = (src[`${t}_L${l}`] || src[`${t}_L1`] || src[`${t}_L0`])?.geometry;
    if (!g) throw new Error("falta la pieza " + t);
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "color"].includes(k)) g.deleteAttribute(k);
    return g;
  }));
  const radius = TYPES.map((t, i) => geos[i][0].boundingSphere?.radius || 0.25);
  let rampa = null, rampaCol = null, montCol = null; const montEll = [];
  try { rampa = buildRampas(THREE, groundAt, geos, TYPES, plan.regions.gruta, scene); } catch (e) { console.warn("criaturas: rampas", e); }
  if (rampa && rampa.items.length) { const R = plan.regions.gruta; R.nPlan = R.n; R.data = R.data.concat(rampa.items); R.n += rampa.items.length / R.stride; }
  try { escMontones(THREE, plan.regions.escalera, TYPES); } catch (e) { console.warn("criaturas: montones de la escalera", e); }

  // luz propia suave proporcional al color (AO, tinta y sombra de instancia incluidos): el hueso se lee claro como en las
  // láminas aunque le llegue poca luz; las cuencas y las rendijas siguen negras porque su color ya lo es.
  // Un material por región (la sima, a oscuras, necesita más; ver window.__criaturas.huesos2.glow)
  // (29-nov) sin brillo propio: los huesos no brillan; se ven con la luz del farol del jugador y de las linternas, como en el cuento
  const GLOW = { gruta: 0, escalera: 0, sima: 0, celdas: 0 }; // (2.ª vuelta) gruta 0,13 → 0,105 y sima 0,22 → 0,2 // (28-nov) gruta y sima algo más bajos: los cráneos parecían bombillas // más bajo: con 0.34–0.62 los huesos salían blancos o como purpurina
  const glow = {};
  function boneMat(rname) {
    const m = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: grad, vertexColors: true });
    LOOK?.patchMaterial?.(m, "hueso");
    const g = (glow[rname] = { value: GLOW[rname] ?? 0 });
    const prevCompile = m.onBeforeCompile, prevKey = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : null;
    m.onBeforeCompile = function (sh, r) {
      if (prevCompile) prevCompile.call(this, sh, r);
      sh.uniforms.h2Glow = g;
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float h2Glow;")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * h2Glow;");
    };
    m.customProgramCacheKey = () => "h2glow|" + (prevKey ? prevKey() : "");
    m.needsUpdate = true;
    return m;
  }
  const coreMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: grad, vertexColors: true });
  LOOK?.patchMaterial?.(coreMat, "hueso_hondo");
  const coreTexMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: grad, vertexColors: true });
  LOOK?.patchMaterial?.(coreTexMat, "hueso_hondo");
  (ctx.texLoader || new THREE.TextureLoader()).load("assets/criaturas/monton_huesos3.jpg", (t) => {
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true;
    coreTexMat.map = t; coreTexMat.needsUpdate = true;
  });

  // tintes de hueso (multiplicadores lineales suaves: marfil, hueso viejo, pardo, verdoso de musgo)
  const tints = [[0.93, 0.86, 0.70], [0.88, 0.79, 0.61], [0.80, 0.69, 0.51], [0.70, 0.59, 0.43], [0.79, 0.77, 0.59]]; // crema, hueso viejo, ocre, pardo y verdoso (láminas 06/07/10)
  const rnd = mulberry32(7331);
  const eul = new THREE.Euler();

  const m4 = new THREE.Matrix4(), pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3();
  const regions = [];

  for (const [rname, R] of Object.entries(plan.regions)) {
    const mat = boneMat(rname);
    const group = new THREE.Group();
    group.name = "huesos2_" + rname;
    group.visible = false;
    scene.add(group);
    const st = R.stride, d = R.data, n = R.n;
    const enc = R.enc || [1000, 1000, 1000, 1000, 100, 100];

    // corrección de suelo: si la zona se rehízo y su suelo cambió de altura, desplazar los huesos
    let dy = 0;
    if (R.check && R.check.length && groundAt) {
      const diffs = [];
      for (const [x, z, y] of R.check) {
        const g = groundAt(x, y + 1.2, z, 3.0);
        if (g !== null) diffs.push(g - y);
      }
      diffs.sort((a, b) => a - b);
      const med = diffs.length ? diffs[diffs.length >> 1] : 0;
      if (Math.abs(med) > 0.04) { dy = med; console.warn(`criaturas: huesos2 ${rname}: el suelo se movió ${med.toFixed(2)} m; corrijo`); }
    }

    // (v61) escalera: cada montón sigue la pendiente de los peldaños (antes, domo de base horizontal); sus huesos bajan o suben con él
    const escPl = rname === "escalera" && R.cores ? R.cores.map(([cx, y0]) => (x) => escSuelo(x) - 0.04 - (y0 + dy)) : null;
    const escY = (x, y, z) => { if (!escPl) return y;
      for (let ci = 0; ci < R.cores.length; ci++) { const [cx, y0, cz, rx, rz, h, yaw, k] = R.cores[ci], c = Math.cos(yaw), s = Math.sin(yaw), u = (x - cx) * c - (z - cz) * s, v = (x - cx) * s + (z - cz) * c, dd = Math.sqrt((u / rx) ** 2 + (v / rz) ** 2);
        if (dd > 1.25) continue;
        const yOld = y0 + dy + (h * 0.93 + 0.06) * Math.pow(Math.max(0, 1 - Math.min(1, dd) ** 2), k) - 0.03;
        if (y - yOld < -0.5 || y - yOld > 0.8) continue; // no es del montón (suelo de la cripta junto al orificio, peldaños)
        const hund = 0.75 * (h * 0.93 + 0.06) * Math.pow(Math.max(0, 1 - Math.min(1, dd) ** 2), k); // (v63) sin domo debajo: el montón queda bajo, apoyado en los peldaños
        return y + escPl[ci](x) * (dd < 1 ? 1 : 1 - (dd - 1) / 0.25) - hund; }
      return y; };
    // límites y trozos
    let minx = 1e9, minz = 1e9;
    const nPlan = R.nPlan ?? n;
    for (let i = 0; i < nPlan; i++) { minx = Math.min(minx, d[i * st + 1] / enc[0]); minz = Math.min(minz, d[i * st + 3] / enc[2]); }
    // (v64) escalera: huesos colgados. El plan apilaba piezas a la altura del suelo de la cripta (y ≈ −12,2) sobre la planta del hueco
    // y del pasadizo; escY no las bajaba (no son de ningún montón) y desde el pie de la escalera subían por la pared lateral hasta el
    // borde del orificio, flotando hasta 2,2 m sobre los peldaños. Fuera las que quedan a más de 0,6 m de la línea de los peldaños
    // (0,4 m junto a las paredes) o sin suelo de verdad (colisión, sin el altar) a menos de 0,6 m bajo ellas.
    const escCols = rname === "escalera" && ctx.colliders ? ctx.colliders.filter((c) => !/altar/.test(c.name)) : null;
    const escRc = new THREE.Raycaster(), escO = new THREE.Vector3(), escDn = new THREE.Vector3(0, -1, 0);
    const escFlota = (x, y, z) => {
      if (y > escSuelo(x) + (x < -18 && (z > 12.9 || z < 11.15) ? 0.4 : 0.6)) return true; // (en el borde, a −12,2: 0,4 m sobre el suelo de la cripta, a −12,02)
      if (!escCols || (x > -19.5 && x < -17 && z > 11.1 && z < 12.9)) return false; // el foso tiene su propia regla
      escO.set(x, y + 0.3, z); escRc.set(escO, escDn); escRc.far = 0.9;
      return !escRc.intersectObjects(escCols, false).length; };
    const chunks = new Map();
    for (let i = 0; i < n; i++) {
      const o = i * st;
      const t = d[o], x = d[o + 1] / enc[0], z = d[o + 3] / enc[2], y = escY(x, d[o + 2] / enc[1] + dy, z);
      if (rname === "escalera" && escFlota(x, y, z)) continue;
      if (rname === "escalera" && TYPES[t] === "torax") continue; // (v61) el tórax suelto, de canto, se leía como un muelle o una bobina negra
      if (H2_CLAROS.some((c) => (x - c[0]) ** 2 + (z - c[1]) ** 2 < c[2] * c[2] * (rname === "escalera" && i >= nPlan ? 0.2 : 1))) continue; // claro alrededor de los esqueletos completos (props.json); (v63) los huesos que cubren los montones de la escalera, solo junto al esqueleto: con el claro entero el pie de los montones quedaba pelado
      if (rname === "gruta" && i < nPlan && !h2Keep(i, x, z, R.cores)) continue; // v57: suelo menos recargado (montones intactos)
      const key = (i >= nPlan ? 1 << 28 : 0) + Math.floor((x - minx) / H2_CHUNK) * 4096 + Math.floor((z - minz) / H2_CHUNK);
      let c = chunks.get(key);
      if (!c) { c = { items: [], min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] }; chunks.set(key, c); }
      const s = d[o + 8] / enc[4];
      const r = radius[t] * s;
      c.items.push(i);
      c.min[0] = Math.min(c.min[0], x - r); c.min[1] = Math.min(c.min[1], y - r); c.min[2] = Math.min(c.min[2], z - r);
      c.max[0] = Math.max(c.max[0], x + r); c.max[1] = Math.max(c.max[1], y + r); c.max[2] = Math.max(c.max[2], z + r);
    }
    // bloques por trozo y tipo (ordenados por sombra: primero las piezas que asoman)
    const typeTotal = new Array(TYPES.length).fill(0);
    const chunkList = [];
    for (const c of chunks.values()) {
      const byT = new Map();
      for (const i of c.items) { const t = d[i * st]; (byT.get(t) || byT.set(t, []).get(t)).push(i); }
      const blocks = [];
      for (const [t, list] of byT) {
        list.sort((a, b) => d[b * st + 9] - d[a * st + 9]);
        const mats = new Float32Array(list.length * 16), cols = new Float32Array(list.length * 3);
        list.forEach((i, k) => {
          const o = i * st;
          pos.set(d[o + 1] / enc[0], escY(d[o + 1] / enc[0], d[o + 2] / enc[1] + dy, d[o + 3] / enc[2]), d[o + 3] / enc[2]);
          quat.set(d[o + 4] / enc[3], d[o + 5] / enc[3], d[o + 6] / enc[3], d[o + 7] / enc[3]).normalize();
          let s = d[o + 8] / enc[4];
          if (rname === "sima") s *= 1.8; // al fondo de la sima, a 5–8 m: piezas mayores para que se reconozcan
          if (TYPES[t].startsWith("craneo")) { s *= (rname === "gruta" || rname === "sima") ? 1.4 : rname === "escalera" ? 1.0 : 1.15; // (v61) escalera: a 1–2 m del ojo, a tamaño real // como en las láminas, los cráneos se exageran: a 8 m tienen que leerse como cráneos
            // la cara (+Z) mirando arriba y a un lado: vistos de lejos dejan de parecer huevos
            // en los montones, la cara mira hacia fuera del montón (como los cráneos apilados de las láminas); sueltos, a cualquier lado
            let yaw = rnd() * Math.PI * 2, pitch = 1.1 + rnd() * 0.4; // sueltos: la cara casi hacia arriba, así las cuencas se ven desde cualquier lado
            // cerca de donde se suele estar (llegada, cromlech, monte, celdas, escalera), la cara se vuelve hacia ese punto,
            // medio levantada: de pie se ven las cuencas y no la nuca ni la bóveda como un huevo
            const vps = H2_MIRADORES[rname];
            if (vps && rnd() < 0.8) { let bd = 1e9, bx = 0, bz = 0;
              for (const v of vps) { const dd = (v[0] - pos.x) ** 2 + (v[1] - pos.z) ** 2; if (dd < bd) { bd = dd; bx = v[0]; bz = v[1]; } }
              if (bd < 28 * 28) { yaw = Math.atan2(bx - pos.x, bz - pos.z) + (rnd() - 0.5) * 1.1; pitch = 0.75 + rnd() * 0.4; } }
            // (v62) en los peldaños los cráneos se ven desde arriba (bajando) y desde el pie (al volverse hacia la escalera): de cara a un
            // mirador de los peldaños, desde el pie se veía la nuca, un bulto liso como un pan. Casi boca arriba (66–77°) e inclinados
            // hacia el pie de la escalera: desde arriba se ve la cara y desde abajo también, de sesgo; la nuca no da a ninguno de los dos
            if (rname === "escalera" && pos.x < -18.3) { yaw = -Math.PI / 2 + (rnd() - 0.5) * 1.0; pitch = pos.x < -20.2 ? 0.85 + rnd() * 0.2 : 1.15 + rnd() * 0.2;
              // (v64) el tramo bajo la losa de la cripta (x < −19,35, el borde del orificio no lo ve) queda a la altura del ojo de quien está al pie o por encima: casi boca arriba, desde ahí se les veía
              // la base del cráneo, un cuenco. La cara apunta un poco por encima del ojo del pie (−22,4; 12,3), sin bajar de 17°
              // y, como en los osarios, las de junto a los muros miran al eje del pasillo (z 12,0), sesgadas hacia el pie: de tres cuartos
              // se leen bajando y subiendo (de cara al pie, bajando se les veía la nuca)
              if (pos.x < -19.35) { const ex = -22.4 - pos.x, ez = 12.3 - pos.z, ey = escSuelo(-22.4) + 1.6 - pos.y; pitch = Math.min(0.85, Math.max(0.3, Math.atan2(ey, Math.hypot(ex, ez)) + 0.5)) + (rnd() - 0.5) * 0.15;
                const lado = pos.z > 12.0 ? -1 : 1, w = Math.min(1, Math.abs(pos.z - 12.0) / 0.5); yaw = Math.atan2(-0.75, lado * 0.9 * w) + (rnd() - 0.5) * 0.7; } } // los del último tramo, a la altura del ojo de quien está al pie: algo más levantados hacia él // (v55: antes 0,35–0,8: de lado, desde casi cualquier otro sitio se veía la nuca, un huevo liso; más tumbados, las cuencas se ven también de lado y de espaldas)
            // (v61) en la escalera los montones se miran desde arriba (el borde del orificio) y desde los peldaños: la cara hacia el mirador,
            // medio levantada; con la regla de los montones de la gruta (cara hacia fuera, casi horizontal) desde arriba solo se veían
            // bóvedas lisas y claras, como panes recortados
            if (rname !== "escalera") for (const cr of (R.cores || [])) { const ex = (pos.x - cr[0]) / (cr[3] * 1.25), ez = (pos.z - cr[2]) / (cr[4] * 1.25);
              if (ex * ex + ez * ez < 1) { yaw = Math.atan2(pos.x - cr[0], pos.z - cr[2]) + (rnd() - 0.5) * 0.9; pitch = 0.15 + rnd() * 0.45; break; } }
            eul.set(-pitch, yaw, (rnd() - 0.5) * 0.6, "YXZ"); quat.setFromEuler(eul); pos.y += 0.02 * s;
          }
          if (rname === "escalera" && pos.x > -19.5 && pos.x < -17.0 && pos.z > 11.1 && pos.z < 12.9 && pos.y > -12.3) pos.y = -12.3 - (pos.y + 12.3) * 0.15; // el foso no rebosa
          scl.set(s, s, s);
          m4.compose(pos, quat, scl);
          m4.toArray(mats, k * 16);
          const sh = 0.32 + 0.68 * Math.pow(d[o + 9] / enc[5], 0.9); // sombra entre piezas más suave: el suelo ya no sale negro
          const tc = tints[d[o + 10]] || tints[0];
          // (29-nov) en la gruta y la sima la escena va con mucha luz de ambiente y exposición automática (look.js, L6): el hueso, el
          // material más claro, salía casi blanco y parecía brillar aun sin luz propia. Ahí todo el hueso baja de tono y el cráneo más.
          const hondo = rname === "gruta" || rname === "sima";
          const sk = (TYPES[t].startsWith("craneo") ? (hondo ? 0.5 : 0.86) : 1) * (hondo ? 0.62 : rname === "escalera" ? 0.8 : 1); // cráneos algo menos claros: sin el brillo de «palomitas» // (v61) escalera: junto al farol del orificio y la linterna salían blancos, recortados
          cols[k * 3] = tc[0] * sh * sk; cols[k * 3 + 1] = tc[1] * sh * sk; cols[k * 3 + 2] = tc[2] * sh * sk;
        });
        typeTotal[t] += list.length;
        const name = TYPES[t];
        // cuántas se dibujan por LOD (la lista va de más clara a más hundida): L1 sin las muy hundidas, L2 solo las que asoman
        const cnt = (th) => { let k = 0; for (const i of list) if (d[i * st + 9] / enc[5] >= th) k++; return k; };
        const k1 = H2_TINY.has(name) ? Math.ceil(cnt(0.45) * 0.5) : cnt(0.26);
        const k2 = H2_TINY.has(name) ? 0 : Math.ceil(cnt(0.5) * (H2_SMALL.has(name) ? 0.35 : 0.65));
        blocks.push({ t, n: list.length, mats, cols, keepN: [list.length, k1, k2], idx: list });
      }
      const ctr = new THREE.Vector3((c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2, (c.min[2] + c.max[2]) / 2);
      const rad = Math.hypot(c.max[0] - c.min[0], c.max[1] - c.min[1], c.max[2] - c.min[2]) / 2;
      chunkList.push({ blocks, box: new THREE.Box3(new THREE.Vector3(...c.min), new THREE.Vector3(...c.max)), sphere: new THREE.Sphere(ctr, rad), lod: -2 });
    }
    // un InstancedMesh por tipo y LOD
    const ims = TYPES.map((tname, t) => [0, 1, 2].map((l) => {
      const cap = Math.max(1, typeTotal[t]);
      if (!typeTotal[t]) return null;
      const im = new THREE.InstancedMesh(geos[t][l], mat, cap);
      im.name = `huesos2_${rname}_${tname}_L${l}`;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      im.instanceColor.setUsage(THREE.DynamicDrawUsage);
      im.count = 0;
      im.frustumCulled = false;
      group.add(im);
      return im;
    }));
    // (v56) cámara del túmulo de Trask: «unos cráneos de escasa capacidad, poco más desarrollados que los de los gorilas». Los
    // mismos cráneos con la bóveda baja y alargada, mirando a la entrada: cinco en el poyo del fondo y tres por el suelo de tierra
    // (las posiciones salen de gruta_piezas.py, build_camara_trask → CAMARA_TRASK en el registro de gruta.py)
    if (rname === "gruta") {
      const tC = TYPES.includes("craneo_mand") ? TYPES.indexOf("craneo_mand") : TYPES.indexOf("craneo");
      if (tC >= 0) {
        const gC = geos[tC][0]; gC.computeBoundingBox(); const bb = gC.boundingBox;
        const sitios = [[9.2249, -39.30, 50.5315, 0], [9.6617, -39.30, 50.4235, 0], [10.0986, -39.30, 50.3156, 0], [10.5355, -39.30, 50.2076, 0], [10.9529, -39.30, 50.1044, 0],
          [9.694, -39.93, 51.0542, 1], [10.8778, -39.93, 50.9676, 1], [9.5331, -39.93, 52.2786, 1]];
        const im = new THREE.InstancedMesh(gC, mat, sitios.length); im.name = "huesos2_gruta_craneos_tumulo";
        im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(sitios.length * 3), 3);
        const r2 = mulberry32(1923), yaw0 = Math.atan2(0.23995, 0.97079);
        sitios.forEach(([x, y, z, suelo], k) => {
          const s = 1.25, sx = s * 1.05, sy = s * 0.74, sz = s * 1.18;
          const yaw = yaw0 + (r2() - 0.5) * (suelo ? 2.2 : 0.6), pitch = suelo ? 0.25 + r2() * 0.35 : 0.06 + r2() * 0.12;
          eul.set(-pitch, yaw, (r2() - 0.5) * (suelo ? 0.5 : 0.2), "YXZ"); quat.setFromEuler(eul);
          pos.set(x, y - bb.min.y * sy * Math.cos(pitch) - 0.01, z); scl.set(sx, sy, sz);
          m4.compose(pos, quat, scl); im.setMatrixAt(k, m4);
          const tc = tints[1 + (k % 3)], kk = 0.3 * (0.85 + 0.15 * r2());
          im.instanceColor.setXYZ(k, tc[0] * kk, tc[1] * kk, tc[2] * kk);
        });
        im.frustumCulled = false; group.add(im);
      }
    }
    // núcleos de los montones (domo con el mismo perfil que en Blender, algo más bajo). (v55, 2.ª) Antes, pardo casi negro liso: de cerca,
    // entre los cráneos se leía como huecos y cuevas («se ve el fondo»). Ahora llevan la textura de huesos apilados (monton_huesos3.jpg,
    // la de la lámina) en un tono algo más hondo que los cráneos sueltos: entre pieza y pieza se ven más huesos, no vacío. Coordenadas de
    // textura «desenrolladas» por cada meridiano (longitud de arco desde la cima): en los flancos empinados no se estira.
    // (v63) en la escalera no hay domo: su textura de huesos pintados se veía debajo de los huesos 3D como una franja impostada
    // (el usuario lo vio dos veces). Las piezas del montón bajan a los peldaños (escY) y se apilan sobre la piedra.
    if (R.cores && R.cores.length && !escPl) {
      const P = [], C = [], I = [], UV = [];
      const RINGS = 12, SEG = 30, TILE = 3.2;
      for (const [ci, [cx, y0, cz, rx, rz, h, yaw, k]] of R.cores.entries()) {
        const base = P.length / 3, c = Math.cos(yaw), s = Math.sin(yaw), sArc = new Array(SEG).fill(0), prev = [];
        for (let i = 0; i <= RINGS + 1; i++) {
          const dd = i <= RINGS ? i / RINGS : 1.1;
          for (let j = 0; j < SEG; j++) {
            const a = (j / SEG) * Math.PI * 2;
            const u = dd * Math.cos(a) * rx, v = dd * Math.sin(a) * rz;
            const x = cx + u * c + v * s, z = cz - u * s + v * c;
            const prof = Math.pow(Math.max(0, 1 - dd * dd), k);
            const yb = y0 + dy + (escPl ? escPl[ci](x) : 0), bump = escPl ? 0.07 * prof * Math.sin(x * 7.3 + z * 5.1) * Math.sin(z * 6.7 - x * 3.9) : 0; // (v61) escalera: el domo yace sobre los peldaños, con bultos
            const y = i <= RINGS ? yb + (h * 0.93 + 0.06) * prof - 0.03 + bump : yb - (escPl ? 0.35 : 0.12);
            P.push(x, y, z);
            if (i > 0) sArc[j] += Math.hypot(x - prev[j * 3], y - prev[j * 3 + 1], z - prev[j * 3 + 2]);
            const du = Math.cos(a) * rx * c + Math.sin(a) * rz * s, dv = -Math.cos(a) * rx * s + Math.sin(a) * rz * c, dl = Math.hypot(du, dv) || 1;
            UV.push((cx + (du / dl) * sArc[j]) / TILE, (cz + (dv / dl) * sArc[j]) / TILE);
            const nz = 0.85 + 0.15 * Math.sin(x * 3.1 + z * 2.3) * Math.sin(z * 1.7 - x * 0.9), lit = (0.5 + 0.3 * Math.min(1, (y - yb + 0.12) / Math.max(0.5, h))) * nz * (escPl ? 0.62 : 1); // (v61) escalera: núcleo más hondo, que manden los huesos 3D
            C.push(lit, lit * 0.94, lit * 0.84); // hondo: pardo de aguada sobre los huesos de la textura (más oscuro abajo, donde no llega luz)
            if (i > 0) {
              const a0 = base + (i - 1) * SEG + j, a1 = base + (i - 1) * SEG + ((j + 1) % SEG);
              const b0 = base + i * SEG + j, b1 = base + i * SEG + ((j + 1) % SEG);
              I.push(a0, a1, b0, a1, b1, b0); // cara hacia fuera (con el orden inverso la normal miraba abajo y el núcleo salía negro)
            }
          }
          prev.length = 0; for (let j = 0; j < SEG; j++) prev.push(P[(base + i * SEG + j) * 3], P[(base + i * SEG + j) * 3 + 1], P[(base + i * SEG + j) * 3 + 2]);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2));
      g.setIndex(I);
      g.computeVertexNormals();
      const core = new THREE.Mesh(g, coreTexMat);
      core.name = `huesos2_${rname}_nucleos`;
      group.add(core);
      // (v55) los montones se atravesaban (no tenían colisión) y, desde dentro, el domo pardo no se ve (cara frontal) y los huesos parecían
      // flotar. Cada montón de la gruta lleva un muro invisible vertical en el borde de su núcleo (dd = 1: la falda queda fuera y se pisa),
      // de 2 m sobre el suelo como poco, para que los rayos de empuje (0,55 / 1,2 / ojo) siempre lo vean; con un domo inclinado el cuerpo
      // trepaba por él. Los pozos de cráneos (núcleo bajo el suelo) no llevan muro: se baja a ellos y se sale por sus rampas.
      if (rname === "gruta" && groundAt) {
        const W = [], WI = [], SEGW = 28, nP = R.nPlan ?? n;
        // altura real del montón: la de sus huesos (en los montones sobre roca el domo es bajo y los huesos suben bastante más)
        const pile = R.cores.map(() => []);
        for (let i = 0; i < nP; i++) { const o = i * st, x = d[o + 1] / enc[0], z = d[o + 3] / enc[2];
          R.cores.forEach(([cx, , cz, rx, rz, , yaw], ci) => { if (Math.abs(x - cx) > rx || Math.abs(z - cz) > rx) return; const c = Math.cos(yaw), s = Math.sin(yaw), u = (x - cx) * c - (z - cz) * s, v = (x - cx) * s + (z - cz) * c;
            if ((u / rx) ** 2 + (v / rz) ** 2 < 0.72) pile[ci].push(d[o + 2] / enc[1] + dy); }); }
        R.cores.forEach(([cx, y0, cz, rx, rz, h, yaw], ci) => {
          const c = Math.cos(yaw), s = Math.sin(yaw), rim = [];
          for (let j = 0; j < 8; j++) { const a = (j / 8) * Math.PI * 2, u = Math.cos(a) * rx * 1.05, v = Math.sin(a) * rz * 1.05, gy = groundAt(cx + u * c + v * s, y0 + dy + 2.5, cz - u * s + v * c, 5); if (gy !== null) rim.push(gy); }
          if (!rim.length) return;
          rim.sort((a, b) => a - b); pile[ci].sort((a, b) => a - b);
          const fl = rim[Math.floor(rim.length * 0.25)], pt = pile[ci].length ? pile[ci][Math.floor(pile[ci].length * 0.85)] : -1e9, top = Math.max(y0 + dy + h * 0.93, pt);
          if (top < fl + 0.22) return; // pozo de cráneos: el montón no asoma del suelo
          const yb = fl - 0.3, yt = Math.max(top + 0.3, fl + 2.0), b = W.length / 3;
          for (let j = 0; j < SEGW; j++) { const a = (j / SEGW) * Math.PI * 2, u = Math.cos(a) * rx, v = Math.sin(a) * rz, x = cx + u * c + v * s, z = cz - u * s + v * c; W.push(x, yb, z, x, yt, z); }
          W.push(cx, yt, cz);
          for (let j = 0; j < SEGW; j++) { const a0 = b + 2 * j, a1 = b + 2 * ((j + 1) % SEGW); WI.push(a0, a1, a0 + 1, a1, a1 + 1, a0 + 1, a0 + 1, a1 + 1, b + 2 * SEGW); }
          montEll.push([cx, cz, c, s, rx + 0.3, rz + 0.3, fl - 0.6, yt]);
        });
        if (WI.length) {
          const wg = new THREE.BufferGeometry(); wg.setAttribute("position", new THREE.Float32BufferAttribute(W, 3)); wg.setIndex(WI); wg.computeVertexNormals(); wg.computeBoundingSphere();
          // (11-dic) con su BVH, como las demás colisiones: sin él cada rayo probaba sus triángulos uno a uno, y los 40 rayos con que look.js
          // reparte las luces tardaban 250 ms en la caverna en un iPhone 16 Pro (fotogramas de 300 ms seguidos en L6 y L7)
          if (wg.computeBoundsTree) wg.computeBoundsTree({ maxLeafTris: 8 });
          montCol = new THREE.Mesh(wg, new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })); montCol.name = "col_montones_huesos";
        }
      }
    }
    if (rname === "gruta" && rampa) {
      // (v60) en la caverna (z > 132) rampas y rellenos llevan la misma tierra que el suelo (zone_caverna_hanwell_suelo_caverna: material,
      // UV por proyección de caja a escala 4 y el oscurecido de orilla de main.js): con el pardo liso de los montones se leían como losas
      // claras y rayadas encima de la tierra fotográfica, con bordes rectos (el usuario lo vio como un error de intersección)
      const sueloCav = scene.getObjectByName("zone_caverna_hanwell_suelo_caverna"), rg = rampa.geo, RP = rg.attributes.position, RI = rg.index.array;
      if (sueloCav) {
        const iCav = [], iGru = [];
        // (v61) solo lo que se pisa (normal hacia arriba) lleva la tierra clara; los faldones empinados (borde del relleno que cae a la sima
        // o se mete en una roca) vuelven al pardo oscuro de los montones: con la tierra clara se veían como parches en las rocas
        const tA = new THREE.Vector3(), tB = new THREE.Vector3(), tC = new THREE.Vector3();
        for (let k = 0; k < RI.length; k += 3) { tA.fromBufferAttribute(RP, RI[k]); tB.fromBufferAttribute(RP, RI[k + 1]).sub(tA); tC.fromBufferAttribute(RP, RI[k + 2]).sub(tA); const fn = tB.cross(tC), ny = Math.abs(fn.y) / (fn.length() || 1);
          ((tA.z + RP.getZ(RI[k + 1]) + RP.getZ(RI[k + 2])) / 3 > 132 && ny > 0.34 ? iCav : iGru).push(RI[k], RI[k + 1], RI[k + 2]); }
        if (iGru.length) { const gg = rg.clone(); gg.setIndex(iGru); const rm = new THREE.Mesh(gg, coreMat); rm.name = "huesos2_rampas"; group.add(rm); }
        if (iCav.length) {
          const gc = rg.clone(); gc.setIndex(iCav); gc.deleteAttribute("color"); const g2 = gc.toNonIndexed(), p2 = g2.attributes.position, nv = p2.count;
          const uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
          for (let k = 0; k < nv; k += 3) { A.fromBufferAttribute(p2, k); B.fromBufferAttribute(p2, k + 1); C.fromBufferAttribute(p2, k + 2); B.sub(A); C.sub(A); const f = B.cross(C);
            const ax = Math.abs(f.x), ay = Math.abs(f.y), az = Math.abs(f.z), e = (ay >= ax && ay >= az) ? 1 : (ax >= az ? 0 : 2);
            for (let v = k; v < k + 3; v++) { const x = p2.getX(v), y = p2.getY(v), z = p2.getZ(v);
              uv[2 * v] = (e === 0 ? z : x) / 4; uv[2 * v + 1] = (e === 1 ? z : y) / 4;
              let w = 1; if (x >= 5 && x <= 49 && z >= 151.5 && z <= 206) { const tt = Math.min(1, Math.max(0, (y + 42.85) / -0.6)); w = 1 - 0.52 * tt * tt * (3 - 2 * tt); }
              col[3 * v] = col[3 * v + 1] = col[3 * v + 2] = w; } }
          g2.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); g2.setAttribute("color", new THREE.BufferAttribute(col, 3));
          const rc2 = new THREE.Mesh(g2, sueloCav.material); rc2.name = "huesos2_rampas_caverna"; group.add(rc2);
        }
      } else { const rm = new THREE.Mesh(rampa.geo, coreMat); rm.name = "huesos2_rampas"; group.add(rm); }
      rampaCol = new THREE.Mesh(rampa.geo, new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })); rampaCol.name = "col_rampas_huesos"; // (2.ª vuelta) por las dos caras: con FrontSide los rayos del cuerpo atravesaban por detrás el pie de las rampas y se entraba debajo
    }
    regions.push({ name: rname, levels: new Set(R.levels), lod: R.lod || [8.5, 26], group, chunks: chunkList, ims, n });
  }

  // los huesos de caja de la cripta (cripta_huesos_nocol, fusionados como «zone_cripta_hueso») y sus montones Meshy
  // quedan sustituidos por los de la región «escalera»
  const hidden = [];
  if (plan.regions.escalera) {
    scene.traverse((o) => {
      if (o.isMesh && (/^zone_cripta_hueso(\|vc)?$/.test(o.name) || /^hueso_monton_\d+(_nocol)?$/.test(o.name))) { o.visible = false; hidden.push(o.name); }
    });
  }

  // (v57) el suelo de la gruta ya no se cambia aquí: los materiales suelo_huesos / suelo_huesos_hondo van por el manifiesto de texturas
  // (assets/textures/painted/manifest.json → g_suelo_gruta.jpg, tierra realista generada con Gemini, con anti-repetición y relieve).
  // El lecho de huesos pintado (suelo_huesos3.jpg) sumaba una segunda capa de huesos bajo los 3D y el usuario la veía de dibujo pobre.

  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), tmpS = new THREE.Sphere(), camP = new THREE.Vector3();
  const MARGIN = 3.0;
  const stats = { calls: 0, inst: 0 };

  function updateRegion(rg) {
    camera.updateMatrixWorld();
    pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(pm);
    camP.setFromMatrixPosition(camera.matrixWorld);
    let changed = false;
    for (const c of rg.chunks) {
      tmpS.copy(c.sphere); tmpS.radius += MARGIN;
      let lod = -1;
      if (frustum.intersectsSphere(tmpS)) {
        const dist = c.box.distanceToPoint(camP);
        lod = dist < rg.lod[0] ? 0 : dist < rg.lod[1] ? 1 : 2;
      }
      if (lod !== c.lod) { c.lod = lod; changed = true; }
    }
    // en los trozos cercanos el LOD se decide pieza a pieza (un montón denso a 6 m no va entero en L0). Al moverse solo se
    // rehace esa parte (va al final de cada búfer), sin volver a subir los trozos lejanos.
    let anyNear = false;
    for (const c of rg.chunks) if (c.lod === 0) { anyNear = true; break; }
    const moved = anyNear && (!rg.lastP || rg.lastP.distanceToSquared(camP) > 0.12);
    if (!changed && !moved) return;
    (rg.lastP ||= new THREE.Vector3()).copy(camP);
    const D0 = rg.lod[0] * 0.75, D0sq = D0 * D0;
    let counts, from;
    if (changed || !rg.base) {
      counts = rg.ims.map(() => [0, 0, 0]);
      for (const c of rg.chunks) {
        if (c.lod < 1) continue;
        const l = c.lod;
        for (const b of c.blocks) {
          const im = rg.ims[b.t][l];
          if (!im) continue;
          const k = b.keepN[l];
          if (k <= 0) continue;
          const at = counts[b.t][l];
          im.instanceMatrix.array.set(k === b.n ? b.mats : b.mats.subarray(0, k * 16), at * 16);
          im.instanceColor.array.set(k === b.n ? b.cols : b.cols.subarray(0, k * 3), at * 3);
          counts[b.t][l] = at + k;
        }
      }
      rg.base = counts.map((a) => a.slice());
      from = rg.ims.map(() => [0, 0, 0]);
    } else {
      counts = rg.base.map((a) => a.slice());
      from = rg.base.map((a) => a.slice());
    }
    for (const c of rg.chunks) {
      if (c.lod !== 0) continue;
      for (const b of c.blocks) {
        const im0 = rg.ims[b.t][0], im1 = rg.ims[b.t][1];
        if (!im0 || !im1) continue;
        for (let k = 0; k < b.n; k++) {
          const o = k * 16;
          const dx = b.mats[o + 12] - camP.x, dy = b.mats[o + 13] - camP.y, dz = b.mats[o + 14] - camP.z;
          const near = dx * dx + dy * dy + dz * dz < D0sq;
          if (!near && k >= b.keepN[1]) continue;
          const l = near ? 0 : 1, im = near ? im0 : im1, at = counts[b.t][l];
          im.instanceMatrix.array.set(b.mats.subarray(o, o + 16), at * 16);
          im.instanceColor.array.set(b.cols.subarray(k * 3, k * 3 + 3), at * 3);
          counts[b.t][l] = at + 1;
        }
      }
    }
    let inst = 0, calls = 0;
    rg.ims.forEach((arr, t) => arr.forEach((im, l) => {
      if (!im) return;
      const cnt = counts[t][l], f0 = Math.min(from[t][l], cnt);
      im.count = cnt;
      im.visible = cnt > 0;
      if (cnt > 0) { inst += cnt; calls++; }
      if (cnt > f0) {
        for (const attr of [im.instanceMatrix, im.instanceColor]) {
          if (attr.clearUpdateRanges) { attr.clearUpdateRanges(); attr.addUpdateRange(f0 * attr.itemSize, (cnt - f0) * attr.itemSize); }
          attr.needsUpdate = true;
        }
      }
    }));
    stats.inst = inst; stats.calls = calls;
  }

  // (6-dic, v69) OSARIO DE LOS NICHOS (cripta bajo la capilla romana, lámina XII: «nichos con huesos alineados»). Los 75 nichos de
  // blender/zones/ruinas_c.py (loculi_wall: 3 hileras, vano 1,15 × 0,54 m, 0,52 m de fondo) se veían como agujeros negros: main.js
  // (abrirNichos) quita ahora la cara del relleno que los tapaba, y aquí se llenan con las piezas de huesos2 (las de la gruta): huesos
  // largos apilados a lo largo del nicho en capas, algunos de punta (se ven las cabezas), cráneos al frente mirando a la sala y
  // vértebras, costillas y mandíbulas sueltas. Sustituyen a los palos de 4 caras y cráneos de la zona (zone_ruinas_hueso).
  try { osarioNichos(); } catch (e) { console.warn("criaturas: osario de los nichos", e); }
  function osarioNichos() {
    let hz = null; scene.traverse((o) => { if (o.isMesh && o.name === "zone_ruinas_hueso") hz = o; });
    if (!hz || !hz.parent) { console.warn("criaturas: sin zone_ruinas_hueso para el osario"); return; }
    hz.geometry.setDrawRange(0, 0);
    const ROWS = [[-47.34, -46.80], [-46.58, -46.02], [-45.80, -45.26]], LW = 1.15, PIER = 0.22, TH = 0.52;
    const MUROS = [[6.7, 75.3, 0, 1, -1, 0, 9.4], [-4.4, 75.3, 1, 0, 0, 1, 11.1], [6.7, 84.7, -1, 0, 0, -1, 10.3], [-3.6, 84.7, 0, -1, 1, 0, 7.8]];
    const T = (n) => TYPES.indexOf(n);
    const LARGOS = [["femur", 3], ["tibia", 3], ["humero", 2.2], ["radio", 1.4], ["perone", 0.8]].filter(([n]) => T(n) >= 0);
    const SUELTOS = ["vertebra", "costilla", "costilla", "mandibula", "clavicula", "vertebra", "escapula"].filter((n) => T(n) >= 0);
    const CRANEOS = ["craneo", "craneo_mand", "craneo_roto", "craneo", "craneo_mand"].filter((n) => T(n) >= 0);
    const half = TYPES.map((t, i) => { const g = geos[i][0]; if (!g.boundingBox) g.computeBoundingBox(); return g.boundingBox; });
    const r = mulberry32(4471), pesoL = LARGOS.reduce((a, b) => a + b[1], 0);
    const pickL = () => { let x = r() * pesoL; for (const [n, w] of LARGOS) if ((x -= w) <= 0) return n; return LARGOS[0][0]; };
    const items = TYPES.map(() => []); // por tipo: [matriz(16), r, g, b]
    const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M3 = new THREE.Matrix4(), P = new THREE.Vector3(), Sc = new THREE.Vector3(1, 1, 1);
    // pieza con su eje largo (Y local) a lo largo de «dir» y girada «roll» sobre él
    const largo = (n, c, dir, roll, sh, tinte) => {
      Y.copy(dir).normalize(); X.set(0, 1, 0); if (Math.abs(Y.y) > 0.9) X.set(1, 0, 0);
      X.crossVectors(X, Y).normalize(); Z.crossVectors(X, Y).normalize(); // base dextrógira (con Y × X salía en espejo: caras del revés, oscuras)
      X.applyAxisAngle(Y, roll); Z.applyAxisAngle(Y, roll);
      M3.makeBasis(X, Y, Z); M3.setPosition(c); items[T(n)].push([M3.toArray(), tinte[0] * sh, tinte[1] * sh, tinte[2] * sh]);
    };
    const pieza = (n, c, yaw, pitch, roll, s, sh, tinte) => {
      eul.set(pitch, yaw, roll, "YXZ"); quat.setFromEuler(eul); Sc.setScalar(s); m4.compose(c, quat, Sc);
      items[T(n)].push([m4.toArray(), tinte[0] * sh, tinte[1] * sh, tinte[2] * sh]);
    };
    let nichos = 0;
    for (const [ox, oz, dx, dz, nx, nz, len] of MUROS) {
      const n = Math.floor((len - PIER) / (LW + PIER)), margin = (len - n * LW - (n - 1) * PIER) / 2;
      const D = new THREE.Vector3(dx, 0, dz), N = new THREE.Vector3(nx, 0, nz), yawSala = Math.atan2(nx, nz);
      const at = (u, y, dd) => new THREE.Vector3(ox + dx * u - nx * dd, y, oz + dz * u - nz * dd);
      for (let k = 0; k < n; k++) for (const [y0, y1] of ROWS) {
        nichos++;
        const u0 = margin + k * (LW + PIER), u1 = u0 + LW;
        const tinteN = tints[Math.floor(r() * 4)];
        const nCr = [0, 1, 1, 2, 2, 2, 3, 3, 4][Math.floor(r() * 9)];
        const alto = (y1 - y0) * (0.5 + r() * 0.16);            // la pila llena la mitad o dos tercios del vano
        const capas = Math.max(4, Math.floor(alto / 0.042));
        // cráneos al frente: huecos en las capas de abajo de la fila delantera
        const cr = [];
        for (let i = 0; i < nCr; i++) {
          const u = u0 + 0.14 + (LW - 0.28) * ((i + 0.5) / nCr) + (r() - 0.5) * 0.12;
          const arriba = r() < 0.4; cr.push({ u, arriba });
        }
        const hueco = (u, a, b, y) => cr.some((c) => !c.arriba && y < y0 + 0.2 && u + b > c.u - 0.085 && u + a < c.u + 0.085);
        for (let L = 0; L < capas; L++) {
          const y = y0 + 0.024 + L * 0.04 + (r() - 0.5) * 0.008;
          const fondo = L >= capas - 2 ? TH - 0.06 : 0.2;        // la capa de arriba llega hasta el fondo; las de abajo, solo la cara
          for (let dd = 0.035 + r() * 0.01; dd < fondo; dd += 0.042 + r() * 0.012) {
            let u = u0 + 0.02 + r() * 0.12;
            const sh = (0.62 + 0.38 * (1 - dd / TH)) * (0.78 + 0.22 * (L + 1) / capas) * (0.9 + r() * 0.12);
            while (u < u1 - 0.12) {
              if (dd < 0.1 && r() < 0.16) {                       // de punta: asoma la cabeza del hueso
                const nm = ["femur", "tibia", "humero"][Math.floor(r() * 3)]; if (T(nm) < 0) { u += 0.05; continue; }
                const hl = half[T(nm)].max.y, c = at(u + 0.03, y, Math.min(TH - 0.02 - hl, hl + 0.01));
                if (!hueco(u, 0, 0.06, y) && hl * 2 < TH - 0.02) largo(nm, c, N.clone().multiplyScalar(-1).add(D.clone().multiplyScalar((r() - 0.5) * 0.25)), r() * 6.28, sh * 1.04, tinteN);
                u += 0.055; continue;
              }
              const nm = pickL(), hl = half[T(nm)].max.y;
              if (u + 2 * hl > u1 - 0.02) { u += 0.06; continue; }
              if (!hueco(u, 0, 2 * hl, y)) {
                const ang = (r() - 0.5) * (L >= capas - 1 ? 0.7 : 0.22), dir = D.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), ang);
                dir.y = (r() - 0.5) * 0.06;
                largo(nm, at(u + hl, y, dd), dir, r() * 6.28, sh, tints[Math.floor(r() * 5)]);
              }
              u += 2 * hl + 0.005 + r() * 0.05;
            }
          }
        }
        const top = y0 + 0.024 + (capas - 1) * 0.04 + 0.025;
        for (const c of cr) {
          const nm = CRANEOS[Math.floor(r() * CRANEOS.length)], bb = half[T(nm)], s = 0.92 + r() * 0.1;
          const yb = c.arriba ? Math.min(top, y1 - 0.02 - (bb.max.y - bb.min.y) * s) : y0 + 0.004;
          const dd = (bb.max.z) * s + 0.015 + r() * 0.02;
          pieza(nm, at(c.u, yb - bb.min.y * s, dd), yawSala + (r() - 0.5) * 0.6, (r() - 0.5) * 0.14 - (c.arriba ? 0 : 0.04), (r() - 0.5) * 0.16, s, 0.88 + r() * 0.1, tinteN);
        }
        // sueltos: sobre la pila y caídos al borde del nicho
        const ns = 3 + Math.floor(r() * 5);
        for (let i = 0; i < ns; i++) {
          const nm = SUELTOS[Math.floor(r() * SUELTOS.length)], bb = half[T(nm)];
          const borde = r() < 0.35, u = u0 + 0.08 + r() * (LW - 0.16);
          const ext = Math.max(bb.max.x, bb.max.z, -bb.min.x, -bb.min.z);  // que no asome a la sala al girarla
          const yb = borde ? y0 + 0.002 : top - 0.01, dd = borde ? ext + 0.01 + r() * 0.03 : Math.max(ext + 0.01, 0.05 + r() * 0.35);
          if (borde && hueco(u, -0.05 - ext, 0.05 + ext, y0)) continue;
          pieza(nm, at(u, yb - bb.min.y, dd), r() * 6.28, (r() - 0.5) * 0.3, (r() - 0.5) * 0.3, 1, 0.8 + r() * 0.15, tints[Math.floor(r() * 5)]);
        }
      }
    }
    const grp = new THREE.Group(); grp.name = "huesos2_osario_nichos";
    const inv = hz.parent.matrixWorld.clone().invert(); grp.applyMatrix4(inv);
    const mat = boneMat("nichos"); let total = 0;
    items.forEach((lst, t) => {
      if (!lst.length) return;
      const g = geos[t][TYPES[t].startsWith("craneo") ? 0 : 1];
      const im = new THREE.InstancedMesh(g, mat, lst.length); im.name = "huesos2_osario_" + TYPES[t];
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(lst.length * 3), 3);
      lst.forEach(([a, cr, cg, cb], i) => { m4.fromArray(a); im.setMatrixAt(i, m4); im.instanceColor.setXYZ(i, cr, cg, cb); });
      im.computeBoundingSphere(); grp.add(im); total += lst.length;
    });
    hz.parent.add(grp);
    if (typeof window !== "undefined") window.__osario = { nichos, piezas: total };
  }

  return {
    regions,
    debug: { regions: regions.map((r) => ({ name: r.name, n: r.n, chunks: r.chunks.length })), hidden, stats, glow, _regions: regions, _plan: plan, rampaCol: () => rampaCol, montCol: () => montCol },
    update(lv) {
      if (rampaCol && !rampaCol.userData.on && typeof window !== "undefined" && window.exham && window.exham.colliders) { window.exham.colliders.push(rampaCol); rampaCol.userData.on = true; }
      if (montCol && !montCol.userData.on && typeof window !== "undefined" && window.exham && window.exham.colliders) { window.exham.colliders.push(montCol); montCol.userData.on = true; }
      // los muros de los montones son una sola cara: con un fotograma lento (paso > 0,3 m) el cuerpo podía saltarla y quedar dentro. Aquí se
      // garantiza sin rayos: si el centro del jugador cae dentro de la elipse del montón ensanchada con su radio, vuelve al borde.
      if ((lv === "L6" || lv === "L7") && montEll.length && typeof window !== "undefined" && window.exham && window.exham.player) {
        const PL = window.exham.player, p = PL.pos, feet = p.y - (PL.eye || 1.7);
        for (const [cx, cz, c, s, ax, az, ylo, yhi] of montEll) {
          if (feet < ylo || feet > yhi || Math.abs(p.x - cx) > ax + 0.5 || Math.abs(p.z - cz) > ax + 0.5) continue;
          const u = (p.x - cx) * c - (p.z - cz) * s, v = (p.x - cx) * s + (p.z - cz) * c, dd = Math.hypot(u / ax, v / az);
          if (dd >= 1) continue;
          const k = dd > 1e-3 ? 1.001 / dd : 0, uu = dd > 1e-3 ? u * k : ax * 1.001, vv = v * k;
          p.x = cx + uu * c + vv * s; p.z = cz - uu * s + vv * c;
        }
      }
      for (const rg of regions) {
        const vis = rg.levels.has(lv);
        rg.group.visible = vis;
        if (vis) updateRegion(rg);
        else if (rg.chunks.length && rg.chunks[0].lod !== -3) { for (const c of rg.chunks) c.lod = -3; }
      }
    },
  };
}

// Estado global del módulo.
let _ctx = null;
let _rats = null;
let _cats = null;
let _groups = null;
let _lastLevel = null;
let _bones2 = null;

export async function init(ctx) {
  _ctx = ctx;
  const { THREE, scene, grad, LOOK, groundAt, loadGLB, texFor } = ctx;

  // Ratas (los huesos v2 y los gatos se cargan en sus secciones; los huesos v1 solo si fallan los v2).
  const ratGltf = await loadGLB("assets/criaturas/ratas.glb");
  const ratMeshesSrc = extractMeshes(ratGltf);

  // =========================================================================
  // 1. RATAS (InstancedMesh por fase rata_a / rata_b / rata_c)
  // =========================================================================
  {
    const ratMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      gradientMap: grad,
      vertexColors: true,
    });
    LOOK?.patchMaterial?.(ratMat, "rata");

    const phaseNames = ["rata_a", "rata_b", "rata_c"];
    const N = 75; // 15 ratas por recorrido
    const phaseMeshes = phaseNames.map((name) => {
      const src = ratMeshesSrc[name] || ratMeshesSrc.rata_a;
      const im = new THREE.InstancedMesh(src.geometry, ratMat, N);
      im.name = "criaturas_" + name;
      im.frustumCulled = false;
      im.count = 0;
      scene.add(im);
      return im;
    });

    // Mismos 5 recorridos por el zócalo que main.js, con muestreo de suelo real vía groundAt al iniciar.
    const paths = [
      { kind: "circle", c: [-20, 15.0, -12], r: 5.1, zone: "L3" },
      { kind: "rect", x0: -12.5, x1: 12.5, z0: -10.5, z1: 10.5, y: 0.0, zone: "L1" },
      { kind: "rect", x0: -27.5, x1: -8.5, z0: 2.5, z1: 21.5, y: -12.0, zone: "L4" },
      { kind: "rect", x0: -17.5, x1: -6.5, z0: -5.5, z1: 5.5, y: 7.5, zone: "L2" },
      { kind: "rect", x0: 298.25, x1: 301.75, z0: -1.75, z1: 1.75, y: 0.0, zone: "L8" },
    ];

    function samplePathPos(p, u, dirSign) {
      const t = ((u % 1) + 1) % 1;
      if (p.kind === "circle") {
        const a = t * Math.PI * 2;
        const x = p.c[0] + Math.cos(a) * p.r;
        const z = p.c[2] - Math.sin(a) * p.r;
        const vx = -Math.sin(a) * dirSign;
        const vz = -Math.cos(a) * dirSign;
        return { x, z, baseY: p.c[1], ang: Math.atan2(-vz, vx) };
      }
      const w = p.x1 - p.x0;
      const h = p.z1 - p.z0;
      const per = 2 * (w + h);
      const d = t * per;
      let x, z, vx, vz;
      if (d < w) {
        x = p.x0 + d;
        z = p.z0;
        vx = dirSign;
        vz = 0;
      } else if (d < w + h) {
        x = p.x1;
        z = p.z0 + (d - w);
        vx = 0;
        vz = dirSign;
      } else if (d < 2 * w + h) {
        x = p.x1 - (d - w - h);
        z = p.z1;
        vx = -dirSign;
        vz = 0;
      } else {
        x = p.x0;
        z = p.z1 - (d - 2 * w - h);
        vx = 0;
        vz = -dirSign;
      }
      return { x, z, baseY: p.y, ang: Math.atan2(-vz, vx) };
    }

    // Muestrear la altura real del suelo (groundAt) a lo largo de cada recorrido al iniciar.
    const SAMPLES = 96;
    for (const p of paths) {
      const ys = new Float32Array(SAMPLES);
      const baseY = p.kind === "circle" ? p.c[1] : p.y;
      let sum = 0;
      let valid = 0;
      for (let i = 0; i < SAMPLES; i++) {
        const pt = samplePathPos(p, i / SAMPLES, 1);
        const g = groundAt(pt.x, baseY + 0.48, pt.z, 1.3);
        if (g !== null && Math.abs(g - baseY) < 0.42) {
          ys[i] = g;
          sum += g;
          valid++;
        } else {
          ys[i] = NaN;
        }
      }
      const fallbackY = valid > 0 ? sum / valid : baseY;
      for (let i = 0; i < SAMPLES; i++) {
        if (Number.isNaN(ys[i])) ys[i] = fallbackY;
      }
      p.ys = ys;
      p.fallbackY = fallbackY;
    }

    function pathYAt(p, u) {
      const t = ((u % 1) + 1) % 1;
      const f = t * SAMPLES;
      const i0 = Math.floor(f) % SAMPLES;
      const i1 = (i0 + 1) % SAMPLES;
      const frac = f - Math.floor(f);
      return p.ys[i0] * (1 - frac) + p.ys[i1] * frac;
    }

    const rngR = mulberry32(0x52415453);
    const state = Array.from({ length: N }, (_, i) => {
      const p = paths[i % paths.length];
      // Velocidad lineal aproximada (~1.8 - 3.6 m/s) normalizada al perímetro del recorrido.
      const per =
        p.kind === "circle"
          ? 2 * Math.PI * p.r
          : 2 * (p.x1 - p.x0 + p.z1 - p.z0);
      const linSpeed = 1.6 + rngR() * 2.1;
      const speed = (linSpeed / per) * (rngR() < 0.5 ? 1 : -1);
      return {
        p,
        t: (Math.floor(i / paths.length) / Math.ceil(N / paths.length) + rngR() * 0.08) % 1,
        speed,
        hide: 1.5 + rngR() * 4.5, // empiezan mayormente visibles
        phase: rngR() * 3.0,
        scale: 1.05 + rngR() * 0.32,
        radialOff: (rngR() - 0.5) * 0.34, // ligera separación respecto al zócalo para que no corran en fila india rígida
      };
    });

    const dummy = new THREE.Object3D();
    _rats = {
      phaseMeshes,
      state,
      update(dt, t, lv) {
        const intensity = RATAS_VISIBLES ? ratIntensityFor(lv) : 0; // fiel al cuento: nadie ve las ratas (se oyen en js/sonido.js; los gatos siguen acechando)
        const counts = [0, 0, 0];

        if (intensity <= 0) {
          for (let k = 0; k < 3; k++) {
            if (phaseMeshes[k].count !== 0) {
              phaseMeshes[k].count = 0;
              phaseMeshes[k].instanceMatrix.needsUpdate = true;
            }
          }
          return;
        }

        for (let i = 0; i < state.length; i++) {
          const s = state[i];
          const p = s.p;
          if (p.zone !== lv) continue;

          s.t += s.speed * dt * (0.72 + intensity * 0.7);
          s.hide -= dt;
          if (s.hide < 0) {
            s.hide = 2.2 + rngR() * 5.2;
            if (rngR() < 0.3) s.speed = -s.speed;
          }

          // Aparecen y se esconden a ratos (mismo umbral > 1.2 que main.js).
          if (s.hide <= 1.2) continue;

          // Alternar fase a ~12 fotogramas/s (ligeramente modulada por intensidad).
          s.phase += dt * (11.5 + intensity * 2.5);
          const ph = Math.floor(s.phase) % 3;

          const dirSign = s.speed >= 0 ? 1 : -1;
          const pt = samplePathPos(p, s.t, dirSign);
          const y = pathYAt(p, s.t);

          // Desplazamiento lateral suave hacia el interior para que no se claven en el muro.
          let rx = pt.x;
          let rz = pt.z;
          if (p.kind === "circle") {
            const dx = pt.x - p.c[0];
            const dz = pt.z - p.c[2];
            const d = Math.hypot(dx, dz) || 1;
            const shift = -Math.abs(s.radialOff) * 0.7;
            rx += (dx / d) * shift;
            rz += (dz / d) * shift;
          } else {
            const cx = (p.x0 + p.x1) * 0.5;
            const cz = (p.z0 + p.z1) * 0.5;
            const off = Math.abs(s.radialOff);
            if (Math.abs(pt.x - p.x0) < 0.01) rx += off;
            else if (Math.abs(pt.x - p.x1) < 0.01) rx -= off;
            if (Math.abs(pt.z - p.z0) < 0.01) rz += off;
            else if (Math.abs(pt.z - p.z1) < 0.01) rz -= off;
            void cx;
            void cz;
          }

          dummy.position.set(rx, y, rz);
          dummy.rotation.set(0, pt.ang, 0);
          dummy.scale.setScalar(s.scale);
          dummy.updateMatrix();
          phaseMeshes[ph].setMatrixAt(counts[ph]++, dummy.matrix);
        }

        for (let k = 0; k < 3; k++) {
          phaseMeshes[k].count = counts[k];
          phaseMeshes[k].instanceMatrix.needsUpdate = true;
        }
      },
    };
  }

  // =========================================================================
  // 2. MAR DE HUESOS Y MONTONES (huesos.glb + huesos_montones.glb)
  // =========================================================================
  const grottoBonesGroup = new THREE.Group();
  grottoBonesGroup.name = "criaturas_huesos_gruta";
  scene.add(grottoBonesGroup);

  const stairBonesGroup = new THREE.Group();
  stairBonesGroup.name = "criaturas_huesos_escalera";
  scene.add(stairBonesGroup);

  const cavernaBonesGroup = new THREE.Group();
  cavernaBonesGroup.name = "criaturas_huesos_caverna";
  scene.add(cavernaBonesGroup);

  // v2 (huesos2.glb + huesos2_plan.json): piezas SDF con AO y tinta horneadas, apiladas en Blender (huesos2_colocar.py).
  // ?huesos=v1 fuerza la versión anterior (para comparar aspecto y rendimiento)
  const forceV1 = typeof location !== "undefined" && /[?&]huesos=v1\b/.test(location.search);
  try {
    if (forceV1) throw new Error("?huesos=v1");
    _bones2 = await buildBonesV2(ctx);
  } catch (e) {
    console.warn("criaturas: huesos v2 no disponibles, uso los anteriores", e);
    _bones2 = null;
  }
  if (!_bones2) await buildBonesV1();

  // v1 (respaldo): huesos.glb + huesos_montones.glb instanciados al azar.
  async function buildBonesV1() {
  const [boneGltf, moundGltf] = await Promise.all([
    loadGLB("assets/criaturas/huesos.glb"),
    loadGLB("assets/criaturas/huesos_montones.glb"),
  ]);
  const boneMeshesSrc = extractMeshes(boneGltf);
  const moundMeshesSrc = extractMeshes(moundGltf);
  {
    // Material de huesos sueltos (conserva textura empaquetada y AO en vertexColors).
    const firstBoneMat = Object.values(boneMeshesSrc)[0]?.material;
    const boneMap = firstBoneMat?.map || texFor?.("hueso") || null;
    if (boneMap) {
      boneMap.colorSpace = THREE.SRGBColorSpace;
      boneMap.anisotropy = 4;
    }
    const boneMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      gradientMap: grad,
      map: boneMap,
      vertexColors: true,
    });
    LOOK?.patchMaterial?.(boneMat, "hueso");

    // Material de montones (conserva su textura empaquetada y AO).
    const firstMoundMat = Object.values(moundMeshesSrc)[0]?.material;
    const moundMap = firstMoundMat?.map || boneMap;
    if (moundMap) {
      moundMap.colorSpace = THREE.SRGBColorSpace;
      moundMap.anisotropy = 4;
    }
    const moundMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      gradientMap: grad,
      map: moundMap,
      vertexColors: true,
    });
    LOOK?.patchMaterial?.(moundMat, "hueso");

    const rngB = mulberry32(0x1923b04e);

    // Especificación de cada tipo de hueso: nombre, presupuesto en gruta, presupuesto en escalera,
    // orientación base ("long" = eje largo en Y -> tumbar a horizontal; "skull" = cráneo; "flat" = plano/curvo),
    // altura del centro sobre el suelo (ligeramente hundido respecto a su semialtura).
    const BONE_SPECS = [
      { name: "femur",       grotto: 1750, stair: 135, kind: "long",  yOff: 0.018, sMin: 0.92, sMax: 1.42 },
      { name: "tibia",       grotto: 1650, stair: 115, kind: "long",  yOff: 0.016, sMin: 0.92, sMax: 1.40 },
      { name: "humero",      grotto: 1550, stair: 105, kind: "long",  yOff: 0.015, sMin: 0.92, sMax: 1.38 },
      { name: "costilla",    grotto: 1850, stair: 130, kind: "flat",  yOff: 0.018, sMin: 0.95, sMax: 1.45 },
      { name: "pelvis",      grotto: 520,  stair: 40,  kind: "flat",  yOff: 0.036, sMin: 0.92, sMax: 1.35 },
      { name: "vertebra",    grotto: 680,  stair: 45,  kind: "flat",  yOff: 0.012, sMin: 1.00, sMax: 1.45 },
      { name: "escapula",    grotto: 520,  stair: 40,  kind: "flat",  yOff: 0.022, sMin: 0.95, sMax: 1.38 },
      { name: "mandibula",   grotto: 500,  stair: 50,  kind: "flat",  yOff: 0.024, sMin: 0.95, sMax: 1.40, pitBias: true },
      { name: "craneo",      grotto: 1150, stair: 125, kind: "skull", yOff: 0.056, sMin: 0.92, sMax: 1.42, pitBias: true },
      { name: "craneo_roto", grotto: 650,  stair: 65,  kind: "skull", yOff: 0.044, sMin: 0.92, sMax: 1.42, pitBias: true },
    ];
    // Total gruta = 10,820 instancias (~2.32M tris) + escalera = 850 instancias (~0.20M tris).

    // Exclusiones y pozos exactos de main.js (referencia_ratas_huesos.js).
    const excl = [
      [-7, 7, 75, 85],
      [45, 55, 71, 78],
      [-22, 2, 102, 108],
    ];
    const pits = [
      [56, 48, 4.5],
      [62, 60, 4.5],
      [58, 96, 4.5],
      [66, 108, 4.5],
      [20, 118, 4.5],
      [48, 118, 4.5],
      [-14, 80, 4.5],
      [-20, 60, 4.5],
      [64, 80, 4.5],
      [8, 120, 4.5],
      [40, 120, 4.5],
      [-8, 118, 4.5],
    ];

    function okGrotto(x, z, rnd) {
      for (let i = 0; i < excl.length; i++) {
        const e = excl[i];
        if (x > e[0] - 1 && x < e[1] + 1 && z > e[2] - 1 && z < e[3] + 1) return false;
      }
      for (let i = 0; i < pits.length; i++) {
        const p = pits[i];
        const dx = x - p[0];
        const dz = z - p[1];
        const r = p[2] + 0.5;
        if (dx * dx + dz * dz < r * r) return false;
      }
      const mdx = x - 36;
      const mdz = z - 56;
      if (mdx * mdx + mdz * mdz < 100 && rnd() < 0.6) return false;
      return true;
    }

    function minPitRimDist(x, z) {
      let best = 1e9;
      for (let i = 0; i < pits.length; i++) {
        const p = pits[i];
        const d = Math.hypot(x - p[0], z - p[1]) - p[2];
        if (d < best) best = d;
      }
      return best;
    }

    // Caché espacial de groundAt para la gruta (resolución 1 m con interpolación bilineal)
    // para acelerar las ~11,000 consultas manteniendo apoyo exacto en el suelo y laderas.
    const GX0 = -28, GZ0 = 20, GW = 102, GH = 110;
    const gCache = new Float32Array(GW * GH);
    gCache.fill(1e9); // 1e9 = sin muestrear; -1e9 = inválido (fuera/pozo/muro)

    function isOnMainHeap(x, z) {
      const d1 = (x - 30) * (x - 30) + (z - 70) * (z - 70);
      const d2 = (x - 24.5) * (x - 24.5) + (z - 77.5) * (z - 77.5);
      return d1 < 5.8 * 5.8 || d2 < 3.4 * 3.4;
    }

    function queryGrottoGround(x, z) {
      // En las laderas del monte central de huesos permitimos altura hasta -35.5;
      // en el resto de la gruta empezamos en -38.8 para no apoyar huesos sobre dinteles de monolitos ni rocas altas.
      const onHeap = isOnMainHeap(x, z);
      const startY = onHeap ? -34.2 : -38.8;
      const maxDown = onHeap ? 7.6 : 2.8;
      const maxY = onHeap ? -35.3 : -39.15;
      const g = groundAt(x, startY, z, maxDown);
      return g !== null && g >= -41.2 && g <= maxY ? g : null;
    }

    function rawGrottoGround(ix, iz) {
      if (ix < 0 || ix >= GW || iz < 0 || iz >= GH) return null;
      const idx = iz * GW + ix;
      let v = gCache[idx];
      if (v > 1e8) {
        const g = queryGrottoGround(GX0 + ix, GZ0 + iz);
        v = g !== null ? g : -1e9;
        gCache[idx] = v;
      }
      return v < -1e8 ? null : v;
    }

    function grottoGroundAt(x, z) {
      const fx = x - GX0;
      const fz = z - GZ0;
      const ix = Math.floor(fx);
      const iz = Math.floor(fz);
      const y00 = rawGrottoGround(ix, iz);
      const y10 = rawGrottoGround(ix + 1, iz);
      const y01 = rawGrottoGround(ix, iz + 1);
      const y11 = rawGrottoGround(ix + 1, iz + 1);
      if (y00 === null || y10 === null || y01 === null || y11 === null) {
        return queryGrottoGround(x, z);
      }
      // Si hay pendiente fuerte (borde de montículo o escalón), muestreo exacto.
      const ymin = Math.min(y00, y10, y01, y11);
      const ymax = Math.max(y00, y10, y01, y11);
      if (ymax - ymin > 0.35) {
        return queryGrottoGround(x, z);
      }
      const tx = fx - ix;
      const tz = fz - iz;
      return (
        (y00 * (1 - tx) + y10 * tx) * (1 - tz) +
        (y01 * (1 - tx) + y11 * tx) * tz
      );
    }

    const dummy = new THREE.Object3D();

    function orientBone(spec, rnd, steep = false) {
      const yaw = rnd() * Math.PI * 2;
      if (spec.kind === "long") {
        // Hueso largo (eje Y) tumbado horizontalmente con inclinación orgánica.
        const rx = Math.PI * 0.5 + (rnd() - 0.5) * (steep ? 0.9 : 0.45);
        const rz = (rnd() - 0.5) * (steep ? 0.8 : 0.45);
        dummy.rotation.set(rx, yaw, rz, "YXZ");
      } else if (spec.kind === "skull") {
        // Cráneo apoyado o ligeramente volcado de lado/boca arriba.
        const tilt = steep ? 0.85 : 0.55;
        dummy.rotation.set((rnd() - 0.5) * tilt * 2, yaw, (rnd() - 0.5) * tilt * 2, "YXZ");
      } else {
        // Costilla, pelvis, vértebra, escápula, mandíbula.
        const tilt = steep ? 0.9 : 0.52;
        const flip = rnd() < 0.35 ? Math.PI : 0;
        dummy.rotation.set(flip + (rnd() - 0.5) * tilt, yaw, (rnd() - 0.5) * tilt, "YXZ");
      }
    }

    // 2a. Mar de huesos en la Gruta (dividido en 4 cuadrantes espaciales para frustumCulled efectivo).
    const SPLIT_X = 22;
    const SPLIT_Z = 74;

    for (const spec of BONE_SPECS) {
      const src = boneMeshesSrc[spec.name];
      if (!src) continue;
      const buckets = [[], [], [], []];
      const target = spec.grotto;
      let placed = 0;

      // Para cráneos y mandíbulas, reservar ~30% en anillos densos alrededor de los 12 pozos.
      const pitQuota = spec.pitBias ? Math.floor(target * 0.32) : 0;
      let guard = 0;
      while (placed < pitQuota && guard < pitQuota * 12) {
        guard++;
        const pit = pits[Math.floor(rngB() * pits.length)];
        const a = rngB() * Math.PI * 2;
        const rr = pit[2] + 0.65 + Math.pow(rngB(), 1.35) * 4.5;
        const x = pit[0] + Math.cos(a) * rr;
        const z = pit[1] + Math.sin(a) * rr;
        if (x < -26 || x > 70 || z < 22 || z > 126) continue;
        if (!okGrotto(x, z, rngB)) continue;
        const gy = grottoGroundAt(x, z);
        if (gy === null) continue;
        const sc = spec.sMin + rngB() * (spec.sMax - spec.sMin);
        const sink = rngB() < 0.1 ? 0.06 : -0.008 * rngB();
        dummy.position.set(x, gy + spec.yOff * sc + sink, z);
        orientBone(spec, rngB, false);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        const q = (x >= SPLIT_X ? 1 : 0) + (z >= SPLIT_Z ? 2 : 0);
        buckets[q].push(dummy.matrix.clone());
        placed++;
      }

      // Resto del mar de huesos por toda la gruta con la misma densidad que main.js.
      guard = 0;
      const maxTries = target * 14;
      while (placed < target && guard < maxTries) {
        guard++;
        const x = -26 + rngB() * 96;
        const z = 22 + rngB() * 104;
        if (!okGrotto(x, z, rngB)) continue;
        const d = Math.hypot(x + 14, z - 46);
        let density = Math.min(1, 0.35 + 0.9 / (1 + d / 30));
        if (spec.pitBias) {
          const pd = minPitRimDist(x, z);
          density = pd < 5.5 ? 0.95 : density * 0.62;
        }
        if (rngB() > density) continue;
        const gy = grottoGroundAt(x, z);
        if (gy === null) continue;
        const sc = spec.sMin + rngB() * (spec.sMax - spec.sMin);
        const lift = rngB() < 0.08 ? 0.06 + rngB() * 0.08 : -0.005 * rngB();
        dummy.position.set(x, gy + spec.yOff * sc + lift, z);
        orientBone(spec, rngB, false);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        const q = (x >= SPLIT_X ? 1 : 0) + (z >= SPLIT_Z ? 2 : 0);
        buckets[q].push(dummy.matrix.clone());
        placed++;
      }

      const localR = src.geometry.boundingSphere?.radius || 0.25;
      for (let q = 0; q < 4; q++) {
        const mats = buckets[q];
        if (!mats.length) continue;
        const im = new THREE.InstancedMesh(src.geometry, boneMat, mats.length);
        im.name = `huesos_gruta_${spec.name}_q${q}`;
        for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
        im.instanceMatrix.needsUpdate = true;
        computeInstancedBounds(THREE, im, mats.length, localR);
        im.frustumCulled = true;
        grottoBonesGroup.add(im);
      }
    }

    // 2b. Huesos en los peldaños de la escalera bajo el altar: (-18,-12,12) → (-22,-16.5,12).
    for (const spec of BONE_SPECS) {
      const src = boneMeshesSrc[spec.name];
      if (!src || !spec.stair) continue;
      const mats = [];
      for (let k = 0; k < spec.stair; k++) {
        const u = rngB();
        const x = -18 + (-22 + 18) * u + (rngB() - 0.5) * 0.35;
        const yEst = -12 + (-16.5 + 12) * u;
        // Concentrar ligeramente más hacia los bordes laterales y la hondonada central de los peldaños.
        const z = 12 + (rngB() - 0.5) * 1.48;
        const g = groundAt(x, yEst + 0.85, z, 2.2);
        const gy = g !== null && Math.abs(g - yEst) < 1.1 ? g : yEst;
        const sc = (spec.sMin + rngB() * (spec.sMax - spec.sMin)) * 0.92;
        const yOff = spec.yOff * sc + rngB() * 0.035;
        dummy.position.set(x, gy + yOff, z);
        orientBone(spec, rngB, true);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        mats.push(dummy.matrix.clone());
      }
      const localR = src.geometry.boundingSphere?.radius || 0.25;
      const im = new THREE.InstancedMesh(src.geometry, boneMat, mats.length);
      im.name = `huesos_escalera_${spec.name}`;
      for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
      im.instanceMatrix.needsUpdate = true;
      computeInstancedBounds(THREE, im, mats.length, localR);
      im.frustumCulled = true;
      stairBonesGroup.add(im);
    }

    // 2c. Montones de huesos (monton_1..4, escalados 0.8–1.6, NO colisionables).
    // Se organizan por grupo de nivel para poder ocultarlos cuando el jugador está lejos.
    const moundDefsGrotto = [
      // Gran monte central estilo 07_gruta.jpg en torno a x≈30-40, z≈60-90 (sin tapar caminos ni ruinas).
      { m: "monton_4", x: 35.8, z: 74.8, s: 1.58, ry: 0.45, sink: 0.08 },
      { m: "monton_3", x: 33.4, z: 77.6, s: 1.32, ry: 1.75, sink: 0.07 },
      { m: "monton_2", x: 38.4, z: 73.2, s: 1.18, ry: 3.10, sink: 0.06 },
      { m: "monton_3", x: 31.8, z: 65.8, s: 1.25, ry: 2.40, sink: 0.08 },
      { m: "monton_2", x: 37.2, z: 81.5, s: 1.15, ry: 0.90, sink: 0.06 },
      // Montones en otros sectores de la gruta y junto a bordes de pozos (evitando caminos y exclusiones).
      { m: "monton_3", x: 19.0, z: 68.5, s: 1.18, ry: 0.60, sink: 0.06 },
      { m: "monton_2", x: 14.5, z: 62.5, s: 1.05, ry: 2.15, sink: 0.05 },
      { m: "monton_2", x: 50.5, z: 53.0, s: 1.12, ry: 4.10, sink: 0.06 },
      { m: "monton_1", x: 52.5, z: 92.5, s: 1.15, ry: 1.20, sink: 0.05 },
      { m: "monton_2", x: -9.5, z: 74.0, s: 1.08, ry: 5.05, sink: 0.06 },
      { m: "monton_1", x: -14.5, z: 55.0, s: 1.10, ry: 2.75, sink: 0.05 },
      { m: "monton_2", x: 14.2, z: 113.5, s: 1.15, ry: 0.30, sink: 0.06 },
      { m: "monton_3", x: 42.5, z: 112.5, s: 1.22, ry: 3.80, sink: 0.07 },
      { m: "monton_1", x: 58.2, z: 74.5, s: 1.05, ry: 4.85, sink: 0.05 },
    ];

    const moundDefsStair = [
      // Montones compactos en los laterales/arranque/pie de la escalera bajo el altar.
      { m: "monton_1", x: -18.55, z: 11.45, yHint: -12.6, s: 0.85, ry: 0.4, sink: 0.14 },
      { m: "monton_1", x: -19.85, z: 12.60, yHint: -14.1, s: 0.88, ry: 2.2, sink: 0.16 },
      { m: "monton_1", x: -21.15, z: 11.45, yHint: -15.5, s: 0.82, ry: 4.1, sink: 0.15 },
      { m: "monton_1", x: -22.35, z: 12.55, yHint: -16.6, s: 0.92, ry: 1.3, sink: 0.12 },
    ];

    function buildMoundGroup(defs, group, tag, resolveY) {
      const byName = {};
      for (const d of defs) {
        const y = resolveY(d);
        if (y === null) continue;
        (byName[d.m] ||= []).push({ ...d, y });
      }
      for (const [mName, list] of Object.entries(byName)) {
        const src = moundMeshesSrc[mName];
        if (!src || !list.length) continue;
        const im = new THREE.InstancedMesh(src.geometry, moundMat, list.length);
        im.name = `montones_${tag}_${mName}`;
        for (let i = 0; i < list.length; i++) {
          const it = list[i];
          dummy.position.set(it.x, it.y - (it.sink || 0.05), it.z);
          dummy.rotation.set(0, it.ry, 0);
          dummy.scale.setScalar(it.s);
          dummy.updateMatrix();
          im.setMatrixAt(i, dummy.matrix);
        }
        im.instanceMatrix.needsUpdate = true;
        computeInstancedBounds(THREE, im, list.length, src.geometry.boundingSphere?.radius || 2.0);
        im.frustumCulled = true;
        group.add(im);
      }
    }

    buildMoundGroup(moundDefsGrotto, grottoBonesGroup, "gruta", (d) => {
      const g = groundAt(d.x, -34.0, d.z, 8.0);
      return g !== null && g >= -41.4 && g <= -35.2 ? g : -40.0;
    });

    buildMoundGroup(moundDefsStair, stairBonesGroup, "escalera", (d) => {
      const g = groundAt(d.x, d.yHint + 1.0, d.z, 2.6);
      return g !== null ? g : d.yHint;
    });

    // Montones al fondo de la sima de la caverna (x[10,70], z[128,200], groundAt bajo -42).
    // En caverna_hanwell.glb la tierra visible del fondo (sima_fondo_nocol) no es colisionable y cubre
    // el casco de roca inferior: detectamos la sima con groundAt < -43 y apoyamos sobre sima_fondo_nocol si existe.
    {
      const rngC = mulberry32(0xca7e49a1);
      const simaObj = scene.getObjectByName("sima_fondo_nocol");
      const simaRay = simaObj ? new THREE.Raycaster() : null;
      const downVec = new THREE.Vector3(0, -1, 0);
      const chasmCandidates = [];
      for (let x = 11; x <= 68; x += 2.5) {
        for (let z = 129; z <= 198; z += 2.5) {
          const g = groundAt(x, -42.2, z, 12.0);
          if (g !== null && g < -43.2 && g > -52.5) {
            let visibleY = g < -45.5 ? -44.85 : g;
            if (simaRay && simaObj) {
              simaRay.set(new THREE.Vector3(x, -41.5, z), downVec);
              simaRay.far = 10.0;
              const hits = simaRay.intersectObject(simaObj, false);
              if (hits.length) visibleY = hits[0].point.y;
            }
            chasmCandidates.push({ x, z, y: visibleY });
          }
        }
      }
      // Elegir hasta 8 puntos bien espaciados en el fondo de la sima.
      const chosen = [];
      const minSpacing = 3.6;
      // Priorizar la sima principal (z 137..149) visible desde el mirador de la caverna.
      chasmCandidates.sort((a, b) => {
        const scoreA = (a.z >= 137 && a.z <= 149 ? 0 : 25) + Math.abs(a.x - 28) * 0.18 + rngC() * 5;
        const scoreB = (b.z >= 137 && b.z <= 149 ? 0 : 25) + Math.abs(b.x - 28) * 0.18 + rngC() * 5;
        return scoreA - scoreB;
      });
      const mTypes = ["monton_4", "monton_3", "monton_2", "monton_3", "monton_2", "monton_1", "monton_3", "monton_2"];
      for (const c of chasmCandidates) {
        if (chosen.length >= 8) break;
        if (chosen.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < minSpacing)) continue;
        const idx = chosen.length;
        const m = mTypes[idx % mTypes.length];
        const s = 0.95 + rngC() * 0.55;
        chosen.push({ m, x: c.x, z: c.z, y: c.y, s, ry: rngC() * Math.PI * 2, sink: 0.08 });
      }
      if (chosen.length === 0) {
        const fallbackSpots = [
          [22, 143], [28, 142], [34, 143], [17, 144], [38, 144], [25, 146],
        ];
        for (let i = 0; i < fallbackSpots.length; i++) {
          const [x, z] = fallbackSpots[i];
          const g = groundAt(x, -41.0, z, 12.0);
          const y = g !== null && g < -42 ? Math.max(g, -46.8) : -46.5;
          chosen.push({
            m: mTypes[i % mTypes.length],
            x,
            z,
            y,
            s: 1.0 + (i % 3) * 0.2,
            ry: i * 1.1,
            sink: 0.08,
          });
        }
      }
      buildMoundGroup(chosen, cavernaBonesGroup, "caverna", (d) => d.y);
    }
  }
  }

  // =========================================================================
  // 3. GATOS DE LA GRAN ESTANCIA (L1): modelos Meshy (gato_sentado / gato_tumbado) con pelajes
  //    repintados a la paleta de las láminas (assets/props/gatos_var/*.jpg). Colocados como en
  //    02_estancia.jpg: sobre el remate del friso de roble, en la repisa de la chimenea, sobre y bajo
  //    la mesa, sobre el arcón y en la escalera. Si los modelos Meshy fallan, se usan los esquemáticos.
  // =========================================================================
  const catsGroup = new THREE.Group();
  catsGroup.name = "criaturas_gatos_estancia";
  scene.add(catsGroup);

  // Convención: el gato sentado mira a +Z local; yaw θ lo orienta hacia (sin θ, cos θ).
  //   0 = sur (+Z), π/2 = este (+X), π = norte (−Z), −π/2 = oeste (−X).
  // El gato tumbado tiene la cabeza hacia +X local.
  const CAT_DEFS = [
    {
      // remate del friso del muro norte (y = 2.81), de perfil sobre la cornisa estrecha
      id: "friso_norte_gris", pose: "sentado", fur: "gris", size: 1.0,
      x: -8.6, z: -10.87, rayY: 3.3, maxDown: 1.0,
      yaw: Math.PI * 0.5 - 0.35,
      stalk: { mode: "girar", yaw: Math.PI * 0.5 + 0.55, lean: 0.2, cycle: 13.0, on: 7.0 },
    },
    {
      id: "friso_norte_negroblanco", pose: "sentado", fur: "negroblanco", size: 0.96,
      x: -6.25, z: -10.87, rayY: 3.3, maxDown: 1.0,
      yaw: -Math.PI * 0.5 + 0.4,
      stalk: { mode: "girar", yaw: -Math.PI * 0.5 - 0.5, lean: 0.22, cycle: 11.0, on: 6.0 },
    },
    {
      // tercer gato del friso norte, entre los otros dos y de frente a la sala (02_estancia.jpg: tres gatos sobre el remate);
      // con ratas se vuelve hacia el muro
      id: "friso_norte_pardo", pose: "sentado", fur: "pardo", size: 0.92,
      x: -7.45, z: -10.87, rayY: 3.3, maxDown: 1.0,
      yaw: 0.15,
      stalk: { mode: "girar", yaw: Math.PI - 0.2, lean: 0.24, cycle: 12.5, on: 7.0 },
    },
    {
      // repisa de la campana de la chimenea (y ≈ 4.57), tumbado a lo largo de la repisa
      id: "repisa_chimenea_gris", pose: "tumbado", fur: "gris", size: 1.0,
      x: -10.45, z: -5.35, rayY: 5.3, maxDown: 1.9,
      yaw: Math.PI * 0.5,
      // con ratas se incorpora y mira al muro de la chimenea
      stalk: { mode: "levantarse", yaw: -Math.PI * 0.5 + 0.25, lean: 0.1, cycle: 17.0, on: 8.0 },
    },
    {
      // sobre el tablero de la mesa del refectorio (y = 0.84), mirando hacia la entrada
      id: "mesa_atigrado_ocre", pose: "sentado", fur: "ocre", size: 1.0,
      x: -0.75, z: 3.42, rayY: 1.6, maxDown: 1.2,
      yaw: 0.4,
      stalk: { mode: "girar", yaw: -2.25, lean: 0.14, cycle: 14.0, on: 7.5 },
    },
    {
      // dormido bajo la mesa, sobre las losas, a un lado del travesaño
      id: "bajo_mesa_blanco", pose: "tumbado", fur: "blanco", size: 1.0,
      x: 0.35, z: 3.02, rayY: 0.45, maxDown: 0.8,
      yaw: 0.25,
      stalk: null,
    },
    {
      // sobre la tapa del arcón al pie de la escalera (y = 0.70)
      id: "arcon_carey", pose: "sentado", fur: "carey", size: 0.95,
      x: 12.5, z: -4.95, rayY: 1.5, maxDown: 1.2,
      yaw: -Math.PI * 0.5 - 0.3,
      stalk: { mode: "girar", yaw: Math.PI * 0.5 + 0.15, lean: 0.16, cycle: 12.0, on: 6.5 },
    },
    {
      // tumbado sobre el aparador de los platos (muro oeste, y = 1.01); con ratas se incorpora y mira al zócalo
      id: "aparador_pardo", pose: "tumbado", fur: "pardo", size: 0.92,
      x: -12.56, z: 2.62, rayY: 1.6, maxDown: 1.0,
      yaw: -Math.PI * 0.5,
      stalk: { mode: "levantarse", yaw: Math.PI * 0.5 + 0.6, lean: 0.12, cycle: 15.0, on: 7.0 },
    },
  ];

  const CAT_SIZE = { sentado: 0.5, tumbado: 0.64 }; // alto del sentado / largo del tumbado (m); algo mayores que el natural, como en las láminas

  async function buildMeshyCats() {
    const [gS, gT] = await Promise.all([
      loadGLB("assets/props/gato_sentado.glb"),
      loadGLB("assets/props/gato_tumbado.glb"),
    ]);
    // Geometrías normalizadas (base en y = 0, centradas en XZ, a tamaño real) compartidas por todos los gatos.
    function normalized(gltf, pose) {
      gltf.scene.updateMatrixWorld(true);
      const parts = [];
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        const geo = o.geometry.clone();
        geo.applyMatrix4(o.matrixWorld);
        if (!geo.attributes.normal) geo.computeVertexNormals();
        parts.push(geo);
      });
      const box = new THREE.Box3();
      for (const p of parts) { p.computeBoundingBox(); box.union(p.boundingBox); }
      const size = box.getSize(new THREE.Vector3());
      const s = CAT_SIZE[pose] / Math.max(1e-6, pose === "sentado" ? size.y : size.x);
      const c = box.getCenter(new THREE.Vector3());
      const m = new THREE.Matrix4().makeScale(s, s, s).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
      for (const p of parts) { p.applyMatrix4(m); p.computeBoundingBox(); p.computeBoundingSphere(); }
      return parts;
    }
    const GEO = { sentado: normalized(gS, "sentado"), tumbado: normalized(gT, "tumbado") };

    const ctxTex = ctx.texLoader || new THREE.TextureLoader();
    const texCache = {};
    function tex(url, srgb) {
      if (texCache[url]) return texCache[url];
      // si el servidor corta la descarga (texturas en negro), reintento y copio la imagen en la misma textura
      const t = ctxTex.load(url, undefined, undefined, () => {
        setTimeout(() => ctxTex.load(url, (t2) => { t.image = t2.image; t.needsUpdate = true; }), 1200);
      });
      t.flipY = false; // UV de glTF
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      return (texCache[url] = t);
    }
    const AO = {
      sentado: tex("assets/props/ao/gato_sentado_ao.png", false),
      tumbado: tex("assets/props/ao/gato_tumbado_ao.png", false),
    };
    const matCache = {};
    function catMat(pose, fur) {
      const key = pose + "_" + fur;
      if (matCache[key]) return matCache[key];
      const mat = new THREE.MeshToonMaterial({
        color: 0xffffff,
        gradientMap: grad,
        map: tex(`assets/props/gatos_var/gato_${pose}_${fur}.jpg`, true),
        aoMap: AO[pose],
        aoMapIntensity: 0.8,
      });
      // brillo propio suave con la misma textura: separa el pelaje del roble oscuro, como en 02_estancia.jpg
      mat.emissive = new THREE.Color(0xffffff);
      mat.emissiveMap = mat.map;
      mat.emissiveIntensity = fur === "blanco" ? 0.3 : fur === "negroblanco" ? 0.1 : 0.16;
      LOOK?.patchMaterial?.(mat, "gato");
      return (matCache[key] = mat);
    }
    function poseGroup(pose, fur, name) {
      const g = new THREE.Group();
      g.name = name;
      for (const geo of GEO[pose]) {
        const mesh = new THREE.Mesh(geo, catMat(pose, fur));
        mesh.name = name + "_malla";
        mesh.frustumCulled = true;
        g.add(mesh);
      }
      return g;
    }

    const entries = [];
    for (let i = 0; i < CAT_DEFS.length; i++) {
      const def = CAT_DEFS[i];
      const g = groundAt(def.x, def.rayY, def.z, def.maxDown);
      const y = g !== null ? g : (def.y ?? 0);
      const holder = new THREE.Group();
      holder.name = `gato_${def.id}`;
      holder.position.set(def.x, y, def.z);
      holder.rotation.order = "YXZ"; // primero cabeceo/alabeo locales, luego el giro
      holder.rotation.y = def.yaw;
      const base = poseGroup(def.pose, def.fur, `gato_${def.id}_base`);
      holder.add(base);
      let alt = null; // segundo modelo (incorporado) para los tumbados que se levantan
      if (def.stalk?.mode === "levantarse") {
        alt = poseGroup("sentado", def.fur, `gato_${def.id}_alerta`);
        alt.visible = false;
        holder.add(alt);
      }
      holder.scale.setScalar(def.size);
      catsGroup.add(holder);
      entries.push({
        def, holder, base, alt,
        breathFreq: 1.4 + i * 0.21, breathPhase: i * 1.17,
        swayFreq: 0.33 + i * 0.06, swayPhase: i * 2.05,
        stalkOffset: i * 4.7,
      });
    }

    return {
      entries,
      update(dt, t, lv) {
        if (!catsGroup.visible) return;
        const ratsHere = lv === "L1" && ratIntensityFor(lv) > 0;
        const k = window.__cap ? 1.0 : Math.min(1.0, dt * 4.0);
        for (const c of entries) {
          const st = c.def.stalk;
          let stalking = false;
          if (ratsHere && st) stalking = st.always ? true : ((t + c.stalkOffset) % st.cycle) < st.on;
          // los tumbados que se levantan cambian de modelo (más tenso)
          if (c.alt) { c.base.visible = !stalking; c.alt.visible = stalking; }
          // respiración (más corta y rápida al acecho)
          const bf = stalking ? c.breathFreq * 1.8 : c.breathFreq;
          const b = Math.sin(t * bf + c.breathPhase);
          const s = c.def.size;
          const crouch = stalking && st.mode === "girar" ? 0.93 : 1.0;
          c.holder.scale.set(s * (1 + 0.008 * b), s * crouch * (1 + 0.014 * b), s * (1 + 0.008 * b));
          // giro hacia el muro / la presa y leve balanceo de cabeza (sin esqueleto)
          const wave = Math.sin(t * c.swayFreq + c.swayPhase);
          const burst = Math.max(0, Math.sin(t * 0.21 + c.swayPhase));
          const twitch = stalking ? Math.sin(t * 7.3 + c.swayPhase) * 0.025 * Math.max(0, Math.sin(t * 1.3 + c.swayPhase)) : 0;
          const targetYaw = (stalking ? st.yaw : c.def.yaw) + wave * burst * (stalking ? 0.05 : 0.12) + twitch;
          const cur = c.holder.rotation.y;
          const diff = ((targetYaw - cur + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          c.holder.rotation.y = cur + diff * k;
          const targetLean = stalking ? (st.lean || 0) : 0;
          c.holder.rotation.x += (targetLean - c.holder.rotation.x) * k;
          c.holder.rotation.z = Math.sin(t * c.swayFreq * 1.4 + c.swayPhase) * burst * 0.018;
        }
      },
    };
  }

  // Alternativa: gatos esquemáticos de assets/criaturas/gatos.glb (solo si fallan los modelos Meshy).
  async function buildSchematicCats() {
    const catMeshesSrc = extractMeshes(await loadGLB("assets/criaturas/gatos.glb"));
    const entries = [];
    for (let i = 0; i < CAT_DEFS.length; i++) {
      const def = CAT_DEFS[i];
      const src = catMeshesSrc["gato_" + def.pose] || catMeshesSrc.gato_sentado;
      if (!src) continue;
      const FUR = { gris: 0x76797b, negroblanco: 0xd0cbc0, ocre: 0x9b7758, pardo: 0x92785d, blanco: 0xcbc4b4, carey: 0x8a6a4a };
      const mat = new THREE.MeshToonMaterial({ color: FUR[def.fur] || 0x888888, gradientMap: grad, vertexColors: true });
      LOOK?.patchMaterial?.(mat, "gato");
      const mesh = new THREE.Mesh(makePatternedCatGeometry(THREE, src.geometry, def.fur === "pardo" ? "atigrado" : def.fur === "negroblanco" ? "blanconegro" : null), mat);
      const g = groundAt(def.x, def.rayY, def.z, def.maxDown);
      const holder = new THREE.Group();
      holder.name = `gato_${def.id}`;
      holder.position.set(def.x, g !== null ? g : 0, def.z);
      holder.rotation.y = def.yaw - Math.PI * 0.5; // estos modelos miran a +X
      holder.scale.setScalar(1.25 * def.size);
      holder.add(mesh);
      catsGroup.add(holder);
      entries.push({ def, holder });
    }
    return { entries, update() {} };
  }

  try {
    try {
      _cats = await buildMeshyCats();
    } catch (e0) {
      // un fallo de red pasajero (servidor local saturado) no debe dejar la estancia sin gatos: reintento una vez
      await new Promise((r) => setTimeout(r, 900));
      _cats = await buildMeshyCats();
    }
  } catch (e) {
    console.warn("criaturas: gatos Meshy no disponibles, uso los esquemáticos", e);
    try { _cats = await buildSchematicCats(); } catch (e2) { console.warn("criaturas: gatos", e2); }
  }

  _groups = {
    grottoBonesGroup,
    stairBonesGroup,
    cavernaBonesGroup,
    catsGroup,
  };

  // Diagnóstico accesible para verificación (sin contaminar la escena).
  if (typeof window !== "undefined") {
    window.__criaturas = {
      groups: _groups,
      huesos2: _bones2 ? _bones2.debug : null,
      cats: _cats?.entries?.map((c) => ({
        id: c.def.id,
        pos: c.holder.position.toArray(),
      })),
    };
  }
}

export function update(dt, t, nivel) {
  if (!_ctx) return;
  // Usar la posición real de la cámara por si se teletransportó desde capture.py.
  const lv = _ctx.levelAt ? _ctx.levelAt(_ctx.camera.position) : (nivel || "L0");

  // Ocultar grupos lejanos por nivel para mantener los FPS altos.
  if (_groups && lv !== _lastLevel) {
    _lastLevel = lv;
    _groups.stairBonesGroup.visible = lv === "L4" || lv === "L5";
    _groups.grottoBonesGroup.visible = lv === "L5" || lv === "L6" || lv === "L7";
    _groups.cavernaBonesGroup.visible = lv === "L6" || lv === "L7";
    _groups.catsGroup.visible = lv === "L0" || lv === "L1" || lv === "L2";
  }

  if (_bones2) _bones2.update(lv);
  if (_rats) _rats.update(dt, t, lv);
  if (_cats) _cats.update(dt, t, lv);
  try { rescate(lv); } catch (e) { if (!_rs.err) { _rs.err = 1; console.warn("criaturas: rescate", e); } }
}

// RED DE SEGURIDAD (28-nov) en la gruta y la caverna (L6, L7): el fondo pedregoso del foso y las grietas entre rocas aún dejan rincones de
// menos de 1,5 m donde el cuerpo se encaja (los hoyos grandes ya tienen rampas y rellenos de huesos). Si con una tecla de andar pulsada el
// jugador no se aleja 0,8 m en 4 s, se busca a pie (rejilla de 0,5 m con las reglas de main.js: rodilla y pecho a 0,45 m con 0,5 m de ancho,
// peldaño ≤ 0,55) un punto a 2,5 m; si no lo hay, está encajado y vuelve con un fundido al último sitio donde anduvo libre.
const _rs = { keys: new Set(), hist: [], free: null, next: 0, busy: false, err: 0 };
if (typeof addEventListener === "function") {
  addEventListener("keydown", (e) => { if (/^(Key[WASD]|Arrow(Up|Down|Left|Right))$/.test(e.code)) _rs.keys.add(e.code); });
  addEventListener("keyup", (e) => _rs.keys.delete(e.code));
  addEventListener("blur", () => _rs.keys.clear());
}
function rsEncajado(E, x, f, z) {
  const T = _ctx.THREE, rc = (_rs.rc ||= new T.Raycaster()), O = new T.Vector3(), Dv = new T.Vector3(), cols = E.colliders; rc.firstHitOnly = true;
  const hit = (px, py, pz, dx, dz, far) => { O.set(px, py, pz); Dv.set(dx, 0, dz); rc.set(O, Dv); rc.far = far; return rc.intersectObjects(cols, false).length > 0; };
  const gnd = (px, py, pz) => { O.set(px, py, pz); Dv.set(0, -1, 0); rc.set(O, Dv); rc.far = 40; const h = rc.intersectObjects(cols, false); return h.length ? h[0].point.y : null; };
  const S = 0.5, seen = new Set(["0,0"]), q = [[0, 0, f]];
  for (let qi = 0; qi < q.length && qi < 400; qi++) {
    const [a, b, ff] = q[qi];
    for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const L = Math.hypot(da, db), ux = da / L, uz = db / L, n = L > 1 ? 3 : 2; let cx = x + a * S, cz = z + b * S, cf = ff, ok = true;
      for (let k = 1; k <= n && ok; k++) {
        // cuerpo de 0,6 m de ancho (rayos a −0,27, 0 y +0,27 m de lado) a la altura de la rodilla, del pecho y de la cabeza; estricto, sin agacharse
        for (const o of [0, -0.27, 0.27]) { for (const hy of [0.55, 0.9, 1.25, 1.62]) if (hit(cx - uz * o, cf + hy, cz + ux * o, ux, uz, 0.45)) { ok = false; break; } if (!ok) break; }
        if (!ok) break;
        const nx = x + (a + da * k / n) * S, nz = z + (b + db * k / n) * S, g = gnd(nx, cf + 0.9, nz);
        if (g === null || g < -48.7) return false; // cae a la sima: main.js ya lo rescata
        if (g > cf + 0.55) { ok = false; break; }
        cx = nx; cz = nz; cf = g;
      }
      if (!ok) continue;
      const key = (a + da) + "," + (b + db); if (seen.has(key)) continue; seen.add(key);
      if (Math.hypot((a + da) * S, (b + db) * S) >= 2.5) return false;
      q.push([a + da, b + db, cf]);
    }
  }
  return true;
}
function rescate(lv) {
  const E = typeof window !== "undefined" ? window.exham : null;
  if (!E || !E.player || !E.colliders || (lv !== "L6" && lv !== "L7") || _rs.busy || (E.ui && (E.ui.open || E.ui.mapOpen)) || window.__capFreeze) { _rs.hist.length = 0; return; }
  const P = E.player.pos, now = performance.now(), feet = P.y - (E.player.eye || 1.7);
  _rs.hist.push([now, P.x, P.z, _rs.keys.size > 0]);
  while (_rs.hist.length > 2 && now - _rs.hist[0][0] > 4000) _rs.hist.shift();
  const H = _rs.hist, h0 = H[0];
  let span = 0, held = 0; for (let i = 1; i < H.length; i++) { span = Math.max(span, Math.hypot(H[i][1] - h0[1], H[i][2] - h0[2])); if (H[i][3]) held += H[i][0] - H[i - 1][0]; }
  // sitio libre: anda con soltura (≥ 3 m en la ventana) y pisa suelo
  if (span >= 3 && E.player.onGround && now - (_rs.tFree || 0) > 500) { _rs.free = [P.x, feet, P.z, lv]; _rs.tFree = now; }
  if (now < _rs.next || now - h0[0] < 3900 || held < 3500 || span > 0.8) return;
  _rs.next = now + 3000;
  if (!rsEncajado(E, P.x, feet, P.z)) return;
  _rs.busy = true; _rs.hist.length = 0;
  const done = () => { const F = _rs.free;
    if (F && F[3] === lv) { P.set(F[0], F[1] + (E.player.eye || 1.7), F[2]); E.player.fallSpeed = 0; E.player.gnd = undefined; E.camera.position.copy(P); }
    else E.teleport(lv);
    _rs.busy = false; };
  if (E.ui && E.ui.fade) E.ui.fade("Retrocedes a tientas entre los huesos.", 900).then(() => { done(); E.ui.unfade && E.ui.unfade(); }); else done();
}

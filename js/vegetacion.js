// Vegetación del exterior hecha en Meshy (3-dic). exterior.py (build_solid_veg) anota en assets/vegetacion/instancias.json cada
// árbol, tramo de seto y mata de la zona que se recorre (campos del priorato, borde del precipicio, setos de los muros); aquí se
// cargan los modelos (assets/vegetacion/<tipo>.glb: malla «<tipo>» y su versión simplificada «<tipo>_lod») y se repiten con
// InstancedMesh por celdas de 60 m (cada celda se recorta sola fuera del encuadre; lejos usa la malla simplificada).
// Colisión: tronco (cilindro), mata (cilindro) y seto (caja girada), fusionados en un solo colisionador con BVH: ya no se atraviesan.
//   export async function init(ctx)   ctx = { THREE, ZONES, world, scene, colliders, grad, LOOK, loadGLB, ... } (lo llama main.js)
//   export function update(dt, t)
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

let C = null, THREE = null;
const TIPOS = ["arbusto", "roble", "espino"];
const MODELO = { seto: "arbusto" };   // el seto es una hilera de matas «arbusto» alargadas (el seto de Meshy, de cerca, eran astillas)
const GANANCIA = { arbusto: 1.3, seto: 1.22, roble: 1.1, espino: 1.06 };   // los modelos de Meshy son oscuros: con el
// sombreado de tinta caían en el rayado negro
const CELDA = 60, LEJOS = 115;          // m: tamaño de celda y distancia a la que se pasa a la malla simplificada
const LEJOS_T = { seto: 75 };          // el seto son ~640 matas: a partir de 75 m basta la malla simplificada
const celdas = [];                      // { cx, cz, full: [InstancedMesh], lod: [InstancedMesh] }
let reloj = 0;

function datosModelo(g) {
  g.scene.updateMatrixWorld(true);
  let full = null, lod = null;
  g.scene.traverse(o => { if (!o.isMesh) return; if (/_lod$/.test(o.name)) lod = o; else if (!full) full = o; });
  if (!full) return null;
  const gf = full.geometry.clone().applyMatrix4(full.matrixWorld);
  const gl = (lod || full).geometry.clone().applyMatrix4((lod || full).matrixWorld);
  gf.computeBoundingBox(); const bb = gf.boundingBox, size = bb.getSize(new THREE.Vector3());
  // pie del tronco: centro de los vértices más bajos (el espino torcido no tiene el tronco en el centro de la caja)
  const P = gf.attributes.position; let sx = 0, sz = 0, n = 0;
  for (let i = 0; i < P.count; i++) if (P.getY(i) < bb.min.y + size.y * 0.05) { sx += P.getX(i); sz += P.getZ(i); n++; }
  const pie = n ? new THREE.Vector2(sx / n, sz / n) : new THREE.Vector2(0, 0);
  const src = full.material; const map = src && src.map ? src.map : null;
  if (map) { map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; }
  // doble cara: los modelos de Meshy tienen hojas sueltas; de espaldas dejaban huecos blancos (el papel) al pasar al lado
  const mat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: C.grad, map, side: THREE.DoubleSide });
  if (C.LOOK && C.LOOK.patchMaterial) { try { C.LOOK.patchMaterial(mat, "veg_follaje"); } catch (e) {} }
  return { gf, gl, size, pie, mat };
}

// matriz del ejemplar: medidas pedidas → escala del modelo (normalizado: base en y = 0, centrado en x/z, largo en x).
// Seto: «a» es la pendiente a lo largo del tramo; se aplica como cizalla (y += a·x), así el seto sube y baja con la loma sin
// torcerse (las ramas siguen verticales). Árboles: se corren para que el pie del tronco (no el centro de la caja) caiga en «p».
let _h = null, _r = null;
const H = () => (_h ||= new THREE.Matrix4()), R = () => (_r ||= new THREE.Matrix4());
function matriz(e, M, out) {
  const s = e.s; let kx, ky, kz, ox = 0, oz = 0;
  if (e.t === "seto") { kx = s[0] / M.size.x; ky = s[1] / M.size.y; kz = s[2] / M.size.z; }
  else { ky = s[0] / M.size.y; kx = kz = ky * (s[1] || 1); }
  // el roble de Meshy tiene la copa aplastada (0,96 × 0,50): de canto parecía una columna de bultos. Se ensancha en z hasta casi redonda
  if (e.t === "roble") kz *= Math.min(1.6, 0.8 * M.size.x / M.size.z);
  const c = Math.cos(e.r || 0), sn = Math.sin(e.r || 0);
  if (e.t === "roble" || e.t === "espino") { const px = M.pie.x * kx, pz = M.pie.y * kz; ox = -(px * c + pz * sn); oz = -(-px * sn + pz * c); }
  out.makeScale(kx, ky, kz);
  if (e.a) out.premultiply(H().set(1, 0, 0, 0, e.a, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1));
  out.premultiply(R().makeRotationY(e.r || 0));
  return out.setPosition(e.p[0] + ox, e.p[1], e.p[2] + oz);
}

function colisionador(e, M, m4) {
  const s = e.s; let g;
  if (e.t === "seto") {      // caja del tramo con la misma escala, cizalla y giro que el modelo
    g = new THREE.BoxGeometry(M.size.x * 0.94, M.size.y * 0.92, M.size.z * 0.78).toNonIndexed(); g.translate(0, M.size.y * 0.46, 0);
    g.applyMatrix4(m4);
  } else {
    const h = s[0], ancho = M.size.x * (s[0] / M.size.y) * (s[1] || 1);
    let r, alto;
    if (e.t === "roble") { r = Math.min(0.75, Math.max(0.3, h * 0.05)); alto = 3.2; }
    else if (e.t === "espino") { r = Math.min(0.42, Math.max(0.2, h * 0.04)); alto = 2.6; }
    else if (e.t === "arbusto") { r = ancho * 0.4; alto = h; }
    else { r = ancho * 0.38; alto = Math.max(0.7, h); }
    // el tronco está en «p» (matriz() corre el modelo para que su pie caiga ahí)
    g = new THREE.CylinderGeometry(r, r, alto, 10, 1, true).toNonIndexed(); g.translate(e.p[0], e.p[1] + alto / 2, e.p[2]);
  }
  const c = new THREE.BufferGeometry(); c.setAttribute("position", g.attributes.position.clone()); return c;
}

export async function init(ctx) {
  C = ctx; THREE = ctx.THREE;
  const data = await fetch("assets/vegetacion/instancias.json").then(r => r.ok ? r.json() : null).catch(() => null);
  if (!data || !data.ejemplares || !data.ejemplares.length) return;
  const Z = (C.ZONES || []).find(z => z.id === "exterior_veg" && z._grp) || (C.ZONES || []).find(z => z.id === "exterior" && z._grp);
  const padre = Z ? Z._grp : C.world;
  const MOD = {};
  for (const t of TIPOS) { try { MOD[t] = datosModelo(await C.loadGLB(`assets/vegetacion/${t}.glb`)); } catch (e) { console.warn("vegetacion", t, e); } }
  for (const [t, m] of Object.entries(MODELO)) if (MOD[m]) MOD[t] = MOD[m];
  // reparto por celdas y tipos
  const porCelda = new Map();
  for (const e of data.ejemplares) {
    if (!MOD[e.t]) continue;
    const cx = Math.floor(e.p[0] / CELDA), cz = Math.floor(e.p[2] / CELDA), k = cx + "," + cz;
    if (!porCelda.has(k)) porCelda.set(k, { cx: (cx + 0.5) * CELDA, cz: (cz + 0.5) * CELDA, tipos: {} });
    (porCelda.get(k).tipos[e.t] ||= []).push(e);
  }
  const m4 = new THREE.Matrix4(), col = new THREE.Color(), cols = [];
  for (const cel of porCelda.values()) {
    const c = { cx: cel.cx, cz: cel.cz, full: [], lod: [] };
    for (const [t, lista] of Object.entries(cel.tipos)) {
      const M = MOD[t];
      for (const [geo, dest] of [[M.gf, c.full], [M.gl, c.lod]]) {
        const im = new THREE.InstancedMesh(geo, M.mat, lista.length); im.name = "veg_" + t; im.userData.t = t;
        lista.forEach((e, i) => { im.setMatrixAt(i, matriz(e, M, m4)); const k = GANANCIA[t] || 1; im.setColorAt(i, col.setRGB(e.c[0] * k, e.c[1] * k, e.c[2] * k)); });
        im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.computeBoundingSphere(); im.computeBoundingBox && im.computeBoundingBox();
        dest.push(im); padre.add(im);
      }
      for (const e of lista) cols.push(colisionador(e, M, matriz(e, M, m4)));
    }
    celdas.push(c);
  }
  if (cols.length && C.colliders) {
    const cg = mergeGeometries(cols, false); cg.computeBoundsTree({ maxLeafTris: 8 });
    const cm = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ visible: false })); cm.name = "col_vegetacion";
    (C.scene || C.world).add(cm); C.colliders.push(cm);
  }
  update(1, 0);
}

export function update(dt) {
  reloj += dt; if (reloj < 0.25 || !celdas.length || !C || !C.camera) return; reloj = 0;
  const p = C.camera.getWorldPosition(new THREE.Vector3());
  for (const c of celdas) {
    const dd = Math.hypot(p.x - c.cx, p.z - c.cz);
    c.full.forEach((m, i) => { const v = dd < (LEJOS_T[m.userData.t] || LEJOS) + CELDA * 0.5; m.visible = v; c.lod[i].visible = !v; });
  }
}

// Grajos en vuelo sobre el priorato (29-nov). Antes eran 44 figuras quietas en el aire dentro de exterior.glb; ahora exterior.py solo
// deja los posados y aquí vuela la bandada: cuatro corros que giran alrededor de las torres, con aleteo y planeo alternados, ladeándose
// en las curvas. Tres InstancedMesh (cuerpo, ala izquierda, ala derecha) con el material de los grajos posados; van dentro del grupo de
// la zona exterior, así que solo se ven (y solo se calculan) cuando se ve el exterior.
//   export async function init(ctx)   ctx = { THREE, ZONES, ... } (lo llama main.js)
//   export function update(dt, t)
let THREE = null, C = null, B = null, AI = null, AD = null, aves = [], montado = false, intentos = 0;
const M = {}; // matrices y vectores de trabajo

// corros: centro (x, z), alturas y radios elegidos para no cruzar torres ni agujas (máximos medidos en exterior.glb: aguja de la torre
// sureste y 52 en (12–20; −18…−10), torre central y 49 en (−4…12; −6…6), torre oeste y 42 en (−28; −10))
const CORROS = [
  { c: [3, 0], y: [50, 57], r: [8, 16], n: 12 },
  { c: [-20, -12], y: [45, 50], r: [6, 11], n: 8 },
  { c: [16, -14], y: [55, 61], r: [6, 14], n: 10 },
  { c: [16, 14], y: [50, 56], r: [6, 13], n: 10 },
];

function azar(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// el mismo grajo de exterior.py (x hacia delante, y arriba, z a la izquierda), sin las alas
function geoCuerpo() {
  const V = [[0.26, 0.2, 0], [-0.24, 0.16, 0], [0, 0.27, 0.1], [0, 0.27, -0.1], [0.02, 0.08, 0], [0.0, 0.32, 0.0],
    [0.3, 0.3, 0.05], [0.3, 0.3, -0.05], [0.46, 0.27, 0], [0.24, 0.36, 0], [-0.2, 0.18, 0.07], [-0.2, 0.18, -0.07], [-0.5, 0.12, 0.0]];
  const F = [[0, 2, 5], [0, 5, 3], [1, 5, 2], [1, 3, 5], [0, 4, 2], [0, 3, 4], [1, 2, 4], [1, 4, 3], [6, 8, 9], [7, 9, 8], [6, 7, 8], [10, 12, 11], [10, 11, 12]];
  return tris(V, F, [0, -0.24, 0]);
}
// un ala con la raíz en el hombro (0; 0,24; ±0,08 en el grajo de exterior.py), de dos caras
function geoAla(lado) {
  const V = [[0.08, 0, 0], [-0.1, 0, 0], [0.0, 0.05, 0.47 * lado], [-0.15, 0.0, 0.52 * lado]];
  return tris(V, [[0, 2, 1], [1, 2, 3], [0, 1, 2], [1, 3, 2]], [0, 0, 0]);
}
function tris(V, F, d) {
  const p = []; for (const f of F) for (const i of f) p.push(V[i][0] + d[0], V[i][1] + d[1], V[i][2] + d[2]);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals();
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Array(p.length / 3 * 2).fill(0), 2));
  return g;
}

export async function init(ctx) { C = ctx; THREE = ctx.THREE; }

function montar() {
  const Z = (C.ZONES || []).find(z => z.id === "exterior"); if (!Z || !Z._grp) return false;
  let mat = null; Z._grp.traverse(o => { if (!mat && o.isMesh && /grajo/i.test(o.name)) mat = o.material; });
  if (!mat && ++intentos < 600) return false; // la zona puede estar aún montando sus mallas
  if (!mat) mat = new THREE.MeshToonMaterial({ color: 0x0b0b0d, gradientMap: C.grad });
  const N = CORROS.reduce((s, k) => s + k.n, 0);
  const color = (g) => { if (mat.vertexColors) g.setAttribute("color", new THREE.Float32BufferAttribute(new Array(g.attributes.position.count * 3).fill(0.04), 3)); return g; };
  B = new THREE.InstancedMesh(color(geoCuerpo()), mat, N); AI = new THREE.InstancedMesh(color(geoAla(1)), mat, N); AD = new THREE.InstancedMesh(color(geoAla(-1)), mat, N);
  for (const m of [B, AI, AD]) { m.frustumCulled = false; m.name = "grajos_vuelo"; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); Z._grp.add(m); }
  const R = azar(1923);
  for (const k of CORROS) {
    const sentido = R() < 0.5 ? 1 : -1; // cada corro gira en un sentido, como una bandada
    for (let i = 0; i < k.n; i++) {
      const r0 = k.r[0] + R() * (k.r[1] - k.r[0]), v = 5 + R() * 2.5;
      aves.push({ cx: k.c[0], cz: k.c[1], r0, y0: k.y[0] + R() * (k.y[1] - k.y[0]) - 1.5, w: sentido * v / r0, th: R() * 6.283,
        fr: R() * 6.283, fy: R() * 6.283, fa: R() * 6.283, hz: 3.2 + R() * 1.2, ciclo: 0.25 + R() * 0.25, fc: R() * 6.283, s: 0.9 + R() * 0.25 });
    }
  }
  M.m = new THREE.Matrix4(); M.w = new THREE.Matrix4(); M.q = new THREE.Quaternion(); M.e = new THREE.Euler(0, 0, 0, "YXZ"); M.p = new THREE.Vector3(); M.s = new THREE.Vector3();
  M.qa = new THREE.Quaternion(); M.ax = new THREE.Vector3(1, 0, 0); M.h = new THREE.Vector3();
  Z._grajos = true; C._zExt = Z; return true;
}

function pos(a, t, out) {
  const th = a.th + a.w * t, r = a.r0 + 2.2 * Math.sin(0.13 * t + a.fr);
  return out.set(a.cx + r * Math.cos(th), a.y0 + 1.6 * Math.sin(0.21 * t + a.fy), a.cz + r * Math.sin(th));
}

export function update(dt, t) {
  if (!montado) { if (!THREE || !C) return; montado = montar(); if (!montado) return; }
  if (!C._zExt._grp.visible) return;
  const P = M.p, H = M.h;
  for (let i = 0; i < aves.length; i++) {
    const a = aves[i];
    pos(a, t, P); pos(a, t + 0.06, H); const dx = H.x - P.x, dy = H.y - P.y, dz = H.z - P.z, L = Math.hypot(dx, dz) || 1;
    // ladeo hacia dentro de la curva: el ala del lado del centro baja
    const zx = -dz / L, zz = dx / L; // eje local z (ala izquierda) en el mundo
    const dentro = Math.sign((a.cx - P.x) * zx + (a.cz - P.z) * zz) || 1;
    M.e.set(0, Math.atan2(-dz, dx), Math.atan2(dy, L) * 0.6, "YXZ"); // guiñada y cabeceo (el eje de las alas es el z local)
    M.q.setFromEuler(M.e); M.qa.setFromAxisAngle(M.ax, 0.32 * dentro); M.q.multiply(M.qa);
    M.s.setScalar(a.s); M.m.compose(P, M.q, M.s); B.setMatrixAt(i, M.m);
    // aleteo y planeo: tramos de aleteo (≈ 3–4 golpes por segundo) y tramos con las alas quietas en leve diedro
    const k = Math.sin(a.ciclo * t + a.fc), bate = k > -0.15 ? Math.min(1, (k + 0.15) * 3) : 0;
    const ala = 0.12 + bate * (0.15 + 0.55 * Math.sin(6.283 * a.hz * t + a.fa));
    for (const [lado, IM] of [[1, AI], [-1, AD]]) {
      M.w.makeRotationX(-ala * lado); M.w.setPosition(0, 0, 0.08 * lado);
      M.w.premultiply(M.m); IM.setMatrixAt(i, M.w);
    }
  }
  B.instanceMatrix.needsUpdate = true; AI.instanceMatrix.needsUpdate = true; AD.instanceMatrix.needsUpdate = true;
}

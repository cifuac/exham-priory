// (12-dic) Geometría ligera para el teléfono. Medido en Safari de iPhone: 283 MB de mallas en memoria, más otros ~170 MB de copia en
// la tarjeta gráfica. Nada de esto cambia la forma de las mallas ni las colisiones:
//   · colisiones: los vértices repetidos (cada triángulo traía los suyos) se sueldan si son idénticos bit a bit, con índice. Mismos
//     triángulos, en el mismo orden: 69 → ~15 MB
//   · normales y colores por vértice: de 12 bytes a 4 (8 bits por componente, normalizados; es el formato habitual en teléfonos)
//   · cuando una malla ya está en la tarjeta, se suelta la copia de la página. Las colisiones (que no se dibujan) conservan la suya
import * as THREE from "three";

// trozo de colisión de una malla: solo posiciones e índice, sin desplegar los triángulos
export function piezaCol(geo) {
  const c = new THREE.BufferGeometry(); c.setAttribute("position", geo.attributes.position.clone());
  if (geo.index) c.setIndex(new THREE.BufferAttribute(geo.index.array, 1)); return c;
}
// une los trozos soldando los vértices idénticos
export function fusionarCol(trozos) {
  let nv = 0, ni = 0; for (const g of trozos) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  if (!ni) return null;
  let m = 1; while (m < nv * 2) m <<= 1;
  const tabla = new Int32Array(m).fill(-1), P = new Float32Array(nv * 3), B = new Uint32Array(P.buffer), I = new Uint32Array(ni), v = new Float32Array(3), b = new Uint32Array(v.buffer);
  let n = 0, k = 0;
  for (const g of trozos) {
    const p = g.attributes.position, np = p.count, mapa = new Uint32Array(np);
    for (let i = 0; i < np; i++) {
      v[0] = p.getX(i) + 0; v[1] = p.getY(i) + 0; v[2] = p.getZ(i) + 0; // (+ 0: −0 y 0 son el mismo punto)
      let h = (Math.imul(b[0], 73856093) ^ Math.imul(b[1], 19349663) ^ Math.imul(b[2], 83492791)); h = (h ^ (h >>> 15)) & (m - 1);
      for (;;) { const j = tabla[h]; if (j < 0) { P[3 * n] = v[0]; P[3 * n + 1] = v[1]; P[3 * n + 2] = v[2]; tabla[h] = n; mapa[i] = n++; break; }
        if (B[3 * j] === b[0] && B[3 * j + 1] === b[1] && B[3 * j + 2] === b[2]) { mapa[i] = j; break; } h = (h + 1) & (m - 1); }
    }
    if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i++) I[k++] = mapa[a[i]]; } else for (let i = 0; i < np; i++) I[k++] = mapa[i];
  }
  const r = new THREE.BufferGeometry(); r.setAttribute("position", new THREE.BufferAttribute(P.slice(0, 3 * n), 3)); r.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(I) : I, 1));
  return r;
}

// normales y colores a 8 bits. Entrelazados de 4 en 4 bytes (3 componentes y uno de relleno): el sombreador los lee igual que antes
function aOcho(at, conSigno) {
  const n = at.count, a = conSigno ? new Int8Array(n * 4) : new Uint8Array(n * 4), k = conSigno ? 127 : 255, lo = conSigno ? -1 : 0;
  for (let i = 0; i < n; i++) { const o = 4 * i; a[o] = Math.round(Math.min(1, Math.max(lo, at.getX(i))) * k); a[o + 1] = Math.round(Math.min(1, Math.max(lo, at.getY(i))) * k); a[o + 2] = Math.round(Math.min(1, Math.max(lo, at.getZ(i))) * k); }
  return new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(a, 4), 3, 0, true);
}
const VACIO = new Uint8Array(0);

export function aligerarEscena(scene) {
  const hechos = new Map(), vistas = new Set(), r = { antes: 0, despues: 0, mallas: 0 };
  scene.traverse((o) => {
    const g = o.geometry; if (!g || !g.isBufferGeometry || vistas.has(g)) return; vistas.add(g);
    if (g.boundsTree || o.isSkinnedMesh || Object.keys(g.morphAttributes || {}).length || (o.material && o.material.visible === false)) return; // colisiones
    const vivo = (a) => (a.usage !== undefined && a.usage !== THREE.StaticDrawUsage); // llamas: se reescriben en cada fotograma
    for (const n of ["normal", "color"]) {
      const a = g.attributes[n]; if (!a || a.isInterleavedBufferAttribute || a.isInstancedBufferAttribute || a.itemSize !== 3 || !(a.array instanceof Float32Array) || vivo(a)) continue;
      let q = hechos.get(a);
      if (q === undefined) {
        q = null; let tope = 0; if (n === "color") for (let i = 0; i < a.array.length; i++) if (a.array[i] > tope) tope = a.array[i];
        if (tope <= 1) { q = aOcho(a, n === "normal"); r.antes += a.array.byteLength; r.despues += q.data.array.byteLength; } // (un color por encima de 1 se queda como está)
        hechos.set(a, q);
      }
      if (q) g.setAttribute(n, q);
    }
    // soltar la copia de la página en cuanto la malla se sube a la tarjeta
    if (!g.boundingSphere) g.computeBoundingSphere();
    const ats = Object.values(g.attributes); if (ats.some((a) => vivo(a.isInterleavedBufferAttribute ? a.data : a))) return;
    for (const a of [...ats, g.index]) { if (!a) continue; const d = a.isInterleavedBufferAttribute ? a.data : a; d.onUploadCallback = function () { this.array = VACIO; }; }
    r.mallas++;
  });
  return r;
}

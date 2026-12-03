// Libreros del estudio hechos en Meshy (3-dic, a pedido del usuario: los de estudio_mob.py se veían como imágenes recortadas).
// Dos modelos distintos (A: roble con cornisa, muro norte; B: crestería gótica, muro oeste) con su textura, como la vegetación:
// se cargan aquí, se escalan a la medida del hueco y llevan una caja de colisión.
//   export async function init(ctx)   ctx = { THREE, ZONES, world, colliders, grad, LOOK, loadGLB, ... } (lo llama main.js)
// Medidas: estudio_arq.py (F = 7,5 suelo; muro oeste x = −17,1; muro norte z = −5,65). Los modelos de Meshy miran a +z.
const PIEZAS = [
  // url, esquina del hueco contra el muro (x, z), ancho, alto, fondo, giro (rad: 0 = mira a +z)
  { url: "assets/libreros/libreria_a.glb", x0: -17.08, x1: -15.43, z0: -5.65, z1: -5.23, alto: 2.62, giro: 0 },            // norte
  { url: "assets/libreros/libreria_b.glb", x0: -17.1, x1: -16.68, z0: -5.21, z1: -3.71, alto: 2.62, giro: Math.PI / 2, sepia: true },   // oeste
];
const F = 7.5, GANANCIA = 0.8, PROPIA = 0.42;   // los modelos de Meshy son oscuros: con la tinta caían en el rayado negro

export async function init(C) {
  const THREE = C.THREE;
  const Z = (C.ZONES || []).find(z => z.id === "estudio" && z._grp); const padre = Z ? Z._grp : C.world;
  const cols = [];
  for (const P of PIEZAS) {
    let g; try { g = await C.loadGLB(P.url); } catch (e) { console.warn("libreros", P.url, e); continue; }
    const raiz = g.scene; raiz.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(raiz), sz = bb.getSize(new THREE.Vector3()), ct = bb.getCenter(new THREE.Vector3());
    raiz.traverse(o => {
      if (!o.isMesh) return; let map = o.material && o.material.map;
      if (map && P.sepia) map = sepia(THREE, map);
      enderezarNormales(THREE, o.geometry);
      if (map) { map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; }
      // parte de la textura va como emisiva: el farol del jugador (cono que sigue a la cámara) dejaba un disco quemado en la madera oscura
      o.material = new THREE.MeshToonMaterial({ color: new THREE.Color(GANANCIA, GANANCIA, GANANCIA), gradientMap: C.grad, map,
        emissive: 0xffffff, emissiveMap: map, emissiveIntensity: PROPIA, side: THREE.DoubleSide });   // Meshy trae doubleSided: hay piezas con el sentido al revés
      if (C.LOOK && C.LOOK.patchMaterial) { try { C.LOOK.patchMaterial(o.material, "libreria_meshy"); } catch (e) {} }
      o.name = "libreria_meshy";
    });
    // ancho y fondo del hueco en ejes del modelo (giro de 90°: el ancho corre por z)
    const ancho = P.giro ? P.z1 - P.z0 : P.x1 - P.x0, fondo = P.giro ? P.x1 - P.x0 : P.z1 - P.z0;
    const pivote = new THREE.Group(); pivote.name = "libreria_" + (P.giro ? "o" : "n");
    raiz.position.set(-ct.x, -bb.min.y, -ct.z); pivote.add(raiz);
    pivote.scale.set(ancho / sz.x, P.alto / sz.y, fondo / sz.z);
    const hold = new THREE.Group(); hold.add(pivote); hold.rotation.y = P.giro;
    hold.position.set((P.x0 + P.x1) / 2, F, (P.z0 + P.z1) / 2); padre.add(hold);
    const cb = new THREE.BoxGeometry(P.x1 - P.x0, P.alto, P.z1 - P.z0).toNonIndexed(); cb.translate((P.x0 + P.x1) / 2, F + P.alto / 2, (P.z0 + P.z1) / 2);
    const c = new THREE.BufferGeometry(); c.setAttribute("position", cb.attributes.position.clone()); cols.push(c);
  }
  if (cols.length && C.colliders) {
    for (const c of cols) { c.computeBoundsTree && c.computeBoundsTree({ maxLeafTris: 8 });
      const m = new THREE.Mesh(c, new THREE.MeshBasicMaterial({ visible: false })); m.name = "col_libreros"; C.world.add(m); C.colliders.push(m); }
  }
}

// el modelo B vino con la madera azul marino casi negra (luminancia 0,12, plana) y los lomos en tostado (0,30). Primero se aclaró todo ×2,5
// con un tinte común y los lomos y remates quedaban color hueso, casi blancos («sin color, blanco y brillando»). Ahora solo la madera
// (azul ≥ rojo) pasa a la caoba de A: luminancia ×2 (mediana 0,24, la de la madera de A) y su tinte r 1,43 · g 0,86 · b 0,60;
// los lomos quedan como vienen
function sepia(THREE, tx) {
  const im = tx.image, w = im.width, h = im.height, cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const g = cv.getContext("2d"); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, w, h), a = d.data;
  const T = [1.43, 0.86, 0.6];
  for (let i = 0; i < a.length; i += 4) {
    const r = a[i] / 255, gg = a[i + 1] / 255, b = a[i + 2] / 255, l = 0.299 * r + 0.587 * gg + 0.114 * b;
    const m = Math.min(1, Math.max(0, (b - r + 0.02) / 0.04)), L = l * 2.0;   // m = 1 madera azul, 0 lomo tostado
    a[i] = 255 * Math.min(1, m * L * T[0] + (1 - m) * r); a[i + 1] = 255 * Math.min(1, m * L * T[1] + (1 - m) * gg);
    a[i + 2] = 255 * Math.min(1, m * L * T[2] + (1 - m) * b); a[i + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.flipY = tx.flipY; t.wrapS = tx.wrapS; t.wrapT = tx.wrapT; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Meshy deja normales al revés en algunas piezas (la cara mira a la sala, la normal al muro): la luz de detrás del muro oeste
// (x −19,4) las alcanzaba y un montante salía como una barra negra. Cada normal se compara con la de sus caras (por el
// sentido de los triángulos) y se da la vuelta si apunta al otro lado
function enderezarNormales(THREE, g) {
  const P = g.attributes.position, N = g.attributes.normal; if (!N) { g.computeVertexNormals(); return; }
  const I = g.index ? g.index.array : null, n = I ? I.length : P.count, acc = new Float32Array(P.count * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), f = new THREE.Vector3();
  for (let t = 0; t < n; t += 3) {
    const i0 = I ? I[t] : t, i1 = I ? I[t + 1] : t + 1, i2 = I ? I[t + 2] : t + 2;
    a.fromBufferAttribute(P, i0); b.fromBufferAttribute(P, i1); c.fromBufferAttribute(P, i2);
    f.subVectors(c, b).cross(a.sub(b));   // = (c−b)×(a−b): normal de la cara según su sentido (sin normalizar: pesa el área)
    for (const i of [i0, i1, i2]) { acc[3 * i] += f.x; acc[3 * i + 1] += f.y; acc[3 * i + 2] += f.z; }
  }
  let k = 0, z = 0;
  for (let i = 0; i < P.count; i++) {
    // Meshy deja algunas normales de largo 0: normalize(0) da NaN en el sombreador y paint.js lo extiende al difuminar (mancha blanca)
    if (Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) < 1e-4) {
      f.set(acc[3 * i], acc[3 * i + 1], acc[3 * i + 2]); if (f.lengthSq() < 1e-20) f.set(0, 1, 0);
      f.normalize(); N.setXYZ(i, f.x, f.y, f.z); z++; continue;
    }
    if (N.getX(i) * acc[3 * i] + N.getY(i) * acc[3 * i + 1] + N.getZ(i) * acc[3 * i + 2] < 0) { N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i)); k++; }
  }
  N.needsUpdate = true; if (k || z) console.log("libreros: normales enderezadas", k, "nulas", z, "de", P.count);
}

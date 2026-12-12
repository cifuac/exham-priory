// LÁMINA Y CUADERNO (rehecho el 27 nov 2026: «no es verosímil un libro así»; corregido el 28 nov tras la crítica; 3.ª
// pasada el 28 nov por la tarde: la lámina a pantalla grande, marcas interactivas, el cuaderno fijo y centrado, el paso de
// hoja sin parpadeo, sin reclamos, la cinta de seda y las cabezadas).
// 1. Al abrir una lámina, la ilustración ocupa casi toda la pantalla (≥ 85 % en un eje), estampada en una tira de papel de
//    tina, con sus capas animadas (capas.js) y sus marcas a/b/c (notas.js), que reaccionan con su línea de la leyenda
//    (ratón, Tab o toque). Debajo, en una banda estrecha, la leyenda y el rótulo «Lám. N · …» con la pista; a la derecha,
//    cerrar, «Abrir el libro» (L o Intro) y, si la hay, «Explicación animada» (el video ManimGX ocupa la huella de la
//    plancha); a la izquierda, de canto, la estación. En el teléfono el grabado se amplía a pantalla completa. Esc cierra.
// 2. «Abrir el libro»: un solo CUADERNO DE LÁMINAS (16 secciones) entra cerrado por encima del pliego (que se oscurece y
//    desenfoca) y SE ABRE POR LA CINTA en la sección de la lámina: la tapa gira sobre el lomo llevándose las hojas de las
//    láminas anteriores (por eso el bloque de la izquierda es más grueso cuanto más avanzado el recorrido), con peso y un
//    rebote, y sombras que cambian. Medidas reales: hojas 2:3, tapa con cantoneras y cajo, lomo con nervios, cantos del
//    bloque en abanico, cabezadas en el pliegue y la cinta musgo que cuelga por el pie. A la izquierda, la portadilla de la
//    sección; a la derecha, el texto. Las hojas giran sobre el lomo, opacas, curvándose (cinco tramos con luz continua).
//    En el teléfono la «cámara» se desplaza de página en página (izquierda, derecha) y la hoja gira al cambiar de pliego.
//    Esc (o L) cierra el cuaderno: la tapa vuelve con su bloque, el cuaderno se retira y vuelve la lámina.
// Animaciones de transform/opacity con Web Animations (en el compositor: no las frena el 3D del recorrido). Lo que se ve
// se calcula con la misma cuenta de matrices que hace el navegador, para que nada se salga de la pantalla.
// La usa js/ui.js: new Codice(raíz, { onCerrar }) · abrir(l) · cerrar(inmediato) · teclado(e) · abierta.
import { NIVELES } from "../content.js";
import { NOTAS } from "./notas.js";
import { CapasVivas, CapasManifiesto, precargarCapas } from "./capas.js";

const BASE = "assets/laminas/";
const RECURSOS_LIBRO = ["libro/tapa.webp", "libro/lomo.webp", "libro/piel.webp", "libro/cantos_v.webp", "libro/cantos_h.webp", "libro/sombra.webp", "libro/sombra_contacto.webp"];
const ASPECTO = 1376 / 768;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
// (11-dic) márgenes seguros de la pantalla (isla de la cámara, esquinas, barra de inicio). A pantalla completa en horizontal, en el
// iPhone la isla tapaba la estación de canto y los botones del carril derecho llegaban al borde; en el ordenador valen 0
let sonda = null;
function margenes() {
  if (!sonda) { sonda = document.createElement("div"); sonda.setAttribute("aria-hidden", "true"); sonda.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:var(--sa-t) var(--sa-r) var(--sa-b) var(--sa-l)"; document.body.appendChild(sonda); }
  const c = getComputedStyle(sonda), n = (v) => parseFloat(v) || 0;
  return { t: n(c.paddingTop), r: n(c.paddingRight), b: n(c.paddingBottom), l: n(c.paddingLeft) };
}
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// ------------------------------------------------------------------ partición silábica del texto justificado
// Chrome solo parte una palabra cuando no cabe, y con su diccionario deja muchas enteras: sin dónde cortar, la línea
// justificada se abre en huecos. Aquí cada palabra lleva un guion blando (U+00AD) en sus fronteras de sílaba, según la
// ortografía española: V-CV, VC-CV, VCC-CV; grupos inseparables (bl br cl cr dr fl fr gl gr kl kr pl pr tr) y dígrafos
// (ch ll rr); las vocales seguidas no se separan. Nunca deja menos de dos letras delante del corte ni menos de TRES
// detrás («deba-/jo» dejaba una sílaba de dos letras sola en la línea). Los nombres ingleses van en NOMBRES.
const VOCAL = "aeiouáéíóúü";
const GRUPO = new Set(["bl", "br", "cl", "cr", "dr", "fl", "fr", "gl", "gr", "kl", "kr", "pl", "pr", "tr"]);
function silabas(w) {
  const lw = w.toLowerCase(), n = lw.length, u = []; // unidades: { i, s, v }
  for (let i = 0; i < n;) {
    const d = lw.slice(i, i + 2);
    if (d === "ch" || d === "ll" || d === "rr") { u.push({ i, s: d, v: false }); i += 2; continue; }
    const ch = lw[i];
    u.push({ i, s: ch, v: VOCAL.includes(ch) || (ch === "y" && i === n - 1 && i > 0) }); i += 1;
  }
  const cortes = [];
  let k = 0; while (k < u.length && !u[k].v) k++;
  while (k < u.length) {
    let j = k + 1;
    while (j < u.length && u[j].v) j++;
    let m = j; while (m < u.length && !u[m].v) m++;
    if (m >= u.length) break;
    const c = u.slice(j, m), par = (a, b) => GRUPO.has(a.s + b.s);
    let at;
    if (c.length <= 1) at = 0;
    else if (c.length === 2) at = par(c[0], c[1]) ? 0 : 1;
    else if (c.length === 3) at = par(c[1], c[2]) ? 1 : 2;
    else at = 2;
    cortes.push(c.length ? c[at].i : u[m].i);
    k = m;
  }
  return cortes;
}
const NOMBRES = { Burke: "Burke", Coleridge: "Cole-ridge", Delapore: "De-la-pore", Hogle: "Hogle", Horace: "Hor-ace", Lovecraft: "Love-craft",
  Matthew: "Mat-thew", Norrys: "Nor-rys", Piltdown: "Pilt-down", Strawberry: "Straw-berry", Walpole: "Wal-pole", William: "Wil-liam" };
function partir(texto) {
  return String(texto ?? "").replace(/\p{L}{5,}/gu, (w) => {
    if (NOMBRES[w]) return NOMBRES[w].replace(/-/g, "­");
    if (w === w.toUpperCase()) return w;
    const n = w.length, cs = silabas(w).filter((i) => i >= 2 && n - i >= 3);
    let out = "", a = 0; for (const i of cs) { out += w.slice(a, i) + "­"; a = i; }
    return out + w.slice(a);
  });
}
// los pares «humano/animal» se escriben con la barra espaciada (espacio de no separación delante, normal detrás)
const corte = (s) => esc(partir(s)).replace(/(\p{L})\/(?=\p{L})/gu, "$1 / ");
const quieto = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
const clave = (l) => ((l.imagen || "").split("/").pop() || "").replace(/\.(jpe?g|png|webp)$/i, "");
const mmss = (t) => { t = Math.max(0, t || 0); return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`; };

// ------------------------------------------------------------------ datos compartidos (se piden una vez, al abrir la primera lámina)
let pRegiones = null, pManifiesto = null;
const regiones = () => (pRegiones ||= fetch(`${BASE}regiones.json`).then((r) => (r.ok ? r.json() : {})).then((d) => d.laminas || {}).catch(() => ({})));
const manifiesto = () => (pManifiesto ||= fetch(`${BASE}capas/manifest.json`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
const videosMem = new Map();
function videoEnMemoria(url) {
  if (!videosMem.has(url)) {
    videosMem.set(url, fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`${r.status} ${url}`))))
      .then((b) => URL.createObjectURL(b))
      .catch(() => { videosMem.delete(url); return url; }));
  }
  return videosMem.get(url);
}
// imágenes descodificadas antes de enseñarlas (si no, la tapa o la página podrían salir en blanco el primer fotograma)
const descodificadas = new Map();
function descodificar(url) {
  if (!descodificadas.has(url)) { const i = new Image(); i.decoding = "async"; i.src = url; descodificadas.set(url, i.decode().then(() => i).catch(() => null)); }
  return descodificadas.get(url);
}

// (6-dic) las ilustraciones de las láminas cercanas, ya descodificadas: antes se pedían al pulsar E y, en la web, el dibujo
// llegaba 0,4-0,9 s después que el marco (y las capas animadas salían antes, sobre el papel vacío). Solo las 3 últimas (~4 MB cada una)
const ilusPre = new Map();
function precargarIlus(url) {
  let p = ilusPre.get(url);
  if (p) ilusPre.delete(url);
  else { const i = new Image(); i.decoding = "async"; i.src = url; p = i.decode().then(() => i).catch(() => { ilusPre.delete(url); return null; }); }
  ilusPre.set(url, p);
  while (ilusPre.size > 3) ilusPre.delete(ilusPre.keys().next().value);
  return p;
}

// ------------------------------------------------------------------ dibujos y capitulares pintadas
// Estudios de huesos a pluma para la portadilla de cada sección (nunca ratas: en la casa nadie las ve). El de las costillas
// se leía como aros: ya no se usa. Sin estudio, hiedra (láminas impares) o raíces (pares).
const ESTUDIO = [null, null, null, null, null, null, null, "craneo", "vertebra", "femur", "mandibula", "mano", "craneo", "femur", "vertebra", "mandibula", "mano"];
const estudioDe = (l) => ESTUDIO[l.numero] || (l.numero % 2 ? "hiedra" : "raices");
const CAPS = { A: 1.058, E: 0.954, H: 1.075, L: 0.796, N: 1.075, S: 0.821 };

const SVG = {
  sello: `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 3c6 1 9 4 14 5s9 6 10 11-1 9 1 14-1 10-5 13-6 8-12 9-9 3-14 1-10-2-14-6-8-7-8-13 2-9 1-14 3-10 8-13 7-6 12-7 5 0 7 0z" fill="#4b5a37"/><path d="M32 9c5 1 8 3 12 4s7 5 8 9-1 8 1 12-1 8-4 11-5 6-10 7-8 2-12 1-8-2-11-5-6-6-6-11 1-7 1-11 2-8 6-11 6-5 10-6z" fill="none" stroke="#a79a72" stroke-width="1.2" opacity=".8"/><path d="M24 44V30c0-6 4-11 8-14 4 3 8 8 8 14v14z" fill="none" stroke="#d6c9a6" stroke-width="2"/><path d="M32 22v22M27 34h10" stroke="#d6c9a6" stroke-width="1.4"/></svg>`,
  play: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5c4 2.2 8 4.6 11.5 7.3-3.5 2.6-7.5 5.2-11.5 7.6.3-5 .2-9.8 0-14.9z" fill="currentColor"/></svg>`,
  pausa: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5c1.2-.2 2.3-.1 3.4 0 .2 4.7.2 9.4 0 14-1.1.2-2.3.2-3.4 0-.2-4.7-.2-9.3 0-14zm6.7 0c1.2-.2 2.3-.1 3.3 0 .2 4.7.2 9.4 0 14-1.1.2-2.2.2-3.3 0-.2-4.7-.2-9.3 0-14z" fill="currentColor"/></svg>`,
  sep: `<svg viewBox="0 0 300 14" preserveAspectRatio="none" aria-hidden="true"><path d="M4 7c40-3 80 2 120-1 8-.6 14-3 26-3s18 2.4 26 3c40 3 80-2 120 1" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><path d="M150 1.5c2.5 2 3.6 3.6 3.6 5.5s-1.1 3.5-3.6 5.5c-2.5-2-3.6-3.6-3.6-5.5s1.1-3.5 3.6-5.5z" fill="currentColor"/></svg>`,
  libro: `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 11c-3.6-2.6-8.6-3.4-14.6-2.6v21.2c6-.8 11 0 14.6 2.6 3.6-2.6 8.6-3.4 14.6-2.6V8.4C28.6 7.6 23.6 8.4 20 11z" fill="#e6d8bb" stroke="#c9b792" stroke-width="1.2" stroke-linejoin="round"/><path d="M20 11v21.2" stroke="#7a5c3e" stroke-width="1.2"/><path d="M8.6 13.2c3.4-.3 6.3.2 8.4 1.4M8.6 17c3.4-.3 6.3.2 8.4 1.4M8.6 20.8c3.4-.3 6.3.2 8.4 1.4M23 14.6c2.1-1.2 5-1.7 8.4-1.4M23 18.4c2.1-1.2 5-1.7 8.4-1.4M23 22.2c2.1-1.2 5-1.7 8.4-1.4" stroke="#9a7d5c" stroke-width=".9" stroke-linecap="round"/><path d="M27.5 8.2v12.6l1.7-1.6 1.7 1.6V8" fill="#6b7a45"/></svg>`,
  hoja: `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 6c6 5 9 10 9 16s-4 11-9 12c-5-1-9-6-9-12s3-11 9-16z" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M20 10v24M20 18l-5-4M20 22l5-4M20 27l-4-3" stroke="currentColor" stroke-width="1"/></svg>`,
  lupa: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M15.2 15.2l5.3 5.3M10.5 7.6v5.8M7.6 10.5h5.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  floron: `<svg viewBox="0 0 60 22" aria-hidden="true"><path d="M30 3c3 3 4 5 4 8s-1 5-4 8c-3-3-4-5-4-8s1-5 4-8zM4 11c8-4 14-4 20 0-6 4-12 4-20 0zm52 0c-8-4-14-4-20 0 6 4 12 4 20 0z" fill="currentColor"/></svg>`,
};

const FUENTES = ["400 1em UnifrakturMaguntia", "400 1em Cardo", "italic 400 1em Cardo", "700 1em Cardo", "700 1em Cinzel", "400 1em Cinzel", "700 1em 'Cinzel Decorative'", "400 1em 'Almendra SC'", "italic 400 1em Almendra"];
let fuentesListas = null;
function fuentes() {
  if (!document.fonts) return Promise.resolve();
  if (!fuentesListas) fuentesListas = Promise.race([Promise.all(FUENTES.map((f) => document.fonts.load(f).catch(() => {}))), new Promise((r) => setTimeout(r, 4000))]).then(() => document.fonts.ready);
  return fuentesListas;
}

// ------------------------------------------------------------------ curvas
const sat = (x) => Math.max(0, Math.min(1, x));
const tramo = (u, a, b) => sat((u - a) / (b - a));
const lerp = (a, b, t) => a + (b - a) * t;
const outCubic = (x) => 1 - (1 - x) ** 3;
const inCubic = (x) => x * x * x;
const inOutCubic = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const inOutSine = (x) => (1 - Math.cos(Math.PI * x)) / 2;
const RAD = Math.PI / 180;
const h2 = (x) => (Math.round(x * 2) / 2).toFixed(1); // a medio píxel
const f2 = (x) => (Math.abs(x) < 5e-3 ? 0 : x).toFixed(2), f3 = (x) => (Math.abs(x) < 5e-4 ? 0 : x).toFixed(3), f4 = (x) => x.toFixed(4);
const mezcla = (a, b, t) => { const o = {}; for (const k in a) o[k] = lerp(a[k], b[k], t); return o; };
// rebote al caer (la tapa sobre la mesa o sobre el bloque): dos botes que se apagan; u en [0, 1]
const rebote = (u, alto) => Math.max(0, u < 0.58 ? alto * Math.sin(Math.PI * u / 0.58) : alto * 0.26 * Math.sin(Math.PI * (u - 0.58) / 0.42));
// la pose del cuaderno: giro alrededor de un pivote (px, py), y escala (s) para que quepa
const poseCss = (p) => `translate3d(${f2(p.tx + p.px)}px,${f2(p.ty + p.py)}px,0px) rotateX(${f3(p.rx)}deg) rotateY(${f3(p.ry)}deg) rotateZ(${f3(p.rz)}deg) scale3d(${f4(p.s)},${f4(p.s)},${f4(p.s)}) translate3d(${f2(-p.px)}px,${f2(-p.py)}px,0px)`;
const poseMat = (p) => new DOMMatrix().translateSelf(p.tx + p.px, p.ty + p.py, 0).rotateAxisAngleSelf(1, 0, 0, p.rx).rotateAxisAngleSelf(0, 1, 0, p.ry)
  .rotateAxisAngleSelf(0, 0, 1, p.rz).scaleSelf(p.s, p.s, p.s).translateSelf(-p.px, -p.py, 0);
const perspMat = (P, ox, oy) => new DOMMatrix().translateSelf(ox, oy, 0).multiplySelf(new DOMMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, -1 / P, 0, 0, 0, 1])).translateSelf(-ox, -oy, 0);
const proy = (m, x, y, z) => { const q = m.transformPoint(new DOMPoint(x, y, z, 1)); return [q.x / q.w, q.y / q.w]; };
// luz: arriba a la izquierda y delante (vector hacia la luz); la sombra cae a la derecha y hacia abajo
const LUZ = [-0.5, -0.3, 0.8], I0 = 0.8, KSOMBRA = 0.62;
const KP_LIBRO = 3.4, KP_HOJA = 6; // perspectiva del cuaderno y de la hoja que pasa (× alto de la hoja)

// ------------------------------------------------------------------ la hoja que pasa
// Ángulo (grados) de cada tramo en el instante u de un paso adelante: 0 = tendida a la derecha, -180 = a la izquierda.
// Primero se levanta por el borde (el filo se adelanta), luego el filo se retrasa (la hoja se arquea) y cae la última.
// Hacia atrás es el mismo gesto al revés en el tiempo.
function formaHoja(u, K) {
  const th = -180 * inOutSine(u);
  const beta = u < 0.32 ? -26 * Math.sin(Math.PI * u / 0.32) : 54 * Math.sin(Math.PI * (u - 0.32) / 0.68) * (1 - 0.15 * (u - 0.32));
  const a = [];
  for (let k = 0; k < K; k++) a.push(Math.max(-180, Math.min(0, th + beta * Math.pow((k + 0.5) / K, 1.35))));
  return a;
}
// altura máxima que alcanza la hoja (× ancho de la hoja): con ella se reserva el margen de arriba y de abajo
let zmaxMemo = 0;
function zmaxHoja() {
  if (zmaxMemo) return zmaxMemo;
  const K = 40; let zm = 0;
  for (let i = 0; i <= 100; i++) { let z = 0; for (const a of formaHoja(i / 100, K)) { z -= Math.sin(a * RAD) / K; zm = Math.max(zm, z); } }
  return (zmaxMemo = zm);
}
// oscuridad de una cara según su orientación (Lambert con LUZ); frente: la cara que mira arriba cuando la hoja está a la derecha
function oscuro(a, dorso) {
  const s = Math.sin(a * RAD), c = Math.cos(a * RAD);
  const I = dorso ? -(LUZ[0] * s + LUZ[2] * c) : LUZ[0] * s + LUZ[2] * c;
  return Math.max(0, Math.min(0.46, 0.5 * (1 - I / I0)));
}

export class Codice {
  constructor(raiz, { onCerrar } = {}) {
    this.raiz = raiz; this.onCerrar = onCerrar || (() => {});
    this.st = { l: null, pag: 0, nPag: 1, abierta: false, disp: "doble", modo: "lamina" };
    this.capas = null; this.paso = 0; this.giro = null; this.gen = 0; this.tRes = 0; this.zoom = null;
    this.L = null; // el cuaderno, mientras está abierto o abriéndose: { v, sp, estado, anims, ac }
    // al cambiar el tamaño de la ventana: el pliego se recoloca en el mismo fotograma (es barato); el cuaderno, que se vuelve a
    // montar, en cuanto la ventana se queda quieta un instante
    let rafRes = 0;
    addEventListener("resize", () => {
      if (this.st.abierta && !this.L && !rafRes) rafRes = requestAnimationFrame(() => { rafRes = 0; if (this.st.abierta && !this.L) this.disponer(); });
      clearTimeout(this.tRes); this.tRes = setTimeout(() => this.alCambiarTamano(), this.L ? 70 : 120);
    });
    if (document.fonts) document.fonts.addEventListener("loadingdone", () => { if (this.st.abierta) { clearTimeout(this.tRes); this.tRes = setTimeout(() => this.alCambiarTamano(), 80); } });
    // los recursos fijos (~1 MB) se calientan de uno en uno cuando el 3D ya ha cargado y el navegador está ocioso
    const calentar = async () => {
      await regiones();
      for (const f of ["papel.jpg", "mascara_lamina.png", "borde_aguada.png", "libro/pliego_mascara.webp", ...RECURSOS_LIBRO, ...Object.keys(CAPS).map((k) => `cap/${k}.webp`)]) {
        await new Promise((r) => { const i = new Image(); i.decoding = "async"; i.onload = i.onerror = r; i.src = BASE + f; });
      }
    };
    setTimeout(() => (window.requestIdleCallback || ((f) => setTimeout(f, 1000)))(calentar, { timeout: 15000 }), 15000);
  }
  get abierta() { return this.st.abierta; }
  // lo llama main.js al acercarse a una lámina (y ui.js al señalarla en el mapa): dibujo, recorte y capas listos antes del clic
  precargar(l) {
    const k = l && clave(l); if (!k) return;
    precargarIlus(`${BASE}ilus/${k}.webp`);
    (this._capasPre ||= new Set());
    if (this._capasPre.has(k)) return; this._capasPre.add(k);
    Promise.all([regiones(), manifiesto()]).then(([reg, man]) => {
      const ent = man && Array.isArray(man[k]) ? man[k].filter((e) => e && e.activa !== false && e.tipo === "sprite") : null;
      if (ent && ent.length) precargarCapas(ent);
      else if (reg && reg[k]) descodificar(`${BASE}tinta/${k}.webp`);
    }).catch(() => this._capasPre.delete(k));
  }

  // ================================================================ EL PLIEGO
  plantilla(l) {
    const nivel = NIVELES.find((n) => n.id === l.nivel) || { numeral: "", nombre: "" };
    const k = clave(l), rc = this.rc;
    const cl = (x) => Math.max(0.035, Math.min(0.965, x));
    const notas = (NOTAS[l.id] || []).map((n, j) => ({ ...n, u: cl((n.x - rc[0]) / (rc[2] - rc[0])), v: cl((n.y - rc[1]) / (rc[3] - rc[1])), letra: "abcdef"[j] }));
    // orden en el documento (y en el Tab): las marcas, la lupa, «Abrir el libro», «Explicación», cerrar
    return `
  <div class="lam" role="dialog" aria-modal="true" aria-labelledby="lam-pie" aria-describedby="lam-pista" tabindex="-1">
    <div class="lam-mesa">
      <p class="lam-cab">${(() => { const [n1, ...n2] = String(nivel.nombre).split(" · "); return `<span>Estación ${esc(nivel.numeral)}${n1 ? ` · ${esc(n1)}` : ""}</span>${n2.length ? `<span>${esc(n2.join(" · "))}</span>` : ""}`; })()}<span>Lámina ${esc(l.ordinal)} de dieciséis</span></p>
      <figure class="fig" id="cx-panel">
        <div class="placa">
          <div class="placa-sombra" aria-hidden="true"></div>
          <div class="placa-papel" aria-hidden="true"></div>
          <div class="huella">
            <div class="plancha" data-k="${esc(k)}">
              <div class="plancha-in"><img class="ilus" src="${BASE}ilus/${esc(k)}.webp" alt="${esc(`Ilustración: ${l.lugar}`)}" decoding="async" data-reserva="${esc(l.imagen)}"></div>
              <div class="borde"></div>
              ${notas.map((n) => `<button class="marca" type="button" style="left:${(n.u * 100).toFixed(2)}%;top:${(n.v * 100).toFixed(2)}%" data-n="${n.letra}" aria-label="Marca ${n.letra}" aria-describedby="ley-${n.letra}">${n.letra}</button>`).join("")}
              ${l.video ? `<div class="plancha-ex"><video class="ex-v" muted playsinline preload="none" disablepictureinpicture${l.videoPoster ? ` poster="${esc(l.videoPoster)}"` : ""} aria-label="${esc(`Explicación animada, sin sonido: ${l.titulo}`)}"${l.videoAlt ? ' aria-describedby="cx-ex-desc"' : ""}></video></div><div class="borde ex"></div>` : ""}
            </div>
            <button class="b-ampliar" type="button" aria-label="Ver el grabado a pantalla completa">${SVG.lupa}</button>
          </div>
        </div>
        <figcaption class="lam-banda">
          ${notas.length ? `<ol class="leyenda" aria-label="Anotaciones de la lámina" style="--nl:${notas.length}">${notas.map((n) => `<li data-n="${n.letra}"><span class="ley-l" aria-hidden="true">${n.letra}</span><span class="ley-t" id="ley-${n.letra}">${esc(n.t)}</span></li>`).join("")}</ol>` : ""}
          ${l.video ? `<div class="ex-ctl"><button class="ex-play" type="button" aria-label="Reproducir la explicación">${SVG.play}</button><div class="ex-barra" role="slider" tabindex="0" aria-label="Avance de la explicación" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0" aria-valuetext="0:00"><i class="ex-fill"></i><i class="ex-cab"></i></div><span class="ex-t">0:00</span></div>${l.videoAlt ? `<p class="sr" id="cx-ex-desc">${esc(l.videoAlt)}</p>` : ""}` : ""}
          <p class="lam-rotulo"><span class="pie" id="lam-pie"><span class="pie-lam">Lám. ${esc(l.numeral)}</span>${esc(l.lugar)}</span><span class="rot-sep" aria-hidden="true"></span><span class="pista" id="lam-pista"><span class="mano" aria-hidden="true">☞</span>${esc(l.pista)}</span></p>
        </figcaption>
      </figure>
      <div class="lam-acciones">
        <button class="b-libro" type="button" aria-haspopup="dialog" aria-keyshortcuts="L">${SVG.libro}<span>Abrir el libro</span><kbd aria-hidden="true">L</kbd></button>
        ${l.video ? `<button class="b-explica" type="button" aria-pressed="false">${SVG.play}<span>Explicación animada</span></button>` : ""}
      </div>
    </div>
    <button class="lam-cerrar" type="button" aria-label="Cerrar la lámina y seguir el recorrido (Esc)"><span aria-hidden="true">✕</span><small aria-hidden="true">Esc</small></button>
  </div>
  <div class="lam-zoom" role="dialog" aria-modal="true" aria-label="${esc(`Grabado a pantalla completa: ${l.lugar}`)}" tabindex="-1" hidden><div class="zoom-gira"></div><button class="zoom-cerrar" type="button"><span aria-hidden="true">✕</span> Volver a la lámina</button></div>
  <div class="velo" aria-hidden="true"></div>
  <div class="libro-dlg" role="dialog" aria-modal="true" aria-label="${esc(`Cuaderno de láminas, abierto por la lámina ${l.numeral}: ${l.titulo}`)}" tabindex="-1" hidden></div>
  <div class="medida" aria-hidden="true"></div>`;
  }

  // la lámina a la mayor escala: el dibujo manda (≥ 85 % de la pantalla en un eje). Debajo, la banda (leyenda y rótulo);
  // a la derecha, el carril de las acciones con «cerrar» arriba; a la izquierda, de canto, la estación. Teléfono vertical:
  // barra arriba, el dibujo a todo el ancho y debajo la leyenda y los botones. Apaisado y bajo (teléfono girado): el dibujo
  // a todo el alto; la banda queda debajo (se llega desplazando) y cada marca enseña su texto en una cartela junto a ella.
  disponer() {
    const lam = $(".lam", this.raiz); if (!lam) return;
    if (this.zoom) { this.disponerZoom(); return; }
    const vw = this.raiz.clientWidth || innerWidth, vh = this.raiz.clientHeight || innerHeight;
    const movil = vw < 700 && vh > vw * 1.05, bajo = !movil && vh < 520;
    this.st.disp = movil ? "movil" : "doble";
    lam.classList.toggle("movil", movil); lam.classList.toggle("bajo", bajo);
    const mesa = $(".lam-mesa", lam), placa = $(".placa", lam), banda = $(".lam-banda", lam), acc = $(".lam-acciones", lam), cab = $(".lam-cab", lam), cer = $(".lam-cerrar", lam);
    const pon = (el, o) => { if (el) for (const k in o) el.style[k] = typeof o[k] === "number" ? `${Math.round(o[k])}px` : o[k]; };
    const fm = (h) => placa.style.setProperty("--fm", `${Math.max(15, Math.min(22, h / 30)).toFixed(1)}px`);
    if (movil) {
      const g = 8, p = 6, arriba = 62, f = 16;
      const PW = vw - 2 * g, imgW = PW - 2 * p, imgH = Math.round(imgW / ASPECTO), PH = imgH + 2 * p;
      banda.style.fontSize = `${f}px`; acc.style.fontSize = "15.5px";
      pon(banda, { left: g + 4, width: PW - 8 }); pon(acc, { left: g, width: PW });
      const hB = banda.offsetHeight, hA = acc.offsetHeight, gap = 14;
      const total = PH + gap + hB + gap + 4 + hA;
      const top = arriba + Math.max(0, (vh - arriba - g - total) / 2);
      placa.style.setProperty("--p", `${p}px`); fm(imgH);
      pon(placa, { left: g, top, width: PW, height: PH });
      pon(banda, { top: top + PH + gap });
      pon(acc, { top: top + PH + gap + hB + gap + 4 });
      pon(cab, { left: 16, top: 16, width: "" });
      pon(cer, { left: "", top: "", right: "" });
      mesa.style.height = `${Math.round(top + total + g)}px`;
      return;
    }
    const g = Math.round(Math.max(6, Math.min(12, Math.min(vw, vh) * 0.01)));
    const rail = Math.round(Math.max(bajo ? 92 : 78, Math.min(96, vw * 0.054))); // (≥ 78: «Explicación» cabe en su botón)
    const m = margenes(), sx = Math.max(m.l, m.r);   // a los lados, el mismo margen: el dibujo sigue centrado
    const p = Math.round(Math.max(5, Math.min(10, vw * 0.0055)));
    acc.style.fontSize = `${bajo ? 13.5 : Math.max(14.5, Math.min(16.5, vh / 50)).toFixed(1)}px`;
    // la banda va de lado a lado (también bajo los carriles): así la leyenda cabe casi siempre en una línea
    const bw = Math.min(vw - 2 * g, 1680);
    banda.style.width = `${bw}px`;
    const maxW = vw - 2 * (sx + rail + g) - 2 * p;
    // si la leyenda es larga (dos líneas) y el dibujo no llega al 86,5 % en ningún eje, la letra de la banda baja hasta
    // 15 px (nunca menos: siempre legible) y, si aún no basta, el respiro entre el dibujo y la banda se estrecha
    let f = Math.max(15, Math.min(18, vh / 44)), gap = 0, hB = 0, imgH = 0;
    for (let i = 0; i < 12; i++) {
      gap = Math.round(f * (i > 6 ? 0.3 : 0.45));
      banda.style.fontSize = `${f.toFixed(2)}px`;
      hB = banda.offsetHeight;
      imgH = Math.floor(Math.min(maxW / ASPECTO, vh - m.t - m.b - 2 * g - 2 * p - (bajo ? 0 : gap + hB)));
      const imgW = imgH * ASPECTO;
      if (bajo || imgW >= maxW - 2.5 || imgH >= 0.865 * vh || imgW >= 0.865 * vw) break;
      f = Math.max(15, f - 0.5);
    }
    const imgW = Math.round(imgH * ASPECTO), PW = imgW + 2 * p, PH = imgH + 2 * p;
    const total = PH + (bajo ? 0 : gap + hB);
    const top = Math.max(g + m.t, Math.round(m.t + (vh - m.t - m.b - total) / 2)), left = Math.round((vw - PW) / 2);
    // (11-dic) apaisado y bajo: la banda empieza bajo el borde de la pantalla (se llega desplazando), nunca asomada a medias
    const topB = bajo ? Math.max(top + PH + gap, vh + g) : top + PH + gap;
    placa.style.setProperty("--p", `${p}px`); fm(imgH);
    pon(placa, { left, top, width: PW, height: PH });
    pon(banda, { left: (vw - bw) / 2, top: topB });
    // carril derecho: «cerrar» arriba y las acciones abajo, a ras del dibujo; a la izquierda, la estación de canto
    const margen = vw - sx - left - PW, aw = Math.round(Math.max(60, Math.min(rail - 8, margen - 2 * g)));
    pon(acc, { width: aw, left: left + PW + (margen - aw) / 2 });
    // en un carril estrecho, una palabra larga («Explicación») se salía del botón: la letra baja lo justo (hasta 13 px)
    let fa = parseFloat(acc.style.fontSize);
    for (let i = 0; i < 8 && fa > 13 && $$("button", acc).some((b) => b.scrollWidth > b.clientWidth + 1); i++) { fa -= 0.5; acc.style.fontSize = `${fa.toFixed(1)}px`; }
    pon(acc, { top: top + PH - acc.offsetHeight });
    pon(cer, { right: "auto", left: left + PW + (margen - cer.offsetWidth) / 2, top });
    // la estación, de canto: si no cabe a lo alto del dibujo, más menuda; si aun así no cabe, se omite (está en el libro)
    cab.style.fontSize = ""; cab.style.letterSpacing = ""; cab.style.visibility = "";
    if (cab.offsetHeight > PH - 6) { cab.style.fontSize = "10.5px"; cab.style.letterSpacing = ".1em"; }
    if (cab.offsetHeight > PH - 6 || left - sx < cab.offsetWidth + 6) cab.style.visibility = "hidden";
    pon(cab, { width: "", left: sx + Math.max(4, (left - sx - cab.offsetWidth) / 2), top: top + Math.max(0, (PH - cab.offsetHeight) / 2) });
    mesa.style.height = `${Math.round(topB + hB + g)}px`;
  }
  // el grabado a pantalla completa (sobre todo en el teléfono, donde en el pliego queda pequeño): la plancha entera, con
  // sus capas y sus marcas, se lleva a una capa aparte y, si la pantalla es vertical, se gira 90° para usar el alto
  ampliar(si) {
    const lam = $(".lam", this.raiz), zm = $(".lam-zoom", this.raiz); if (!lam || !zm) return;
    const plancha = $(".plancha", this.raiz), huella = $(".huella", lam), gira = $(".zoom-gira", zm);
    if (si && !this.zoom) {
      this.zoom = { foco: document.activeElement };
      gira.appendChild(plancha); zm.hidden = false; lam.inert = true; lam.setAttribute("aria-hidden", "true");
      this.disponerZoom();
      if (this.repintaMarcas) this.repintaMarcas();
      if (!quieto()) zm.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
      $(".zoom-cerrar", zm).focus({ preventScroll: true });
    } else if (!si && this.zoom) {
      const foco = this.zoom.foco; this.zoom = null;
      plancha.style.width = ""; plancha.style.height = "";
      huella.insertBefore(plancha, $(".b-ampliar", huella)); zm.hidden = true; gira.removeAttribute("style");
      lam.inert = false; lam.removeAttribute("aria-hidden");
      this.disponer();
      if (this.repintaMarcas) this.repintaMarcas();
      const b = $(".b-ampliar", lam); (foco && foco.isConnected && lam.contains(foco) ? foco : b).focus({ preventScroll: true });
    }
  }
  disponerZoom() {
    const zm = $(".lam-zoom", this.raiz), gira = $(".zoom-gira", zm), plancha = $(".plancha", zm); if (!plancha) return;
    const vw = this.raiz.clientWidth || innerWidth, vh = this.raiz.clientHeight || innerHeight, g = 10, reserva = 64;
    const vertical = vh > vw * 1.05;
    // largo del grabado: el lado largo de la pantalla (menos el botón de volver), sin pasarse del corto
    const largoDisp = (vertical ? vh : vw) - 2 * g - reserva, cortoDisp = (vertical ? vw : vh) - 2 * g - (vertical ? 0 : 0);
    const L = Math.floor(Math.min(largoDisp, cortoDisp * ASPECTO)), C = Math.round(L / ASPECTO);
    plancha.style.width = `${L}px`; gira.style.setProperty("--fm", `${Math.max(16, Math.min(22, C / 30)).toFixed(1)}px`);
    Object.assign(gira.style, { width: `${L}px`, height: `${C}px`, left: `${Math.round((vw - (vertical ? C : L)) / 2 + (vertical ? (C - L) / 2 : 0))}px`,
      top: `${Math.round((vh - reserva - (vertical ? L : C)) / 2 + (vertical ? (L - C) / 2 : 0))}px`, transform: vertical ? "rotate(90deg)" : "none" });
  }

  // ---------------------------------------------------------------- marcas a/b/c y su leyenda, que reaccionan juntas
  // Ratón: al pasar por una marca o por su línea de la leyenda se seleccionan las dos. Teclado: al enfocar la marca (Tab).
  // Toque: un toque selecciona (y queda); otro toque en ella, o fuera, deselecciona.
  cablearMarcas(lam) {
    const plancha = $(".plancha", lam), ley = $(".leyenda", lam), marcas = $$(".marca", lam), items = $$(".leyenda li", lam);
    if (!marcas.length) return;
    let fija = null, paso = null, foco = null;
    // cartela junto a la marca: cuando su línea de la leyenda no está a la vista (teléfono apaisado, donde la banda queda
    // bajo el dibujo, o el grabado a pantalla completa), el texto de la marca aparece en un papelito al lado de ella
    const cart = document.createElement("div"); cart.className = "cartela"; cart.setAttribute("aria-hidden", "true");
    cart.innerHTML = `<span class="ley-l"></span><span class="c-t"></span>`; plancha.appendChild(cart);
    const cartela = (n) => {
      const li = n && items.find((x) => x.dataset.n === n), m = n && marcas.find((x) => x.dataset.n === n);
      let falta = !!this.zoom;
      if (!falta && li) { const r = li.getBoundingClientRect(); falta = r.height === 0 || r.top < 0 || r.bottom > innerHeight; }
      if (!li || !m || !falta || this.st.modo === "explica") { cart.classList.remove("on"); return; }
      cart.firstChild.textContent = n; cart.lastChild.textContent = $(".ley-t", li).textContent;
      const W = plancha.clientWidth, H = plancha.clientHeight, u = parseFloat(m.style.left) / 100, v = parseFloat(m.style.top) / 100;
      cart.style.maxWidth = `${Math.round(Math.min(W * 0.48, 420))}px`;
      const cw = cart.offsetWidth, ch = cart.offsetHeight, rm = m.offsetHeight * 0.62 + 7;
      const x = Math.max(8, Math.min(W - cw - 8, u * W - cw / 2));
      const y = v < 0.56 ? Math.min(H - ch - 6, v * H + rm) : Math.max(6, v * H - rm - ch);
      cart.style.left = `${Math.round(x)}px`; cart.style.top = `${Math.round(y)}px`;
      cart.classList.add("on");
    };
    const pinta = () => {
      const n = paso || foco || fija;
      marcas.forEach((m) => m.classList.toggle("sel", m.dataset.n === n));
      items.forEach((li) => li.classList.toggle("sel", li.dataset.n === n));
      plancha.classList.toggle("con-sel", !!n); if (ley) ley.classList.toggle("con-sel", !!n);
      cartela(n);
    };
    this.repintaMarcas = pinta;
    lam.addEventListener("scroll", () => { if (paso || foco || fija) pinta(); }, { passive: true });
    this.marcaSel = (n) => { fija = n || null; paso = foco = null; pinta(); };
    const raton = (e) => e.pointerType === "mouse" || e.pointerType === "pen";
    const cablear = (el) => {
      const n = el.dataset.n;
      el.addEventListener("pointerenter", (e) => { if (raton(e)) { paso = n; foco = null; pinta(); } });
      el.addEventListener("pointerleave", (e) => { if (raton(e) && paso === n) { paso = null; pinta(); } });
      el.addEventListener("click", (e) => { e.stopPropagation(); fija = fija === n ? null : n; if (fija !== n && paso === n) paso = null; pinta(); });
    };
    marcas.forEach((m) => {
      cablear(m);
      m.addEventListener("focus", () => { foco = m.matches(":focus-visible") ? m.dataset.n : null; if (foco) paso = null; pinta(); });
      m.addEventListener("blur", () => { foco = null; pinta(); });
    });
    items.forEach(cablear);
    // un toque o un clic fuera de las marcas y de la leyenda deselecciona
    lam.addEventListener("click", (e) => { if (fija && !e.target.closest(".marca, .leyenda li")) { fija = null; pinta(); } }, true);
  }

  // ---------------------------------------------------------------- capas de la ilustración y explicación animada
  async montarCapas(l, gen) {
    const pl = $(".plancha", this.raiz); if (!pl) return;
    const k = pl.dataset.k, host = $(".plancha-in", pl);
    const [reg, man] = await Promise.all([regiones(), manifiesto()]);
    if (gen !== this.gen || !this.st.abierta) return;
    const ent = man && Array.isArray(man[k]) ? man[k].filter((e) => e && e.activa !== false && (e.tipo === "sprite" || e.tipo === "video")) : null;
    if (ent && ent.length) this.capas = new CapasManifiesto(host, ent, this.rc);
    else if (reg[k]) this.capas = new CapasVivas(host, { ...reg[k], recorte: this.rc }, { tinta: `${BASE}tinta/${k}.webp` });
    if (this.capas && this.st.modo !== "explica" && !this.L) this.capas.iniciar();
  }
  montarExplicacion() {
    this.pintaEx = null;
    const lam = $(".lam", this.raiz), ev = $(".ex-v", lam); if (!ev) return;
    const bt = $(".ex-play", lam), barra = $(".ex-barra", lam), fill = $(".ex-fill", lam), cab = $(".ex-cab", lam), tt = $(".ex-t", lam);
    this.exQuiere = false;
    const pinta = () => {
      const d = ev.duration || 0, f = d ? ev.currentTime / d : 0;
      fill.style.width = cab.style.left = `${(f * 100).toFixed(2)}%`;
      barra.setAttribute("aria-valuemax", String(Math.round(d))); barra.setAttribute("aria-valuenow", String(Math.round(ev.currentTime)));
      barra.setAttribute("aria-valuetext", `${mmss(ev.currentTime)} de ${mmss(d)}`);
      tt.textContent = `${mmss(ev.currentTime)} / ${mmss(d)}`;
      const sigue = !ev.paused || (this.exQuiere && !ev.getAttribute("src"));
      bt.innerHTML = sigue ? SVG.pausa : SVG.play; bt.setAttribute("aria-label", sigue ? "Pausar la explicación" : "Reproducir la explicación");
    };
    this.pintaEx = pinta;
    ["timeupdate", "play", "pause", "loadedmetadata", "durationchange", "ended", "seeked"].forEach((e) => ev.addEventListener(e, pinta));
    bt.onclick = () => {
      if (!ev.getAttribute("src")) { this.exQuiere = !this.exQuiere; this.cargarExplicacion(); pinta(); return; }
      if (ev.paused) { if (ev.ended) ev.currentTime = 0; ev.play().catch(() => {}); } else { this.exQuiere = false; ev.pause(); }
    };
    const ir = (t) => { if (ev.duration) { ev.currentTime = Math.max(0, Math.min(ev.duration - 0.05, t)); pinta(); } };
    const buscar = (x) => { const r = barra.getBoundingClientRect(); ir(Math.max(0, Math.min(1, (x - r.left) / r.width)) * (ev.duration || 0)); };
    barra.addEventListener("pointerdown", (e) => { buscar(e.clientX); const mv = (e2) => buscar(e2.clientX); barra.setPointerCapture(e.pointerId); barra.addEventListener("pointermove", mv); barra.addEventListener("pointerup", () => barra.removeEventListener("pointermove", mv), { once: true }); });
    barra.addEventListener("keydown", (e) => {
      const paso = { ArrowRight: 5, ArrowUp: 5, PageUp: 10, ArrowLeft: -5, ArrowDown: -5, PageDown: -10 }[e.key];
      if (paso === undefined && e.key !== "Home" && e.key !== "End") return;
      e.stopPropagation(); e.preventDefault();
      if (!ev.getAttribute("src")) this.cargarExplicacion();
      ir(e.key === "Home" ? 0 : e.key === "End" ? (ev.duration || 0) : ev.currentTime + paso);
    });
    ev.addEventListener("error", () => { if (!ev.getAttribute("src")) return; const b = $(".b-explica", lam); if (b) b.remove(); if (this.st.l.soloLibro) this.abrirLibro(); else this.ponerModo("lamina"); });
  }
  cargarExplicacion() {
    const ev = $(".ex-v", this.raiz), l = this.st.l;
    if (!ev || !l || !l.video || ev.getAttribute("src") || ev.dataset.carga) return ev;
    ev.dataset.carga = "1"; ev.preload = "auto";
    const gen = this.gen;
    videoEnMemoria(l.video).then((url) => {
      if (gen !== this.gen || !ev.isConnected) return;
      ev.src = url; if (!ev.getAttribute("poster")) ev.currentTime = 0;
      if (this.st.modo === "explica" && this.exQuiere && !this.L) ev.play().catch(() => { ev.style.opacity = "1"; });
      if (this.pintaEx) this.pintaEx();
    });
    return ev;
  }
  ponerModo(m) {
    const lam = $(".lam", this.raiz); if (!lam) return;
    const l = this.st.l, pl = $(".plancha", this.raiz), ev = $(".ex-v", pl), b = $(".b-explica", lam);
    if (m === "explica" && !ev) m = "lamina";
    this.st.modo = m;
    pl.classList.toggle("explica", m === "explica"); lam.classList.toggle("modo-explica", m === "explica");
    if (b) { b.setAttribute("aria-pressed", String(m === "explica")); b.innerHTML = m === "explica" ? `${SVG.hoja}<span>${l.soloLibro ? "Volver al libro" : "Volver a la lámina"}</span>` : `${SVG.play}<span>Explicación animada</span>`; }
    if (m === "explica") {
      if (this.capas) this.capas.parar();
      this.exQuiere = !quieto();
      // (29-nov) la primera vez, sin el póster (un fotograma de mitad del vídeo: se veía esa escena y luego el vídeo empezaba
      // desde el principio) y el vídeo oculto hasta que su primer fotograma ya se está reproduciendo; debajo queda el papel
      if (this.exQuiere && !ev.getAttribute("src")) {
        ev.removeAttribute("poster"); ev.style.opacity = "0"; ev.style.transition = "opacity .25s";
        ev.addEventListener("playing", () => { ev.style.opacity = "1"; }, { once: true });
      }
      this.cargarExplicacion();
      if (ev.ended) ev.currentTime = 0;
      if (this.exQuiere && ev.getAttribute("src")) ev.play().catch(() => {});
      if (this.pintaEx) this.pintaEx();
      $(".pie", lam).innerHTML = `<span class="pie-lam">Explicación animada</span>${esc(l.titulo)}`;
      if (this.marcaSel) this.marcaSel(null);
    } else {
      this.exQuiere = false;
      if (ev) ev.pause();
      if (this.capas) this.capas.iniciar();
      $(".pie", lam).innerHTML = `<span class="pie-lam">Lám. ${esc(l.numeral)}</span>${esc(l.lugar)}`;
    }
    requestAnimationFrame(() => this.disponer());
  }

  // ================================================================ EL CUADERNO
  // Coordenadas de .mueve (px): el lomo está en x = W, y las caras de las páginas abiertas en z = 0 (así, en reposo, el
  // texto no pasa por la perspectiva y sale nítido). A la derecha, fijos: el bloque de las láminas siguientes (z de -dR a 0)
  // y la tabla trasera; en .tapa, que gira sobre el lomo: el bloque de las anteriores (z de 0 a dL, la página izquierda
  // mirando hacia abajo) y la tapa delantera encima. Cerrado, el cuaderno mide dR + dL + 2t de grueso.
  medidasLibro() {
    const vw = this.raiz.clientWidth || innerWidth, vh = this.raiz.clientHeight || innerHeight;
    const bajo = vh < 520 && vw > vh;
    const g = bajo ? Math.max(5, Math.min(10, vh * 0.022)) : Math.max(10, Math.min(28, Math.min(vw, vh) * 0.022));
    const prop = 1.056; // H / ph
    let R = 1.5, kap = 0; // R: alto / ancho de la hoja
    // lo que la hoja que pasa crece por arriba y por abajo con la perspectiva (× ph), según su altura máxima (× alto de la hoja)
    const medirKap = () => { const kz = zmaxHoja() / R; kap = 0.5 * kz / (KP_HOJA - kz); }; medirKap();
    // doble página siempre que quepan dos hojas legibles (escritorio, portátil —también 1200×658—, tableta, teléfono
    // apaisado); si no (teléfono vertical), una sola página. En los dos casos el cuaderno queda CENTRADO y FIJO: no hay
    // cámara que se desplace ni escala que cambie al pasar las hojas (el hueco para la hoja que gira ya está reservado: marg).
    let barH = 48, gapB = 14, lado = false, extra = 0, ph, pw, doble;
    const ms = margenes(), sx = Math.max(ms.l, ms.r), orilla = Math.round(sx * 0.6);
    if (bajo) {
      // apaisado y bajo (teléfono girado): los mandos van en dos carriles a los lados del cuaderno y el cuaderno usa todo el alto
      // (con la barra debajo, cada página se quedaba en siete líneas). (12-dic) SIEMPRE abre a doble página, también con las barras
      // de Safari puestas (874 × 292), donde caía a media página de 90 px; y la hoja se ensancha (de 1,5 hasta 1,06 de alto por
      // uno de ancho) hasta llenar lo que dejan los carriles: más texto por página justo donde falta alto
      lado = true; barH = 0; gapB = 0; doble = true;
      const carril = orilla + (vw < 800 ? 112 : 134), ancho = (vw - 2 * carril) / (2 * 1.07);
      for (let i = 0; i < 4; i++) {
        extra = Math.max(0, 0.8 * 1.5 * 14.5 - kap * vh * 0.8); // la cola de la cinta cuelga algo más que el margen de la hoja
        ph = (vh - 2 * g - extra) / (prop + 2 * kap); R = Math.max(1.06, Math.min(1.5, ph / ancho)); medirKap();
      }
      ph = Math.min((vh - 2 * g - extra) / (prop + 2 * kap), ancho * R); pw = ph / R;
    } else {
      ph = Math.min((vh - 2 * g - barH - gapB) / (prop + 2 * kap), ((vw - 2 * g) / (2 * 1.07)) * 1.5, 940);
      pw = ph / 1.5; doble = pw >= 250;
      if (!doble) { barH = 104; gapB = 10; pw = Math.min((vw - 8) / 1.075, ((vh - 2 * g - barH - gapB) / (prop + 2 * kap)) / 1.5); }
    }
    pw = Math.floor(pw); ph = Math.floor(pw * R);
    const o = Math.round(pw * 0.028), W = pw + o, H = ph + 2 * o;
    const t = Math.max(3, Math.round(pw * 0.011)), D = Math.round(pw * 0.115);
    const n = (this.st.l && this.st.l.numero) || 1;
    const dL = Math.max(3, Math.round(D * (0.06 + 0.86 * (n - 1) / 15))), dR = Math.max(3, D - dL);
    // abanico de los cantos en reposo: las hojas del pie y del canto se escalonan hacia fuera (sin pasar mucho de la ceja)
    const fan = (d) => Math.asin(Math.min(0.4, o * 0.62 / d)) / RAD; // el canto asoma ~60 % de la ceja: el cuero queda a la vista, parejo
    // hoja pequeña (apaisado bajo): letra de 14–15 px y márgenes más ceñidos, para una medida de ~28 caracteres
    const em = doble && !bajo ? Math.max(16, Math.min(25, pw / 24.5)) : bajo ? Math.max(13.5, Math.min(16, pw / 15.5)) : 16;
    const mg = doble && !bajo ? { mi: 2.3, me: 2.0, mt: 3.2, mb: 2.6 } : bajo ? { mi: 1.3, me: 1.05, mt: vh < 340 ? 2.35 : 2.6, mb: vh < 340 ? 1.1 : 1.6 } : { mi: 1.5, me: 1.3, mt: 2.7, mb: 2.4 };
    const tw = Math.floor(pw - (mg.mi + mg.me) * em), th = Math.floor(ph - (mg.mt + mg.mb) * em);
    const marg = Math.ceil(kap * ph);
    const cola = Math.round(em * (bajo ? 1.5 : 2.3));
    // doble: el lomo en el centro de la pantalla; una página: la mitad derecha (del lomo al canto de la tabla) centrada
    const x0 = doble ? Math.round(vw / 2 - W) : Math.round(vw / 2 - 1.5 * W);
    const libre = vh - 2 * g - barH - gapB - H - 2 * marg - extra;
    const y0 = Math.round(g + marg + Math.max(0, libre / 2));
    const barY = lado ? 0 : Math.round(y0 + H + Math.max(marg, cola * 0.8) + gapB * 0.6);
    // carriles (apaisado bajo): de cada borde de la pantalla al canto del cuaderno
    // (12-dic) el eje de cada carril (desde su borde) y lo que pueden medir sus botones, sin meterse bajo la isla del iPhone
    const libreC = lado ? Math.max(0, x0 - 6) : 0, rl = lado ? orilla + libreC : 0, rr = rl, rancho = libreC - orilla - 12;
    // medida estrecha (menos de ~15 em): el texto va en bandera (sin justificar), que no abre calles entre palabras
    const estrecho = tw / em < 15.5;
    return { vw, vh, g, doble, bajo, lado, rl, rr, rancho, angosto: lado && rancho < 124, estrecho, pw, ph, o, W, H, t, D, dL, dR, fanL: fan(dL), fanR: fan(dR), em, mg, tw, th, x0, y0, barY, marg, cola,
      P: Math.round(KP_LIBRO * ph), Ph: Math.round(KP_HOJA * ph), oy: Math.round(0.42 * H), txC: vw / 2 - W / 2 - (x0 + W) };
  }
  // la cinta de seda (marcapáginas), 4.ª versión: nace bajo la cabezada, baja HUNDIDA EN EL PLIEGUE (con la sombra del
  // pliegue encima), se separa poco a poco del lomo por el margen interior —sin tocar el texto— con la curvatura que admite
  // una cinta plana, dobla sobre el pie de la hoja y cuelga por delante del cuaderno, cortada en cola de golondrina con
  // hilos sueltos. Raso musgo oscuro y apagado: un brillo a lo largo que cambia de orilla donde la cinta se tuerce, orillos
  // más oscuros, sombra fina (difusa y de contacto) sobre el papel. Mide en proporción a la hoja (≈ 1,8 % de su ancho).
  // Dos piezas: la de la página (plana) y la que cuelga (gira sobre el pie de la hoja: en la llegada cae hacia la mesa).
  cintaHtml() {
    const M = this.M, pw = M.pw, ph = M.ph, em = M.em, q = (x) => x.toFixed(2);
    const rw = Math.round(Math.max(5.5, Math.min(11.5, pw * 0.021)) * 10) / 10;
    const pt = ([x, y]) => `${q(x)} ${q(y)}`, curva = (c) => `M${pt(c[0])}C${c.slice(1).map(pt).join(" ")}`;
    // 29 nov: el ancho de la cinta varía un poco a lo largo (se ensancha donde la tela se abomba y se estrecha donde se
    // tuerce, ±12 %); wp para la pieza de la página (10 puntos) y wf para la que cuelga (7); los extremos de las dos piezas
    // miden lo mismo (ancho rw), así que no hay junta escalonada donde se unen
    const wp = [1, 1.05, 1.11, 1.07, 0.97, 0.92, 0.98, 1.06, 1.04, 1], wf = [1, 1, 0.8, 0.76, 0.94, 1, 1];
    const WS = { 10: wp, 7: wf };
    const tira = (c, a, b) => { const w = WS[c.length] || c.map(() => 1), A = c.map(([x, y], i) => [x + a * w[i], y]), B = c.map(([x, y], i) => [x + b * w[i], y]).reverse(); return `${curva(A)}L${pt(B[0])}C${B.slice(1).map(pt).join(" ")}Z`; };
    const borde = (c, a) => { const w = WS[c.length] || c.map(() => 1); return curva(c.map(([x, y], i) => [x + a * w[i], y])); };
    const ops = (id, col, st, y1, y2, x1 = 0, x2 = 0) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${q(x1)}" y1="${q(y1)}" x2="${q(x2)}" y2="${q(y2)}">${st.map(([o, a, c]) => `<stop offset="${o}" stop-color="${c || col}" stop-opacity="${a}"/>`).join("")}</linearGradient>`;
    // ---- pieza de la página (coordenadas: x = pad es el lomo, y = 0 la cabeza de la hoja)
    const pad = 2, xg = pad + rw / 2 + 0.7;
    const dx = Math.max(rw * 0.8, Math.min(em * 1.15, M.mg.mi * em - rw - 4));
    const y0 = Math.round(ph * 0.0125) - 1, Wd = Math.ceil(xg + dx + rw / 2 + 7), Hd = ph + 4;
    const c = [[xg, y0], [xg, ph * 0.2], [xg + 0.3, ph * 0.34], [xg, ph * 0.44],
      [xg, ph * 0.56], [xg + dx * 0.6, ph * 0.62], [xg + dx * 0.8, ph * 0.76],
      [xg + dx * 1.05, ph * 0.86], [xg + dx * 0.96, ph * 0.94], [xg + dx, ph + 0.8]];
    const cuerpo = tira(c, -rw / 2, rw / 2), xf = xg + dx;
    const pag = `<svg class="cinta" style="left:${M.W - pad}px;top:${M.o}px;width:${Wd}px;height:${Hd}px" viewBox="0 0 ${Wd} ${Hd}" aria-hidden="true"><defs>
      ${ops("cx-gb", "", [[0, 1, "#2b2e1f"], [0.3, 1, "#343826"], [0.5, 1, "#3a3e2b"], [0.63, 1, "#424631"], [0.78, 1, "#373b29"], [0.92, 1, "#3e422e"], [1, 1, "#464a32"]], 0, ph)}
      ${ops("cx-gs1", "#ecebd0", [[0, 0], [0.06, 0.22], [0.3, 0.36], [0.46, 0.27], [0.58, 0.09], [0.76, 0.06], [0.9, 0.23], [1, 0.34]], 0, ph)}
      ${ops("cx-gs2", "#ecebd0", [[0, 0], [0.45, 0.05], [0.56, 0.26], [0.64, 0.46], [0.73, 0.25], [0.86, 0.1], [1, 0.11]], 0, ph)}
      ${ops("cx-gp", "#1e1408", [[0, 0.62], [0.18, 0.36], [0.5, 0.13], [1, 0]], 0, 0, pad, pad + pw * 0.09)}
      ${ops("cx-gf", "#10140a", [[0, 0], [0.34, 0.34], [0.5, 0.05], [0.78, 0.2], [1, 0.1]], ph - rw * 0.95, ph + 0.8)}
      ${ops("cx-gt", "#fff", [[0, 0], [1, 1]], y0, y0 + ph * 0.06)}
      <mask id="cx-mk" maskUnits="userSpaceOnUse" x="0" y="0" width="${Wd}" height="${Hd}"><rect width="${Wd}" height="${Hd}" fill="url(#cx-gt)"/></mask>
      <filter id="cx-f1" x="-40%" y="-2%" width="180%" height="104%"><feGaussianBlur stdDeviation="1.1"/></filter>
      <filter id="cx-f0" x="-40%" y="-2%" width="180%" height="104%"><feGaussianBlur stdDeviation=".45"/></filter></defs>
      <g mask="url(#cx-mk)">
      <path d="${cuerpo}" fill="rgba(36,22,6,.4)" filter="url(#cx-f1)" transform="translate(1.7 1.3)"/>
      <path d="${cuerpo}" fill="rgba(28,16,4,.34)" filter="url(#cx-f0)" transform="translate(.6 .5)"/>
      <path d="${cuerpo}" fill="url(#cx-gb)"/>
      <path d="${tira(c, -rw * 0.38, -rw * 0.02)}" fill="url(#cx-gs1)"/><path d="${tira(c, -rw * 0.26, -rw * 0.12)}" fill="url(#cx-gs1)"/><path d="${tira(c, rw * 0.04, rw * 0.36)}" fill="url(#cx-gs2)"/>
      <path d="${tira(c, -rw * 0.06, rw * 0.06)}" fill="rgba(232,238,206,.035)"/>
      <path d="${borde(c, -rw * 0.2)}" fill="none" stroke="rgba(14,18,8,.13)" stroke-width=".35"/><path d="${borde(c, rw * 0.2)}" fill="none" stroke="rgba(14,18,8,.13)" stroke-width=".35"/>
      <path d="${borde(c, -rw / 2 + 0.35)}" fill="none" stroke="rgba(14,18,6,.6)" stroke-width=".7"/><path d="${borde(c, rw / 2 - 0.35)}" fill="none" stroke="rgba(14,18,6,.66)" stroke-width=".7"/>
      <path d="${borde(c, -rw / 2 + 1.05)}" fill="none" stroke="rgba(228,234,198,.14)" stroke-width=".5"/>
      <path d="${cuerpo}" fill="url(#cx-gp)"/>
      <path d="M${q(xf - rw / 2)} ${q(ph - rw * 0.95)}L${q(xf + rw / 2)} ${q(ph - rw * 0.62)}L${q(xf + rw / 2)} ${q(ph + 0.8)}L${q(xf - rw / 2)} ${q(ph + 0.8)}Z" fill="url(#cx-gf)"/>
      <path d="M${q(xf - rw / 2 + 0.4)} ${q(ph - rw * 0.72)}L${q(xf + rw / 2 - 0.4)} ${q(ph - rw * 0.42)}" stroke="rgba(238,242,214,.3)" stroke-width=".8" stroke-linecap="round"/></g></svg>`;
    // ---- la que cuelga: dobla sobre el pie (pliegue claro), pasa en sombra por el canto del bloque, vuelve a doblarse y
    // cae con una ese suave hasta la cola de golondrina; hilos sueltos en las puntas
    const cl = Math.min(M.cola, Math.round(Math.max(pw * 0.14, rw * 4.5))), c0 = rw / 2 + 5, k = rw / 8;
    const cc = [[c0, 0], [c0 + rw * 0.04, cl * 0.24], [c0 + rw * 0.36, cl * 0.42], [c0 + rw * 0.3, cl * 0.62], [c0 + rw * 0.24, cl * 0.8], [c0 + rw * 0.04, cl * 0.9], [c0 + rw * 0.1, cl]];
    const xe = cc[6][0], nd = rw * 0.85, Wc = Math.ceil(xe + rw / 2 + 7), Hc = Math.ceil(cl + 6 * k + 4);
    const I = cc.map(([x, y], i) => [x - rw / 2 * wf[i], y]), D = cc.map(([x, y], i) => [x + rw / 2 * wf[i], y]).reverse();
    const golondrina = `${curva(I)}L${q(xe)} ${q(cl - nd)}L${pt(D[0])}C${D.slice(1).map(pt).join(" ")}Z`;
    const hilo = (x, y, a, b, cx2, cy2, col, w) => `<path d="M${q(x)} ${q(y)}q${q(a * k)} ${q(b * k)} ${q(cx2 * k)} ${q(cy2 * k)}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`;
    const cuelga = `<svg class="cinta-cola" style="left:${q(M.W - pad + xf - c0)}px;top:${q(M.o + M.ph - 0.6)}px;width:${Wc}px;height:${Hc}px;transform-origin:${q(c0)}px 0" viewBox="0 0 ${Wc} ${Hc}" aria-hidden="true"><defs>
      ${ops("cx-cc", "", [[0, 1, "#55593e"], [0.035, 1, "#3a3e2a"], [0.1, 1, "#24271a"], [0.19, 1, "#25281b"], [0.245, 1, "#474b33"], [0.31, 1, "#373b28"], [0.45, 1, "#4a4e36"], [0.55, 1, "#3c402b"], [0.68, 1, "#303424"], [0.86, 1, "#383c29"], [1, 1, "#303423"]], 0, cl)}
      ${ops("cx-cs1", "#e9e8cc", [[0, 0.12], [0.12, 0.02], [0.3, 0.2], [0.45, 0.27], [0.6, 0.07], [0.84, 0.18], [1, 0.08]], 0, cl)}
      ${ops("cx-cs2", "#e9e8cc", [[0, 0.03], [0.5, 0.03], [0.66, 0.2], [0.78, 0.07], [1, 0.03]], 0, cl)}
      <clipPath id="cx-ccl"><path d="${golondrina}"/></clipPath>
      <filter id="cx-f2" x="-60%" y="-10%" width="220%" height="130%"><feGaussianBlur stdDeviation="1.4"/></filter></defs>
      <path d="${golondrina}" fill="rgba(14,8,2,.5)" filter="url(#cx-f2)" transform="translate(1.6 2.2)"/>
      <path d="${golondrina}" fill="url(#cx-cc)"/>
      <g clip-path="url(#cx-ccl)"><path d="${tira(cc, -rw * 0.34, -rw * 0.06)}" fill="url(#cx-cs1)"/><path d="${tira(cc, rw * 0.08, rw * 0.32)}" fill="url(#cx-cs2)"/>
      <path d="${borde(cc, -rw * 0.2)}" fill="none" stroke="rgba(14,18,8,.12)" stroke-width=".35"/><path d="${borde(cc, rw * 0.2)}" fill="none" stroke="rgba(14,18,8,.12)" stroke-width=".35"/></g>
      <path d="${curva(I.map(([x, y]) => [x + 0.35, y]))}" fill="none" stroke="rgba(14,16,6,.55)" stroke-width=".7"/>
      <path d="${curva(cc.map(([x, y], i) => [x + rw / 2 * wf[i] - 0.35, y]))}" fill="none" stroke="rgba(14,16,6,.55)" stroke-width=".7"/>
      ${hilo(xe - rw / 2 + 0.5, cl - 0.3, -0.7, 1.7, -0.2, 3.7, "rgba(118,122,90,.85)", 0.45)}
      ${hilo(xe - rw / 2 + 1.3, cl - 0.6, 0.2, 1.2, -0.3, 2.4, "rgba(92,98,68,.8)", 0.35)}
      ${hilo(xe + rw / 2 - 0.5, cl - 0.3, 1, 1.2, 0.8, 3.1, "rgba(140,144,108,.85)", 0.4)}
      ${hilo(xe - rw * 0.2, cl - nd * 0.55, -0.1, 1.2, 0.35, 2.3, "rgba(100,106,76,.7)", 0.35)}</svg>`;
    return pag + cuelga;
  }
  // cabezadas (5.ª versión): en la cabeza y en el pie del pliegue, las hojas bajan hacia el lomo en una curva suave (sin
  // vértice) y en ese hueco asoma la cabezada: un cordoncillo de seda cruda y musgo, fino (≈ 0,95 % del ancho de la hoja),
  // tendido de un lado al otro del lomo y algo hundido en el centro, que sobresale apenas del canto. Rayado en diagonal
  // (hilos de ~0,7 px que de lejos se funden en un oliva claro), con sombra debajo, un brillo fino arriba y el filo
  // oscuro abajo; los cantos del papel cogen luz donde se curvan. Sin piezas sueltas: de lejos se lee como un cordón.
  cabezadaHtml(lado) {
    const M = this.M, pw = M.pw, ph = M.ph, q = (x) => x.toFixed(2), sup = lado === "sup", id = `cx-k${lado}`, sg = sup ? 1 : -1;
    const a = pw * 0.045, dN = ph * 0.0075, hb = Math.min(6.5, Math.max(2.4, pw * 0.0094)), sale = hb * 0.42; // a y dN: los hombros de .pg (codice.css)
    const Wv = Math.ceil(2 * a + 6), Hv = Math.ceil(sale + 1.5 + dN + hb + 3), cx = Wv / 2;
    const yl = sup ? sale + 1.5 : Hv - sale - 1.5; // el canto de la hoja
    const Y = (d) => yl + sg * d; // hacia dentro de la hoja
    // el hueco que dejan los hombros de las dos hojas: una campana suave (la misma curva, tangente horizontal en el fondo)
    const hueco = `M${q(cx - a)} ${q(yl)}C${q(cx - a * 2 / 3)} ${q(yl)} ${q(cx - a / 3)} ${q(Y(dN))} ${q(cx)} ${q(Y(dN))}C${q(cx + a / 3)} ${q(Y(dN))} ${q(cx + a * 2 / 3)} ${q(yl)} ${q(cx + a)} ${q(yl)}`;
    const fuera = sup ? `M0 0H${Wv}V${q(yl)}H0Z` : `M0 ${q(yl)}H${Wv}V${Hv}H0Z`;
    // el cordón: de un lado al otro del hueco, sobresale «sale» del canto en los extremos y se hunde en el centro
    const Lc = a * 0.9, yE = yl - sg * (sale - hb / 2), ctl = yE + sg * dN * 1.45; // hundido lo justo para llenar el hueco
    const cordon = (dy) => `M${q(cx - Lc)} ${q(yE + dy)}Q${q(cx)} ${q(ctl + dy)} ${q(cx + Lc)} ${q(yE + dy)}`;
    const P = Math.max(1.3, hb * 0.5);
    const style = `left:${q(M.W - cx)}px;top:${q(sup ? M.o - yl : M.o + M.ph - yl)}px;width:${Wv}px;height:${Hv}px`;
    return `<svg class="cabezada ${lado}" style="${style}" viewBox="0 0 ${Wv} ${Hv}" aria-hidden="true"><defs>
      <linearGradient id="${id}h" gradientUnits="userSpaceOnUse" x1="0" y1="${q(yl)}" x2="0" y2="${q(Y(dN))}"><stop offset="0" stop-color="#5a4630" stop-opacity=".45"/><stop offset="1" stop-color="#3a2a1a" stop-opacity=".6"/></linearGradient>
      <pattern id="${id}p" patternUnits="userSpaceOnUse" width="${q(P)}" height="${q(P)}" patternTransform="rotate(-58)"><rect width="${q(P)}" height="${q(P)}" fill="#a99a72"/><rect width="${q(P * 0.48)}" height="${q(P)}" fill="#4d5734"/></pattern>
      <clipPath id="${id}v"><path d="${hueco}Z"/><path d="${fuera}"/></clipPath>
      <filter id="${id}f" x="-20%" y="-100%" width="140%" height="300%"><feGaussianBlur stdDeviation="${q(Math.max(0.4, hb * 0.22))}"/></filter></defs>
      <path d="${hueco}Z" fill="url(#${id}h)"/>
      <g clip-path="url(#${id}v)" fill="none" stroke-linecap="round">
        <path d="${cordon(hb * 0.32)}" stroke="rgba(12,7,2,.5)" stroke-width="${q(hb * 1.05)}" filter="url(#${id}f)"/>
        <path d="${cordon(0)}" stroke="url(#${id}p)" stroke-width="${q(hb)}"/>
        <path d="${cordon(0)}" stroke="rgba(78,82,52,.22)" stroke-width="${q(hb)}"/>
        <path d="${cordon(-hb * 0.24)}" stroke="rgba(255,249,228,.3)" stroke-width="${q(hb * 0.28)}"/>
        <path d="${cordon(hb * 0.32)}" stroke="rgba(18,12,5,.42)" stroke-width="${q(hb * 0.3)}"/>
      </g>
      <path d="${hueco}" fill="none" stroke="rgba(252,244,224,.38)" stroke-width=".6" stroke-linejoin="round"/></svg>`;
  }
  plantillaLibro(l) {
    return `
    <div class="libro-mesa">
      <div class="camara">
        <div class="libro-suelo" aria-hidden="true"></div>
        <div class="escena" aria-hidden="true">
          <div class="mueve">
            <div class="tabla der"></div><div class="tabla-canto del"></div><div class="tabla-canto inf"></div><div class="tabla-canto sup"></div>
            <div class="lomo-b"></div>
            <div class="pila der del"></div><div class="pila der inf"></div><div class="pila der sup"></div>
            ${this.cabezadaHtml("sup")}${this.cabezadaHtml("inf")}
            <div class="pg-sitio der"></div>
            <div class="sombra-caja"><div class="sombra-tapa"></div></div>
            ${this.cintaHtml()}
            <div class="tapa">
              <div class="tapa-dentro"></div>
              <div class="pila izq del"></div><div class="pila izq inf"></div><div class="pila izq sup"></div>
              <div class="pg-sitio izq"></div><div class="luz-izq"></div>
              <div class="lomo-a"></div>
              <div class="tapa-canto del"></div><div class="tapa-canto inf"></div><div class="tapa-canto sup"></div>
              <div class="tapa-frente"><div class="cajo"></div><div class="rotulo"><div class="r1">Cuaderno de láminas</div><div class="r2">Exham Priory</div><div class="r3">Las ratas de las paredes<br>para el estudio del gótico</div></div><div class="luz"></div></div>
            </div>
          </div>
        </div>
        <div class="giro-escena" aria-hidden="true" inert></div>
      </div>
    </div>
    <div class="lib-barra" role="toolbar" aria-label="Cuaderno de láminas">
      <button class="lib-cerrar" type="button" aria-keyshortcuts="Escape L"><span aria-hidden="true">✕</span> <span>Cerrar el&nbsp;libro</span> <kbd aria-hidden="true">Esc</kbd></button>
      ${l.soloLibro && l.video && l.videoLimpio ? `<button class="lib-explica" type="button">${SVG.play}<span>Explicación animada</span></button>` : ""}
      <span class="esp"></span>
      <button class="lib-ant" type="button" aria-label="Página anterior (flecha izquierda)">‹</button>
      <span class="lib-folio" aria-live="polite"></span>
      <button class="lib-sig" type="button" aria-label="Página siguiente (flecha derecha)">›</button>
      <span class="salto"></span><span class="esp"></span>
      <button class="lib-seguir" type="button">${SVG.sello}<span>Seguir el&nbsp;recorrido</span></button>
    </div>
    <section class="sr" aria-label="Texto de la lámina"></section>`;
  }
  // el texto de la lámina, en el orden en que se lee (el título va en la portadilla de la sección)
  flujoHtml(l) {
    const m = /^([«"“]?)(.)/.exec(l.exham) || ["", "", ""];
    const cap = m[2], pre = m[1], resto = l.exham.slice(m[0].length);
    const capHtml = !pre && CAPS[cap]
      ? `<span class="cap pintada" style="--ar:${CAPS[cap]}"><img src="${BASE}cap/${cap}.webp" alt="" decoding="sync"><span class="cap-l">${esc(cap)}</span></span>`
      : `<span class="cap">${pre ? `<span class="cap-q">${esc(pre)}</span>` : ""}${esc(cap)}</span>`;
    const notas = NOTAS[l.id] || [];
    return `<p class="etiqueta prim">El concepto</p>
      <blockquote class="cita"><p>«${corte(l.cita.texto)}»</p><footer>${esc(l.cita.fuente)}</footer></blockquote>
      <p class="etiqueta">En Exham Priory</p>
      <p class="capitular">${capHtml}${corte(resto)}</p>
      <p class="etiqueta">En el cuento</p>
      <blockquote class="cuento"><p>«${corte(l.cuento)}»</p><footer>Lovecraft · Las ratas de las paredes</footer></blockquote>
      ${notas.length ? `<p class="etiqueta">Notas a la lámina</p><ol class="notas-libro">${notas.map((n, j) => `<li><b>${"abcdef"[j]}</b><span>${corte(n.t)}</span></li>`).join("")}</ol>` : ""}`;
  }
  // el final de la lámina: florón, «Fin de la lámina» y la pista del recorrido (adónde ir ahora); «Seguir el recorrido» queda solo en la barra de mandos
  remateHtml(l) {
    return `<span class="floron">${SVG.floron}</span><div class="fin-t">Fin de la lámina ${esc(l.numeral)}</div>`
      + `<p class="pista-fin"><span class="mano" aria-hidden="true">☞</span> ${esc(l.pista)}</p>`;
  }
  srHtml(l) {
    return `<h2>Lámina ${esc(l.numeral)}: ${esc(l.titulo)}</h2><p>${esc(l.tema)}</p>${this.flujoHtml(l)}<p>${esc(l.pista)}</p>`;
  }
  // paginación: el flujo en columnas del tamaño de la caja de texto; cada página es una ventana sobre una columna
  paginar() {
    const M = this.M, med = $(".medida", this.raiz), l = this.st.l;
    med.style.fontSize = `${M.em}px`; med.classList.toggle("estrecho", !!M.estrecho); med.classList.toggle("hoja-chica", !!M.bajo);
    med.innerHTML = `<div class="pg-txt" style="width:${M.tw}px;height:${M.th}px"><div class="flujo">${this.flujoHtml(l)}</div></div>`;
    const fl = $(".flujo", med);
    const G = Math.round(M.tw * 0.25); this.paso = M.tw + G;
    Object.assign(fl.style, { width: `${M.tw}px`, height: `${M.th}px`, columnWidth: `${M.tw}px`, columnGap: `${G}px` });
    const lh = parseFloat(getComputedStyle(fl).lineHeight) || M.em * 1.5;
    // la capitular tipográfica tiene colas y remates que sobresalen de su caja: se le da el aire que pide su tinta
    const capEl = $(".cap", fl);
    if (capEl && !capEl.classList.contains("pintada")) {
      const cs = getComputedStyle(capEl), fs = parseFloat(cs.fontSize) || 40;
      const cx = (this._cx ||= document.createElement("canvas").getContext("2d"));
      cx.font = `${cs.fontWeight} ${fs}px ${cs.fontFamily}`;
      const letra = [...capEl.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join("").trim().slice(-1);
      const mm = letra ? cx.measureText(letra) : null;
      const sobra = mm ? Math.max(0, (mm.actualBoundingBoxRight || 0) - mm.width) : 0;
      capEl.style.marginRight = `calc(.14em + ${(sobra + (sobra ? fs * 0.04 : 0)).toFixed(1)}px)`;
      if (mm && mm.fontBoundingBoxAscent) {
        const lhc = parseFloat(cs.lineHeight) || fs * 0.8, fa = mm.fontBoundingBoxAscent, fd = mm.fontBoundingBoxDescent || 0;
        const arriba = mm.actualBoundingBoxAscent - fa - (lhc - fa - fd) / 2 - (parseFloat(cs.paddingTop) || 0);
        capEl.style.marginTop = `${Math.max(fs * 0.08, arriba + fs * 0.03).toFixed(1)}px`;
      }
    }
    let fr = fl.getBoundingClientRect(), x0 = fr.left, y0 = fr.top;
    const colDe = (r) => Math.floor(((r.left + r.right) / 2 - x0) / this.paso);
    // la capitular necesita a su lado al menos cuatro líneas de su párrafo en la misma página; si no, el párrafo (con su
    // etiqueta) empieza en la página siguiente
    const capC = $(".cap", fl), parC = $(".capitular", fl);
    if (capC && parC) {
      // (la capitular flotante que no cabe al pie salta sola a la página siguiente y deja allí su párrafo: también se corrige)
      const cc = colDe(capC.getBoundingClientRect());
      // solo el texto que sigue a la capitular (la letra oculta para lectores, dentro de ella, contaría como una línea)
      const rg = document.createRange(); rg.setStartAfter(capC); rg.setEnd(parC, parC.childNodes.length);
      const lineas = [...rg.getClientRects()].filter((r) => r.width > 2 && r.height < lh * 1.6);
      const c0 = lineas.length ? Math.min(...lineas.map(colDe)) : cc;
      const tops = new Set(lineas.filter((r) => colDe(r) === c0).map((r) => Math.round((r.top + r.bottom) / 2 / (lh * 0.5))));
      const sigue = lineas.some((r) => colDe(r) > c0);
      if (cc !== c0 || (tops.size < 4 && sigue)) { const et = parC.previousElementSibling; if (et) et.style.breakBefore = "column"; fr = fl.getBoundingClientRect(); }
    }
    const medir = () => {
      const cajas = []; let maxR = 0;
      $$("*", fl).forEach((e) => { for (const r of e.getClientRects()) if (r.width) { maxR = Math.max(maxR, r.right - x0); cajas.push(r); } });
      const N = Math.max(1, Math.ceil((maxR - 2) / this.paso));
      const fondo = new Array(N).fill(0);
      for (const r of cajas) { const c = colDe(r); if (c >= 0 && c < N) fondo[c] = Math.max(fondo[c], r.bottom - y0); }
      const firma = [...fl.children].map((e) => { const rs = [...e.getClientRects()].filter((r) => r.width); return rs.length ? `${colDe(rs[0])}:${colDe(rs[rs.length - 1])}` : "-"; }).join(",");
      return { N, fondo, firma };
    };
    let med0 = medir();
    // páginas cortas: cuando una cita se lleva su última línea y su pie a la página siguiente, al pie quedan líneas vacías;
    // se reparten en los blancos de esa página (antes de las etiquetas, o de una cita que no va tras su etiqueta: una
    // etiqueta nunca se separa de lo que presenta), como hacían los cajistas, siempre que la paginación no cambie. Si la
    // página siguiente empieza una sección a propósito (la capitular), el blanco es el final de sección y se deja.
    const primero = (e) => [...e.getClientRects()].find((x) => x.width);
    for (let c = 0; c < med0.N - 1; c++) {
      const hueco = M.th - med0.fondo[c];
      if (hueco < lh * 0.9) continue;
      const hijos = [...fl.children];
      if (hijos.some((e) => e.style.breakBefore === "column" && primero(e) && colDe(primero(e)) === c + 1)) continue;
      const cand = hijos.filter((e, i) => {
        const ant = hijos[i - 1];
        const vale = e.classList.contains("etiqueta") || (e.tagName === "BLOCKQUOTE" && !(ant && ant.classList.contains("etiqueta")));
        const r = vale && primero(e); return r && colDe(r) === c && r.top - y0 > 2;
      });
      if (!cand.length) continue;
      const extra = Math.min(hueco - lh * 0.25, cand.length * lh * 1.3) / cand.length;
      const antes = cand.map((e) => e.style.marginTop);
      cand.forEach((e) => { e.style.marginTop = `${(parseFloat(getComputedStyle(e).marginTop) + extra).toFixed(1)}px`; });
      const med1 = medir();
      if (med1.firma !== med0.firma || med1.N !== med0.N) cand.forEach((e, i) => { e.style.marginTop = antes[i]; });
      else med0 = med1;
    }
    const N = med0.N;
    this.libre = M.th - med0.fondo[N - 1];
    this.flujo = fl.innerHTML;
    this.flujoEstilo = `width:${M.tw}px;height:${M.th}px;column-width:${M.tw}px;column-gap:${G}px`;
    med.innerHTML = "";
    this.N = N;
    // el remate (florón, «Fin de la lámina», la pista y el sello) cabe al pie de la última página, o va en un colofón aparte:
    // se mide con el ancho de la caja de texto en el hueco que deja la última página (ver pagina())
    med.innerHTML = `<div class="remate-fin" style="position:relative;width:${M.tw}px">${this.remateHtml(l)}</div>`;
    const hRem = med.firstElementChild.offsetHeight; med.innerHTML = "";
    const hueco = M.ph - M.mg.mb * M.em * 0.55 - (M.mg.mt * M.em + M.th - this.libre + 0.8 * M.em);
    this.remateCabe = hueco >= hRem + 2;
    // pliegos: el k tiene a la izquierda la página 2k (0 = portadilla) y a la derecha la 2k+1 (N+1 = colofón si N es par, o
    // si N es impar y el remate no cabe al pie de la última: entonces hay un pliego más, con el colofón a la izquierda)
    this.colofon = M.doble ? N % 2 === 0 || !this.remateCabe : !this.remateCabe;
    this.nSp = Math.floor(N / 2) + 1 + (N % 2 === 1 && !this.remateCabe ? 1 : 0);
    // vistas: en la doble página, un pliego; con una sola página, cada página (portadilla, texto y, si hace falta, colofón)
    this.nVistas = M.doble ? this.nSp : N + 1 + (this.remateCabe ? 0 : 1);
    this.st.nPag = this.nVistas;
  }
  // en las hojas pequeñas (teléfono apaisado: 182 × 273 px) la portadilla no cabe con su cuerpo de letra y se cortaba el
  // título: se mide una vez por montaje, fuera de la vista, y se reduce lo justo para que quepa entera
  medirPortadilla() {
    this.kPort = 1;
    const dlg = $(".libro-dlg", this.raiz), M = this.M; if (!dlg || !this.st.l || !M) return;
    const sonda = document.createElement("div");
    sonda.setAttribute("aria-hidden", "true");
    // (en #lamina y no en el diálogo, que aún puede estar oculto mientras se monta)
    sonda.style.cssText = `position:absolute;left:-10000px;top:0;width:${M.pw}px;height:${M.ph}px;font-size:${M.em}px;visibility:hidden;pointer-events:none;color:var(--tinta);font-family:var(--f-cuerpo)`;
    sonda.innerHTML = this.portadilla(M.doble ? "verso" : "recto");
    this.raiz.appendChild(sonda);
    this.sinVin = false;
    const port = $(".port", sonda);
    const cabe = (k) => { port.style.fontSize = `${k}em`; return port.scrollHeight <= port.clientHeight + 1 && port.scrollWidth <= port.clientWidth + 1; };
    const ajusta = () => { this.kPort = 1; if (port && !cabe(1)) { let a = 0.5, b = 1; for (let i = 0; i < 7; i++) { const m = (a + b) / 2; if (cabe(m)) a = m; else b = m; } this.kPort = Math.floor(a * 100) / 100; port.style.fontSize = `${this.kPort}em`; } };
    ajusta();
    // si el estudio de la viñeta queda en una raya (hoja pequeña), se quita y se vuelve a medir: mejor nada que una mancha
    const vin = port && $(".p-vin", port);
    if (vin && vin.complete && vin.naturalHeight > 0 && vin.offsetHeight < Math.max(28, M.ph * 0.085)) { vin.remove(); this.sinVin = true; ajusta(); }
    sonda.remove();
  }
  // portadilla de la sección (página izquierda del primer pliego; con una sola página, a la derecha)
  portadilla(lado = "verso") {
    const M = this.M, l = this.st.l, mg = M.mg;
    const nv = NIVELES.find((x) => x.id === l.nivel) || { numeral: "", nombre: "" };
    const [iz, de] = lado === "verso" ? [mg.me, mg.mi] : [mg.mi, mg.me], px = (x) => `${(x * M.em).toFixed(1)}px`;
    // márgenes en px (no dependen del cuerpo de la portadilla, que se reduce si la hoja es pequeña: medirPortadilla)
    return `<div class="pg ${lado} portadilla"><div class="port" style="left:${px(iz)};right:${px(de)};top:${px(mg.mt * 0.9)};bottom:${px(mg.mb)};font-size:${this.kPort || 1}em">
      <p class="p-nivel"><span>Estación ${esc(nv.numeral)}</span><span>${esc(nv.nombre)}</span></p>
      <p class="p-lam">Lámina ${esc(l.numeral)}</p>
      <div class="sep">${SVG.sep}</div>
      <h2 class="p-tit">${esc(l.titulo)}</h2>
      <p class="p-tema">${esc(l.tema)}</p>
      ${l.soloLibro ? this.lemaHtml(l) : this.sinVin ? "" : `<img class="p-vin" src="${BASE}margen/${estudioDe(l)}.webp" alt="" decoding="sync">`}
      <p class="p-ord">Lámina ${esc(l.ordinal)} de dieciséis</p></div></div>`;
  }
  // láminas sin pliego (soloLibro): la portadilla no lleva imagen; en su lugar, el lema de Hogle en cursiva entre dos filetes de tinta
  lemaHtml(l) { return `<blockquote class="p-lema"><p>«${esc(l.lema)}»</p><footer>Hogle</footer></blockquote>`; }
  // una página: 0 la portadilla; de 1 a N el texto; N+1 el colofón (doble página: si N es par; una página: si el remate
  // no cabe al pie de la última); si no, en blanco. Las imágenes se pintan ya descodificadas (decoding=sync): al cambiar
  // de página no hay un fotograma sin la capitular o sin el estudio de la portadilla.
  pagina(n, lado) {
    const M = this.M, l = this.st.l, mg = M.mg, em = M.em;
    if (n === 0) return this.portadilla(lado);
    if (!(n > 0) || n > this.N) {
      if (n === this.N + 1 && this.colofon) {
        return `<div class="pg ${lado} colofon"><div class="col">${this.remateHtml(l)}</div></div>`;
      }
      return `<div class="pg ${lado}"></div>`;
    }
    const verso = lado === "verso";
    const izq = verso ? mg.me : mg.mi, der = verso ? mg.mi : mg.me;
    const cc = this.cabeceras(), tituloCab = verso ? cc.verso : cc.recto, apretada = verso ? cc.vA : cc.rA;
    const cab = `<div class="pg-cab${apretada ? " apretada" : ""}" style="left:${izq}em;right:${der}em">${verso ? `<span class="n">${n}</span><span class="t">${esc(tituloCab)}</span>` : `<span class="t">${esc(tituloCab)}</span><span class="n">${n}</span>`}</div>`;
    let remate = "";
    // al pie de la última página, si cabe: florón, «Fin de la lámina» y el sello para seguir el recorrido (en la doble
    // página, con un número par de páginas, todo eso va en el colofón de la página siguiente)
    if (n === this.N && (M.doble ? this.N % 2 === 1 : true) && this.remateCabe) {
      remate = `<div class="remate-fin" style="left:${izq}em;right:${der}em;top:${(mg.mt * em + M.th - this.libre + 0.8 * em).toFixed(0)}px;bottom:${(mg.mb * em * 0.55).toFixed(0)}px">${this.remateHtml(l)}</div>`;
    }
    return `<div class="pg ${lado}" data-n="${n}">${cab}<div class="pg-txt" style="left:${izq}em;top:${mg.mt}em;width:${M.tw}px;height:${M.th}px"><div class="flujo" style="${this.flujoEstilo};transform:translateX(${-(n - 1) * this.paso}px)">${this.flujo}</div></div>${remate}</div>`;
  }
  // cabecera viva (una vez por montaje): en el recto el título y en el verso la lámina con su lugar; se mide con el lienzo
  // en la letra de la cabecera (versalitas espaciadas). Si el título no cabe ni apretado, el recto lleva el lugar y el
  // verso solo la lámina: nunca un título cortado con puntos suspensivos.
  cabeceras() {
    const M = this.M, l = this.st.l;
    if (this._cab && this._cab.M === M) return this._cab;
    const nv = NIVELES.find((x) => x.id === l.nivel), sitio = nv ? nv.nombre.split(" · ").pop() : "";
    const dlg = $(".libro-dlg", this.raiz), cs = getComputedStyle(dlg);
    const fam = (cs.getPropertyValue("--f-cap") || "serif").trim(), fs = (M.bajo ? 0.86 : 0.76) * M.em; // (codice.css: .pg-cab y .hoja-chica)
    const cx = (this._cx ||= document.createElement("canvas").getContext("2d"));
    cx.font = `700 ${fs}px ${fam}`;
    const ancho = (t, ls) => cx.measureText(t.toUpperCase()).width + [...t].length * ls * fs;
    const num = 1.3 * fs * 1.2 + 0.7 * fs; // el folio (dos cifras) y el espacio entre los dos
    const cabe = (t) => (ancho(t, 0.16) + num <= M.tw ? 1 : ancho(t, 0.03) + num - 0.4 * fs <= M.tw ? 2 : 0);
    const lam = `Lámina ${l.numeral}`, conSitio = sitio ? `${lam} · ${sitio}` : lam;
    let recto = l.titulo, rc = cabe(recto);
    if (!rc && sitio) { recto = sitio; rc = cabe(recto); }
    if (!rc) { recto = lam; rc = cabe(recto) || 2; }
    let verso = recto !== l.titulo ? lam : conSitio, vc = cabe(verso);
    if (!vc) { verso = lam; vc = cabe(verso) || 2; }
    return (this._cab = { M, recto, verso, rA: rc === 2, vA: vc === 2 });
  }
  // vista v: en la doble página, el pliego v (izquierda 2v, derecha 2v+1); con una sola página, la página v, a la derecha
  // del lomo (la mitad izquierda del cuaderno queda fuera de la vista y en blanco)
  paginasDe(v) { return this.M.doble ? { izq: 2 * v, der: 2 * v + 1 } : { izq: -1, der: v }; }
  pintarVista(v) {
    const dlg = $(".libro-dlg", this.raiz); if (!dlg || !this.L) return;
    const pp = this.paginasDe(v);
    this.L.v = v; this.L.sp = v; this.st.pag = v;
    this.pintarDer(pp.der); this.pintarIzq(pp.izq);
    this.mandos(v);
  }
  // folio y mandos de la vista v (cambian en cuanto se pide la hoja: el lector sabe adónde va)
  mandos(v) {
    const dlg = $(".libro-dlg", this.raiz); if (!dlg) return;
    const N = this.N;
    const fo = $(".lib-folio", dlg);
    if (fo) {
      const nom = (p) => (p === 0 ? "Portadilla" : p > N ? "Fin" : null);
      if (this.M.doble) {
        const a = 2 * v, b = 2 * v + 1;
        fo.innerHTML = a === 0 ? `Pág. <b>1</b> de ${N}` : a > N ? `<b>Fin</b> · ${N} págs.` : b > N ? `Pág. <b>${a}</b> de ${N} · fin` : `Págs. <b>${a}–${b}</b> de ${N}`;
      } else {
        fo.innerHTML = nom(v) ? `<b>${nom(v)}</b>${v === 0 ? ` · ${N} págs.` : ""}` : `Pág. <b>${v}</b> de ${N}`;
      }
    }
    const ant = $(".lib-ant", dlg), sig = $(".lib-sig", dlg);
    const foco = document.activeElement;
    if (ant) ant.disabled = v <= 0;
    if (sig) sig.disabled = v >= this.nVistas - 1;
    if (foco && foco.disabled) (foco === sig ? ant : sig || dlg).focus({ preventScroll: true });
    const sd = $(".pg-sitio.der", dlg); if (sd) sd.classList.toggle("ultima", v >= this.nVistas - 1);
  }
  // (una página que ya muestra lo que se pide no se vuelve a construir: así el final de un giro no repinta nada visible)
  pintarDer(n) { const s = $(".libro-dlg .pg-sitio.der", this.raiz); if (s && s.dataset.pag !== String(n)) { s.innerHTML = this.pagina(n, "recto"); s.dataset.pag = String(n); } }
  pintarIzq(n) { const s = $(".libro-dlg .pg-sitio.izq", this.raiz); if (s && s.dataset.pag !== String(n)) { s.innerHTML = this.pagina(n, "verso"); s.dataset.pag = String(n); } }
  // variables de geometría del cuaderno (px) en el diálogo
  aplicarMedidas() {
    const M = this.M, dlg = $(".libro-dlg", this.raiz);
    const v = { "--pw": M.pw, "--ph": M.ph, "--o": M.o, "--W": M.W, "--H": M.H, "--t": M.t, "--D": M.D, "--dL": M.dL, "--dR": M.dR, "--x0": M.x0, "--y0": M.y0,
      "--persp": M.P, "--oy": M.oy, "--persp-hoja": M.Ph, "--cola": M.cola };
    for (const k in v) dlg.style.setProperty(k, `${v[k]}px`);
    dlg.style.fontSize = `${M.em}px`;
    dlg.classList.toggle("movil", !M.doble); dlg.classList.toggle("bajo", !!M.bajo); dlg.classList.toggle("lado", !!M.lado); dlg.classList.toggle("estrecho", !!M.estrecho);
    dlg.classList.toggle("hoja-chica", !!M.bajo);
    dlg.classList.toggle("angosto", !!M.angosto); dlg.style.setProperty("--ra", `${M.rancho}px`); dlg.style.setProperty("--rl", `${M.rl}px`); dlg.style.setProperty("--rr", `${M.rr}px`);
    const barra = $(".lib-barra", dlg); barra.style.top = M.lado ? "" : `${M.barY}px`; barra.style.fontSize = `${M.bajo ? 14 : Math.max(16, Math.min(20, M.em * 0.9)).toFixed(1)}px`;
  }
  piezas() {
    const dlg = $(".libro-dlg", this.raiz), q = (s) => $(s, dlg);
    return { mueve: q(".mueve"), tapa: q(".tapa"), pDD: q(".pila.der.del"), pDI: q(".pila.der.inf"), pDS: q(".pila.der.sup"), pID: q(".pila.izq.del"),
      pII: q(".pila.izq.inf"), pIS: q(".pila.izq.sup"), cabS: q(".cabezada.sup"), cabI: q(".cabezada.inf"), sombra: q(".sombra-tapa"), luzF: q(".tapa-frente .luz"),
      luzI: q(".luz-izq"), suelo: q(".libro-suelo"), escena: q(".escena"), velo: $(".velo", this.raiz), barra: q(".lib-barra") };
  }

  // ---------------------------------------------------------------- el estado de todas las piezas para unos parámetros
  // q = { pose, th (giro de la tapa, 0 cerrado – 180 abierto), fan (0–1), cab, escena, velo, barra }
  cuadro(q) {
    const M = this.M, th = q.th, c = Math.cos(th * RAD), s = Math.sin(th * RAD);
    const fR = M.fanR * q.fan, fL = M.fanL * q.fan;
    // sombra de la tapa (con su bloque) sobre la página 1: de la luz de la izquierda, hasta x = W cos θ + W sen θ · k
    const xs = M.W * c + (M.W * s + (M.dL + M.t) * Math.max(0, c)) * KSOMBRA, E = M.pw * 0.22;
    const aS = th < 0.5 ? 0 : (0.56 - 0.22 * sat(th / 115)) * sat(xs / (M.pw * 0.18));
    // luz: la tapa mira arriba a la izquierda mientras sube (se aclara un poco y luego se oscurece); la página izquierda,
    // al revés, se ilumina al tumbarse
    // normales (marco de .mueve): tapa (−sen θ, 0, cos θ); página izquierda (sen θ, 0, −cos θ)
    const luzF = th >= 90 ? 0.62 : Math.max(0, Math.min(0.62, 0.7 * (1 - (LUZ[0] * -s + LUZ[2] * c) / I0)));
    const luzI = th <= 90 ? 0.7 : Math.max(0, Math.min(0.7, 0.75 * (1 - (LUZ[0] * s - LUZ[2] * c) / I0)));
    const sue = this.sombraMesa(q);
    return {
      mueve: { transform: poseCss(q.pose) },
      tapa: { transform: `rotateY(${f3(-th)}deg)` },
      pDD: { transform: `rotateY(${f3(90 - fR)}deg)` }, pDI: { transform: `rotateX(${f3(fR - 90)}deg)` }, pDS: { transform: `rotateX(${f3(90 - fR)}deg)` },
      pID: { transform: `rotateY(${f3(90 + fL)}deg)` }, pII: { transform: `rotateX(${f3(-(90 + fL))}deg)` }, pIS: { transform: `rotateX(${f3(90 + fL)}deg)` },
      cabS: { opacity: f3(q.cab) }, cabI: { opacity: f3(q.cab) },
      sombra: { transform: `translateX(${f2(xs - M.pw - E / 2)}px)`, opacity: f3(aS) },
      luzF: { opacity: f3(luzF) }, luzI: { opacity: f3(luzI) },
      suelo: { transform: `translate(${f2(sue.x)}px,${f2(sue.y)}px) scale(${f4(sue.sx)},${f4(sue.sy)})`, opacity: f3(q.escena) },
      escena: { opacity: f3(q.escena) }, velo: { opacity: f3(q.velo) }, barra: { opacity: f3(q.barra) },
    };
  }
  // matriz de pantalla (relativa a .camara) para una pose
  matriz(pose) { return perspMat(this.M.P, this.M.W, this.M.oy).multiplySelf(poseMat(pose)); }
  // huella del cuaderno en la mesa (z del fondo) → sombra: centro y escala respecto a su caja (2W × H)
  sombraMesa(q) {
    const M = this.M, m = this.matriz(q.pose), z = -(M.dR + M.t);
    const xa = Math.min(M.W, M.W + M.W * Math.cos(q.th * RAD));
    const pts = [[xa, 0], [2 * M.W, 0], [xa, M.H], [2 * M.W, M.H]].map(([x, y]) => proy(m, x, y, z));
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys);
    return { x: (bx0 + bx1) / 2 - M.W + M.W * 0.012, y: (by0 + by1) / 2 - M.H / 2 + M.H * 0.018, sx: Math.max(0.05, (bx1 - bx0) / (2 * M.W)), sy: Math.max(0.05, (by1 - by0) / M.H) };
  }
  // la mayor escala (≤ pose.s) con la que el cuaderno cabe en la pantalla; hx: encajar en horizontal; hy: en vertical
  encaje(q, hx, hy, conTapaX) {
    const M = this.M, base = M.x0, top = M.y0;
    const pz = -(M.dR + M.t), tz = M.dL + M.t;
    const cola = [M.W + M.em * 0.6, M.H + M.cola * 0.8, 0];
    const cabe = (s) => {
      const pose = { ...q.pose, s }, m = this.matriz(pose);
      const mt = m.multiply(new DOMMatrix().translateSelf(M.W, 0, 0).rotateAxisAngleSelf(0, 1, 0, -q.th));
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      const mete = (p, cuentaX) => { const X = p[0] + base, Y = p[1] + top; if (cuentaX) { x0 = Math.min(x0, X); x1 = Math.max(x1, X); } y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); };
      for (const x of [M.W, 2 * M.W]) for (const y of [0, M.H]) for (const z of [pz, 0]) mete(proy(m, x, y, z), true);
      mete(proy(m, ...cola), true);
      for (const x of [0, M.W]) for (const y of [0, M.H]) for (const z of [0, tz]) mete(proy(mt, x, y, z), conTapaX);
      const mx = M.doble ? M.g : 4;
      return (!hx || (x0 >= mx && x1 <= M.vw - mx)) && (!hy || (y0 >= M.g * 0.6 && y1 <= M.vh - M.g * 0.6));
    };
    if (cabe(q.pose.s)) return q.pose.s;
    let a = 0.3, b = q.pose.s;
    for (let i = 0; i < 14; i++) { const mid = (a + b) / 2; if (cabe(mid)) a = mid; else b = mid; }
    return a;
  }
  // anima una lista de parámetros (uno por fotograma) y devuelve las animaciones
  animarLista(lista, T, encajar) { return this.animarFrames(this.framesDe(lista, encajar), T); }
  // los fotogramas (estilos de cada pieza) de una lista de parámetros; con encajar, la escala para que quepa, suavizada
  // en el tiempo (mínimo y media en ventanas: nunca pasa de lo que cabe)
  framesDe(lista, encajar) {
    const P = this.piezas();
    if (encajar) {
      const sf = lista.map((q, i) => this.encaje(q, ...encajar(q, i / (lista.length - 1))));
      const w = 4, n = sf.length;
      const m1 = sf.map((_, i) => Math.min(...sf.slice(Math.max(0, i - w), Math.min(n, i + w + 1))));
      const m2 = m1.map((_, i) => { const tr = m1.slice(Math.max(0, i - w), Math.min(n, i + w + 1)); return tr.reduce((a, b) => a + b, 0) / tr.length; });
      lista.forEach((q, i) => { q.pose = { ...q.pose, s: Math.min(sf[i], m2[i]) }; });
    }
    const fr = {}; for (const k in P) fr[k] = [];
    for (const q of lista) { const c = this.cuadro(q); for (const k in P) fr[k].push(c[k]); }
    return fr;
  }
  animarFrames(fr, T) {
    const P = this.piezas(), o = { duration: T, easing: "linear", fill: "both" };
    return Object.keys(P).filter((k) => P[k]).map((k) => P[k].animate(fr[k], o));
  }
  // el cuaderno abierto y quieto en la vista v (los mismos valores que el último fotograma de la apertura)
  posarAbierto(v) {
    const P = this.piezas(), c = this.cuadro(this.qReposo(v));
    for (const k in P) if (P[k]) Object.assign(P[k].style, c[k]);
    this.L.estado = "abierto";
    $(".libro-dlg", this.raiz).classList.add("listo");
    this.prepararGirosLuego();
  }
  qReposo(v) {
    const M = this.M;
    return { pose: { tx: 0, ty: 0, rx: 0, ry: 0, rz: 0, s: 1, px: M.W, py: M.H / 2 }, th: 180, fan: 1, cab: 1, escena: 1, velo: 1, barra: 1 };
  }
  async abrirLibro() {
    if (!this.st.abierta || this.L || this.zoom) return;
    const l = this.st.l, gen = this.gen;
    if (l.soloLibro) { const lm = $(".lam", this.raiz); if (lm) lm.classList.add("solo"); } // (vuelve del modo explica: de nuevo sin pliego)
    if (this.capas) this.capas.parar();
    const ev = $(".ex-v", this.raiz); if (ev) { this.exQuiere = false; ev.pause(); }
    const L0 = (this.L = { v: 0, sp: 0, estado: "abriendo", anims: [] });
    const sigue = () => gen === this.gen && this.L === L0 && L0.estado === "abriendo";
    await fuentes();
    if (!sigue()) return;
    await this.recursosLibro(l);
    if (!sigue()) return;
    // el cuaderno ya montado y maquetado (oculto) en un rato libre, si las medidas no han cambiado; si no, se monta ahora
    const pre = this.preLibro(); this.pre = null; clearTimeout(this.tPre);
    if (!pre) this.montarLibro(l);
    const dlg = $(".libro-dlg", this.raiz);
    this.pintarVista(0);
    const lam = $(".lam", this.raiz); lam.inert = true; lam.setAttribute("aria-hidden", "true");
    // a partir de aquí, en la misma tarea: se enseña y las animaciones (con fill) fijan ya el primer fotograma
    if (quieto()) { this.posarAbierto(0); dlg.hidden = false; dlg.classList.remove("pre"); this.raiz.classList.add("libro-on"); this.fundido(true); return; }
    const anims = this.animarFrames((pre && pre.fr) || this.framesApertura(), this.M.doble ? 2300 : 2100);
    dlg.hidden = false; dlg.classList.remove("pre"); this.raiz.classList.add("libro-on");
    L0.anims = anims;
    anims[0].onfinish = () => {
      if (this.L !== L0) return;
      this.posarAbierto(L0.v);
      anims.forEach((a) => a.cancel());
      L0.anims = [];
      this.focoLibro();
    };
  }
  // el cuaderno montado de antemano (oculto: visibility:hidden, así queda maquetado) cuando la lámina lleva un rato abierta
  // y el navegador está libre; abrirlo entonces solo cuesta pintarlo (antes, montar y paginar en el clic retrasaba la
  // apertura y daba tirones en sus primeros fotogramas)
  premontarLuego() {
    clearTimeout(this.tPre);
    if (!this.st.abierta) return;
    const gen = this.gen, ric = window.requestIdleCallback || ((f) => setTimeout(f, 200));
    this.tPre = setTimeout(() => ric(() => this.premontar(gen), { timeout: 2000 }), 700);
  }
  async premontar(gen) {
    const vale = () => gen === this.gen && this.st.abierta && !this.L && !this.zoom;
    if (!vale()) return;
    const dlg = $(".libro-dlg", this.raiz); if (!dlg || this.preLibro()) return;
    await this.recursosLibro(this.st.l);
    if (!vale() || this.preLibro()) return;
    this.montarLibro(this.st.l);
    const pp = this.paginasDe(0); this.pintarDer(pp.der); this.pintarIzq(pp.izq);
    // las poses de la apertura (con la escala que cabe en cada fotograma) también se calculan ahora
    this.pre = { vw: this.M.vw, vh: this.M.vh, montaje: this.montaje, fr: this.framesApertura() };
    dlg.classList.add("pre"); dlg.hidden = false;
  }
  // todo lo que se va a ver, descodificado ANTES de enseñar el cuaderno (si no, salían uno o dos fotogramas sueltos)
  recursosLibro(l) {
    const caps = /^([«"“]?)(.)/.exec(l.exham); const capP = caps && !caps[1] && CAPS[caps[2]] ? [`cap/${caps[2]}.webp`] : [];
    return Promise.race([Promise.all([...RECURSOS_LIBRO, "papel.jpg", `margen/${estudioDe(l)}.webp`, ...capP].map((f) => descodificar(BASE + f))), new Promise((r) => setTimeout(r, 900))]);
  }
  preLibro() {
    const p = this.pre, dlg = $(".libro-dlg", this.raiz);
    const vw = this.raiz.clientWidth || innerWidth, vh = this.raiz.clientHeight || innerHeight;
    return p && dlg && p.montaje === this.montaje && p.vw === vw && p.vh === vh && $(".escena", dlg) ? p : null;
  }
  montarLibro(l) {
    const dlg = $(".libro-dlg", this.raiz);
    this.montaje = (this.montaje || 0) + 1; this.pre = null;
    this.M = this.medidasLibro();
    dlg.innerHTML = this.plantillaLibro(l);
    this.aplicarMedidas();
    this.medirPortadilla();
    this.paginar();
    $(".sr", dlg).innerHTML = this.srHtml(l);
    this.cablearMesa(dlg);
  }
  fundido(entra) {
    const dlg = $(".libro-dlg", this.raiz), velo = $(".velo", this.raiz);
    const o = { duration: 240, easing: "ease-out", fill: "both" };
    const a = [velo.animate([{ opacity: entra ? 0 : 1 }, { opacity: entra ? 1 : 0 }], o), $(".libro-mesa", dlg).animate([{ opacity: entra ? 0 : 1 }, { opacity: entra ? 1 : 0 }], o),
      $(".lib-barra", dlg).animate([{ opacity: entra ? 0 : 1 }, { opacity: entra ? 1 : 0 }], o)];
    if (entra) { this.L.anims = a; a[0].onfinish = () => { velo.style.opacity = "1"; a.forEach((x) => x.cancel()); if (this.L) this.L.anims = []; this.focoLibro(); }; }
    return a[0];
  }
  focoLibro() { const dlg = $(".libro-dlg", this.raiz); if (dlg && !dlg.hidden) dlg.focus({ preventScroll: true }); }

  // ---------------------------------------------------------------- la apertura: llega cerrado, se presenta y se abre por la cinta
  framesApertura() {
    const M = this.M, n = 92;
    const PX = 1.5 * M.W, PY = M.H / 2;
    const P0 = { tx: M.txC, ty: M.vh * 0.92, rx: 40, ry: 28, rz: -9, s: 0.86, px: PX, py: PY };
    const P1 = { tx: M.txC, ty: 0, rx: 17, ry: -17, rz: -2, s: 0.95, px: PX, py: PY };
    const PR = this.qReposo(0).pose;
    const lista = [];
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      let pose;
      if (u < 0.3) { // sube enseñando el lomo; ya en pantalla gira hasta enseñar el canto de las hojas
        const a = outCubic(tramo(u, 0, 0.24)), r = inOutSine(tramo(u, 0.06, 0.3));
        pose = { ...mezcla(P0, P1, a), ry: lerp(P0.ry, P1.ry, r), rz: lerp(P0.rz, P1.rz, r) };
      } else pose = mezcla(P1, PR, inOutCubic(tramo(u, 0.31, 0.86)));
      if (u > 0.24 && u < 0.33) pose = { ...pose, ty: pose.ty + 2 * Math.sin(Math.PI * tramo(u, 0.24, 0.33)) };
      // la tapa con su bloque: se levanta despacio, pasa la vertical y cae cada vez más deprisa; rebota dos veces
      let th = 0;
      if (u >= 0.31 && u < 0.8) { const x = tramo(u, 0.31, 0.8); th = 180 * (0.36 * x + 0.64 * (1 - Math.cos(x * Math.PI / 2))); }
      else if (u >= 0.8) th = 180 - rebote(tramo(u, 0.8, 0.95), 3.2);
      if (u > 0.8) pose = { ...pose, ty: pose.ty + 1.8 * Math.sin(Math.PI * tramo(u, 0.8, 0.88)) };
      lista.push({ pose, th, fan: inOutSine(tramo(u, 0.82, 0.97)), cab: tramo(th, 158, 178),
        escena: sat(u / 0.03), velo: sat(u / 0.2), barra: tramo(u, 0.86, 1) });
    }
    // en la doble página cabe siempre entero; en el teléfono, en horizontal solo el cuaderno cerrado (abierto se ve una página
    // y la otra queda fuera de cuadro, como en la vista de cámara); en vertical, desde que ha llegado
    return this.framesDe(lista, (q, u) => [M.doble || q.th < 25, u > 0.24, true]);
  }
  // ---------------------------------------------------------------- cerrar el cuaderno: la tapa vuelve con su bloque, se retira
  cerrarLibro() {
    const L = this.L; if (!L || L.estado === "cerrando") return;
    const dlg = $(".libro-dlg", this.raiz), velo = $(".velo", this.raiz);
    if (!dlg || !$(".escena", dlg) || dlg.hidden || dlg.classList.contains("pre")) { // aún no se enseñaba (Esc justo después de L)
      this.L = null; if (dlg) { dlg.hidden = true; dlg.innerHTML = ""; dlg.removeAttribute("style"); dlg.classList.remove("pre"); }
      this.pre = null; this.premontarLuego();
      this.raiz.classList.remove("libro-on");
      const lam = $(".lam", this.raiz); if (lam) { lam.inert = false; lam.removeAttribute("aria-hidden"); }
      if (this.st.l && this.st.l.soloLibro) { this.salidaSolo(); return; }
      if (this.st.abierta && this.st.modo !== "explica" && this.capas) this.capas.iniciar();
      return;
    }
    this.terminarGiro();
    if (L.estado === "abriendo") { this.posarAbierto(L.v); L.anims.forEach((a) => { try { a.cancel(); } catch (_) {} }); L.anims = []; }
    L.estado = "cerrando";
    dlg.classList.remove("listo");
    const fin = () => {
      if (this.L !== L) return;
      this.L = null;
      dlg.hidden = true; dlg.innerHTML = ""; dlg.removeAttribute("style"); dlg.classList.remove("pre");
      velo.getAnimations().forEach((a) => a.cancel()); velo.style.opacity = "0";
      this.raiz.classList.remove("libro-on");
      if (this.st.l && this.st.l.soloLibro) { this.salidaSolo(); return; } // sin pliego al que volver: se cierra la lámina entera
      const lam = $(".lam", this.raiz); if (lam) { lam.inert = false; lam.removeAttribute("aria-hidden"); }
      if (this.st.abierta && this.st.modo !== "explica" && this.capas) this.capas.iniciar();
      const b = $(".lam .b-libro", this.raiz); if (b) b.focus({ preventScroll: true });
      this.premontarLuego();
    };
    if (quieto()) { this.raiz.classList.remove("libro-on"); const a = this.fundido(false); a.onfinish = fin; L.anims = [a]; return; }
    const M = this.M, n = 66, T = 1500;
    const PX = 1.5 * M.W, PY = M.H / 2, PA = this.qReposo(L.v).pose;
    const PB = { tx: M.txC, ty: 0, rx: 13, ry: -13, rz: -2, s: 0.95, px: PX, py: PY };
    const PC = { tx: M.txC, ty: M.vh * 0.95, rx: 36, ry: 22, rz: -8, s: 0.86, px: PX, py: PY };
    const lista = [];
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      let th;
      if (u < 0.08) th = 180;
      else if (u < 0.6) th = 180 * Math.cos(tramo(u, 0.08, 0.6) * Math.PI / 2); // se levanta despacio y cae sobre el bloque
      else th = rebote(tramo(u, 0.6, 0.7), 2.4);
      const pose = u < 0.66 ? mezcla(PA, PB, inOutCubic(tramo(u, 0.1, 0.6))) : mezcla(PB, PC, inCubic(tramo(u, 0.7, 1)));
      lista.push({ pose, th, fan: 1 - tramo(u, 0, 0.14), cab: 1 - tramo(u, 0, 0.08),
        escena: 1 - tramo(u, 0.95, 1), velo: 1 - tramo(u, 0.62, 1), barra: 1 - tramo(u, 0, 0.1) });
    }
    const anims = this.animarLista(lista, T, (q, u) => [M.doble || q.th < 25, u < 0.72, true]);
    L.anims = anims;
    anims[0].onfinish = fin;
  }

  // láminas soloLibro: al cerrar el cuaderno se cierra la lámina, salvo que se pidiera la explicación animada: entonces el pliego
  // aparece ya en modo explica (el grabado repetido nunca se ve: .plancha.explica lo oculta antes de quitar .solo)
  salidaSolo() {
    if (this.alSalir !== "explica") { this.onCerrar(); return; }
    this.alSalir = null;
    const lam = $(".lam", this.raiz); if (!lam || !this.st.abierta) return;
    this.ponerModo("explica");
    lam.classList.remove("solo"); lam.inert = false; lam.removeAttribute("aria-hidden");
    if (!quieto()) lam.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
    const b = $(".b-explica", lam); if (b) b.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- pasar la hoja (el cuaderno no se mueve: gira la hoja)
  // Doble página: hacia delante, la hoja de la derecha (frente 2s+1, dorso 2s+2) gira sobre el lomo y descubre la 2s+3;
  // hacia atrás, la de la izquierda vuelve. Una sola página: la página gira sobre su lomo y se va (su dorso, papel), y
  // debajo queda la siguiente; hacia atrás, la anterior vuelve sobre ella. Sin parpadeo: la hoja se pone encima de su
  // página idéntica y se deja pintar DOS fotogramas antes de cambiar la página de debajo y echar a girar; al terminar, se
  // pinta el estado final debajo de la hoja quieta y se espera otros dos fotogramas antes de quitarla.
  ir(v) {
    const L = this.L; if (!L || L.estado !== "abierto") return;
    this.terminarGiro();
    const dlg = $(".libro-dlg", this.raiz), v0 = L.v;
    if (v < 0 || v >= this.nVistas || v === v0) return;
    if (quieto() || Math.abs(v - v0) > 1) { // saltos largos (Inicio, Fin) y movimiento reducido: sin hoja que gire
      this.quitarGiros();
      this.pintarVista(v);
      if (!quieto()) $$(".pg-sitio", dlg).forEach((s) => s.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 220, easing: "ease-out" }));
      this.prepararGirosLuego();
      return;
    }
    const dir = v > v0 ? 1 : -1;
    L.v = v; L.sp = v; this.st.pag = v; this.mandos(v);
    // la hoja ya montada (y maquetada, oculta) en un rato libre; si no la hay, se monta ahora
    const set = this.tomarGiro(v0, dir) || this.construirGiro(v0, dir);
    this.animarHoja(set, this.contenidoGiro(v0, dir).debajo, () => this.pintarVista(v));
  }
  girar(dir) { if (this.L) this.ir(this.L.v + dir); }
  // qué lleva la hoja que pasa desde la vista v0 en el sentido dir: su frente, su dorso y lo que queda debajo
  // Doble página: hacia delante, la hoja de la derecha (frente 2s+1, dorso 2s+2) gira sobre el lomo y descubre la 2s+3;
  // hacia atrás, la de la izquierda vuelve. Una sola página: la página gira sobre su lomo y se va (su dorso, papel), y
  // debajo queda la siguiente; hacia atrás, la anterior vuelve sobre ella.
  contenidoGiro(v0, dir) {
    const M = this.M, pg = (n, lado) => this.pagina(n, lado), papel = `<div class="pg verso"></div>`;
    if (M.doble) {
      const s = v0;
      return dir > 0 ? { frente: () => pg(2 * s + 1, "recto"), dorso: () => pg(2 * s + 2, "verso"), debajo: () => this.pintarDer(2 * s + 3) }
        : { frente: () => pg(2 * s - 1, "recto"), dorso: () => pg(2 * s, "verso"), debajo: () => this.pintarIzq(2 * s - 2) };
    }
    return dir > 0 ? { frente: () => pg(v0, "recto"), dorso: () => papel, debajo: () => this.pintarDer(v0 + 1) }
      : { frente: () => pg(v0 - 1, "recto"), dorso: () => papel, debajo: null };
  }
  // termina en el acto la hoja en curso: su final se aplica ya (con un segundo clic, el giro siguiente empieza en limpio)
  terminarGiro() {
    const g = this.giro; if (!g) return;
    this.giro = null;
    if (!g.hecho) { g.hecho = true; g.anims.forEach((a) => { a.onfinish = null; a.oncancel = null; try { a.cancel(); } catch (_) {} }); g.alFinal(); }
    this.quitarGiros();
    this.prepararGirosLuego();
  }
  // ---------------------------------------------------------------- la hoja que pasa, preparada de antemano
  // Cada hoja (sus cinco tramos, cada uno con su alma y una copia del frente y otra del dorso) se monta y se maqueta OCULTA
  // (opacidad 0, inerte, pero ya rasterizada) en un rato libre, con sus animaciones ya creadas y en pausa, para la hoja siguiente y la anterior.
  // Al pedir la hoja solo hay que enseñarla y echarla a andar: antes, montar 24 copias de la página en el mismo clic
  // retrasaba el primer movimiento 100–250 ms.
  quitarGiros(salvo) {
    const escG = $(".libro-dlg .giro-escena", this.raiz); if (!escG) return;
    for (const s of [...escG.children]) if (s !== salvo) { (s._anims || []).forEach((a) => { try { a.cancel(); } catch (_) {} }); s.remove(); }
  }
  tomarGiro(v0, dir) {
    const escG = $(".libro-dlg .giro-escena", this.raiz); if (!escG) return null;
    const set = [...escG.children].find((s) => s.dataset.k === `${this.montaje}:${v0}:${dir}`) || null;
    this.quitarGiros(set);
    return set;
  }
  prepararGirosLuego() {
    clearTimeout(this.tGiros);
    if (quieto() || !this.L) return;
    const L = this.L, ric = window.requestIdleCallback || ((f) => setTimeout(f, 60));
    const uno = () => {
      if (this.L !== L || L.estado !== "abierto" || this.giro) return;
      const escG = $(".libro-dlg .giro-escena", this.raiz); if (!escG) return;
      const v = L.v, falta = [1, -1].find((d) => v + d >= 0 && v + d < this.nVistas && ![...escG.children].some((s) => s.dataset.k === `${this.montaje}:${v}:${d}`));
      if (falta === undefined) return;
      this.construirGiro(v, falta);
      this.tGiros = setTimeout(() => ric(uno, { timeout: 900 }), 30);
    };
    this.tGiros = setTimeout(() => ric(uno, { timeout: 900 }), 120);
  }
  // los fotogramas de la hoja (solo números: dependen del sentido y de las medidas), una vez por montaje
  framesHoja(dir) {
    // cinco tramos: con diez o doce, las juntas y las 24 caras pesaban (y en Safari cada junta era un sitio más donde abrirse)
    const M = this.M, K = 5, pw = M.pw, n = 48, clave = `${this.montaje}:${dir}`, ov = Math.max(3, Math.round(pw * 0.008));
    if (this._fh && this._fh[clave]) return this._fh[clave];
    const ws = []; let acc = 0;
    for (let k = 0; k < K; k++) { const w = k < K - 1 ? Math.round(pw / K) : pw - acc; ws.push(w); acc += w; }
    const fs = ws.map(() => []), luces = ws.map(() => ({ f: [[], [], []], b: [[], [], []] })), sD = [], sI = [];
    // luz lineal exacta de una cara entre su borde izquierdo (A) y el derecho (B): una capa uniforme con el mínimo y UN
    // degradado con lo que falta
    const tres = (A, B) => { const m = Math.min(A, B), r = (X) => 1 - (1 - X) / (1 - m); return [m, r(A), r(B)]; };
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const al = formaHoja(dir > 0 ? u : 1 - u, K);
      ws.forEach((_, k) => fs[k].push({ transform: `rotateY(${f3(k ? al[k] - al[k - 1] : al[0])}deg)` }));
      const junta = (j) => (j === 0 ? al[0] : j === K ? al[K - 1] : (al[j - 1] + al[j]) / 2);
      // cada cara pasa ov px del borde de su tramo (solape con el siguiente): su luz se prolonga en línea recta hasta allí
      ws.forEach((w, k) => {
        const ja = junta(k), jb = junta(k + 1), e = k < K - 1 ? ov / w : 0, lin = (A, B) => Math.max(0, Math.min(0.6, B + (B - A) * e));
        const fA = oscuro(ja, false), fB = oscuro(jb, false), bA = oscuro(ja, true), bB = oscuro(jb, true);
        tres(fA, lin(fA, fB)).forEach((x, j) => luces[k].f[j].push({ opacity: f3(x) }));
        tres(lin(bA, bB), bA).forEach((x, j) => luces[k].b[j].push({ opacity: f3(x) }));
      });
      // sombra de la hoja sobre las páginas de debajo: la luz viene de la izquierda y de delante, la sombra cae a la
      // derecha de cada punto, más larga cuanto más alta va la hoja; se aclara cuando la hoja se aleja de la página
      let x = 0, z = 0, smin = 0, smax = 0, zsum = 0;
      for (let k = 0; k < K; k++) { x += ws[k] * Math.cos(al[k] * RAD); z -= ws[k] * Math.sin(al[k] * RAD); const xs = x + z * KSOMBRA; smin = Math.min(smin, xs); smax = Math.max(smax, xs); zsum += z; }
      const zm = zsum / K / pw, a = 0.5 * (1 - 0.5 * Math.min(1, zm)) * sat(Math.sin(Math.PI * u) * 2.5);
      const dR0 = Math.max(0, smin), dR1 = Math.min(pw, smax), dI0 = Math.max(-pw, smin), dI1 = Math.min(0, smax);
      sD.push(dR1 > dR0 + 1 ? { transform: `translateX(${h2(dR0)}px) scaleX(${f4((dR1 - dR0) / pw)})`, opacity: f3(a) } : { transform: "translateX(0.0px) scaleX(0.0100)", opacity: "0" });
      sI.push(dI1 > dI0 + 1 ? { transform: `translateX(${h2(pw + dI0)}px) scaleX(${f4((dI1 - dI0) / pw)})`, opacity: f3(a) } : { transform: "translateX(0.0px) scaleX(0.0100)", opacity: "0" });
    }
    // la copia de la cinta, encima de la hoja, solo mientras la hoja está casi plana junto al lomo: hacia delante se
    // desvanece cuando la hoja empieza a levantarse por el pliego (la cinta queda debajo, en la página, y reaparece al
    // pasar la hoja); hacia atrás aparece cuando la hoja ya se posa. Así no se ve «pegada» a la hoja de pie.
    const gc = dir > 0 ? [{ opacity: 1, offset: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 0, offset: 0.26 }, { opacity: 0, offset: 1 }]
      : [{ opacity: 0, offset: 0 }, { opacity: 0, offset: 0.74 }, { opacity: 1, offset: 0.9 }, { opacity: 1, offset: 1 }];
    const r = { K, ws, ov, fs, luces, sD, sI, gc, T: M.doble ? 700 : 640 };
    if (!this._fh || this._fh.m !== this.montaje) this._fh = { m: this.montaje };
    return (this._fh[clave] = r);
  }
  // monta (oculta y en pausa) la hoja que pasa desde la vista v0 en el sentido dir
  construirGiro(v0, dir) {
    const M = this.M, dlg = $(".libro-dlg", this.raiz), escG = $(".giro-escena", dlg), F = this.framesHoja(dir), K = F.K, ws = F.ws, pw = M.pw, ph = M.ph;
    const c = this.contenidoGiro(v0, dir), frente = c.frente(), dorso = c.dorso();
    const ss = [0]; ws.forEach((w) => ss.push(ss[ss.length - 1] + w));
    // tramos encadenados: cada uno gira sobre el borde del anterior. Su alma (papel liso) y sus dos caras pasan ov px dentro
    // del tramo siguiente (que se pinta encima): al doblarse no se abre ninguna junta, y si algo asomara sería papel. Cada
    // cara lleva su luz (tres capas: uniforme y dos degradados) que empalma con la de sus vecinas. El dorso, girado 180°
    // sobre su centro, enseña la página de detrás al revés: su borde izquierdo propio cae en el borde derecho del tramo.
    let html = "";
    const luz = `<i class="su"></i><i class="sa"></i><i class="sb"></i>`;
    for (let k = K - 1; k >= 0; k--) {
      const a = ss[k], ult = k === K - 1, wf = ws[k] + (ult ? 0 : F.ov);
      html = `<div class="hoja-g${k ? "" : " pri"}" style="width:${ws[k]}px;height:${ph}px${k ? `;left:${ws[k - 1]}px` : ""}">`
        + `<b class="alma" style="width:${wf}px"></b>`
        + `<div class="hc f${ult ? " ult" : ""}" style="width:${wf}px"><div class="hc-v"><div class="hc-in" style="left:${-a}px">${frente}</div></div>${luz}</div>`
        + `<div class="hc b${ult ? " ult" : ""}" style="width:${wf}px"><div class="hc-v"><div class="hc-in" style="left:${-(pw - a - wf)}px">${dorso}</div></div>${luz}</div>${html}</div>`;
    }
    // la cinta sigue a la vista, quieta en su sitio: una copia exacta de la de la página va por encima de la hoja que gira
    // mientras esta está casi plana junto al lomo (si la hoja la tapara de golpe, desaparecería al empezar el giro)
    const cinta = $(".mueve > .cinta", dlg);
    const set = document.createElement("div");
    set.className = "g-set pre"; set.dataset.k = `${this.montaje}:${v0}:${dir}`;
    set.innerHTML = `<div class="g-caja der"><i class="g-s"></i></div><div class="g-caja izq"><i class="g-s"></i></div>${html}${cinta ? `<div class="g-cinta">${cinta.outerHTML}</div>` : ""}`;
    escG.appendChild(set);
    const segs = $$(".hoja-g", set), o = { duration: F.T, easing: "linear", fill: "both" };
    const anims = segs.map((s, k) => s.animate(F.fs[k], o));
    segs.forEach((s, k) => {
      $$(":scope > .hc.f > i", s).forEach((el, j) => anims.push(el.animate(F.luces[k].f[j], o)));
      $$(":scope > .hc.b > i", s).forEach((el, j) => anims.push(el.animate(F.luces[k].b[j], o)));
    });
    anims.push($(".g-caja.der .g-s", set).animate(F.sD, o), $(".g-caja.izq .g-s", set).animate(F.sI, o));
    const gc = $(".g-cinta", set); if (gc) anims.push(gc.animate(F.gc, o));
    anims.forEach((a) => a.pause());
    set._anims = anims;
    return set;
  }
  // Sin parpadeo: la hoja se enseña encima de su página idéntica y se deja pintar DOS fotogramas antes de cambiar la
  // página de debajo y echar a girar; al terminar, se pinta el estado final debajo de la hoja quieta y se espera otros dos
  // fotogramas antes de quitarla.
  animarHoja(set, debajo, alFinal) {
    const anims = set._anims;
    set.classList.remove("pre");
    const g = { anims, hecho: false, alFinal, set };
    this.giro = g;
    const raf = (f) => requestAnimationFrame(() => { if (this.giro === g) f(); });
    raf(() => raf(() => { if (debajo) debajo(); anims.forEach((a) => a.play()); }));
    anims[0].onfinish = () => {
      if (this.giro !== g || g.hecho) return;
      g.hecho = true; g.alFinal();
      raf(() => raf(() => this.terminarGiro()));
    };
  }
  // gestos sobre la mesa (la mesa se crea de nuevo con cada montaje: sus oyentes mueren con ella)
  cablearMesa(dlg) {
    // (CSS: touch-action:pan-y en la mesa; así el navegador no se queda el gesto horizontal y lo cancela con pointercancel)
    const mesa = $(".libro-mesa", dlg); let x0 = null, y0 = null, id = null, hecho = false;
    const fin = (e) => {
      if (x0 === null || (id !== null && e.pointerId !== id)) return;
      const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null; id = null;
      if (!hecho && e.type !== "pointercancel" && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) { hecho = true; this._arrastre = true; this.girar(dx < 0 ? 1 : -1); }
    };
    mesa.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse" && e.button !== 0) return; x0 = e.clientX; y0 = e.clientY; id = e.pointerId; hecho = false; this._arrastre = false; });
    // el giro se da en cuanto el dedo ha recorrido lo bastante en horizontal (no hace falta esperar a que se levante)
    mesa.addEventListener("pointermove", (e) => {
      if (x0 === null || hecho || e.pointerType === "mouse" || e.pointerId !== id) return;
      const dx = e.clientX - x0, dy = e.clientY - y0;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) { hecho = true; this._arrastre = true; this.girar(dx < 0 ? 1 : -1); }
    });
    mesa.addEventListener("pointerup", fin); mesa.addEventListener("pointercancel", fin);
  }
  // clics en el diálogo del cuaderno: se cablea UNA vez por lámina (el diálogo se crea con la plantilla de la lámina)
  clicLibro(e) {
    const dlg = $(".libro-dlg", this.raiz);
    if (this._arrastre) { this._arrastre = false; return; }
    const b = e.target.closest("button, [data-seguir]");
    if (b) {
      if (b.dataset.seguir || b.classList.contains("lib-seguir")) this.onCerrar();
      else if (b.classList.contains("lib-cerrar")) this.cerrarLibro();
      else if (b.classList.contains("lib-explica")) { if (this.L && this.L.estado === "abierto") { this.alSalir = "explica"; this.cerrarLibro(); } }
      else if (b.classList.contains("lib-sig")) this.girar(1);
      else if (b.classList.contains("lib-ant")) this.girar(-1);
      return;
    }
    if (!this.L || this.L.estado !== "abierto") return;
    const sitio = e.target.closest(".pg-sitio");
    if (sitio) {
      if (this.M.doble) this.girar(sitio.classList.contains("izq") ? -1 : 1);
      else { const r = sitio.getBoundingClientRect(); this.girar(e.clientX < r.left + r.width * 0.3 ? -1 : 1); }
      return;
    }
    if (e.target === dlg) this.cerrarLibro(); // un clic fuera del cuaderno lo cierra
  }

  // ---------------------------------------------------------------- cambios de tamaño
  alCambiarTamano() {
    if (!this.st.abierta) return;
    this.disponer();
    const L = this.L; if (!L) { this.premontarLuego(); return; }
    if (L.estado !== "abierto") return; // la apertura o el cierre en curso terminan con las medidas con que empezaron
    this.terminarGiro();
    // se vuelve a montar abierto en la página que se estaba leyendo
    const pp = this.paginasDe(L.v), pag = this.M.doble ? Math.max(0, pp.izq) : pp.der;
    this.montarLibro(this.st.l);
    const p = Math.min(pag, this.N);
    const v = this.M.doble ? Math.floor(p / 2) : p;
    this.pintarVista(Math.max(0, Math.min(this.nVistas - 1, v)));
    this.posarAbierto(this.L.v);
  }

  // ================================================================ abrir / cerrar la lámina
  async abrir(l) {
    this.desmontar();
    const gen = ++this.gen, st = this.st;
    st.l = l; st.pag = 0; st.nPag = 1; st.modo = "lamina"; st.abierta = true;
    this.rc = [0, 0, 1, 1];
    const reg = await Promise.race([regiones(), new Promise((r) => setTimeout(() => r(null), 600))]);
    if (gen !== this.gen) return;
    const k = clave(l); if (reg && reg[k] && reg[k].recorte) this.rc = reg[k].recorte;
    const raiz = this.raiz;
    raiz.innerHTML = this.plantilla(l);
    raiz.classList.add("on");
    const lam = $(".lam", raiz);
    const img = $(".plancha-in img.ilus", lam);
    // si el dibujo aún no está (lámina abierta desde lejos o red lenta), el papel sale solo y el dibujo entra con un fundido
    // breve en cuanto llega; las capas animadas esperan a él (.sin-ilus las oculta)
    if (!(img.complete && img.naturalWidth)) {
      const pin = img.parentElement; pin.classList.add("sin-ilus"); img.style.opacity = "0";
      img.addEventListener("load", () => {
        if (gen !== this.gen) return;
        pin.classList.remove("sin-ilus"); img.style.opacity = "";
        if (!quieto()) img.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
      }, { once: true });
    }
    // el servidor local corta peticiones cuando el equipo va cargado (ERR_CONNECTION_RESET): dos reintentos de la ilustración
    // antes de pasar a la reserva (el JPG original); sin esto la plancha quedaba en blanco
    let fallos = 0;
    img.addEventListener("error", () => {
      if (gen !== this.gen) return;
      fallos++;
      if (fallos <= 2) setTimeout(() => { if (gen === this.gen) img.src = `${BASE}ilus/${k}.webp?r=${fallos}`; }, 350 * fallos);
      else if (fallos === 3 && img.dataset.reserva) img.src = img.dataset.reserva;
    });
    lam.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) { if (this.st.disp === "movil" && e.target.closest(".plancha") && this.st.modo !== "explica") this.ampliar(true); return; }
      if (b.classList.contains("lam-cerrar")) this.onCerrar();
      else if (b.classList.contains("b-libro")) this.abrirLibro();
      else if (b.classList.contains("b-ampliar")) this.ampliar(true);
      else if (b.classList.contains("b-explica") && l.soloLibro && this.st.modo === "explica") this.abrirLibro();
      else if (b.classList.contains("b-explica")) this.ponerModo(this.st.modo === "explica" ? "lamina" : "explica");
    });
    $(".lam-zoom", raiz).addEventListener("click", (e) => { if (e.target.closest(".zoom-cerrar") || e.target === e.currentTarget) this.ampliar(false); });
    $(".libro-dlg", raiz).addEventListener("click", (e) => this.clicLibro(e));
    this.cablearMarcas(lam);
    this.disponer();
    if (l.soloLibro) { // sin pliego: se abre directamente el cuaderno (el pliego queda montado, pero invisible, bajo él)
      lam.classList.add("solo"); lam.inert = true; lam.setAttribute("aria-hidden", "true");
      this.abrirLibro();
      return;
    }
    this.montarExplicacion();
    this.montarCapas(l, gen);
    if (!quieto()) {
      raiz.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "ease-out" });
      $(".placa", lam).animate([{ opacity: 0, transform: "translateY(14px) scale(.985)" }, { opacity: 1, transform: "none" }], { duration: 560, easing: "cubic-bezier(.2,.7,.2,1)" });
      for (const s of [".lam-banda", ".lam-acciones", ".lam-cab"]) { const el = $(s, lam); if (el) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 240, easing: "ease-out", fill: "backwards" }); }
    }
    const b = $(".b-libro", lam); if (b) b.focus({ preventScroll: true });
    await fuentes();
    if (gen !== this.gen) return;
    this.disponer();
    this.premontarLuego();
    // (v69) el vídeo de la «Explicación animada» se pedía entero al pulsar el botón (0,8-3,3 MB: en la web, 0,5-2 s de papel vacío);
    // ahora baja a memoria mientras se lee la lámina (a los 0,9 s, cuando el dibujo y sus capas ya están)
    if (l.video) setTimeout(() => { if (gen === this.gen && this.st.abierta) videoEnMemoria(l.video); }, 900);
  }
  desmontar() {
    clearTimeout(this.tPre); clearTimeout(this.tGiros); this.pre = null;
    if (this.giro) { const g = this.giro; this.giro = null; g.hecho = true; g.anims.forEach((a) => { try { a.cancel(); } catch (_) {} }); }
    if (this.L) { (this.L.anims || []).forEach((a) => { try { a.cancel(); } catch (_) {} }); this.L = null; }
    if (this.salida) { try { this.salida.cancel(); } catch (_) {} this.salida = null; }
    if (this.capas) { this.capas.destruir(); this.capas = null; }
    this.zoom = null;
    $$("video", this.raiz).forEach((v) => { try { v.pause(); v.removeAttribute("src"); v.load(); } catch (_) {} });
    this.raiz.getAnimations && this.raiz.getAnimations().forEach((a) => a.cancel());
    this.raiz.innerHTML = "";
    this.raiz.classList.remove("on", "libro-on");
  }
  cerrar(inmediato = false) {
    const st = this.st;
    if (!st.abierta && !this.salida) { if (inmediato) this.desmontar(); return; }
    st.abierta = false; this.gen++;
    if (this.capas) this.capas.parar();
    $$("video", this.raiz).forEach((v) => { try { v.pause(); } catch (_) {} });
    if (document.activeElement && this.raiz.contains(document.activeElement)) document.activeElement.blur();
    if (inmediato || quieto()) { this.desmontar(); return; }
    if (this.salida) return;
    const a = this.raiz.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: "ease-in", fill: "forwards" });
    this.salida = a;
    a.onfinish = () => { if (this.salida === a) { this.salida = null; this.desmontar(); } };
  }

  // ---------------------------------------------------------------- teclado (lo llama ui.js mientras la lámina está abierta)
  teclado(e) {
    if (!this.st.abierta) return false;
    if (e.target && e.target.closest && e.target.closest("input,textarea,select")) return false;
    const k = e.key;
    const atrapa = (cont) => {
      const foc = $$("button:not([disabled]),[tabindex='0']", cont).filter((el) => el.offsetParent !== null && !el.closest("[inert]"));
      if (!foc.length) return false;
      const i = foc.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); foc[foc.length - 1].focus(); return true; }
      if (!e.shiftKey && (i === -1 || i === foc.length - 1)) { e.preventDefault(); foc[0].focus(); return true; }
      return false;
    };
    if (this.zoom) {
      if (k === "Escape") { e.preventDefault(); this.ampliar(false); return true; }
      if (k === "Tab") { e.preventDefault(); $(".zoom-cerrar", this.raiz).focus(); return true; }
      return false;
    }
    if (this.L) {
      if (k === "Escape" || k === "l" || k === "L") { e.preventDefault(); this.cerrarLibro(); return true; }
      if (this.L.estado !== "abierto") { if (k === "Tab") e.preventDefault(); return true; }
      if (k === "ArrowRight" || k === "PageDown") { e.preventDefault(); this.girar(1); return true; }
      if (k === "ArrowLeft" || k === "PageUp") { e.preventDefault(); this.girar(-1); return true; }
      if (k === "Home") { e.preventDefault(); this.ir(0); return true; }
      if (k === "End") { e.preventDefault(); this.ir(this.nVistas - 1); return true; }
      if (k === "Tab") return atrapa($(".libro-dlg", this.raiz));
      return false;
    }
    if (k === "Escape") { e.preventDefault(); this.onCerrar(); return true; }
    if (k === "l" || k === "L") { e.preventDefault(); this.abrirLibro(); return true; }
    if (k === "Enter" && !(e.target && e.target.closest && e.target.closest("button,[role=slider]"))) { e.preventDefault(); this.abrirLibro(); return true; }
    if (k === "Tab") return atrapa($(".lam", this.raiz));
    return false;
  }
}

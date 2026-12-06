// Capas animadas sobre la ilustración del códice. Dos fuentes:
//
// 1. CapasManifiesto: las capas dibujadas (AniCraft / EffectCraft) que otro agente deja en assets/laminas/capas/manifest.json:
//      { "<clave ilustración>": [ { "tipo": "sprite", "archivo": "…/llama.png", "mapa": "…/llama.json",
//                                   | "tipo": "video", "archivo": "…/humo.webm" (con alfa),
//                                   "rect": [x0, y0, x1, y1] (0-1 de la ilustración), "fps": 12,
//                                   "mezcla": "normal"|"screen"|"multiply", "opacidad": 0-1, "bucle": true }, … ] }
//    Una entrada con "activa": false no se monta (capa que ya no encaja con la ilustración; el motivo va en "nota_desactivada").
//    «rect» está en coordenadas de la ilustración ORIGINAL (como regiones.json y las notas) y se pasa al encuadre recortado
//    con «recorte»; si una capa trae "espacio": "plancha", ya está en el encuadre del códice. El «mapa» admite el JSON de hoja
//    de sprites de AniCraft/EffectCraft (frames como objeto o como lista, con duration y recorte opcional) o una rejilla
//    simple { cols, filas, n, fw, fh }.
// 2. CapasVivas (si la ilustración no está en el manifiesto): luz con máscara de tinta y polvo, en canvas, a partir de
//    assets/laminas/regiones.json (los mismos datos del bucle de HyperFrames). La luz aclara el papel y la aguada pero
//    nunca emborrona la línea; los colores se templan hacia el hueso (nada de amarillo chillón).
//
// Todas las capas viven dentro de .plancha-in (máscara de aguada + multiplicar con el papel): no hay rectángulos pegados.
// Con prefers-reduced-motion se pintan una vez y se quedan quietas.

const quieto = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);

// ------------------------------------------------------------------ capas dibujadas del manifiesto
const MEZCLAS = { normal: "normal", screen: "screen", multiply: "multiply", add: "plus-lighter", "plus-lighter": "plus-lighter", overlay: "overlay", "soft-light": "soft-light", lighten: "lighten", darken: "darken" };
// pocas peticiones a la vez y dos reintentos: el servidor local corta peticiones simultáneas (ERR_CONNECTION_RESET)
// cuando el equipo va cargado; una capa que no llega se omite sin romper las demás
let enCurso = 0; const cola = [];
const turno = () => new Promise((r) => { if (enCurso < 4) { enCurso++; r(); } else cola.push(r); });
const libera = () => { const sig = cola.shift(); if (sig) sig(); else enCurso--; };
const pedir = (f) => turno().then(() => f().finally(libera));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const otraVez = (f) => pedir(f).catch(() => espera(400).then(() => pedir(f))).catch(() => espera(1200).then(() => pedir(f)));
const cacheJSON = new Map();
function json(url) {
  if (!cacheJSON.has(url)) {
    const p = otraVez(() => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status} ${url}`)))));
    p.catch(() => cacheJSON.delete(url)); cacheJSON.set(url, p);
  }
  return cacheJSON.get(url);
}
function cargarImagen(url) {
  // decode(): la hoja se descodifica fuera del hilo principal antes de pintarla (las hojas grandes no traban la entrada)
  const una = () => { const im = new Image(); im.decoding = "async"; im.src = url; return im.decode().then(() => im, () => Promise.reject(new Error(`imagen ${url}`))); };
  return otraVez(una);
}
// (6-dic) precarga al acercarse a la lámina: solo los bytes (caché HTTP) y los mapas; las hojas grandes (hasta 4080×2820) no se
// descodifican aquí, para no retener decenas de MB por lámina: al abrirla se descodifican desde la caché, sin esperar a la red
const precargadas = new Set();
export function precargarCapas(entradas) {
  for (const e of entradas || []) {
    if (!e || e.activa === false || e.tipo !== "sprite" || !e.archivo || precargadas.has(e.archivo)) continue;
    precargadas.add(e.archivo);
    if (e.mapa) json(e.mapa).catch(() => {});
    pedir(() => fetch(e.archivo).then((r) => (r.ok ? r.blob() : null))).catch(() => precargadas.delete(e.archivo));
  }
}
// orden natural de los nombres de fotograma («llama_2» antes que «llama_10»)
const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
// fotogramas de una hoja de sprites: [{x, y, w, h, ox, oy, sw, sh, ms}]
function fotogramas(mapa, im) {
  const out = [];
  const uno = (f) => {
    const fr = f.frame || f, sss = f.spriteSourceSize || { x: 0, y: 0, w: fr.w, h: fr.h }, ss = f.sourceSize || { w: fr.w, h: fr.h };
    out.push({ x: fr.x, y: fr.y, w: fr.w, h: fr.h, ox: sss.x || 0, oy: sss.y || 0, sw: ss.w, sh: ss.h, ms: f.duration || 0, rot: !!f.rotated });
  };
  if (mapa && Array.isArray(mapa.frames)) mapa.frames.forEach(uno);
  else if (mapa && mapa.frames && typeof mapa.frames === "object") Object.keys(mapa.frames).sort(natural).forEach((k) => uno(mapa.frames[k]));
  else { // rejilla simple
    const m = mapa || {}, cols = m.cols || m.columnas || 1, filas = m.filas || m.rows || 1, n = Math.min(m.n || m.frames_n || cols * filas, cols * filas);
    const fw = m.fw || m.ancho || Math.floor(im.naturalWidth / cols), fh = m.fh || m.alto || Math.floor(im.naturalHeight / filas);
    for (let i = 0; i < n; i++) out.push({ x: (i % cols) * fw, y: Math.floor(i / cols) * fh, w: fw, h: fh, ox: 0, oy: 0, sw: fw, sh: fh, ms: 0, rot: false });
  }
  return out.filter((f) => f.w > 0 && f.h > 0 && !f.rot);
}

export class CapasManifiesto {
  // host: .plancha-in; entradas: las del manifiesto para esta ilustración; rc: recorte [x0,y0,x1,y1] del encuadre
  constructor(host, entradas, rc = [0, 0, 1, 1]) {
    this.host = host; this.rc = rc; this.capas = []; this.vivo = false; this.muerto = false;
    this.listo = Promise.all((entradas || []).filter((e) => e && e.activa !== false).map((e, i) => this.montar(e, i).catch((err) => { console.warn("lámina · capa", e && e.archivo, err.message || err); return null; })))
      .then(() => { if (!this.muerto) this.pintar(performance.now(), true); return this.capas.length; });
  }
  // rect del manifiesto → caja en % de la plancha
  caja(e) {
    let [x0, y0, x1, y1] = e.rect || [0, 0, 1, 1];
    if (Math.max(x0, y0, x1, y1) > 1.5) { x0 /= 1376; x1 /= 1376; y0 /= 768; y1 /= 768; } // por si llega en píxeles de 1376×768
    if (e.espacio !== "plancha") {
      const [a, b, c, d] = this.rc, u = (x) => (x - a) / (c - a), v = (y) => (y - b) / (d - b);
      [x0, x1, y0, y1] = [u(x0), u(x1), v(y0), v(y1)];
    }
    return { left: `${(x0 * 100).toFixed(3)}%`, top: `${(y0 * 100).toFixed(3)}%`, width: `${((x1 - x0) * 100).toFixed(3)}%`, height: `${((y1 - y0) * 100).toFixed(3)}%` };
  }
  estilo(el, e, i) {
    el.className = `capa-dibujo capa-${e.tipo}`;
    Object.assign(el.style, this.caja(e), { position: "absolute", zIndex: String(2 + i), mixBlendMode: MEZCLAS[e.mezcla] || "normal", opacity: String(e.opacidad ?? 1), pointerEvents: "none" });
    el.setAttribute("aria-hidden", "true");
  }
  async montar(e, i) {
    if (!e || !e.archivo) return;
    if (e.tipo === "video") {
      const v = document.createElement("video");
      // VP9 con alfa: Safari no lo pinta con transparencia; allí la capa se omite (la ilustración ya está completa)
      if (/\.webm(\?|$)/i.test(e.archivo) && !v.canPlayType('video/webm; codecs="vp9"') && !v.canPlayType("video/webm")) return;
      v.muted = true; v.defaultMuted = true; v.playsInline = true; v.loop = e.bucle !== false; v.preload = "auto";
      v.setAttribute("muted", ""); v.setAttribute("playsinline", ""); v.disablePictureInPicture = true;
      v.style.objectFit = "fill";
      this.estilo(v, e, i);
      v.src = e.archivo;
      v.addEventListener("error", () => v.remove(), { once: true });
      this.host.append(v);
      this.capas.push({ tipo: "video", el: v, e });
      if (this.vivo && !quieto()) v.play().catch(() => {});
      return;
    }
    // sprite (hoja de fotogramas). Sin mapa (o si no carga) vale la rejilla que declara el manifiesto: "celda" [w, h] y
    // "fotogramas"; sin ninguna de las dos cosas la capa se omite (nunca se pinta la hoja entera estirada)
    const rejilla = e.rejilla || (Array.isArray(e.celda) ? { fw: e.celda[0], fh: e.celda[1], n: e.fotogramas } : null);
    const [im, mapa] = await Promise.all([cargarImagen(e.archivo), e.mapa ? json(e.mapa).catch(() => rejilla) : Promise.resolve(rejilla)]);
    if (this.muerto || !mapa) return;
    if (mapa === rejilla) { mapa.cols = mapa.cols || Math.max(1, Math.floor(im.naturalWidth / mapa.fw)); mapa.filas = mapa.filas || Math.max(1, Math.floor(im.naturalHeight / mapa.fh)); }
    const fr = fotogramas(mapa, im); if (!fr.length) return;
    const cv = document.createElement("canvas");
    cv.width = fr[0].sw; cv.height = fr[0].sh;
    this.estilo(cv, e, i);
    this.host.append(cv);
    const msFijo = e.fps ? 1000 / e.fps : 0;
    const dur = fr.map((f) => msFijo || f.ms || 1000 / 12), total = dur.reduce((a, b) => a + b, 0);
    this.capas.push({ tipo: "sprite", el: cv, ctx: cv.getContext("2d", { willReadFrequently: true }), im, fr, dur, total, bucle: e.bucle !== false, ult: -1, e });
  }
  iniciar() {
    if (this.vivo || this.muerto) return; this.vivo = true; this.t0 = this.t0 || performance.now();
    const q = quieto();
    for (const c of this.capas) if (c.tipo === "video" && !q) c.el.play().catch(() => {});
    if (q) { this.pintar(performance.now(), true); return; }
    const paso = (now) => { if (!this.vivo) return; this.pintar(now); this.raf = requestAnimationFrame(paso); };
    this.raf = requestAnimationFrame(paso);
  }
  parar() { this.vivo = false; cancelAnimationFrame(this.raf); for (const c of this.capas) if (c.tipo === "video") c.el.pause(); }
  destruir() {
    this.parar(); this.muerto = true;
    for (const c of this.capas) { if (c.tipo === "video") { try { c.el.removeAttribute("src"); c.el.load(); } catch (_) {} } c.el.remove(); }
    this.capas = [];
  }
  pintar(now, forzar = false) {
    const t = quieto() ? 0 : now - (this.t0 || now);
    for (const c of this.capas) {
      if (c.tipo !== "sprite") continue;
      let k = 0, r = c.bucle ? t % c.total : Math.min(t, c.total - 1);
      while (k < c.fr.length - 1 && r >= c.dur[k]) { r -= c.dur[k]; k++; }
      if (k === c.ult && !forzar) continue;
      c.ult = k; const f = c.fr[k];
      c.ctx.clearRect(0, 0, c.el.width, c.el.height);
      c.ctx.drawImage(c.im, f.x, f.y, f.w, f.h, f.ox, f.oy, f.w, f.h);
    }
  }
}

// ------------------------------------------------------------------ capas vivas (canvas): luz con máscara de tinta y polvo
const HUESO = [233, 220, 192];
function hex(c) {
  const m = /^#?([0-9a-f]{6})$/i.exec(c || "");
  if (m) { const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  const r = /rgba?\(([^)]+)\)/.exec(c || "");
  if (r) return r[1].split(",").slice(0, 3).map(Number);
  return HUESO.slice();
}
// la paleta del proyecto: nada de amarillos chillones; la luz se templa hacia el hueso
const templar = (rgb, k = 0.45) => rgb.map((v, i) => Math.round(v * (1 - k) + HUESO[i] * k));
function rng(seed) { let s = (seed >>> 0) || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
// ruido de valor 1D suave y determinista
function ruido1(seed) {
  const r = rng(seed), tab = Array.from({ length: 256 }, r);
  return (t) => { const i = Math.floor(t), f = t - i, a = tab[i & 255], b = tab[(i + 1) & 255], u = f * f * (3 - 2 * f); return a + (b - a) * u; };
}
const PERFIL = { // velocidad del parpadeo (Hz aprox.) y peso de la componente rápida
  fuego: [6.5, 0.55], farol: [3.2, 0.35], vela: [2.6, 0.3], linterna: [1.1, 0.12],
  ventana_calida: [0.18, 0.05], ventana_fria: [0.22, 0.05], cielo: [0.08, 0.03],
};

export class CapasVivas {
  constructor(host, datos, opts = {}) {
    this.host = host; this.d = datos; this.rc = datos.recorte || [0, 0, 1, 1];
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.luz = document.createElement("canvas"); this.luz.className = "capa-luz";
    this.polvo = document.createElement("canvas"); this.polvo.className = "capa-polvo";
    this.luz.setAttribute("aria-hidden", "true"); this.polvo.setAttribute("aria-hidden", "true");
    if (opts.tinta) { this.luz.style.webkitMaskImage = this.luz.style.maskImage = `url("${opts.tinta}")`; }
    host.append(this.luz, this.polvo);
    this.luces = (datos.luces || []).map((l, i) => ({ ...l, rgb: templar(hex(l.color)), n1: ruido1((l.semilla || i + 7) * 13), n2: ruido1((l.semilla || i + 7) * 29 + 3), p: PERFIL[l.tipo] || PERFIL.farol }));
    this.motas = [];
    (datos.polvo || []).forEach((p, k) => {
      const r = rng((p.semilla || 99 + k) * 7), rgb = templar(hex(p.color), 0.3);
      const a0 = (/rgba\([^)]*,\s*([\d.]+)\)/.exec(p.color || "") || [0, 0.45])[1] * 1;
      for (let i = 0; i < (p.cantidad || 20); i++) this.motas.push({
        x: p.x + r() * p.w, y: p.y + r() * p.h, rx: p.x, ry: p.y, w: p.w, h: p.h,
        vx: (p.derivaX || 0) * (0.6 + r() * 0.8), vy: (p.derivaY || 0) * (0.6 + r() * 0.8),
        rad: (p.radioMin || 1) + r() * ((p.radioMax || 2) - (p.radioMin || 1)), fase: r() * 6.283, fr: 0.3 + r() * 0.9,
        alfa: a0, rgb,
      });
    });
    this.t0 = performance.now(); this.vivo = false;
    this._ro = new ResizeObserver(() => this.medir()); this._ro.observe(host); this.medir();
  }
  // de coordenadas de la ilustración original al encuadre recortado (0-1)
  u(x) { return (x - this.rc[0]) / (this.rc[2] - this.rc[0]); }
  v(y) { return (y - this.rc[1]) / (this.rc[3] - this.rc[1]); }
  medir() {
    // tamaño de maquetación (no getBoundingClientRect): durante la entrada el libro está escalado
    const w = this.host.offsetWidth, h = this.host.offsetHeight; if (!w) return;
    this.W = w; this.H = h;
    this.luz.width = Math.round(w * 0.5); this.luz.height = Math.round(h * 0.5); // la luz es suave: media resolución basta
    this.polvo.width = Math.round(w * this.dpr); this.polvo.height = Math.round(h * this.dpr);
    this.pintar(performance.now());
  }
  iniciar() {
    if (this.vivo) return; this.vivo = true;
    const q = quieto();
    let ult = 0;
    const paso = (now) => {
      if (!this.vivo) return;
      if (now - ult > 33) { ult = now; this.pintar(now); } // ~30 fps
      if (!q) this.raf = requestAnimationFrame(paso);
    };
    this.raf = requestAnimationFrame(paso);
  }
  parar() { this.vivo = false; cancelAnimationFrame(this.raf); }
  destruir() { this.parar(); this._ro.disconnect(); this.luz.remove(); this.polvo.remove(); }
  intensidad(l, t) {
    const [hz, rap] = l.p;
    const lento = l.n1(t * hz * 0.35), rapido = l.n2(t * hz * 2.2);
    let k = 1 + (l.amp || 0.1) * 2.2 * ((lento - 0.5) * (1 - rap) + (rapido - 0.5) * rap);
    if (l.fallo) { // «Mi foco se apagó»: tartamudeo y casi extinción cerca de un instante del ciclo de 12 s
      const c = (t % 12) - (l.fallo.t || 6), w = l.fallo.duracion || 1.6;
      if (Math.abs(c) < w) k *= 0.25 + 0.75 * Math.abs(Math.sin(c * 19)) * Math.abs(c) / w;
    }
    return Math.max(0, (l.intensidad || 0.2) * k);
  }
  pintar(now) {
    if (!this.W) return;
    const t = (now - this.t0) / 1000;
    // ---- luz
    const c = this.luz.getContext("2d"), W = this.luz.width, H = this.luz.height;
    c.clearRect(0, 0, W, H);
    const brillo = [];
    for (const l of this.luces) {
      const I = Math.min(0.85, this.intensidad(l, t) * 1.35);
      const cx = this.u(l.x) * W, cy = this.v(l.y) * H;
      const rx = (l.rx / (this.rc[2] - this.rc[0])) * W * 2.3, ry = (l.ry / (this.rc[3] - this.rc[1])) * H * 2.3;
      brillo.push({ x: this.u(l.x), y: this.v(l.y), rx: rx / W, ry: ry / H, I });
      c.save(); c.translate(cx, cy); c.scale(rx, ry);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      const [r, gg, b] = l.rgb;
      g.addColorStop(0, `rgba(${r},${gg},${b},${I})`);
      g.addColorStop(0.35, `rgba(${r},${gg},${b},${I * 0.55})`);
      g.addColorStop(1, `rgba(${r},${gg},${b},0)`);
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, 1, 0, 6.2832); c.fill(); c.restore();
    }
    // ---- polvo
    const p = this.polvo.getContext("2d"), PW = this.polvo.width, PH = this.polvo.height, esc = PW / 1376;
    p.clearRect(0, 0, PW, PH);
    for (const m of this.motas) {
      // deriva lenta: «deriva» es la fracción del cuadro recorrida en unos 6 s
      let x = m.x + m.vx * t / 6 + Math.sin(t * m.fr + m.fase) * 0.004, y = m.y + m.vy * t / 6 + Math.cos(t * m.fr * 0.8 + m.fase) * 0.004;
      x = m.rx + ((((x - m.rx) % m.w) + m.w) % m.w); y = m.ry + ((((y - m.ry) % m.h) + m.h) % m.h);
      const bx = Math.min((x - m.rx) / m.w, (m.rx + m.w - x) / m.w), by = Math.min((y - m.ry) / m.h, (m.ry + m.h - y) / m.h);
      const borde = Math.min(1, Math.min(bx, by) * 6); // se desvanecen al llegar al borde de su región
      const ux = this.u(x), vy = this.v(y);
      let luz = 0.25;
      for (const b of brillo) { const dx = (ux - b.x) / (b.rx * 1.6), dy = (vy - b.y) / (b.ry * 1.6); luz = Math.max(luz, (1 - Math.min(1, Math.sqrt(dx * dx + dy * dy))) * (0.6 + b.I)); }
      const a = m.alfa * borde * Math.min(1, luz) * (0.55 + 0.45 * Math.sin(t * m.fr * 2.1 + m.fase));
      if (a <= 0.01) continue;
      const R = m.rad * Math.max(0.8, esc) * 1.3 * this.dpr; // nunca menos de ~1 px de pantalla
      p.fillStyle = `rgba(${m.rgb[0]},${m.rgb[1]},${m.rgb[2]},${a.toFixed(3)})`;
      p.beginPath(); p.arc(ux * PW, vy * PH, R, 0, 6.2832); p.fill();
    }
  }
}

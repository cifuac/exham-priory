// Exham Priory · ambiente sonoro (Web Audio).
// Los sonidos se sintetizaron con numpy y se mezclaron y procesaron con SoundCraft (tools/sonido/, ver LEEME.md);
// están en assets/audio/*.ogg (Opus) con reserva *.mp3, y assets/audio/sonido.json describe cada archivo.
// main.js llama a start({THREE, camera, player, ui, lights}) tras el clic de «Entrar» y a update(dt, nivel, intensidadRatas, t, {altarMoved, laminaAbierta})
// en cada fotograma (solo mientras se camina: con una lámina abierta no llega update, así que un temporizador propio vigila ui.open).
// Con replacesAudio = true, main.js deja de usar su sonido sintetizado.
export const replacesAudio = true;

const MANIFIESTO = "assets/audio/sonido.json";
const VOL = 0.9;                 // volumen general
const DUCK_LAMINA = 0.3;         // ambiente bajo mientras se lee una lámina (no se corta)
const DUCK_MAPA = 0.55;
const FUNDIDO = 1.2;             // constante de tiempo (s) de los fundidos entre niveles
const MAX_VOCES = 9;             // efectos sueltos simultáneos

// ---- mezcla por nivel -------------------------------------------------------------------------------
// lecho: ganancia de cada lecho estéreo; espacio: reverberación de los efectos que nacen en el nivel;
// tasas en eventos por segundo (proceso de Poisson).
const NIVELES = {
  L0: { lecho: { viento: 0.5 }, espacio: null, grajos: 1 / 11 },
  L1: { lecho: { casa: 0.45 }, espacio: "sala", fuego: 1, crujidos: 1 / 10, grajosDentro: 1 / 32 },
  L2: { lecho: { casa: 0.42 }, espacio: "sala", fuego: 0.16, crujidos: 1 / 8, grajosDentro: 1 / 26 },
  L3: { lecho: { casa: 0.36 }, espacio: "sala", fuego: 0.06, crujidos: 1 / 9, tropel: true },
  L4: { lecho: { cripta: 0.5 }, espacio: "cripta", fisura: "altar", goteo: 1 / 2.8 },
  L5: { lecho: { cripta: 0.42 }, espacio: "pasadizo", fisura: "pasadizo", goteo: 1 / 2.2, huesosCerca: 1 / 26 },
  L6: { lecho: { gruta: 0.6 }, espacio: "gruta", fisura: "boca", goteoLejos: 1 / 3.2, huesos: 1 / 19, flautas: 0.35 },
  L7: { lecho: { caverna: 0.55 }, espacio: "caverna", flautas: 1, goteoLejos: 1 / 45 },
  L8: { lecho: { hanwell: 0.6 }, espacio: null, lampara: 1, ratasHanwell: 1 / 22 },
};
const LECHOS = ["viento", "casa", "cripta", "gruta", "caverna", "hanwell"];
// Lugares del cuento en el mundo (coordenadas three.js; ver js/content.js y assets/zones/*.json)
const CHIMENEA = [-10.6, 1.0, -4.0];
const FISURA = { altar: [-18.0, -12.4, 12.0], pasadizo: [-25.5, -27.0, 30.0], boca: [-20.0, -33.0, 40.0] };
const TORRE = [-20, -12];            // centro de la cámara de la torre (x, z); muro a ~5,2 m
const FLAUTISTAS = [[64, -44, 178], [14, -46, 186]];   // lejos, en la oscuridad de la caverna, más allá del foso
const LAMPARA = [300, 3.1, 0];
// orden de carga: primero lo que suena al entrar
const ORDEN = ["viento", "grajos", "casa", "fuego", "crujidos", "ratas_correteo", "ratas_aranazos", "ratas_tropel", "cripta", "fisura", "goteo",
  "huesos", "gruta", "flauta_a", "flauta_b", "caverna", "hanwell", "lampara"];

let S = null; // estado del módulo

// ---- utilidades ------------------------------------------------------------------------------------------
const rnd = (a, b) => a + Math.random() * (b - a);
function setPos(p, x, y, z) {
  if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
}
function rampPos(p, pts, t0, dur) { // pts: [[x,y,z], ...] repartidos en dur segundos
  if (!p.positionX) { setPos(p, ...pts[pts.length - 1]); return; }
  const ax = [p.positionX, p.positionY, p.positionZ];
  for (let k = 0; k < 3; k++) { ax[k].cancelScheduledValues(t0); ax[k].setValueAtTime(pts[0][k], t0); }
  for (let i = 1; i < pts.length; i++) for (let k = 0; k < 3; k++) ax[k].linearRampToValueAtTime(pts[i][k], t0 + dur * i / (pts.length - 1));
}
function target(param, v, tau = FUNDIDO) {
  const now = S.ctx.currentTime;
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
  param.setTargetAtTime(v, now, tau);
}

// Respuesta al impulso procedimental (no ocupa archivo): ruido estéreo con caída exponencial que se oscurece con el tiempo,
// reflexiones tempranas opcionales y predelay.
function impulso(ctx, { t60, pre = 0.01, oscuro = 0.5, tempranas = [], eco = 0 }) {
  const sr = ctx.sampleRate, n = Math.ceil((t60 * 1.1 + pre) * sr), buf = ctx.createBuffer(2, n, sr), p0 = Math.round(pre * sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch); let lp = 0;
    for (let i = p0; i < n; i++) {
      const t = (i - p0) / sr, env = Math.exp(-6.91 * t / t60);
      const a = Math.min(0.97, 0.15 + oscuro * 0.8 * Math.min(1, t / (t60 * 0.6))); // el filtro se cierra con el tiempo
      lp = lp * a + (Math.random() * 2 - 1) * (1 - a);
      d[i] = lp * env * (1 + a * 2.5);
    }
    for (const [dt, g] of tempranas) { const i = p0 + Math.round(dt * sr * (ch ? 1.07 : 1)); if (i < n) d[i] += g * (ch ? -1 : 1); }
    if (eco) for (let k = 1; k < 9; k++) { const i = p0 + Math.round(k * eco * sr); if (i < n) d[i] += 0.5 * Math.pow(0.62, k) * (ch ? 1 : -1); }
    let m = 0; for (let i = 0; i < n; i++) m += d[i] * d[i]; m = Math.sqrt(m) || 1; for (let i = 0; i < n; i++) d[i] /= m;
  }
  return buf;
}
const ESPACIOS = {
  sala: { t60: 1.3, pre: 0.012, oscuro: 0.45, tempranas: [[0.011, 0.5], [0.019, 0.35], [0.031, 0.25]], vuelta: 0.7 },
  cripta: { t60: 2.6, pre: 0.018, oscuro: 0.55, tempranas: [[0.009, 0.6], [0.017, 0.45], [0.026, 0.35], [0.041, 0.25]], vuelta: 0.85 },
  pasadizo: { t60: 2.0, pre: 0.01, oscuro: 0.6, eco: 0.034, vuelta: 0.8 },
  gruta: { t60: 6.5, pre: 0.06, oscuro: 0.7, tempranas: [[0.09, 0.2], [0.17, 0.15]], vuelta: 1.0 },
  caverna: { t60: 5.0, pre: 0.09, oscuro: 0.85, vuelta: 0.9 },
};

// ---- carga --------------------------------------------------------------------------------------------
function puedeOpus() {
  try { const a = document.createElement("audio"); return !!a.canPlayType && a.canPlayType('audio/ogg; codecs="opus"') !== ""; } catch (e) { return false; }
}
async function decodificar(ab, rate) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (OAC) { try { return await new OAC(1, 1, rate).decodeAudioData(ab.slice(0)); } catch (e) { /* sigue */ } }
  return await S.ctx.decodeAudioData(ab);
}
// Bucle sin costura con cualquier códec: el archivo trae detrás una copia de su cabeza (pad); se funde esa copia con el
// principio (dos decodificaciones del mismo audio). Si un MP3 llega sin recortar el retardo del codificador, se salta.
function sanarBucle(buf, m, esMp3) {
  const sr = buf.sampleRate, L = Math.round(m.seg * sr), C = Math.round(0.12 * sr);
  let off = 0;
  if (esMp3) { const extra = buf.length - Math.round((m.seg + (m.pad || 0)) * sr), d = Math.round(1105 / (m.mp3_hz || 44100) * sr); if (extra >= d - 4) off = d; }
  if (buf.length < off + L + C) return buf;
  const out = S.ctx.createBuffer(buf.numberOfChannels, L, sr);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const a = buf.getChannelData(ch), o = out.getChannelData(ch);
    o.set(a.subarray(off, off + L));
    for (let i = 0; i < C; i++) { const w = i / C; o[i] = a[off + i] * w + a[off + L + i] * (1 - w); }
  }
  return out;
}
async function cargar(nombre) {
  const m = S.man.archivos[nombre]; if (!m) return null;
  const intentos = S.opus ? [[m.ogg, false], [m.mp3, true]] : [[m.mp3, true]];
  for (const [url, esMp3] of intentos) {
    try {
      let r = null;
      for (let k = 0; k < 3 && !r; k++) { try { r = await fetch(url); } catch (e) { if (k === 2) throw e; await new Promise(z => setTimeout(z, 500 * (k + 1))); } }   // reintento ante fallos de red
      if (!r.ok) throw new Error(r.status + " " + url);
      let buf = await decodificar(await r.arrayBuffer(), m.sr || 32000);
      if (m.bucle) buf = sanarBucle(buf, m, esMp3);
      S.buf[nombre] = buf; S.formato[nombre] = esMp3 ? "mp3" : "ogg";
      if (S.nivel) aplicarNivel(false);   // que suene ya si su nivel lo pide
      return buf;
    } catch (e) { S.errores.push(nombre + ": " + (e && e.message || e)); }
  }
  return null;
}
async function cargarTodo() {
  try { S.man = await fetch(MANIFIESTO).then(r => r.json()); } catch (e) { S.errores.push("manifiesto: " + e); return; }
  const cola = ORDEN.filter(n => S.man.archivos[n]);
  const obrero = async () => { while (cola.length) { const n = cola.shift(); await cargar(n); S.cargados++; } };
  await Promise.all([obrero(), obrero(), obrero()]);
  S.listo = true;
}

// ---- grafo ----------------------------------------------------------------------------------------------
function crearGrafo() {
  const ctx = S.ctx;
  S.limit = ctx.createDynamicsCompressor();
  S.limit.threshold.value = -8; S.limit.knee.value = 8; S.limit.ratio.value = 10; S.limit.attack.value = 0.004; S.limit.release.value = 0.3;
  S.limit.connect(ctx.destination);
  S.medidor = ctx.createAnalyser(); S.medidor.fftSize = 2048; S.limit.connect(S.medidor);   // solo para estado()
  S.master = ctx.createGain(); S.master.gain.value = 0; S.master.connect(S.limit);
  S.master.gain.setTargetAtTime(VOL, ctx.currentTime + 0.1, 1.2);   // entrada suave
  S.duck = ctx.createGain(); S.duck.gain.value = 1; S.duck.connect(S.master);
  S.lechoBus = ctx.createGain(); S.lechoBus.connect(S.duck);
  S.sfx = ctx.createGain(); S.sfx.connect(S.duck);
  S.verb = {};
}
function espacio(nombre) { // convolver perezoso
  if (!nombre) return null;
  if (S.verb[nombre]) return S.verb[nombre];
  const def = ESPACIOS[nombre], c = S.ctx.createConvolver(), g = S.ctx.createGain();
  c.normalize = false; c.buffer = impulso(S.ctx, def); g.gain.value = def.vuelta * 0.5;
  c.connect(g).connect(S.duck); return (S.verb[nombre] = c);
}
function panner(modelo = "HRTF", ref = 1.5, rolloff = 1) {
  const p = S.ctx.createPanner(); p.panningModel = modelo; p.distanceModel = "inverse";
  p.refDistance = ref; p.rolloffFactor = rolloff; p.maxDistance = 10000; return p;
}

// Lecho estéreo con un solo archivo mono: dos lecturas del mismo bucle separadas media vuelta, a izquierda y derecha.
function lecho(nombre) {
  let L = S.lechos[nombre];
  if (!L) { L = S.lechos[nombre] = { g: S.ctx.createGain(), src: null, quieto: 0, objetivo: 0 }; L.g.gain.value = 0; L.g.connect(S.lechoBus); }
  return L;
}
function lechoArranca(nombre) {
  const L = lecho(nombre), buf = S.buf[nombre]; if (L.src || !buf) return;
  const off = Math.random() * buf.duration; L.src = [];
  for (const [o, pan] of [[off, -0.65], [(off + buf.duration / 2) % buf.duration, 0.65]]) {
    const s = S.ctx.createBufferSource(); s.buffer = buf; s.loop = true;
    const sp = S.ctx.createStereoPanner ? S.ctx.createStereoPanner() : null;
    if (sp) { sp.pan.value = pan; s.connect(sp).connect(L.g); } else s.connect(L.g);
    s.start(0, o); L.src.push(s);
  }
}
function lechoPara(L) { if (L.src) { for (const s of L.src) { try { s.stop(); } catch (e) {} s.disconnect(); } L.src = null; } }

// Emisor posicionado en bucle (fuego, fisura, flautas, lámpara, tropel). Se crea solo cuando un nivel lo necesita (v > 0).
function emisor(nombre, v, { modelo = "HRTF", ref = 2, rolloff = 1, envio = 0, esp = null, lp = 20000 } = {}) {
  let E = S.emisores[nombre];
  if (E || !(v > 0)) return E || null;
  const g = S.ctx.createGain(); g.gain.value = 0;
  const f = S.ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = lp; f.Q.value = 0.5;
  const p = panner(modelo, ref, rolloff); g.connect(f).connect(p).connect(S.sfx);
  E = S.emisores[nombre] = { nombre, g, f, p, src: null, quieto: 0, objetivo: 0, envio: null };
  const c = espacio(esp); if (c && envio) { E.envio = S.ctx.createGain(); E.envio.gain.value = envio; p.connect(E.envio).connect(c); }
  return E;
}
function emisorArranca(E, buf) {
  if (E.src || !buf) return;
  const s = S.ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(E.g); s.start(0, Math.random() * buf.duration); E.src = s;
}
function emisorPara(E) { if (E.src) { try { E.src.stop(); } catch (e) {} E.src.disconnect(); E.src = null; } }
function emisorNivel(E, v, buf, tau = FUNDIDO) {
  if (!E) return;
  if (v > 0.001) emisorArranca(E, buf);
  if (Math.abs(v - E.objetivo) > 1e-4) { E.objetivo = v; target(E.g.gain, v, tau); }
}

// Efecto suelto de un sprite: trozo k (o al azar), en pts (lista de posiciones a recorrer en su duración)
function suelto(nombre, { pts, k = null, gain = 0.6, lp = null, esp = null, envio = 0, modelo = "HRTF", ref = 1.5, rolloff = 1, rate = 1 } = {}) {
  const buf = S.buf[nombre], m = S.man && S.man.archivos[nombre];
  if (!buf || !m || S.voces >= MAX_VOCES) return false;
  const tr = m.trozos[k === null ? (Math.random() * m.trozos.length) | 0 : k], dur = tr[1] / rate;
  const now = S.ctx.currentTime + 0.02, s = S.ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
  const g = S.ctx.createGain(); g.gain.value = gain; let n = s.connect(g);
  if (lp) { const f = S.ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = lp; f.Q.value = 0.6; n = n.connect(f); }
  const p = panner(modelo, ref, rolloff); n.connect(p).connect(S.sfx);
  rampPos(p, pts, now, dur);
  const c = espacio(esp); let e = null; if (c && envio) { e = S.ctx.createGain(); e.gain.value = envio; p.connect(e).connect(c); }
  s.start(now, tr[0], tr[1] + 0.05); S.voces++; S.eventos[nombre] = (S.eventos[nombre] || 0) + 1;
  s.onended = () => { S.voces--; try { s.disconnect(); g.disconnect(); p.disconnect(); if (e) e.disconnect(); } catch (_) {} };
  return true;
}

// ---- geometría: puntos detrás de los muros -------------------------------------------------------------
function pies() { return S.player.pos.y - (S.player.eye || 1.7); }
function muro(theta, alto) {   // punto 0,4 m detrás del muro en la dirección theta (o bajo el suelo si no hay muro)
  const P = S.player.pos, f = pies(), ex = window.exham, cols = ex && ex.colliders;
  let d = null;
  if (S.ray && cols && cols.length) {
    S.o.set(P.x, f + 1.1, P.z); S.d.set(Math.cos(theta), 0, Math.sin(theta)); S.ray.set(S.o, S.d); S.ray.far = 16;
    try { const h = S.ray.intersectObjects(cols, false); if (h.length) d = h[0].distance; } catch (e) {}
  }
  if (d === null) return { pos: [P.x + Math.cos(theta) * 2.5, f - 0.5, P.z + Math.sin(theta) * 2.5], muro: false };
  d += 0.4; return { pos: [P.x + Math.cos(theta) * d, f + alto, P.z + Math.sin(theta) * d], muro: true };
}
function alrededor(r0, r1, y0, y1) {
  const a = Math.random() * Math.PI * 2, r = rnd(r0, r1), P = S.player.pos, f = pies();
  return [P.x + Math.cos(a) * r, f + rnd(y0, y1), P.z + Math.sin(a) * r];
}

// ---- ratas ------------------------------------------------------------------------------------------------
function carreraRata(int, hanwell = false) {   // un correteo que recorre el muro alrededor del jugador
  const th0 = Math.random() * Math.PI * 2, dth = (Math.random() < 0.5 ? -1 : 1) * rnd(0.35, 1.2);
  const y0 = rnd(0.1, 2.6), y1 = Math.max(0.05, Math.min(3.0, y0 + rnd(-1.2, 1.2)));
  const A = muro(th0, y0), B = muro(th0 + dth / 2, (y0 + y1) / 2), C = muro(th0 + dth, y1);
  const tras = A.muro || B.muro;
  const lp = hanwell ? rnd(550, 800) : (tras ? rnd(1300, 2400) : rnd(700, 1100));   // tras el muro (o bajo el suelo): apagado
  return suelto("ratas_correteo", { pts: [A.pos, B.pos, C.pos], gain: (hanwell ? 0.7 : 0.55) * (0.5 + 0.5 * int) * rnd(0.6, 1), lp,
    esp: hanwell ? null : S.nivelDef.espacio, envio: 0.12, ref: 1.6, rate: rnd(0.92, 1.1) });
}
function aranazoRata(int) {
  const th = Math.random() * Math.PI * 2, y = rnd(0.05, 1.6), A = muro(th, y), B = muro(th + rnd(-0.15, 0.15), Math.max(0.05, y + rnd(-0.3, 0.3)));
  return suelto("ratas_aranazos", { pts: [A.pos, B.pos], gain: 0.45 * (0.5 + 0.5 * int) * rnd(0.6, 1), lp: A.muro ? rnd(1600, 2800) : 900,
    esp: S.nivelDef.espacio, envio: 0.1, ref: 1.4, rate: rnd(0.95, 1.06) });
}

// ---- API ---------------------------------------------------------------------------------------------------
export function start(ctx0 = {}) {
  if (S) { try { S.ctx.resume(); } catch (e) {} return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  let ctx; try { ctx = new AC({ latencyHint: "playback" }); } catch (e) { ctx = new AC(); }
  const THREE = ctx0.THREE;
  S = { ctx, THREE, camera: ctx0.camera, player: ctx0.player, ui: ctx0.ui, buf: {}, formato: {}, errores: [], cargados: 0, listo: false,
    lechos: {}, emisores: {}, voces: 0, nivel: null, nivelDef: NIVELES.L0, flags: {}, duck: null, duckObj: 1, opus: puedeOpus(),
    ray: THREE ? new THREE.Raycaster() : null, o: THREE ? new THREE.Vector3() : null, d: THREE ? new THREE.Vector3() : null,
    fw: THREE ? new THREE.Vector3() : null, up: THREE ? new THREE.Vector3() : null, tropelAng: Math.random() * 6.28, tropelW: 0.4, tropelSurge: 0,
    ratInt: 0, ultimoUpdate: 0, eventos: {} };
  if (S.ray) S.ray.firstHitOnly = true;
  try { ctx.resume(); } catch (e) {}
  crearGrafo();
  cargarTodo();
  // lámina o mapa abiertos: update no llega, así que se vigila aquí (y se baja el ambiente sin cortarlo)
  S.vigia = setInterval(vigilar, 200);
  document.addEventListener("visibilitychange", () => { if (!S) return; if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {}); });
  const reanudar = () => { if (S && S.ctx.state !== "running" && !document.hidden) S.ctx.resume().catch(() => {}); };
  document.addEventListener("pointerdown", reanudar, true); document.addEventListener("keydown", reanudar, true);
  window.exhamSonido = { estado, volumen, silenciar, grabar };
}

function vigilar() {
  if (!S || !S.ctx) return;
  const ui = S.ui, lam = !!(ui && ui.open) || !!S.flags.laminaAbierta, mapa = !!(ui && ui.mapOpen);
  const obj = lam ? DUCK_LAMINA : (mapa ? DUCK_MAPA : 1);
  if (obj !== S.duckObj) { S.duckObj = obj; target(S.duck.gain, obj, lam ? 0.5 : 0.8); }
  // si update deja de llegar (lámina abierta), los lechos siguen sonando; aquí solo se para lo que lleva rato en silencio
  limpiar();
}
function limpiar() {   // parar fuentes que llevan 8 s en silencio (ahorra CPU)
  const now = S.ctx.currentTime;
  for (const L of Object.values(S.lechos)) { if (L.objetivo === 0) { L.quieto = L.quieto || now; if (now - L.quieto > 8) lechoPara(L); } else L.quieto = 0; }
  for (const E of Object.values(S.emisores)) { if (E.objetivo === 0) { E.quieto = E.quieto || now; if (now - E.quieto > 8) emisorPara(E); } else E.quieto = 0; }
}

function aplicarNivel(cambio) {
  const N = NIVELES[S.nivel] || NIVELES.L0, F = S.flags;
  for (const n of LECHOS) {
    const L = lecho(n), v = N.lecho[n] || 0;
    if (v > 0) lechoArranca(n);
    if (Math.abs(v - L.objetivo) > 1e-4) { L.objetivo = v; target(L.g.gain, v); }
  }
  // fuego de la chimenea: en la gran estancia; desde los pisos de arriba, apagado y lejano
  const vfu = (N.fuego || 0) * 0.9, fu = emisor("fuego", vfu, { ref: 2.0, rolloff: 1.3, esp: "sala", envio: 0.3 });
  if (fu) { setPos(fu.p, ...CHIMENEA); if (cambio || fu.nivel !== S.nivel) { fu.nivel = S.nivel; fu.f.frequency.setTargetAtTime(S.nivel === "L1" ? 14000 : 650, S.ctx.currentTime, 0.8); } }
  emisorNivel(fu, vfu, S.buf.fuego);
  // corriente de aire por la fisura del altar (más fuerte, y sin el filtro de la piedra, cuando el altar se ha movido)
  const lugar = N.fisura; let vf = 0;
  if (lugar === "altar") vf = F.altarMoved ? 0.8 : 0.18; else if (lugar === "pasadizo") vf = 0.85; else if (lugar === "boca") vf = 0.25;
  const fi = emisor("fisura", vf, { ref: 2.0, rolloff: 1.1, esp: "cripta", envio: 0.35 });
  if (fi && lugar) {
    const clave = lugar + (F.altarMoved ? "+" : "");
    if (fi.lugar !== clave) {
      const p = FISURA[lugar], ahora = fi.p.positionX ? [fi.p.positionX.value, fi.p.positionY.value, fi.p.positionZ.value] : p;
      rampPos(fi.p, [fi.lugar ? ahora : p, p], S.ctx.currentTime, fi.lugar && !cambio ? 2 : 0.05); fi.lugar = clave;
      fi.f.frequency.setTargetAtTime(lugar === "altar" && !F.altarMoved ? 900 : 7000, S.ctx.currentTime, 0.6);
    }
  }
  emisorNivel(fi, vf, S.buf.fisura, F.altarMoved && lugar === "altar" ? 0.7 : FUNDIDO);
  // las flautas de los dos flautistas idiotas y amorfos, muy lejos
  for (const [i, n] of [[0, "flauta_a"], [1, "flauta_b"]]) {
    const v = (N.flautas || 0) * (i ? 0.85 : 0.9), E = emisor(n, v, { modelo: "equalpower", ref: 12, rolloff: 1, esp: "caverna", envio: 0.5, lp: 2500 });
    if (E && !E.colocado) { setPos(E.p, ...FLAUTISTAS[i]); E.colocado = true; }
    emisorNivel(E, v, S.buf[n], 2.0);
  }
  // Hanwell: la lámpara
  const vla = (N.lampara || 0) * 0.32, la = emisor("lampara", vla, { modelo: "equalpower", ref: 1.2, rolloff: 1 });
  if (la && !la.colocado) { setPos(la.p, ...LAMPARA); la.colocado = true; }
  emisorNivel(la, vla, S.buf.lampara);
  // el tropel en los muros de la torre (las oleadas las lleva update)
  const vtr = N.tropel ? 0.5 * Math.pow(S.ratInt, 2) : 0, tr = emisor("ratas_tropel", vtr, { ref: 1.8, rolloff: 1, esp: "sala", envio: 0.15, lp: 1900 });
  if (tr && (!N.tropel || !tr.src || cambio)) emisorNivel(tr, vtr, S.buf.ratas_tropel, 1.5);
}

export function update(dt, nivel, ratInt = 0, t = 0, flags = {}) {
  if (!S || !S.ctx || S.ctx.state === "closed") return;
  S.flags = flags || {}; S.ratInt = ratInt || 0; S.ultimoUpdate = performance.now();
  // oyente = cámara
  const cam = S.camera, Lis = S.ctx.listener;
  if (cam && S.fw) {
    S.fw.set(0, 0, -1).applyQuaternion(cam.quaternion); S.up.set(0, 1, 0).applyQuaternion(cam.quaternion); const p = cam.position;
    if (Lis.positionX) { Lis.positionX.value = p.x; Lis.positionY.value = p.y; Lis.positionZ.value = p.z;
      Lis.forwardX.value = S.fw.x; Lis.forwardY.value = S.fw.y; Lis.forwardZ.value = S.fw.z; Lis.upX.value = S.up.x; Lis.upY.value = S.up.y; Lis.upZ.value = S.up.z; }
    else { Lis.setPosition(p.x, p.y, p.z); Lis.setOrientation(S.fw.x, S.fw.y, S.fw.z, S.up.x, S.up.y, S.up.z); }
  }
  const cambio = nivel !== S.nivel || flags.altarMoved !== S.altarPrev;
  const nuevoNivel = nivel !== S.nivel;
  S.altarPrev = flags.altarMoved;
  if (cambio) { S.nivel = nivel; S.nivelDef = NIVELES[nivel] || NIVELES.L0; aplicarNivel(nuevoNivel); }
  if (!S.man) return;
  const N = S.nivelDef, P = S.player.pos, f = pies();
  // el tropel corre por el muro circular de la torre, alrededor del jugador, con oleadas
  const tr = S.emisores.ratas_tropel;
  if (tr && N.tropel) {
    S.tropelW += (Math.random() - 0.5) * dt * 1.2; S.tropelW = Math.max(-0.9, Math.min(0.9, S.tropelW)); if (Math.random() < dt * 0.08) S.tropelW = -S.tropelW;
    S.tropelAng += S.tropelW * dt;
    const r = 5.9, x = TORRE[0] + Math.cos(S.tropelAng) * r, z = TORRE[1] + Math.sin(S.tropelAng) * r, y = f + 1.3 + Math.sin(t * 0.6) * 1.1;
    setPos(tr.p, x, y, z);
    S.tropelSurge -= dt; if (S.tropelSurge <= 0 && tr.src) { S.tropelSurge = rnd(6, 16); tr.objetivo = 0.5 * Math.pow(S.ratInt, 2) * rnd(0.55, 1.25); target(tr.g.gain, tr.objetivo, 1.6); }
  }
  const poisson = (tasa) => tasa > 0 && Math.random() < tasa * dt;
  // ratas en las paredes (solo las oyen el narrador... y los gatos)
  if (S.nivel !== "L8") {
    const tasaRata = ratInt > 0 ? 0.02 + 0.22 * ratInt * ratInt : 0;
    if (poisson(tasaRata)) carreraRata(ratInt);
    if (poisson(tasaRata * 0.45)) aranazoRata(ratInt);
  } else if (poisson(N.ratasHanwell)) { carreraRata(0.6, true); if (Math.random() < 0.3) setTimeout(() => S && carreraRata(0.5, true), rnd(600, 1600)); }
  // L0: grajos lejanos sobre el valle; desde dentro, apagados por los muros
  if (poisson(N.grajos)) { const a = Math.random() * 6.28, d = rnd(50, 110); suelto("grajos", { pts: [[P.x + Math.cos(a) * d, f + rnd(15, 35), P.z + Math.sin(a) * d]], gain: rnd(0.45, 0.75), modelo: "equalpower", ref: 30, lp: 5000 }); }
  if (poisson(N.grajosDentro)) { const a = Math.random() * 6.28, d = rnd(30, 60); suelto("grajos", { pts: [[P.x + Math.cos(a) * d, f + 12, P.z + Math.sin(a) * d]], gain: rnd(0.18, 0.28), modelo: "equalpower", ref: 20, lp: 750 }); }
  // L1–L3: la casa vieja cruje (vigas arriba, tablas abajo)
  if (poisson(N.crujidos)) { const arriba = Math.random() < 0.55; suelto("crujidos", { pts: [alrededor(3, 8, arriba ? 2.8 : -0.3, arriba ? 4.2 : 0.1)], gain: rnd(0.3, 0.6), lp: arriba ? 3200 : 4500, esp: "sala", envio: 0.3, rate: rnd(0.9, 1.08) }); }
  // goteo: cripta y pasadizo cerca; gruta y caverna, lejos y con eco largo
  if (poisson(N.goteo)) suelto("goteo", { pts: [alrededor(2, 9, 0.05, 0.3)], gain: rnd(0.22, 0.55), esp: N.espacio, envio: 0.75, ref: 1.5, rate: rnd(0.9, 1.15) });
  if (poisson(N.goteoLejos)) suelto("goteo", { pts: [alrededor(10, 38, -1, 4)], gain: rnd(0.35, 0.8), esp: N.espacio, envio: 1.1, ref: 5, modelo: "equalpower", rate: rnd(0.85, 1.1) });
  // huesos: el rumor de la escalera de huesos y los montones de la gruta
  if (poisson(N.huesosCerca)) suelto("huesos", { pts: [alrededor(3, 7, -2.5, -0.5)], gain: rnd(0.25, 0.4), esp: N.espacio, envio: 0.6, ref: 2 });
  if (poisson(N.huesos)) suelto("huesos", { pts: [alrededor(12, 40, -1, 2)], gain: rnd(0.45, 0.75), esp: N.espacio, envio: 1.0, ref: 6, modelo: "equalpower", rate: rnd(0.85, 1.05) });
  // flautas: cuanto más lejos, más apagadas
  for (const [i, n] of [[0, "flauta_a"], [1, "flauta_b"]]) {
    const E = S.emisores[n]; if (!E || !E.src) continue; const q = FLAUTISTAS[i];
    const d = Math.hypot(P.x - q[0], P.y - q[1], P.z - q[2]); E.f.frequency.value = Math.max(500, Math.min(3200, 115000 / Math.max(1, d)));
  }
}

// ---- ayudas de depuración y control ------------------------------------------------------------------------
export function volumen(v) { if (S) target(S.master.gain, Math.max(0, Math.min(1.5, v)) * 1, 0.3); }
export function silenciar(si = true) { if (S) target(S.master.gain, si ? 0 : VOL, 0.3); }
export function estado() {
  if (!S) return { iniciado: false };
  const g = (x) => Math.round(x * 1000) / 1000;
  let rms = -120; try { const b = new Float32Array(S.medidor.fftSize); S.medidor.getFloatTimeDomainData(b); let e = 0; for (const v of b) e += v * v; rms = Math.round(10 * Math.log10(e / b.length + 1e-12) * 10) / 10; } catch (e) {}
  return { iniciado: true, ctx: S.ctx.state, salida_db: rms, sr: S.ctx.sampleRate, opus: S.opus, listo: S.listo, cargados: S.cargados, nivel: S.nivel, voces: S.voces,
    formato: S.formato, duraciones: Object.fromEntries(Object.entries(S.buf).map(([k, b]) => [k, Math.round(b.duration * 1000) / 1000])), eventos: { ...S.eventos }, errores: S.errores.slice(0, 20), duck: g(S.duck.gain.value), master: g(S.master.gain.value),
    lechos: Object.fromEntries(Object.entries(S.lechos).map(([k, L]) => [k, { g: g(L.g.gain.value), obj: L.objetivo, sonando: !!L.src }])),
    emisores: Object.fromEntries(Object.entries(S.emisores).map(([k, E]) => [k, { g: g(E.g.gain.value), obj: g(E.objetivo), sonando: !!E.src }])) };
}

// Graba la salida real durante `seg` segundos (para escuchar y revisar el ambiente; lo usa tools/sonido/probar.py --grabar)
export function grabar(seg = 10) {
  return new Promise((res, rej) => {
    if (!S || !window.MediaRecorder) return rej(new Error("sin MediaRecorder"));
    const dest = S.ctx.createMediaStreamDestination(); S.limit.connect(dest);
    const tipo = MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "";
    const rec = new MediaRecorder(dest.stream, tipo ? { mimeType: tipo, audioBitsPerSecond: 128000 } : {}), trozos = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) trozos.push(e.data); };
    rec.onstop = () => { try { S.limit.disconnect(dest); } catch (e) {} res(new Blob(trozos, { type: rec.mimeType || "audio/webm" })); };
    rec.start(250); setTimeout(() => rec.stop(), seg * 1000);
  });
}

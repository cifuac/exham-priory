// (11-dic) Precalentado: que el recorrido no se congele al entrar en una sala por primera vez.
//
// Medido en el simulador de iPhone: la primera vez que se veía cada zona (estudio, cripta, gruta, caverna…) la imagen se paraba
// de 1 a 17 s mientras el navegador descodificaba sus texturas, las subía a la tarjeta gráfica y compilaba ~40 shaders nuevos.
// Ahora, en cuanto el priorato está cargado (con la portada a la vista), y sin bloquear la página:
//   1. descodifica las imágenes fuera del hilo principal (img.decode),
//   2. las sube a la tarjeta de pocas en pocas, con un tope de milisegundos por fotograma,
//   3. compila los shaders de todos los materiales en paralelo (KHR_parallel_shader_compile, en Safari y Chrome),
//   4. mientras sigue la portada, dibuja cada zona una vez fuera de pantalla (sube su geometría y prepara el estado de la GPU).
// Si se entra antes de que termine, sigue en segundo plano con un tope menor y sin el paso 4, en el orden del recorrido.
// 5. En el teléfono, cuando una imagen ya está en la tarjeta, suelta la copia que el navegador guardaba en memoria (~500 MB tras
//    recorrerlo todo): en Safari de iPhone esas copias, más las de la tarjeta, llevaban la pestaña al límite y la cerraban.
// Con el perfil ligero (teléfonos de 2 GB, o tras perder el contexto WebGL) solo se compilan los shaders: subir todas las texturas
// y dibujar todas las zonas de una vez llenaba la memoria gráfica y el navegador retiraba el contexto (emulador Android de 2 GB).
// Ahí las texturas suben sala a sala, como antes, y cada copia se suelta (paso 5) cuando el recorrido ya la ha subido.
// (12-dic) 6. En el teléfono, antes de subirlas, las texturas se comprimen a ASTC en su propia tarjeta gráfica (js/comprimir.js): ocupan
// la sexta parte. Era la causa de que en el iPhone la página se cerrara y volviera a cargar: ~700 MB de texturas sin comprimir.
import * as THREE from "three";
import { crearCompresor, ponComprimida } from "./comprimir.js";

const cuadro = () => new Promise((r) => requestAnimationFrame(() => r()));

// texturas de todos los materiales de la escena (también las de los uniformes de los ShaderMaterial), agrupadas por imagen
function texturasPorFuente(scene) {
  const porFuente = new Map();
  const mira = (v) => {
    if (!v || !v.isTexture || v.isRenderTargetTexture || v.isDataTexture || !v.source) return;
    let s = porFuente.get(v.source); if (!s) porFuente.set(v.source, (s = new Set())); s.add(v);
  };
  scene.traverse((o) => {
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) {
      for (const k in m) mira(m[k]);
      if (m.uniforms) for (const k in m.uniforms) { const u = m.uniforms[k]; if (!u) continue; if (Array.isArray(u.value)) u.value.forEach(mira); else mira(u.value); }
    }
  });
  return porFuente;
}

// imagen «vaciada»: válida para WebGL y con su tamaño, pero sin píxeles. movil.js no la toma por una imagen nueva
const VACIA = (() => { try { const c = document.createElement("canvas"); c.width = c.height = 1; c.__vacia = true; return c; } catch (e) { return null; } })();
const esImagen = (d) => (typeof HTMLImageElement !== "undefined" && d instanceof HTMLImageElement) || (typeof ImageBitmap !== "undefined" && d instanceof ImageBitmap);

export function precalentar({ renderer, scene, camera, paint, zonas, orden, enJuego, soltarCopias, ligero = false, alTenerTexturas = null, alTerminar = null }) {
  const estado = { fase: "imágenes", ligero, subidas: 0, programas: 0, zonas: 0, soltadas: 0, comprimidas: 0, mbTarjeta: 0, mb: 0, ms: 0 };
  window.__precalentado = estado;
  const props = renderer.properties, t0 = performance.now();
  const tope = () => (enJuego() ? 4 : 12); // ms de trabajo por fotograma: poco durante el recorrido, más en la portada

  const subida = (t) => { const p = props.get(t); return t.version > 0 && p.__version === t.version; };

  // en el teléfono, en cuanto todas las texturas de una imagen están en la tarjeta, se suelta la copia del navegador
  function soltarFuente(src, ts) {
    const d = src.data; if (!soltarCopias || !VACIA || !esImagen(d)) return;
    for (const t of ts) if (!subida(t)) return;
    estado.mb += (d.width || d.naturalWidth || 0) * (d.height || d.naturalHeight || 0) * 4 / 1e6;
    src.data = VACIA;
    // ImageBitmap: se cierra. <img>: se desvincula de su archivo; si no, Safari conserva la imagen descodificada (va aparte del elemento)
    // hasta que el recolector pasa, y durante el precalentado la pestaña llegaba a 1,1 GB
    try { if (d.close) d.close(); else d.removeAttribute("src"); } catch (e) {}
    estado.soltadas++;
  }

  // 1. descodificar fuera del hilo principal (de 4 en 4: en el teléfono nunca hay muchas imágenes descodificadas a la vez)
  // 2. subirlas a la tarjeta con tope de milisegundos por fotograma, y 5. soltar las copias de ese lote
  async function imagenes(porFuente) {
    estado.fase = "texturas";
    const pend = [...porFuente.entries()].filter(([src, ts]) => [...ts].some((t) => t.version > 0 && !subida(t)) || (soltarCopias && esImagen(src.data)));
    for (let i = 0; i < pend.length; i += 4) {
      const lote = pend.slice(i, i + 4);
      await Promise.all(lote.map(([src]) => { const d = src.data; return d && d.decode && !d.__vacia && d.complete ? d.decode().catch(() => {}) : null; }));
      const cola = lote.flatMap(([, ts]) => [...ts].filter((t) => t.version > 0 && !subida(t)));
      do {
        await cuadro(); const a = performance.now();
        while (cola.length && performance.now() - a < tope()) { const t = cola.shift(); try { renderer.initTexture(t); estado.subidas++; } catch (e) {} }
      } while (cola.length);
      for (const [src, ts] of lote) soltarFuente(src, ts);
    }
  }

  // teléfono: cada imagen se comprime (ASTC), se sube comprimida y se sueltan las dos copias, de una en una: nunca hay más de una
  // imagen descodificada a la vez. Lo que no se pueda comprimir sigue el camino de siempre (imagenes)
  const comprimibles = (porFuente) => [...porFuente.entries()].filter(([src, ts]) => { const d = src.data, t = [...ts][0];
    return d && !d.__vacia && !t.isCompressedTexture && (esImagen(d) || (t.isCanvasTexture && d instanceof HTMLCanvasElement)) && (d.naturalWidth || d.width) >= 128 && (d.naturalHeight || d.height) >= 128; });
  async function comprimir(porFuente, comp) {
    estado.fase = "texturas";
    for (const [src, ts] of comprimibles(porFuente)) {
      const d = src.data, lista = [...ts].filter((t) => t.version > 0); if (!lista.length) continue;
      try {
        if (d.decode && d.complete === false) await d.decode();
        const hechas = new Map();
        for (const t of lista) {
          const srgb = t.colorSpace === THREE.SRGBColorSpace, k = (t.flipY ? 1 : 0) + (srgb ? 2 : 0);
          if (!hechas.has(k)) hechas.set(k, await comp.comprime(d, t.flipY, srgb));
        }
        if ([...hechas.values()].some((c) => !c)) continue;
        if (enJuego()) await cuadro();
        for (const t of lista) { const c = hechas.get((t.flipY ? 1 : 0) + (t.colorSpace === THREE.SRGBColorSpace ? 2 : 0)); ponComprimida(t, c); renderer.initTexture(t); estado.subidas++; }
        for (const c of hechas.values()) estado.mbTarjeta += c.bytes / 1e6;
        estado.mb += (d.naturalWidth || d.width) * (d.naturalHeight || d.height) * 4 / 1e6; estado.comprimidas++;
        src.data = VACIA; for (const t of lista) t.mipmaps = []; // ya están en la tarjeta: se sueltan la imagen y los bloques
        try { if (d.close) d.close(); else if (d.getContext) d.width = d.height = 1; else d.removeAttribute("src"); } catch (e) {}
      } catch (e) { console.warn("precalentado: comprimir", e); }
      if (comp.perdido()) return;
    }
  }

  // perfil ligero: no se sube nada por adelantado; cada 1,5 s se sueltan las copias de lo que el recorrido ya subió. La lista de
  // texturas se rehace una vez más a los 15 s (materiales que otros módulos crean al final de la carga) y ya no se recorre la escena
  function soltarAlPaso() {
    if (!soltarCopias || !VACIA) return;
    let porFuente = texturasPorFuente(scene), vueltas = 0;
    const tic = () => {
      if (++vueltas === 10) porFuente = texturasPorFuente(scene);
      for (const [src, ts] of porFuente) if (esImagen(src.data)) soltarFuente(src, ts);
      setTimeout(tic, 1500);
    };
    setTimeout(tic, 1500);
  }

  async function programas() {
    estado.fase = "shaders";
    // misma salida que el dibujo de la escena (rtScene): así la clave de cada programa coincide con la del recorrido
    const prev = renderer.getRenderTarget(); let p;
    try { renderer.setRenderTarget(paint.rtScene); p = renderer.compileAsync(scene, camera); } finally { renderer.setRenderTarget(prev); }
    await Promise.race([p, new Promise((r) => setTimeout(r, 30000))]); // por si un material no llega a estar listo
    // con la compilación ya hecha en paralelo, leer sus uniformes es inmediato; se hace aquí, de pocos en pocos, y no en el primer dibujo
    const lista = renderer.info.programs.slice();
    while (lista.length) {
      await cuadro(); const a = performance.now();
      while (lista.length && performance.now() - a < tope()) { const pr = lista.shift(); try { pr.getUniforms(); pr.getAttributes(); estado.programas++; } catch (e) {} }
    }
  }

  async function dibujarZonas() {
    // solo con la portada delante: un dibujo de cada zona, entera (sin recorte por la cámara), en un lienzo diminuto con el mismo formato
    const s = paint.rtScene, rt = new THREE.WebGLRenderTarget(8, 8, { type: s.texture.type, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true,
      depthTexture: new THREE.DepthTexture(8, 8, THREE.UnsignedIntType), samples: s.samples });
    estado.fase = "zonas";
    for (const id of orden) {
      if (enJuego()) break;
      const z = zonas.find((q) => q.id === id && q._grp); if (!z) continue;
      await cuadro(); if (enJuego()) break;
      const vis = zonas.map((q) => (q._grp ? q._grp.visible : false)), culled = [];
      try {
        for (const q of zonas) if (q._grp) q._grp.visible = q === z;
        z._grp.traverse((o) => { if (o.isMesh || o.isPoints || o.isLine) { culled.push([o, o.frustumCulled]); o.frustumCulled = false; } });
        const prev = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.setRenderTarget(prev);
        estado.zonas++;
      } catch (e) { console.warn("precalentado: zona", id, e); }
      finally { zonas.forEach((q, i) => { if (q._grp) q._grp.visible = vis[i]; }); for (const [o, f] of culled) o.frustumCulled = f; }
    }
    // y lo que no pertenece a ninguna zona (criaturas, cuadros, librerías, vegetación, faroles…): con el recorrido medido, el
    // primer fotograma en el sótano o en la gruta aún tardaba 0,3-0,5 s por ellos. Lo oculto sigue oculto (colisiones incluidas)
    if (!enJuego()) {
      await cuadro();
      const grupos = new Set(zonas.map((q) => q._grp).filter(Boolean)), vis = zonas.map((q) => (q._grp ? q._grp.visible : false)), culled = [];
      const rec = (o) => { if (grupos.has(o)) return; if (o.isMesh || o.isPoints || o.isLine) { culled.push([o, o.frustumCulled]); o.frustumCulled = false; } for (const c of o.children) rec(c); };
      try {
        if (!enJuego()) {
          for (const q of zonas) if (q._grp) q._grp.visible = false;
          rec(scene);
          const prev = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.setRenderTarget(prev);
          estado.zonas++;
        }
      } catch (e) { console.warn("precalentado: resto", e); }
      finally { zonas.forEach((q, i) => { if (q._grp) q._grp.visible = vis[i]; }); for (const [o, f] of culled) o.frustumCulled = f; }
    }
    rt.dispose(); if (rt.depthTexture) rt.depthTexture.dispose();
  }

  (async () => {
    try {
      await cuadro();
      let comp = null;
      if (soltarCopias && VACIA) {
        try { comp = crearCompresor(renderer, { tope: ligero ? 512 : 1024 }); } catch (e) { console.warn("comprimir", e); }
        if (comp) await comprimir(texturasPorFuente(scene), comp);
      }
      if (alTenerTexturas) try { alTenerTexturas(); } catch (e) {}
      if (ligero && !comp) { await programas(); soltarAlPaso(); }
      else {
        let porFuente = texturasPorFuente(scene);
        await imagenes(porFuente);
        await programas();
        if (!enJuego()) await dibujarZonas();
        // lo que haya aparecido entretanto (materiales que otros módulos crean al final de la carga)
        porFuente = texturasPorFuente(scene); if (comp) await comprimir(porFuente, comp); await imagenes(porFuente);
        if (comp) comp.suelta();
      }
      estado.fase = "listo"; estado.ms = Math.round(performance.now() - t0); estado.mb = Math.round(estado.mb); estado.mbTarjeta = Math.round(estado.mbTarjeta);
      console.info("precalentado", JSON.stringify(estado));
    } catch (e) { estado.fase = "error"; console.warn("precalentado", e); }
    try { if (alTerminar) alTerminar(estado); } catch (e) {}
  })();
  return estado;
}

// Interfaz: láminas (códice abierto, js/laminas/codice.js), mapa de niveles, HUD.
import { LAMINAS, NIVELES } from "./content.js";
import { Codice } from "./laminas/codice.js";

// 28-nov: el usuario pidió quitar «todos esos signos» (los filetes con rombo central bajo los rótulos del HUD, del aviso de lugar, de los
// fundidos, de los controles y del mapa). Se ocultan aquí para no depender del marcado de index.html.
{ const st = document.createElement("style"); st.id = "sin-filetes";
  st.textContent = "#hint.nueva{box-shadow:0 0 0 1px rgba(201,183,146,.7),0 0 18px rgba(201,183,146,.35);animation:hint-latido 2.6s ease-in-out infinite}@keyframes hint-latido{50%{box-shadow:0 0 0 1px rgba(230,214,180,.95),0 0 28px rgba(201,183,146,.6)}}@media (prefers-reduced-motion:reduce){#hint.nueva{animation:none}}.k-filete{display:none!important}#poi::after,#fade .txt::before,#fade .txt::after{content:none!important;display:none!important}";
  document.head.appendChild(st); }

const lancetPath = (w, h, x = 0, y = 0) => { const sY = Math.sqrt(w * w - (w / 2) ** 2); return `M${x} ${y + h} L${x} ${y + sY} A ${w} ${w} 0 0 1 ${x + w / 2} ${y} A ${w} ${w} 0 0 1 ${x + w} ${y + sY} L ${x + w} ${y + h} Z`; };

export const SVG = {
  // contador de láminas del HUD: una lanceta por lámina, rellena si ya se leyó
  lancetSmall(on) { return `<svg viewBox="0 0 11 22"><path d="${lancetPath(11, 22)}" fill="${on ? "var(--musgo)" : "none"}" stroke="var(--tinta)" stroke-width="1" opacity="${on ? 1 : .5}"/></svg>`; },
};

export class UI {
  constructor(app) {
    this.app = app;
    this.visited = new Set();
    this.el = {
      lamina: document.getElementById("lamina"), map: document.getElementById("map"), hint: document.getElementById("hint"), hintText: document.getElementById("hintText"),
      poi: document.getElementById("poi"), lvlEyebrow: document.getElementById("lvlEyebrow"), lvlName: document.getElementById("lvlName"), needle: document.getElementById("needle"),
      progLancets: document.getElementById("progLancets"), progCount: document.getElementById("progCount"), fade: document.getElementById("fade"), fadeTxt: document.getElementById("fadeTxt"),
    };
    this.open = null;
    this.codice = new Codice(this.el.lamina, { onCerrar: () => this.closeLamina() });
    this.renderProgress();
    try { const v = JSON.parse(localStorage.getItem("exham.visited") || "[]"); v.forEach(id => this.visited.add(id)); this.renderProgress(); } catch (e) {}
    // con la lámina abierta el teclado es del códice: Esc cierra, ← → y Re Pág / Av Pág pasan la hoja, Inicio y Fin
    document.addEventListener("keydown", (e) => {
      if (this.open) { this.codice.teclado(e); return; }
      if (e.key === "Escape" && this.el.map.classList.contains("on")) this.closeMap();
    });
  }
  save() { try { localStorage.setItem("exham.visited", JSON.stringify([...this.visited])); } catch (e) {} }
  renderProgress() {
    this.el.progLancets.innerHTML = LAMINAS.map(l => SVG.lancetSmall(this.visited.has(l.id))).join("");
    this.el.progCount.textContent = `${this.visited.size} / ${LAMINAS.length}`;
  }
  setLevel(lv) {
    const n = NIVELES.find(x => x.id === lv); if (!n) return;
    this.el.lvlEyebrow.textContent = `Estación ${n.numeral} · ${n.nombre.split(" · ")[0]}`;
    this.el.lvlName.textContent = n.nombre.split(" · ")[1] || n.nombre;
  }
  setCompass(yaw) { this.el.needle.style.transform = `rotate(${(-yaw * 180 / Math.PI)}deg)`; }
  hint(text, show = true) { text = text || ""; const on = !!(show && text); if (text === this._hintT && on === this._hintOn) return; this._hintT = text; this._hintOn = on; this.el.hintText.textContent = text; this.el.hint.classList.toggle("on", on); } // (11-dic) solo si cambia: se llama en cada fotograma
  poi(text) { if (text) { if (this.el.poi.textContent !== text) this.el.poi.textContent = text; this.el.poi.classList.add("on"); } else this.el.poi.classList.remove("on"); }
  fade(text, ms = 3200) {
    return new Promise(res => { this.el.fadeTxt.innerHTML = text || ""; this.el.fade.classList.add("on"); setTimeout(() => { res(); }, ms); });
  }
  unfade() { this.el.fade.classList.remove("on"); }

  // ---------- Lámina: el códice abierto (js/laminas/codice.js) ----------
  openLamina(l) {
    if (!l) return;
    if (this.open) this.closeLamina(true);
    this.open = l; this.openT = performance.now(); this.visited.add(l.id); this.save(); this.renderProgress();
    this.codice.abrir(l);
    this.app.onLaminaOpen && this.app.onLaminaOpen(l);
  }
  // silent: sin avisar a main.js (se abre otra lámina encima); la salida del códice dura 0,3 s, pero el recorrido sigue ya
  closeLamina(silent = false) {
    const l = this.open; this.open = null;
    this.codice.cerrar(silent);
    if (!silent) this.app.onLaminaClose && this.app.onLaminaClose(l);
  }

  // ---------- Mapa (ventana del kit: hoja de papel con marco gótico; tools/portada_plan/kit.md) ----------
  openMap(currentLevel) {
    const leidas = (n) => LAMINAS.filter(l => l.nivel === n.id && this.visited.has(l.id)).length, total = (n) => LAMINAS.filter(l => l.nivel === n.id).length;
    // nombre del nivel y lugar («Exterior · el precipicio y los huertos»): en columnas estrechas el lugar baja a su propia línea
    const nom = (t) => { const [a, ...b] = t.split(" · "); return b.length ? `<span class="k-fila__nom"><span class="k-fila__n1">${a}</span><span class="k-fila__sep"> · </span><span class="k-fila__n2">${b.join(" · ")}</span></span>` : `<span class="k-fila__nom">${t}</span>`; };
    const lv = NIVELES.map(n => { const aqui = n.id === currentLevel;
      return `<li><button type="button" class="k-fila" data-lv="${n.id}"${aqui ? ' aria-current="location"' : ""}><span class="k-fila__num">${n.numeral}</span>${nom(n.nombre)}<span class="k-fila__cuenta">${aqui ? "Aquí · " : ""}${leidas(n)}/${total(n)}<span class="k-solo-lector"> láminas leídas</span></span></button></li>`; }).join("");
    const la = LAMINAS.map(l => { const vista = this.visited.has(l.id);
      return `<li><button type="button" class="k-lamina-item${vista ? "" : " is-nueva"}" data-l="${l.id}"><svg viewBox="0 0 11 22" aria-hidden="true"><path d="${lancetPath(10, 21, .5, .5)}" fill="${vista ? "var(--musgo)" : "none"}"/></svg><b>${l.numeral}</b><span>${l.titulo}</span><span class="k-solo-lector">${vista ? " (leída)" : " (sin leer)"}</span></button></li>`; }).join("");
    const m = this.el.map;
    this._mapaFoco = document.activeElement;
    m.innerHTML = `<div class="k-ventana" role="dialog" aria-modal="true" aria-labelledby="mapaTit">
      <div class="k-hoja"><div class="k-ventana__cuerpo">
        <div>
          <p class="k-antetitulo">Mapa del recorrido<span class="k-antetitulo__mas">&nbsp;· Exham&nbsp;Priory</span></p>
          <h2 class="k-ventana__titulo" id="mapaTit">Del borde del precipicio al abismo</h2>
          <p>El recorrido desciende. Cada estación abre sus láminas al acercarse a los lugares que el cuento describe; desde aquí puedes volver a cualquier estación. El oeste, el precipicio y el valle, queda siempre marcado en la brújula.</p>
          <ul class="k-niveles" aria-label="Estaciones del recorrido">${lv}</ul>
          <div class="k-leyenda"><kbd class="k-tecla">M</kbd> o <kbd class="k-tecla">Esc</kbd> <span>para volver al recorrido</span><button type="button" class="k-btn-texto k-mapa-reinicio" id="mapaReinicio">Empezar de nuevo</button></div>
        </div>
        <div>
          <p class="k-antetitulo" id="mapaLam">Láminas · ${this.visited.size} de ${LAMINAS.length}</p>
          <p class="k-nota">La lanceta llena marca las ya leídas; desde aquí puedes abrir cualquiera.</p>
          <ul class="k-laminas" aria-labelledby="mapaLam">${la}</ul>
        </div>
      </div><span class="k-mas" aria-hidden="true">Más abajo</span></div>
      <button type="button" class="k-btn-ico k-ventana__cerrar" aria-label="Cerrar el mapa (M o Esc)" title="Cerrar el mapa (M o Esc)"><i class="k-ico k-ico--cerrar" aria-hidden="true"></i></button>
    </div>`;
    m.classList.add("on");
    // pista de desplazamiento: el borde se funde y una cartela «Más abajo» mientras quede lista por ver
    const ven = m.querySelector(".k-ventana"), cu = m.querySelector(".k-ventana__cuerpo");
    const pista = () => { const resto = cu.scrollHeight - cu.clientHeight - cu.scrollTop; ven.classList.toggle("hay-arriba", cu.scrollTop > 4); ven.classList.toggle("hay-abajo", resto > 4); };
    cu.addEventListener("scroll", pista, { passive: true }); this._mapaPista = pista; addEventListener("resize", pista); requestAnimationFrame(pista);
    m.querySelectorAll("[data-lv]").forEach(b => b.onclick = () => { this.closeMap(); this.app.teleport(b.dataset.lv); });
    m.querySelectorAll("[data-l]").forEach(b => { const l = LAMINAS.find(x => x.id === b.dataset.l);
      b.onclick = () => { this.closeMap(); this.openLamina(l); };
      b.onpointerenter = b.onfocus = () => this.codice.precargar(l); }); // (6-dic) al señalarla ya se precarga
    m.querySelector(".k-ventana__cerrar").onclick = () => this.closeMap();
    // (29-nov) empezar de nuevo: primer clic pide confirmación; el segundo borra el progreso y recarga (portada, altar en su sitio, todo de cero)
    const rb = m.querySelector("#mapaReinicio"); let armado = 0;
    rb.onclick = () => {
      if (!armado) { rb.textContent = `¿Borrar el progreso (${this.visited.size} / ${LAMINAS.length}) y volver a la portada? Pulsa otra vez`; rb.classList.add("aviso");
        armado = setTimeout(() => { armado = 0; rb.textContent = "Empezar de nuevo"; rb.classList.remove("aviso"); }, 5000); return; }
      clearTimeout(armado);
      try { for (const k of Object.keys(localStorage)) if (k.startsWith("exham.")) localStorage.removeItem(k); } catch (e) {}
      this.visited.clear(); location.reload();
    };
    m.onclick = (e) => { if (e.target === m) this.closeMap(); }; // clic en el velo, fuera de la hoja
    // el foco no sale de la ventana mientras está abierta
    m.onkeydown = (e) => { if (e.key !== "Tab") return; const f = [...m.querySelectorAll("button")], i = f.indexOf(document.activeElement);
      if (i === -1 || (e.shiftKey ? i === 0 : i === f.length - 1)) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } };
    (m.querySelector("[aria-current]") || m.querySelector(".k-ventana__cerrar")).focus({ preventScroll: true });
  }
  closeMap() {
    const m = this.el.map; m.classList.remove("on"); m.innerHTML = ""; m.onclick = m.onkeydown = null;
    if (this._mapaPista) { removeEventListener("resize", this._mapaPista); this._mapaPista = null; }
    const f = this._mapaFoco; this._mapaFoco = null; if (f && f !== document.body && f.isConnected && f.focus) f.focus({ preventScroll: true });
    this.app.onMapClose && this.app.onMapClose();
  }
  get mapOpen() { return this.el.map.classList.contains("on"); }
}

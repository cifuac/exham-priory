// Exham Priory · perfil de teléfono y ahorro de memoria de las texturas. Lo importa main.js antes que nada (import estático), para
// que los parches de los cargadores estén puestos antes de que ningún módulo pida un modelo o una textura.
//
// 1) Texturas compartidas (en todos los equipos; no cambia nada de lo que se ve). TextureLoader creaba una textura nueva, con su
//    imagen decodificada y su copia en la tarjeta gráfica, cada vez que se le pedía la misma URL: g_cal.jpg, por ejemplo, se
//    cargaba unas quince veces. Ahora todas las peticiones de una misma URL comparten la imagen (THREE.Source); cada una sigue
//    siendo una textura propia (repetición, desplazamiento, filtros), y three solo duplica la copia en la tarjeta si cambian los
//    parámetros de muestreo.
// 2) Teléfono (iPhone, Android): los modelos y texturas que traen imágenes de 2048 px se piden en su variante de assets/movil/
//    (tools/movil/hacer_variantes.py: las mismas mallas byte a byte, con las imágenes a 1024 px). En la pantalla del teléfono no
//    se distinguen, pero ocupan la cuarta parte: con las de 2048 Safari de iPhone pasaba de su límite de memoria y cerraba la
//    pestaña. También se descargan ~50 MB menos, y el priorato está listo antes.
//    ?movil=1 fuerza el perfil de teléfono en cualquier equipo, ?movil=bajo el de poca memoria y ?movil=0 los desactiva (para comparar).
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const q = (() => { try { return new URLSearchParams(location.search); } catch (e) { return new URLSearchParams(); } })();
// (el puntero principal; no «any-pointer»: los teléfonos con lápiz, como los Galaxy con S Pen, declaran también uno fino)
const tactil = matchMedia("(pointer: coarse)").matches;
const lado = Math.min(screen.width || innerWidth, screen.height || innerHeight);
const ua = navigator.userAgent;
const ios = /iP(hone|od|ad)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const androidMovil = /Android.+Mobile/.test(ua);
const pocaMemoria = typeof navigator.deviceMemory === "number" && navigator.deviceMemory <= 4;
// teléfono: cualquier iPhone o iPad (Safari de iOS limita la memoria de cada pestaña, y es ahí donde se cerraba), cualquier Android
// de teléfono, y cualquier pantalla táctil con el lado corto de teléfono (≤ 600 px) o que declare 4 GB de memoria o menos
export const MOVIL = /^(1|bajo)$/.test(q.get("movil") || "") ? true : q.get("movil") === "0" ? false : (ios || androidMovil || (tactil && (lado <= 600 || pocaMemoria)));
if (MOVIL) document.documentElement.classList.add("movil");
// teléfono con poca memoria (Chrome declara 2 GB o menos; ?movil=bajo lo fuerza): además, ninguna textura pasa de 512 px en la
// tarjeta gráfica (three las reduce al subirlas si el contexto dice que su máximo es 512) y la densidad de píxeles empieza en 1,25.
// En un Android de 2 GB el proceso gráfico de Chrome se quedaba sin memoria y la escena se perdía.
// También tras perder la escena por falta de memoria en esta pestaña (main.js lo apunta en sessionStorage y ofrece volver a cargar).
const recaida = (() => { try { return sessionStorage.getItem("exham.bajo") === "1"; } catch (e) { return false; } })();
// Y en el teléfono, si el arranque anterior no llegó a terminar (el sistema cerró la página por memoria: lo cuenta index.html)
const fallido = MOVIL && (window.__arranquesFallidos || 0) >= 1;
export const BAJO = q.get("movil") === "bajo" || (q.get("movil") !== "0" && q.get("movil") !== "1" && (recaida || fallido || (MOVIL && typeof navigator.deviceMemory === "number" && navigator.deviceMemory <= 2)));
export const DENSIDAD_MAX = BAJO ? 1.25 : 1.5; // (12-dic) 1,75 → 1,5: un 27 % menos de píxeles, en una pantalla donde no se distingue
if (BAJO) {
  document.documentElement.classList.add("movil", "movil-bajo");
  const TOPE = 512, contexto = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (tipo, ...resto) {
    const gl = contexto.call(this, tipo, ...resto);
    if (gl && /^(webgl2?|experimental-webgl)$/.test(tipo) && !gl.__exhamTope) {
      const leer = gl.getParameter.bind(gl); gl.__exhamTope = true;
      gl.getParameter = (p) => (p === gl.MAX_TEXTURE_SIZE ? Math.min(leer(p), TOPE) : leer(p));
    }
    return gl;
  };
}

// rutas que tienen variante para el teléfono (assets/movil/lista.json, la escribe tools/movil/hacer_variantes.py)
const VARIANTES = MOVIL ? new Set(await fetch("assets/movil/lista.json").then((r) => (r.ok ? r.json() : {})).then((j) => j.archivos || []).catch(() => [])) : new Set();
export function rutaMovil(url) {
  if (!VARIANTES.size || typeof url !== "string" || /^(blob|data):/.test(url)) return url;
  const corte = url.search(/[?#]/), resto = corte < 0 ? "" : url.slice(corte), limpia = (corte < 0 ? url : url.slice(0, corte)).replace(/^\.\//, "");
  const clave = limpia.replace(/\.glb$/, ".wasm"); // los modelos se sirven como .wasm (la variante también)
  const i = clave.lastIndexOf("assets/"); if (i < 0) return url;
  const rel = clave.slice(i); if (!VARIANTES.has(rel)) return url;
  return clave.slice(0, i) + "assets/movil/" + rel.slice(7) + resto;
}

// modelos: todas las instancias de GLTFLoader (main.js › loadGLB, criaturas, libreros, vegetación…) pasan por aquí
if (VARIANTES.size) {
  const cargarGltf = GLTFLoader.prototype.load;
  GLTFLoader.prototype.load = function (url, ...resto) { return cargarGltf.call(this, rutaMovil(url), ...resto); };
}

// texturas sueltas: una imagen por URL, compartida
const COMPARTIDAS = new Map();
const cargarTex = THREE.TextureLoader.prototype.load;
THREE.TextureLoader.prototype.load = function (url, onLoad, onProgress, onError) {
  if (typeof url !== "string" || /^(blob|data):/.test(url)) return cargarTex.call(this, url, onLoad, onProgress, onError); // las de los GLB, tal cual
  url = rutaMovil(url);
  const clave = (this.path || "") + url + "|" + (this.crossOrigin || "");
  let c = COMPARTIDAS.get(clave);
  if (c && c.fuente.data && c.fuente.data.__vacia) { COMPARTIDAS.delete(clave); c = null; } // copia ya soltada (precalentar.js): se vuelve a pedir
  if (!c) {
    const fuente = new THREE.Source(); const grupo = []; c = { fuente, grupo, lista: false, esperan: [] };
    // si alguien coloca la imagen en una de las texturas del grupo (el reintento de look.js y de pinturas.js hace t.image = …),
    // todas las demás se vuelven a subir a la tarjeta
    let dato = fuente.data;
    Object.defineProperty(fuente, "data", { configurable: true, enumerable: true, get: () => dato,
      set: (v) => { dato = v; if (v && !v.__vacia && (v.width || v.naturalWidth)) for (const t of grupo) t.needsUpdate = true; } }); // (precalentar.js suelta la copia con una imagen vacía)
    COMPARTIDAS.set(clave, c);
    const il = new THREE.ImageLoader(this.manager); il.setCrossOrigin(this.crossOrigin); il.setPath(this.path);
    const cc = c;
    il.load(url, (img) => {
      cc.lista = true; fuente.data = img; // marca needsUpdate en todo el grupo
      const e = cc.esperan; cc.esperan = []; for (const [t, ok] of e) if (ok) ok(t);
    }, onProgress, (err) => {
      COMPARTIDAS.delete(clave); // la próxima petición lo vuelve a intentar
      const e = cc.esperan; cc.esperan = []; for (const [, , ko] of e) if (ko) ko(err);
    });
  }
  const t = new THREE.Texture(); t.source = c.fuente; c.grupo.push(t);
  if (c.lista) { t.needsUpdate = true; if (onLoad) queueMicrotask(() => onLoad(t)); }
  else c.esperan.push([t, onLoad, onError]);
  return t;
};

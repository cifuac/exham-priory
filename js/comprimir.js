// (12-dic) Texturas comprimidas en el propio teléfono.
//
// Una imagen de 1024 px ocupa 5,6 MB en la tarjeta gráfica (4 bytes por píxel, más sus mipmaps), y el recorrido usa unas 170: más de
// 700 MB. En el iPhone esa memoria se le cuenta a la página, junto a la suya, y pasada la carga iOS la cerraba y la volvía a abrir.
// Aquí cada imagen, en cuanto está descodificada, se comprime en la tarjeta gráfica a ASTC, el formato que leen directamente los
// teléfonos: 5×5 (5,1 bits por píxel, seis veces menos) o, si tiene transparencia, 4×4 (cuatro veces menos). No hay archivos nuevos que
// descargar, y sirve también para las texturas que el recorrido retoca al cargar (esqueletos, farol…).
//
// Cómo: un segundo contexto WebGL2, solo para esto y que se suelta al terminar. La imagen se sube, se le hacen los mipmaps (los sRGB, en
// luz lineal, como three), y un sombreador escribe un bloque ASTC (128 bits) en cada píxel de un lienzo RGBA32UI: dos colores extremos
// por bloque (eje principal, con un ajuste por mínimos cuadrados) y un peso de 2 bits por texel. Los bloques se leen sin bloquear (PBO).
import * as THREE from "three";

const VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

// N: lado del bloque. Con 5×5 y 2 bits por peso quedan 61 bits para los extremos (6 de 8 bits: RGB); con 4×4, 79 (8 de 8 bits: RGBA)
const FS = (N, alfa) => `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
#define N ${N}
#define NN ${N * N}
#define V ${alfa ? "vec4" : "vec3"}
uniform sampler2D img; uniform int nivel; uniform ivec2 tam; uniform bool srgb;
out uvec4 bloque;
vec3 aSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-6)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
uvec4 b = uvec4(0u);
void pon(int pos, int n, uint v){ int w = pos >> 5, s = pos & 31; b[w] |= v << s; if (s + n > 32) b[w + 1] |= v >> (32 - s); }
void main(){
  ivec2 o = ivec2(gl_FragCoord.xy) * N; V c[NN]; V media = V(0.0), mn = V(1.0), mx = V(0.0);
  for (int y = 0; y < N; y++) for (int x = 0; x < N; x++) {
    vec4 t = texelFetch(img, min(o + ivec2(x, y), tam - 1), nivel); if (srgb) t.rgb = aSRGB(t.rgb);
    V k = V(${alfa ? "t" : "t.rgb"}); c[y * N + x] = k; media += k; mn = min(mn, k); mx = max(mx, k); }
  media /= float(NN);
  // eje principal del bloque, por iteración de potencias (desde la diagonal de la caja, con los signos de su covarianza con el verde)
  V eje = mx - mn;
  { V s = V(0.0); for (int i = 0; i < NN; i++) { V d = c[i] - media; s += d * d.g; } eje *= mix(V(-1.0), V(1.0), vec${alfa ? 4 : 3}(greaterThanEqual(s, V(0.0)))); }
  for (int k = 0; k < 4; k++) { V s = V(0.0); for (int i = 0; i < NN; i++) { V d = c[i] - media; s += d * dot(d, eje); } float m = length(s); if (m < 1e-9) break; eje = s / m; }
  float l = length(eje); eje = l > 1e-6 ? eje / l : V(0.5);
  float a0 = 1e9, a1 = -1e9; for (int i = 0; i < NN; i++) { float t = dot(c[i] - media, eje); a0 = min(a0, t); a1 = max(a1, t); }
  float marg = (a1 - a0) / 24.0;
  V e0 = clamp(media + eje * (a0 + marg), 0.0, 1.0), e1 = clamp(media + eje * (a1 - marg), 0.0, 1.0);
  int w[NN]; const float P[4] = float[4](0.0, 21.0 / 64.0, 43.0 / 64.0, 1.0);
  for (int paso = 0; paso < 2; paso++) {
    V d = e1 - e0; float dd = max(dot(d, d), 1e-9);
    float aa = 0.0, ab = 0.0, bb = 0.0; V ax = V(0.0), bx = V(0.0);
    for (int i = 0; i < NN; i++) { w[i] = int(clamp(floor(dot(c[i] - e0, d) / dd * 3.0 + 0.5), 0.0, 3.0));
      float q = P[w[i]], p = 1.0 - q; aa += p * p; ab += p * q; bb += q * q; ax += c[i] * p; bx += c[i] * q; }
    if (paso == 1) break;
    float det = aa * bb - ab * ab; if (abs(det) < 1e-4) continue; // mínimos cuadrados: los extremos que mejor reproducen el bloque con esos pesos
    e0 = clamp((ax * bb - bx * ab) / det, 0.0, 1.0); e1 = clamp((bx * aa - ax * ab) / det, 0.0, 1.0);
  }
  uvec4 u0 = uvec4(255u), u1 = uvec4(255u);
  ${alfa ? "u0 = uvec4(e0 * 255.0 + 0.5); u1 = uvec4(e1 * 255.0 + 0.5);" : "u0.rgb = uvec3(e0 * 255.0 + 0.5); u1.rgb = uvec3(e1 * 255.0 + 0.5);"}
  // el formato exige que el segundo extremo sume al menos lo que el primero (si no, lo interpreta como «contracción azul»)
  bool gira = u1.r + u1.g + u1.b < u0.r + u0.g + u0.b; if (gira) { uvec4 t = u0; u0 = u1; u1 = t; }
  b.x = ${N === 5 ? "0xE2u" : "0x42u"} | (${alfa ? "12u" : "8u"} << 13);
  pon(17, 8, u0.r); pon(25, 8, u1.r); pon(33, 8, u0.g); pon(41, 8, u1.g); pon(49, 8, u0.b); pon(57, 8, u1.b);
  ${alfa ? "pon(65, 8, u0.a); pon(73, 8, u1.a);" : ""}
  for (int i = 0; i < NN; i++) { uint v = uint(gira ? 3 - w[i] : w[i]); pon(126 - 2 * i, 2, ((v & 1u) << 1) | (v >> 1)); } // los pesos van desde el final, con los bits al revés
  bloque = b;
}`;

const LADO = 512; // bloques por lado del lienzo de salida: da para imágenes de 2048 px con bloques de 4×4

export function crearCompresor(renderer, { tope = 0 } = {}) {
  if (!renderer.extensions.has("WEBGL_compressed_texture_astc")) return null;
  const lienzo = document.createElement("canvas"); lienzo.width = lienzo.height = 1;
  const gl = lienzo.getContext("webgl2", { antialias: false, depth: false, stencil: false, alpha: false, preserveDrawingBuffer: false });
  if (!gl) return null;
  const monta = (N, alfa) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS(N, alfa)]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) { console.warn("comprimir", gl.getShaderInfoLog(h)); return null; } }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn("comprimir", gl.getProgramInfoLog(p)); return null; }
    return { p, N, formato: N === 5 ? THREE.RGBA_ASTC_5x5_Format : THREE.RGBA_ASTC_4x4_Format, nivel: gl.getUniformLocation(p, "nivel"), tam: gl.getUniformLocation(p, "tam"), srgb: gl.getUniformLocation(p, "srgb") };
  };
  const opaco = monta(5, false), conAlfa = monta(4, true);
  const suelta = () => { const e = gl.getExtension("WEBGL_lose_context"); if (e) e.loseContext(); lienzo.width = lienzo.height = 0; };
  if (!opaco || !conAlfa) { suelta(); return null; }
  gl.bindVertexArray(gl.createVertexArray()); gl.disable(gl.DITHER); gl.disable(gl.BLEND);
  const sal = gl.createTexture(), fb = gl.createFramebuffer(), fb1 = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, sal); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, LADO, LADO);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sal, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { suelta(); return null; }
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  const espera = () => new Promise((r) => setTimeout(r, 2));

  // imagen → { formato, mipmaps: [{ data, width, height }…] }. «voltea» y «srgb», como la textura de three que la usa
  async function comprime(im, voltea, srgb) {
    const W = im.naturalWidth || im.width, H = im.naturalHeight || im.height, total = Math.floor(Math.log2(Math.max(W, H))) + 1;
    if (!(W > 0 && H > 0) || Math.max(W, H) > LADO * 4) return null;
    const ent = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ent);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, voltea);
    gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    // ¿tiene transparencia? la media de su canal alfa es el último mipmap (un JPEG nunca la tiene)
    let alfa = false;
    if (!(im.src && /\.jpe?g(\?|$)/i.test(im.src))) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb1); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, ent, total - 1);
      const px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); alfa = px[3] < 255;
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    }
    const q = alfa ? conAlfa : opaco, niveles = []; let bytes = 0, n0 = 0;
    while (tope && Math.max(W >> n0, H >> n0) > tope) n0++; // poca memoria: se empieza en un mipmap menor
    for (let n = n0; n < total; n++) { const w = Math.max(1, W >> n), h = Math.max(1, H >> n), bw = Math.ceil(w / q.N), bh = Math.ceil(h / q.N); niveles.push({ n, w, h, bw, bh, en: bytes }); bytes += bw * bh * 16; }
    const pbo = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes, gl.STREAM_READ);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.useProgram(q.p); gl.uniform1i(q.srgb, srgb ? 1 : 0);
    for (const v of niveles) { gl.viewport(0, 0, v.bw, v.bh); gl.uniform1i(q.nivel, v.n); gl.uniform2i(q.tam, v.w, v.h); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, v.bw, v.bh, gl.RGBA_INTEGER, gl.UNSIGNED_INT, v.en); }
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    for (let i = 0; i < 1500; i++) { const s = gl.clientWaitSync(f, 0, 0); if (s === gl.ALREADY_SIGNALED || s === gl.CONDITION_SATISFIED || s === gl.WAIT_FAILED) break; await espera(); }
    gl.deleteSync(f);
    const todo = new Uint8Array(bytes); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, todo); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.deleteBuffer(pbo); gl.deleteTexture(ent);
    if (gl.isContextLost() || gl.getError() || !todo.subarray(0, 16).some((x) => x)) return null;
    return { formato: q.formato, alfa, bytes, ancho: niveles[0].w, alto: niveles[0].h, mipmaps: niveles.map((v) => ({ data: todo.subarray(v.en, v.en + v.bw * v.bh * 16), width: v.w, height: v.h })) };
  }
  return { comprime, suelta, perdido: () => gl.isContextLost() };
}

// deja una textura de three apuntando a sus datos comprimidos (three la vuelve a subir en el siguiente uso, o con initTexture)
export function ponComprimida(t, c) {
  t.isCompressedTexture = true; t.format = c.formato; t.internalFormat = null; t.type = THREE.UnsignedByteType;
  t.mipmaps = c.mipmaps; t.generateMipmaps = false; t.flipY = false; // ya volteada al comprimir
  t.needsUpdate = true;
}

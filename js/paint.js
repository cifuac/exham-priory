// Acabado de lámina ilustrada (tinta parda + aguada/gouache sobre papel). Lo controla js/look.js.
// Pasadas (por fotograma):
//   1. escena → rtScene (HalfFloat, color lineal + profundidad)             resolución completa
//   2. oclusión ambiental propia (SSAO desde la profundidad)               media resolución
//   3. aguada: Kuwahara ligero + desenfoque de la oclusión (alfa)           media resolución
//   4. halo pintado de llamas y fisuras (umbral + desenfoque)              cuarto de resolución
//   5. luminancia media (mipmap 64×64 → 1×1) y adaptación de exposición    diminuto
//   6. tinta: contornos temblorosos (2ª derivada de 1/z: siluetas y pliegues) + tinta de textura   resolución completa
//   7. tinta estable: el trazo del fotograma anterior, reproyectado con la profundidad, se funde con el nuevo
//      (acotado al mínimo/máximo de la vecindad 3×3: sin estelas)                                    resolución completa
//   8. composición: exposición, gradación por nivel, rayado de pluma anclado a las superficies, contornos de tinta,
//      haces de luz analíticos, granulado de papel y viñeteado                                     resolución completa
// main.js llama a paint.render(t) (o look.render) y paint.setSize(w,h); paint.enabled = false → render directo.
//
// PARPADEO (28 nov): las líneas finas (plomos, tracerías, aristas de arcos) salían a puntos y titilaban al mover la cámara.
// Causas: (a) la escena se pintaba sin antialias (rtScene sin multimuestreo): lo más fino que un píxel aparecía y desaparecía;
// (b) el contorno salía de la profundidad a resolución de pantalla, todo o nada por píxel; (c) el temblor, la presión y las
// roturas del trazo, el registro del color y el rayado usaban ruido FIJO EN LA PANTALLA: al moverse, el dibujo «nadaba» por
// debajo. Arreglo: multimuestreo ×4 en rtScene (profundidad incluida), tinta con memoria temporal reproyectada (pasada 7),
// ruido anclado al mundo (dos octavas según la distancia: tamaño constante en pantalla, sin saltos) y rayado en coordenadas
// del plano de cada superficie con octavas (cada línea del rayado grueso es una de cada dos del fino: al alejarse, las
// intermedias se desvanecen) y borde suavizado con su derivada en píxeles. paint.setAA(false) vuelve al acabado anterior
// (para comparar); ?lkaa=0 lo arranca así.
import * as THREE from "three";

// ---------- texturas procedurales ----------
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function valueNoise(size, cells, seed) { // ruido de valor periódico, interpolación suave
  const r = rng(seed); const g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) g[i] = r();
  const out = new Float32Array(size * size); const sc = cells / size;
  for (let y = 0; y < size; y++) { const fy = y * sc, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), y1 = (y0 + 1) % cells;
    for (let x = 0; x < size; x++) { const fx = x * sc, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % cells;
      const a = g[y0 * cells + x0], b = g[y0 * cells + x1], c = g[y1 * cells + x0], d = g[y1 * cells + x1];
      out[y * size + x] = (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy; } }
  return out;
}
function fbm(size, cellsList, seed) { const out = new Float32Array(size * size); let wsum = 0; cellsList.forEach((c, k) => { const w = Math.pow(0.55, k); wsum += w; const n = valueNoise(size, c, seed + k * 101); for (let i = 0; i < out.length; i++) out[i] += n[i] * w; }); for (let i = 0; i < out.length; i++) out[i] /= wsum; return out; }
function stretch(a) { let lo = 1e9, hi = -1e9; for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; } const k = 1 / Math.max(1e-6, hi - lo); for (let i = 0; i < a.length; i++) a[i] = (a[i] - lo) * k; return a; }
export function makeNoiseTexture(size = 256) {
  const R = stretch(fbm(size, [4, 8, 16, 32], 11)), G = stretch(fbm(size, [6, 12, 24, 48], 37)), B = stretch(fbm(size, [16, 32, 64], 73)), A = stretch(fbm(size, [64, 128], 91));
  const d = new Uint8Array(size * size * 4); for (let i = 0; i < size * size; i++) { d[4 * i] = R[i] * 255; d[4 * i + 1] = G[i] * 255; d[4 * i + 2] = B[i] * 255; d[4 * i + 3] = A[i] * 255; }
  const t = new THREE.DataTexture(d, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
function makePaperTexture(size = 512) { // fibras + grano fino + nubes de encolado
  const f = new Float32Array(size * size); const r = rng(5);
  for (let k = 0; k < 2600; k++) { let x = r() * size, y = r() * size, a = r() * Math.PI * 2; const len = 6 + r() * 26, s = (r() < 0.5 ? -1 : 1) * (0.25 + r() * 0.5);
    for (let i = 0; i < len; i++) { a += (r() - 0.5) * 0.25; x += Math.cos(a); y += Math.sin(a); const xi = ((Math.floor(x) % size) + size) % size, yi = ((Math.floor(y) % size) + size) % size; f[yi * size + xi] += s * 0.22; } }
  const fine = valueNoise(size, 256, 7), mid = fbm(size, [32, 64], 9), big = fbm(size, [4, 8], 13);
  const R = new Float32Array(size * size), G = new Float32Array(size * size);
  for (let i = 0; i < f.length; i++) { R[i] = 0.5 + (fine[i] - 0.5) * 0.55 + (mid[i] - 0.5) * 0.5 + f[i]; G[i] = big[i]; }
  stretch(R); stretch(G);
  const d = new Uint8Array(size * size * 4); for (let i = 0; i < size * size; i++) { d[4 * i] = R[i] * 255; d[4 * i + 1] = G[i] * 255; d[4 * i + 2] = fine[i] * 255; d[4 * i + 3] = 255; }
  const t = new THREE.DataTexture(d, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

// ---------- utilidades ----------
const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
const COMMON = `
uniform float near, far; uniform vec2 tanFov;
float linZ(float d){ float nd = d*2.0-1.0; return (2.0*near*far)/(far+near-nd*(far-near)); }
vec3 vpos(vec2 uv, float z){ return vec3((uv*2.0-1.0)*tanFov*z, -z); }
float luma(vec3 c){ return dot(c, vec3(0.2126,0.7152,0.0722)); }
`;
// Ruido ANCLADO AL MUNDO para efectos de pantalla (temblor y presión del trazo, registro del color): se muestrea en la posición
// de la superficie (proyección oblicua 3D→2D, sin dirección muerta en muros ni suelos) a la escala en que el dibujo se repite
// cada «rep» píxeles; dos octavas fundidas según la distancia → tamaño constante en pantalla y sin saltos al acercarse.
// k = metros de mundo que ocupa una repetición a 1 m (2·tan(fov/2)/K, K = repeticiones por alto de pantalla).
const ANCHOR = `
vec4 anchorNoise(sampler2D tN, vec3 Pw, float z, float k, vec2 off){
  float L = log2(max(z*k, 1e-4)); float L0 = floor(L); float f = L - L0; float s0 = exp2(L0);
  vec2 q = vec2(Pw.x + 0.43*Pw.y, Pw.z - 0.61*Pw.y);
  vec4 a = texture2D(tN, q/s0 + off), b = texture2D(tN, q/(2.0*s0) + off*1.618 + vec2(0.37, 0.61));
  return mix(a, b, f*f*(3.0 - 2.0*f)); }
`;
function rt(w, h, opts = {}) { return new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: opts.type ?? THREE.HalfFloatType, minFilter: opts.minFilter ?? THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: !!opts.depth, depthTexture: opts.depthTexture || null, generateMipmaps: !!opts.mips, samples: opts.samples || 0 }); }
const v3 = () => new THREE.Vector3();

export class PaintPipeline {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.scene = scene; this.camera = camera; this.enabled = true;
    this.noise = makeNoiseTexture(256); this.paper = makePaperTexture(512);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.qScene = new THREE.Scene(); this.qScene.add(this.quad); this.qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    // antialias: multimuestreo ×4 de la escena (color y profundidad) + tinta con memoria temporal. ?lkaa=0 → acabado anterior
    let aaOff = false; try { aaOff = /[?&]lkaa=0/.test(location.search); } catch (e) {}
    this.msaa = renderer.capabilities.isWebGL2 ? Math.min(4, renderer.capabilities.maxSamples || 0) : 0;
    this.aa = !aaOff;
    this.depthTex = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    this.rtScene = rt(1, 1, { depth: true, depthTexture: this.depthTex, samples: this.aa ? this.msaa : 0 });
    this.rtInk = rt(1, 1, { type: THREE.UnsignedByteType }); this.rtHist = [rt(1, 1, { type: THREE.UnsignedByteType }), rt(1, 1, { type: THREE.UnsignedByteType })]; this.histIdx = 0; this.histOK = false;
    this.rtComp = rt(1, 1, { type: THREE.UnsignedByteType });
    this.prevVP = new THREE.Matrix4(); this.curVP = new THREE.Matrix4(); this.prevCamP = new THREE.Vector3(1e9, 0, 0); this.prevCamD = new THREE.Vector3();
    this.rtAO = rt(1, 1, { type: THREE.UnsignedByteType });
    this.rtWash = rt(1, 1, { mips: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.rtBright = rt(1, 1); this.rtBlurA = rt(1, 1); this.rtBlurB = rt(1, 1); this.rtBlurC = rt(1, 1); this.rtBlurD = rt(1, 1);
    this.rtLum = rt(64, 64, { mips: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.rtAdapt = [rt(1, 1), rt(1, 1)]; this.adaptIdx = 0; this.adaptInit = false;
    this.lastT = null; this.dt = 0.016; this.fast = false; // fast: adaptación instantánea (capturas)
    const U = (v) => ({ value: v });
    const common = () => ({ near: U(0.1), far: U(900), tanFov: U(new THREE.Vector2(1, 1)) });
    // --- oclusión ambiental ---
    this.matAO = new THREE.ShaderMaterial({ uniforms: { ...common(), tDepth: U(this.depthTex), res: U(new THREE.Vector2()), fullRes: U(new THREE.Vector2()), radius: U(1.7), strength: U(1.0) }, vertexShader: VERT, depthTest: false, depthWrite: false,
      fragmentShader: COMMON + `uniform sampler2D tDepth; uniform vec2 res, fullRes; uniform float radius, strength; varying vec2 vUv;
      vec2 snap(vec2 uv){ return (floor(uv*fullRes) + 0.5)/fullRes; }
      vec3 P_(vec2 uv){ uv = snap(uv); return vpos(uv, linZ(texture2D(tDepth, uv).x)); }
      void main(){
        vec2 uv0 = snap(vUv);
        float d0 = texture2D(tDepth, uv0).x; if (d0 >= 0.99999) { gl_FragColor = vec4(1.0); return; }
        vec2 px = 1.0/res; float z = linZ(d0); vec3 P = vpos(uv0, z);
        vec2 fpx = 1.0/fullRes; vec3 Pr = P_(uv0+vec2(fpx.x,0.)), Pl = P_(uv0-vec2(fpx.x,0.)), Pu = P_(uv0+vec2(0.,fpx.y)), Pd = P_(uv0-vec2(0.,fpx.y));
        vec3 dx = (abs(Pr.z-P.z) < abs(P.z-Pl.z)) ? Pr-P : P-Pl; vec3 dy = (abs(Pu.z-P.z) < abs(P.z-Pd.z)) ? Pu-P : P-Pd;
        vec3 N = normalize(cross(dx, dy)); if (dot(N, -P) < 0.0) N = -N;
        float pixPerM = 0.5*res.y/(z*tanFov.y);
        float rPix = clamp(radius*pixPerM, 2.5, 70.0); float R = rPix/pixPerM;
        vec2 fc = mod(floor(gl_FragCoord.xy), 4.0); float rot = (fc.x*4.0 + mod(fc.y*3.0+fc.x, 4.0))*0.3927 + fc.y*1.7;
        float occ = 0.0;
        for (int i = 0; i < 10; i++) { float fi = (float(i)+0.5)/10.0; float a = fi*14.9 + rot; float rr = max(0.1, fi*fi*0.85+fi*0.15)*rPix;
          vec2 su = uv0 + vec2(cos(a), sin(a))*rr*px; vec3 S = P_(su); vec3 v = S - P; float dist = length(v) + 1e-4;
          occ += max(0.0, dot(N, v)/dist - 0.12) * (1.0 - smoothstep(R*0.7, R*1.6, dist)); }
        float ao = clamp(1.0 - strength*occ/10.0*1.6, 0.0, 1.0);
        gl_FragColor = vec4(ao, ao, ao, 1.0); }` });
    // --- aguada (Kuwahara ligero a media resolución) + oclusión suavizada en alfa ---
    this.matWash = new THREE.ShaderMaterial({ uniforms: { tColor: U(this.rtScene.texture), tAO: U(this.rtAO.texture), srcPx: U(new THREE.Vector2()), aoPx: U(new THREE.Vector2()), soft: U(this.aa ? 1 : 0) }, vertexShader: VERT, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D tColor, tAO; uniform vec2 srcPx, aoPx; uniform float soft; varying vec2 vUv;
      void main(){ vec3 m[4]; vec3 s[4]; for(int k=0;k<4;k++){ m[k]=vec3(0.); s[k]=vec3(0.); }
        vec3 col = vec3(0.0);
        if (soft > 0.5) {
          // Kuwahara SUAVE y SIN SUBMUESTREO (16 lecturas bilineales en lugar de 36 a paso 2 px):
          // cada lectura a ±(0.5, 1.75)*srcPx aprovecha LinearFilter sobre 2×2 píxeles de rtScene (0 píxeles saltados → sin Nyquist
          // ni parpadeo en plomos, tracerías y mosaicos) y cuesta menos de la mitad de ancho de banda GPU.
          for (int j=0;j<=1;j++) for (int i=0;i<=1;i++) {
            vec2 o = (vec2(float(i), float(j))*1.25 + 0.5)*srcPx;
            vec3 c0 = texture2D(tColor, vUv+vec2(-o.x,-o.y)).rgb; vec3 c1 = texture2D(tColor, vUv+vec2(o.x,-o.y)).rgb;
            vec3 c2 = texture2D(tColor, vUv+vec2(o.x,o.y)).rgb; vec3 c3 = texture2D(tColor, vUv+vec2(-o.x,o.y)).rgb;
            c0 = c0/(1.0+c0); c1 = c1/(1.0+c1); c2 = c2/(1.0+c2); c3 = c3/(1.0+c3);
            m[0]+=c0; s[0]+=c0*c0; m[1]+=c1; s[1]+=c1*c1; m[2]+=c2; s[2]+=c2*c2; m[3]+=c3; s[3]+=c3*c3;
          }
          float wsum = 0.0;
          for (int k=0;k<4;k++){ vec3 mu = m[k]*0.25; vec3 va = max(s[k]*0.25 - mu*mu, vec3(0.0)); float sg = va.r+va.g+va.b + 4e-4; float w = 1.0/(sg*sg); col += mu*w; wsum += w; }
          col /= wsum;
        } else {
          for (int j=0;j<=2;j++) for (int i=0;i<=2;i++) { vec2 o = vec2(float(i), float(j))*srcPx*2.0;
            vec3 c0 = texture2D(tColor, vUv+vec2(-o.x,-o.y)).rgb; vec3 c1 = texture2D(tColor, vUv+vec2(o.x,-o.y)).rgb; vec3 c2 = texture2D(tColor, vUv+vec2(o.x,o.y)).rgb; vec3 c3 = texture2D(tColor, vUv+vec2(-o.x,o.y)).rgb;
            c0 = c0/(1.0+c0); c1 = c1/(1.0+c1); c2 = c2/(1.0+c2); c3 = c3/(1.0+c3);
            m[0]+=c0; s[0]+=c0*c0; m[1]+=c1; s[1]+=c1*c1; m[2]+=c2; s[2]+=c2*c2; m[3]+=c3; s[3]+=c3*c3; }
          float best = 1e9; col = m[0]/9.0;
          for (int k=0;k<4;k++){ vec3 mu = m[k]/9.0; vec3 va = abs(s[k]/9.0 - mu*mu); float sg = va.r+va.g+va.b; if (sg < best) { best = sg; col = mu; } }
        }
        col = col/max(vec3(1e-4), 1.0-col);
        float ao = 0.25*(texture2D(tAO, vUv+aoPx*vec2(-1.,-1.)).r + texture2D(tAO, vUv+aoPx*vec2(1.,-1.)).r + texture2D(tAO, vUv+aoPx*vec2(1.,1.)).r + texture2D(tAO, vUv+aoPx*vec2(-1.,1.)).r);
        gl_FragColor = vec4(col, ao); }` });
    // --- halo: umbral + desenfoque ---
    this.matBright = new THREE.ShaderMaterial({ uniforms: { tColor: U(this.rtScene.texture), srcPx: U(new THREE.Vector2()), thr: U(0.9) }, vertexShader: VERT, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D tColor; uniform vec2 srcPx; uniform float thr; varying vec2 vUv;
      void main(){ vec4 c = vec4(0.); for (int j=-1;j<=1;j+=2) for (int i=-1;i<=1;i+=2) c += texture2D(tColor, vUv + vec2(float(i),float(j))*srcPx); c *= 0.25;
        float l = dot(c.rgb, vec3(0.2126,0.7152,0.0722)); float k = max(0.0, l - thr)/max(l, 1e-4);
        float f = 1.0 - clamp(c.a, 0.0, 1.0);   // llamas (alfa 0): siempre dan halo, aunque su brillo no pase el umbral
        gl_FragColor = vec4(min(c.rgb*max(k, 0.45*f), vec3(12.0)), 1.0); }` });
    this.matBlur = new THREE.ShaderMaterial({ uniforms: { tSrc: U(null), dir: U(new THREE.Vector2()) }, vertexShader: VERT, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D tSrc; uniform vec2 dir; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tSrc, vUv).rgb*0.1596; float w[6]; w[0]=0.1494; w[1]=0.1232; w[2]=0.0928; w[3]=0.0638; w[4]=0.0400; w[5]=0.0229;
        for (int i=0;i<6;i++){ vec2 o = dir*float(i+1); c += (texture2D(tSrc, vUv+o).rgb + texture2D(tSrc, vUv-o).rgb)*w[i]; }
        gl_FragColor = vec4(c*1.0, 1.0); }` });
    // --- luminancia (log) y adaptación ---
    this.matLum = new THREE.ShaderMaterial({ uniforms: { tColor: U(this.rtScene.texture), tDepth: U(this.depthTex), skyW: U(0.25) }, vertexShader: VERT, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D tColor, tDepth; uniform float skyW; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tColor, vUv).rgb; float l = dot(c, vec3(0.2126,0.7152,0.0722)); float w = texture2D(tDepth, vUv).x >= 0.99999 ? skyW : 1.0;
        float g = smoothstep(0.0005, 0.01, l); vec2 ch = clamp(c.rb/max(l, 1e-4), 0.0, 3.0);
        gl_FragColor = vec4(w*log(max(l, 1e-4)+1e-3), w, w*g*ch.x + w*(1.0-g), w*g*ch.y + w*(1.0-g)); }` });
    this.matAdapt = new THREE.ShaderMaterial({ uniforms: { tLum: U(this.rtLum.texture), tPrev: U(null), k: U(1) }, vertexShader: VERT, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D tLum, tPrev; uniform float k; varying vec2 vUv;
      void main(){ vec4 a = textureLod(tLum, vec2(0.5), 7.0); vec3 cur = vec3(exp(a.r/max(a.g,1e-4)), a.b/max(a.g,1e-4), a.a/max(a.g,1e-4)); vec4 p = texture2D(tPrev, vec2(0.5));
        vec3 v = (p.r <= 0.0 || k >= 1.0) ? cur : mix(p.rgb, cur, k); gl_FragColor = vec4(v, 1.); }` });
    // --- haces de luz analíticos (media resolución; la composición los reescala). Comparte uniformes con la composición ---
    this.rtBeam = rt(1, 1);
    // --- composición ---
    const arr = (n, f) => Array.from({ length: n }, f);
    this.uni = {
      ...common(), tScene: U(this.rtScene.texture), tDepth: U(this.depthTex), tWash: U(this.rtWash.texture), tGlow: U(this.rtBlurB.texture), tGlow2: U(null), tAdapt: U(this.rtAdapt[0].texture), tNoise: U(this.noise), tPaper: U(this.paper),
      res: U(new THREE.Vector2()), dpr: U(1), time: U(0), boil: U(0), camOff: U(new THREE.Vector2()), camWorld: U(new THREE.Matrix4()), viewRot: U(new THREE.Matrix3()),
      // exposición, balance y tono
      keyLin: U(0.08), expStrength: U(0.9), expMin: U(0.5), expMax: U(2.5), expBias: U(1.0), wbAmt: U(0.75), contrast: U(1.2), pivot: U(0.35),
      black: U(0.0), white: U(1.0), gamma: U(1.0), gradeAmt: U(0.85), localSat: U(0.6), sat: U(1.0), gH: U(arr(5, () => v3().set(1, 1, 1))), gL: U([0.12, 0.2, 0.3, 0.45, 0.62]), paperHi: U(new THREE.Color(0.93, 0.88, 0.76)),
      // aguada y oclusión
      washNear: U(0.35), washFar: U(0.85), poolAmt: U(0.35), aoAmt: U(0.9), aoColor: U(new THREE.Color(0.2, 0.16, 0.11)),
      // tinta
      ink: U(new THREE.Color(0.11, 0.085, 0.06)), inkAmt: U(0.9), creaseLo: U(0.5), creaseHi: U(1.2), creaseAmt: U(0.85), texInk: U(0.5), lineW: U(1.0), fogDensity: U(0.01), lineFar: U(220),
      // rayado
      hatchStart: U(0.34), hatchAmt: U(0.6), hatchPeriod: U(5.0), hatchAO: U(0.45),
      // (v59) agua: plano y = waterY dentro de waterBox (x0, x1, z0, z1); ahí no se raya ni se entinta la textura (look.js lo pone por nivel)
      waterY: U(-1e9), waterBox: U(new THREE.Vector4(0, 0, 0, 0)),
      // halo, haces
      glowAmt: U(0.7), nBeams: U(0),
      // fuego (llamas marcadas con alfa 0 por look.js): paleta sRGB de las láminas, de brasa a núcleo; halo cálido
      fireC: U(["#6a3a1e", "#9c5c30", "#c07a40", "#dba66a", "#f0d8b0"].map(h => new THREE.Color().setStyle(h, THREE.LinearSRGBColorSpace))), fireAmt: U(1.0),
      fireGlowC: U(new THREE.Color().setStyle("#c98a4c", THREE.LinearSRGBColorSpace)), fireGlowAmt: U(0.55),
      // luz de llama sobre las superficies (fracción en el alfa de rtScene, la escribe look.js): ámbar apagado tras la gradación
      flameC: U(new THREE.Color().setStyle("#ad7a4a", THREE.LinearSRGBColorSpace)), flameAmt: U(0.5), bA: U(arr(6, v3)), bB: U(arr(6, v3)), bP: U(arr(6, () => new THREE.Vector4())), bC: U(arr(6, v3)),
      // papel, viñeta
      paperAmt: U(0.16), granAmt: U(0.12), paperTint: U(new THREE.Color(1.0, 0.975, 0.93)), vignAmt: U(0.55), vignTop: U(0.0), vignColor: U(new THREE.Color(0.32, 0.25, 0.17)),
      debug: U(0), tInk: U(null),
    };
    const B = this.uni;
    this.matBeam = new THREE.ShaderMaterial({ uniforms: { near: B.near, far: B.far, tanFov: B.tanFov, tDepth: B.tDepth, tNoise: B.tNoise, res: B.res, time: B.time, camWorld: B.camWorld, nBeams: B.nBeams, bA: B.bA, bB: B.bB, bP: B.bP, bC: B.bC },
      vertexShader: VERT, depthTest: false, depthWrite: false,
      fragmentShader: COMMON + `uniform sampler2D tDepth, tNoise; uniform vec2 res; uniform float time; uniform mat4 camWorld;
      uniform int nBeams; uniform vec3 bA[6], bB[6], bC[6]; uniform vec4 bP[6]; varying vec2 vUv;
      void main(){ vec2 uv = vUv; float asp = res.x/res.y;
        vec3 beam = vec3(0.0);
        {
          vec3 C = (camWorld*vec4(0.,0.,0.,1.)).xyz; vec3 Pw = (camWorld*vec4(vpos(uv, min(linZ(texture2D(tDepth, uv).x), 400.0)),1.)).xyz;
          vec3 u = Pw - C; float a = dot(u,u);
          float dustS = textureLod(tNoise, uv*vec2(asp,1.)*1.3 + vec2(time*0.004, -time*0.006), 0.0).g;   // común a todos los haces
          for (int i=0;i<6;i++){ if (i >= nBeams) break;
            vec3 v = bB[i]-bA[i]; vec3 w0 = C - bA[i]; float b = dot(u,v), cc = dot(v,v), d = dot(u,w0), e = dot(v,w0); float D = a*cc - b*b;
            float sc = D > 1e-5 ? clamp((b*e - cc*d)/D, 0.0, 1.0) : 0.0; float tc = clamp((b*sc + e)/cc, 0.0, 1.0); sc = clamp((tc*b - d)/a, 0.0, 1.0);
            vec3 q1 = C + u*sc, q2 = bA[i] + v*tc; float dist = length(q1-q2); float r = mix(bP[i].x, bP[i].y, tc);
            // longitud del rayo dentro del haz (cilindro local), limitada por la superficie; más denso cerca de la fisura
            float sinT = length(cross(u/sqrt(a), v/sqrt(cc)));
            float chord = min(2.0*r/max(sinT, 0.25), sqrt(a));
            float sigma = 0.09*sqrt(bP[i].y/max(r, 0.4));
            vec3 cp = C - bA[i]; float tcam = clamp(dot(cp, v)/cc, 0.0, 1.0); float camD = length(cp - v*tcam); float rc = mix(bP[i].x, bP[i].y, tcam);
            float inside = 0.2 + 0.8*smoothstep(0.5*rc, 1.6*rc, camD);
            float dens = exp(-pow(dist/r, 2.0)*2.2) * (1.0 - exp(-sigma*chord)) * inside * smoothstep(0.0, 0.06, tc) * (1.0 - smoothstep(0.75, 1.0, tc));
            if (dens < 1e-4) continue;   // fuera del haz: sin lecturas de ruido
            float dust = 0.6 + 0.8*textureLod(tNoise, vec2(tc*3.0 - time*0.01, dist*0.15 + float(i)*0.3), 0.0).r * dustS;
            beam += bC[i] * bP[i].z * dens * dust;
          } }
        gl_FragColor = vec4(beam, 1.0); }` });
    this.uni.tBeam = U(this.rtBeam.texture);
    // composición ANTERIOR (contorno calculado aquí, ruido y rayado fijos en la pantalla): solo con paint.setAA(false) / ?lkaa=0
    this.matCompV1 = new THREE.ShaderMaterial({ uniforms: this.uni, vertexShader: VERT, depthTest: false, depthWrite: false,
      fragmentShader: COMMON + `
      uniform sampler2D tScene, tDepth, tWash, tGlow, tGlow2, tAdapt, tNoise, tPaper, tBeam;
      uniform vec2 res, camOff; uniform float dpr, time, boil; uniform mat4 camWorld; uniform mat3 viewRot;
      uniform float keyLin, expStrength, expMin, expMax, expBias, wbAmt, contrast, pivot, black, white, gamma, gradeAmt, localSat, sat; uniform vec3 gH[5]; uniform float gL[5]; uniform vec3 paperHi;
      uniform float washNear, washFar, poolAmt, aoAmt; uniform vec3 aoColor;
      uniform vec3 ink; uniform float inkAmt, creaseLo, creaseHi, creaseAmt, texInk, lineW, fogDensity, lineFar;
      uniform float hatchStart, hatchAmt, hatchPeriod, hatchAO; uniform float waterY; uniform vec4 waterBox;
      uniform float glowAmt, fireAmt, fireGlowAmt, flameAmt; uniform vec3 fireC[5], fireGlowC, flameC; uniform int nBeams; uniform vec3 bA[6], bB[6], bC[6]; uniform vec4 bP[6];
      uniform float paperAmt, granAmt, vignAmt, vignTop; uniform vec3 paperTint, vignColor; uniform int debug;
      varying vec2 vUv;
      vec3 hueRamp(float L){ vec3 h = gH[0];
        for (int i=0;i<4;i++){ if (L > gL[i]) h = mix(gH[i], gH[i+1], clamp((L-gL[i])/(gL[i+1]-gL[i]), 0.0, 1.0)); }
        return h; }
      vec3 fireRamp(float t){ float x = clamp(t, 0.0, 1.0)*4.0;
        vec3 c = mix(fireC[0], fireC[1], clamp(x, 0.0, 1.0)); c = mix(c, fireC[2], clamp(x - 1.0, 0.0, 1.0));
        c = mix(c, fireC[3], clamp(x - 2.0, 0.0, 1.0)); return mix(c, fireC[4], clamp(x - 3.0, 0.0, 1.0)); }
      float hatchLine(vec2 p, float ang, float period, float w, float seed){
        vec2 d = vec2(cos(ang), sin(ang)); vec2 nn = vec2(-d.y, d.x);
        float along = dot(p, d); float s = dot(p, nn)/period;
        float wob = texture2D(tNoise, vec2(along*0.013, s*0.21 + seed)).r - 0.5;
        float row = floor(s + wob*0.6);
        float dash = texture2D(tNoise, vec2(along*0.02 + row*0.37, row*0.113 + seed)).g;
        float dd = abs(fract(s + wob*0.6) - 0.5)*period;
        float ww = w * (0.6 + 0.8*dash);
        return (1.0 - smoothstep(ww*0.5 - 0.45, ww*0.5 + 0.45, dd)) * smoothstep(0.18, 0.34, dash);
      }
      float W_(vec2 uv){ return 1.0/linZ(texture2D(tDepth, uv).x); }
      void main(){
        vec2 px = 1.0/res; vec2 uv = vUv; float asp = res.x/res.y;
        vec4 nz = texture2D(tNoise, uv*vec2(asp,1.0)*2.3 + boil*vec2(0.137, 0.291));
        vec4 nzf = texture2D(tNoise, uv*vec2(asp,1.0)*9.0 + boil*vec2(0.371, 0.173));
        // ---- profundidad y contornos temblorosos: 2ª derivada de 1/z (siluetas + pliegues, nula en planos) ----
        vec2 juv = (floor((uv + (nzf.xy-0.5)*px*1.6*dpr)*res) + 0.5)*px;   // centro de texel
        float dc = texture2D(tDepth, juv).x; float zc = linZ(dc); float wc = 1.0/zc;
        float o = max(1.0, floor(lineW*dpr*0.8 + 0.5)) * (zc < 3.5 ? 2.0 : 1.0);   // trazo más grueso en primer plano
        vec2 ox = vec2(o*px.x, 0.), oy = vec2(0., o*px.y);
        float wr = W_(juv+ox), wl = W_(juv-ox), wu = W_(juv+oy), wd = W_(juv-oy);
        float w1 = W_(juv+ox+oy), w2 = W_(juv-ox-oy), w3 = W_(juv+ox-oy), w4 = W_(juv-ox+oy);
        float e1 = max(abs(wr + wl - 2.0*wc), abs(wu + wd - 2.0*wc));
        float e2 = max(abs(w1 + w2 - 2.0*wc), abs(w3 + w4 - 2.0*wc))*0.5;     // diagonales (paso √2·o, 2ª derivada ×2)
        float rel = max(e1, e2)/wc; float thetaPx = 2.0*tanFov.y/res.y;
        float E = rel/(o*thetaPx);
        float jump = max(max(abs(wr-wc), abs(wl-wc)), max(abs(wu-wc), abs(wd-wc)))/wc;
        float sil = max(smoothstep(0.02, 0.08, rel), smoothstep(0.05, 0.2, jump));
        float crease = smoothstep(creaseLo, creaseHi, E) * creaseAmt;
        float fogF = 1.0 - exp(-pow(fogDensity*zc, 2.0));
        float lineFade = (1.0 - 0.75*fogF) * (1.0 - smoothstep(lineFar*0.4, lineFar, zc));
        float pressure = 0.7 + 0.45*nz.z;
        float edge = clamp(max(sil, crease), 0.0, 1.0) * pressure * lineFade * smoothstep(0.1, 0.28, nzf.w + 0.2);
        // normal (vista y mundo) para orientar el rayado
        vec3 P = vpos(juv, zc);
        vec3 Pr = vpos(juv+ox, 1.0/wr), Pl = vpos(juv-ox, 1.0/wl), Pu = vpos(juv+oy, 1.0/wu), Pd = vpos(juv-oy, 1.0/wd);
        vec3 ddx = (abs(Pr.z-P.z) < abs(P.z-Pl.z)) ? Pr-P : P-Pl; vec3 ddy = (abs(Pu.z-P.z) < abs(P.z-Pd.z)) ? Pu-P : P-Pd;
        vec3 Nv = normalize(cross(ddx, ddy)); if (dot(Nv, -P) < 0.0) Nv = -Nv; vec3 Nw = viewRot*Nv;
        bool sky = dc >= 0.99999;
        // ---- color: aguada ligeramente desplazada respecto a la línea (registro imperfecto) ----
        vec2 cuv = uv + (nz.zw-0.5)*px*2.6*dpr;
        vec4 sc4 = texture2D(tScene, cuv); vec3 sharp = sc4.rgb;
        float fire = sky ? 0.0 : (1.0 - clamp(sc4.a, 0.0, 1.0))*(1.0 - 0.85*fogF)*fireAmt;   // llama (marca de look.js)
        // superficie alumbrada por llamas (look.js): fracción² → solo donde la llama domina (junto al hogar o la vela), no en toda la sala
        float flameF = sky ? 0.0 : clamp((sc4.a - 1.0)*2.0, 0.0, 1.0); float flameL = flameF*flameF*(1.0 - fogF)*flameAmt;
        vec4 Wc = texture2D(tWash, cuv); vec3 washB = textureLod(tWash, cuv, 2.5).rgb;
        float wm = mix(washNear, washFar, smoothstep(10.0, 140.0, zc));
        vec3 c = mix(sharp, Wc.rgb, wm);
        float lc = luma(c), lb = luma(washB);
        c *= 1.0 - poolAmt*smoothstep(0.0, 0.35, (lb-lc)/(lb+0.02));            // pigmento acumulado en el borde de la mancha
        float ao = sky ? 1.0 : Wc.a;
        c *= mix(vec3(1.0), mix(aoColor, vec3(1.0), ao), aoAmt);
        // ---- haces de luz (pasada propia a media resolución, solo en la gruta y la escalera) ----
        vec3 beam = nBeams > 0 ? texture2D(tBeam, uv).rgb : vec3(0.0);
        // ---- halo pintado ----
        vec3 glow = texture2D(tGlow, uv).rgb*0.6 + texture2D(tGlow2, uv).rgb*0.9; glow *= 0.75 + 0.5*nz.x;
        // el halo de las llamas (rojo ≫ verde) no pasa por la gradación, que lo volvería crema: se pinta después con su color
        float gwarm = smoothstep(1.5, 2.4, glow.r/max(glow.g, 1e-4));
        float gW = (1.0 - exp(-luma(glow)*glowAmt*0.9))*gwarm*fireGlowAmt;
        // ---- exposición y balance de blancos (se quita el tinte global de la escena; el tono lo pone la lámina) ----
        vec3 A = texture2D(tAdapt, vec2(0.5)).rgb; float avg = A.r;
        vec3 meanHue = vec3(A.g, (1.0 - 0.2126*A.g - 0.0722*A.b)/0.7152, A.b);
        c /= mix(vec3(1.0), clamp(meanHue, 0.4, 2.5), wbAmt);
        float expo = clamp(pow(keyLin/max(avg, 1e-4), expStrength), expMin, expMax)*expBias;
        c = c*expo + beam*expBias + glow*glowAmt*(1.0 - 0.7*gwarm);
        vec3 v = pow(1.0 - exp(-1.6*max(c, 0.0)), vec3(1.0/2.2));
        float L = luma(v);
        // contraste alrededor del tono clave, niveles
        float L2 = max((L - pivot)*contrast + pivot, 0.0);
        L2 = L2 < 0.72 ? L2 : 0.72 + 0.23*(1.0 - exp(-(L2 - 0.72)/0.23));     // hombro: las luces se quedan en papel crema, no en blanco
        L2 = pow(clamp((L2 - black)/(white - black), 0.0, 1.0), gamma);
        // gradación: luminancia × tono medido en la lámina × variación local de color
        vec3 ratio = v/max(L, 1e-3); ratio = mix(vec3(1.0), ratio, localSat);
        vec3 graded = L2*hueRamp(L2)*ratio; graded = mix(graded, paperHi*(L2/0.85), smoothstep(0.8, 1.0, L2));
        v = mix(v*(L2/max(L,1e-3)), graded, gradeAmt); L = luma(v); v = max(mix(vec3(L), v, sat), 0.0);
        // luz de llama: la gradación la dejaba crema; se tiñe de ámbar apagado con la misma luminancia (el valor no cambia)
        if (flameL > 0.003) v = mix(v, min(flameC*(L/luma(flameC)), vec3(1.0)), flameL);
        // ---- fuego: halo cálido (trama) y llamas pintadas con la paleta de las láminas ----
        if (gW > 0.002) v = 1.0 - (1.0 - v)*(1.0 - fireGlowC*min(gW, 0.85));
        if (fire > 0.003) {
          // forma: núcleo = vecinos que también son llama; punta = sin llama encima; calor = brillo y blancura de la emisión
          // dos anillos: el cercano separa borde e interior; el lejano (×3) encuentra el núcleo de las llamas grandes
          float rr = 1.5 + 2.0*dpr; float nb = 0.0, nb2 = 0.0;
          for (int k = 0; k < 6; k++) { float a = float(k)*1.0471976 + nz.x*1.7; vec2 d = vec2(cos(a), sin(a))*rr*px;
            nb += 1.0 - clamp(texture2D(tScene, cuv + d).a, 0.0, 1.0); nb2 += 1.0 - clamp(texture2D(tScene, cuv + d*3.0).a, 0.0, 1.0); }
          nb /= 6.0; nb2 /= 6.0;
          float up = 1.0 - clamp(texture2D(tScene, cuv + vec2(0.0, 2.2*rr)*px).a, 0.0, 1.0);
          float heat = smoothstep(0.4, 2.0, luma(sharp)); float white = smoothstep(0.08, 0.45, sharp.b/max(sharp.r, 1e-3));
          float ft = mix(0.25, 0.62, heat) + 0.12*white + 0.15*smoothstep(0.3, 0.95, nb) + 0.32*smoothstep(0.55, 1.0, nb2) - 0.18*(1.0 - up) + (nzf.x - 0.5)*0.2;
          v = mix(v, fireRamp(ft), fire);
        }
        // ---- tinta de textura (juntas, vetas): contraste local de la imagen nítida ----
        float fireN = 0.0;
        if (!sky) { float tl = 1.0;
          vec4 sr = texture2D(tScene, juv+ox), sl = texture2D(tScene, juv-ox), su = texture2D(tScene, juv+oy), sd = texture2D(tScene, juv-oy), s0 = texture2D(tScene, juv);
          float lr = luma(sr.rgb), ll = luma(sl.rgb), lu = luma(su.rgb), ld = luma(sd.rgb);
          float l0 = luma(s0.rgb); float avgN = 0.25*(lr+ll+lu+ld);
          fireN = max(fire, 1.0 - clamp(min(min(sr.a, sl.a), min(min(su.a, sd.a), s0.a)), 0.0, 1.0));
          tl *= 1.0 - fireN;
          float con = max(abs(lr-ll), abs(lu-ld))/(avgN + 0.02);
          tl *= smoothstep(0.55, 1.25, con) * smoothstep(0.02, 0.12, (avgN - l0)/(avgN+0.02)) * (1.0 - smoothstep(18.0, 45.0, zc));
          v = mix(v, ink, tl*texInk*pressure);
        }
        // ---- rayado de pluma en sombras y rincones ----
        if (!sky) {
          float shade = smoothstep(hatchStart, hatchStart - 0.2, L);
          float shade2 = smoothstep(hatchStart - 0.1, hatchStart - 0.28, L);
          float aoS = smoothstep(0.78, 0.25, ao)*hatchAO; // (29-nov) más suave y solo en rincones hondos: la trama de oclusión cambiaba al moverse y titilaba
          shade = max(shade, aoS*0.9); shade2 = max(shade2, aoS*smoothstep(0.6, 0.25, ao));
          vec2 hp = gl_FragCoord.xy/dpr + camOff + (nz.xy-0.5)*1.5;
          float ang = abs(Nw.y) > 0.72 ? 0.12 : (Nv.x > 0.0 ? 1.15 : 1.98);
          float hfade = (1.0 - fogF) * (1.0 - smoothstep(25.0, 70.0, zc));
          float h1 = shade > 0.01 ? hatchLine(hp, ang, hatchPeriod, 0.6 + 1.1*shade, 0.0) * shade : 0.0;
          float h2 = shade2 > 0.01 ? hatchLine(hp, ang + 1.35, hatchPeriod*1.15, 0.5 + 1.0*shade2, 0.5) * shade2 : 0.0;
          v = mix(v, ink, clamp(h1 + h2*0.85, 0.0, 1.0)*hatchAmt*hfade*(1.0 - fireN));
        }
        // ---- contorno ----
        v = mix(v, ink, edge*inkAmt*(1.0 - fireN));
        // ---- papel: grano, fibras, granulación del pigmento ----
        vec4 pp = texture2D(tPaper, gl_FragCoord.xy/(512.0*max(1.0,dpr*0.75)));
        v *= paperTint * (1.0 + paperAmt*(pp.r - 0.5)*0.9 + 0.035*(pp.g-0.5));
        v *= 1.0 - granAmt*(1.0 - L)*(pp.b - 0.45)*1.6;
        // ---- viñeta pintada ----
        vec2 q = (uv - 0.5)*vec2(asp/1.6, 1.0);
        float vd = length(q)*1.55 + (texture2D(tNoise, uv*0.7 + 0.31).r - 0.5)*0.22;
        v *= mix(vec3(1.0), vignColor, vignAmt*smoothstep(0.42, 1.05, vd));
        v *= 1.0 - vignTop*smoothstep(0.55, 1.0, uv.y + (texture2D(tNoise, uv*vec2(1.3,0.6) + 0.71).g - 0.5)*0.15);   // bóvedas en sombra
        if (debug == 1) v = vec3(ao); if (debug == 2) v = vec3(edge); if (debug == 3) v = Nw*0.5+0.5; if (debug == 4) v = beam*4.0; if (debug == 5) v = vec3(expo*0.25, avg*4.0, 0.0); if (debug == 6) v = vec3(flameL/max(flameAmt, 1e-3));
        gl_FragColor = vec4(clamp(v, 0.0, 1.0), 1.0);
      }` });
    // --- 6. tinta: contorno estable (siluetas y pliegues sin salto de píxel entero) y tinta de textura filtrada → rtInk (r=contorno, g=textura, b=ao, a=fireN) ---
    this.matInk = new THREE.ShaderMaterial({ uniforms: { near: B.near, far: B.far, tanFov: B.tanFov, tDepth: B.tDepth, tScene: B.tScene, tNoise: B.tNoise, tWash: B.tWash, res: B.res, dpr: B.dpr, boil: B.boil, camWorld: B.camWorld,
        lineW: B.lineW, creaseLo: B.creaseLo, creaseHi: B.creaseHi, creaseAmt: B.creaseAmt, fogDensity: B.fogDensity, lineFar: B.lineFar }, vertexShader: VERT, depthTest: false, depthWrite: false,
      fragmentShader: COMMON + ANCHOR + `
      uniform sampler2D tDepth, tScene, tNoise, tWash; uniform vec2 res; uniform float dpr, boil, lineW, creaseLo, creaseHi, creaseAmt, fogDensity, lineFar; uniform mat4 camWorld; varying vec2 vUv;
      float W_(vec2 uv){ return 1.0/linZ(texture2D(tDepth, uv).x); }
      void main(){
        vec2 px = 1.0/res; vec2 uv = vUv;
        // Sin desplazamiento cuantizado (floor) en las lecturas de profundidad: el borde cae en su píxel real y coincide con la reproyección temporal.
        float dc = texture2D(tDepth, uv).x; float zc = linZ(dc); float wc = 1.0/zc;
        float o = max(1.0, floor(lineW*dpr*0.8 + 0.5));
        vec2 ox = vec2(o*px.x, 0.0), oy = vec2(0.0, o*px.y);
        float dr = texture2D(tDepth, uv+ox).x, dl = texture2D(tDepth, uv-ox).x, du = texture2D(tDepth, uv+oy).x, dd = texture2D(tDepth, uv-oy).x;
        float wr = 1.0/linZ(dr), wl = 1.0/linZ(dl), wu = 1.0/linZ(du), wd = 1.0/linZ(dd);
        float w1 = W_(uv+ox+oy), w2 = W_(uv-ox-oy), w3 = W_(uv+ox-oy), w4 = W_(uv-ox+oy);
        // ancla del ruido en el mundo (reutiliza las 5 profundidades ya leídas: 0 lecturas extra)
        float dA = min(dc, min(min(dr, dl), min(du, dd)));
        float zA = linZ(dA); vec3 PwA = (camWorld*vec4(vpos(uv, zA), 1.0)).xyz;
        vec4 nz = anchorNoise(tNoise, PwA, zA, 2.0*tanFov.y/2.3, vec2(0.0));
        // 2ª derivada de 1/z (nula en planos, activa en aristas y siluetas)
        float e1 = max(abs(wr + wl - 2.0*wc), abs(wu + wd - 2.0*wc));
        float e2 = max(abs(w1 + w2 - 2.0*wc), abs(w3 + w4 - 2.0*wc))*0.5;
        float rel = max(e1, e2)/wc; float thetaPx = 2.0*tanFov.y/res.y;
        float E = rel/(o*thetaPx);
        float jump = max(max(abs(wr-wc), abs(wl-wc)), max(abs(wu-wc), abs(wd-wc)))/wc;
        // primer plano (z < 4,5 m): engrosado suave en lugar de salto binario a z=3,5 m
        float nearF = 1.0 - smoothstep(2.0, 4.8, zc);
        if (nearF > 0.02) {
          vec2 ox2 = ox*2.0, oy2 = oy*2.0;
          float wr2 = W_(uv+ox2), wl2 = W_(uv-ox2), wu2 = W_(uv+oy2), wd2 = W_(uv-oy2);
          float rel2 = max(abs(wr2 + wl2 - 2.0*wc), abs(wu2 + wd2 - 2.0*wc))/wc;
          float jump2 = max(max(abs(wr2-wc), abs(wl2-wc)), max(abs(wu2-wc), abs(wd2-wc)))/wc;
          rel = mix(rel, max(rel, rel2*0.6), nearF);
          jump = mix(jump, max(jump, jump2*0.8), nearF);
          E = mix(E, max(E, (rel2/(2.0*o*thetaPx))*0.9), nearF);
        }
        // atenuar pliegues muy rasantes (evita ruido de profundidad en suelos escorzados; las siluetas no se atenúan)
        vec3 Pc = vpos(uv, zc);
        vec3 Pr = vpos(uv+ox, 1.0/wr), Pl = vpos(uv-ox, 1.0/wl), Pu = vpos(uv+oy, 1.0/wu), Pd = vpos(uv-oy, 1.0/wd);
        vec3 ddx = (abs(Pr.z-Pc.z) < abs(Pc.z-Pl.z)) ? Pr-Pc : Pc-Pl;
        vec3 ddy = (abs(Pu.z-Pc.z) < abs(Pc.z-Pd.z)) ? Pu-Pc : Pc-Pd;
        vec3 Nv = normalize(cross(ddx, ddy)); if (dot(Nv, -Pc) < 0.0) Nv = -Nv;
        float grazing = 0.35 + 0.65*smoothstep(0.05, 0.24, abs(Nv.z));
        float sil = max(smoothstep(0.018, 0.09, rel), smoothstep(0.045, 0.22, jump));
        float crease = smoothstep(creaseLo*0.9, creaseHi*1.2, E) * creaseAmt * grazing;
        float fogF = 1.0 - exp(-pow(fogDensity*zc, 2.0));
        float lineFade = (1.0 - 0.75*fogF) * (1.0 - smoothstep(lineFar*0.4, lineFar, zc));
        float pressure = 0.78 + 0.28*nz.z;
        float edge = clamp(max(sil, crease), 0.0, 1.0) * pressure * lineFade;
        // ---- tinta de textura (juntas de sillares, vetas) filtrada contra aliasing de alta frecuencia ----
        float tl = 0.0, fireN = 0.0;
        if (dc < 0.99999) {
          vec4 s0 = texture2D(tScene, uv);
          vec4 sr = texture2D(tScene, uv+ox), sl = texture2D(tScene, uv-ox), su = texture2D(tScene, uv+oy), sd = texture2D(tScene, uv-oy);
          fireN = 1.0 - clamp(min(min(sr.a, sl.a), min(min(su.a, sd.a), s0.a)), 0.0, 1.0);
          float distFade = 1.0 - smoothstep(7.5, 22.0, zc);   // más allá de 22 m las juntas son sub-píxel y solo parpadearían
          if (distFade > 0.005) {
            float lr = luma(sr.rgb), ll = luma(sl.rgb), lu = luma(su.rgb), ld = luma(sd.rgb), l0 = luma(s0.rgb);
            float avgN = 0.25*(lr+ll+lu+ld);
            // contraste suave (gradiente + valle oscuro) con atenuación si la luminancia oscila en tablero (mosaicos/Nyquist)
            float con = max(abs(lr-ll), abs(lu-ld))/(avgN + 0.03);
            float valley = (avgN - l0)/(avgN + 0.03);
            float hf = abs(lr + ll - 2.0*l0) + abs(lu + ld - 2.0*l0);
            float antiNyq = 1.0 - 0.55*smoothstep(0.65, 1.5, hf/(avgN + 0.04));
            tl = (1.0 - fireN) * smoothstep(0.65, 1.45, con) * smoothstep(0.035, 0.16, valley) * distFade * antiNyq * pressure;
          }
        }
        // r: contorno, g: tinta de textura, b: oclusión ambiental, a: marca de llama cercana (ahorra 4 lecturas en matComp)
        gl_FragColor = vec4(edge, tl, texture2D(tWash, uv).a, fireN); }` });
    // --- 7. tinta estable: antialias morfológico/tangencial en el contorno (elimina líneas a puntos en diagonales y arcos)
    //        + memoria temporal reproyectada con Catmull-Rom y acotada por varianza 3×3 (mean ± 1,25·σ: quieta y sin estelas). ---
    this.matTemporal = new THREE.ShaderMaterial({ uniforms: { near: B.near, far: B.far, tanFov: B.tanFov, tDepth: B.tDepth, res: B.res, camWorld: B.camWorld, tCur: U(this.rtInk.texture), tHist: U(null), prevVP: U(this.prevVP), histW: U(0) },
      vertexShader: VERT, depthTest: false, depthWrite: false,
      fragmentShader: COMMON + `uniform sampler2D tDepth, tCur, tHist; uniform vec2 res; uniform mat4 camWorld, prevVP; uniform float histW; varying vec2 vUv;
      vec4 histCR(vec2 uv){ vec2 sp = uv*res; vec2 t1 = floor(sp - 0.5) + 0.5; vec2 f = sp - t1, f2 = f*f, f3 = f2*f;
        vec2 w0 = f2 - 0.5*(f3 + f), w1 = 1.5*f3 - 2.5*f2 + 1.0, w3 = 0.5*(f3 - f2), w2 = 1.0 - w0 - w1 - w3, w12 = w1 + w2;
        vec2 t0 = (t1 - 1.0)/res, t3 = (t1 + 2.0)/res, t12 = (t1 + w2/w12)/res;
        vec4 r = texture2D(tHist, vec2(t12.x, t0.y))*(w12.x*w0.y) + texture2D(tHist, vec2(t0.x, t12.y))*(w0.x*w12.y) + texture2D(tHist, t12)*(w12.x*w12.y)
               + texture2D(tHist, vec2(t3.x, t12.y))*(w3.x*w12.y) + texture2D(tHist, vec2(t12.x, t3.y))*(w12.x*w3.y);
        return r/(w12.x*w0.y + w0.x*w12.y + w12.x*w12.y + w3.x*w12.y + w12.x*w3.y); }
      void main(){
        vec2 px = 1.0/res;
        vec4 c00 = texture2D(tCur, vUv + vec2(-px.x, -px.y)); vec4 c10 = texture2D(tCur, vUv + vec2(0.0, -px.y)); vec4 c20 = texture2D(tCur, vUv + vec2(px.x, -px.y));
        vec4 c01 = texture2D(tCur, vUv + vec2(-px.x,  0.0)); vec4 c   = texture2D(tCur, vUv);                     vec4 c21 = texture2D(tCur, vUv + vec2(px.x,  0.0));
        vec4 c02 = texture2D(tCur, vUv + vec2(-px.x,  px.y)); vec4 c12 = texture2D(tCur, vUv + vec2(0.0,  px.y)); vec4 c22 = texture2D(tCur, vUv + vec2(px.x,  px.y));
        // 1) Continuidad tangencial del contorno (cierra huecos de 1 px en líneas oblicuas/curvas y atenúa motas aisladas de 1 px)
        float bridge = max(max(min(c01.r, c21.r), min(c10.r, c12.r)), max(min(c00.r, c22.r), min(c20.r, c02.r)));
        float maxNb = max(max(max(c00.r, c10.r), max(c20.r, c01.r)), max(max(c21.r, c02.r), max(c12.r, c22.r)));
        vec4 cur = c;
        cur.r = max(cur.r, bridge * 0.78);
        cur.r *= smoothstep(0.0, 0.14, maxNb);
        // 2) Estadísticos 3×3 (media + desviación estándar) para acotado por varianza
        vec3 m1 = (c00.rgb + c10.rgb + c20.rgb + c01.rgb + cur.rgb + c21.rgb + c02.rgb + c12.rgb + c22.rgb) / 9.0;
        vec3 m2 = (c00.rgb*c00.rgb + c10.rgb*c10.rgb + c20.rgb*c20.rgb + c01.rgb*c01.rgb + cur.rgb*cur.rgb + c21.rgb*c21.rgb + c02.rgb*c02.rgb + c12.rgb*c12.rgb + c22.rgb*c22.rgb) / 9.0;
        vec3 sig = sqrt(max(m2 - m1*m1, vec3(0.0)));
        vec3 mn = min(min(min(c00.rgb, c10.rgb), min(c20.rgb, c01.rgb)), min(min(cur.rgb, c21.rgb), min(c02.rgb, min(c12.rgb, c22.rgb))));
        vec3 mx = max(max(max(c00.rgb, c10.rgb), max(c20.rgb, c01.rgb)), max(max(cur.rgb, c21.rgb), max(c02.rgb, max(c12.rgb, c22.rgb))));
        vec3 lo = max(mn, m1 - 1.35*sig), hi = min(mx, m1 + 1.35*sig);
        if (histW <= 0.0) { gl_FragColor = cur; return; }
        float d = min(texture2D(tDepth, vUv).x, min(min(texture2D(tDepth, vUv + vec2(px.x, 0.0)).x, texture2D(tDepth, vUv - vec2(px.x, 0.0)).x),
                                                   min(texture2D(tDepth, vUv + vec2(0.0, px.y)).x, texture2D(tDepth, vUv - vec2(0.0, px.y)).x)));
        vec3 Pw = (camWorld*vec4(vpos(vUv, linZ(d)), 1.0)).xyz;
        vec4 pc = prevVP*vec4(Pw, 1.0); vec2 puv = pc.xy/max(pc.w, 1e-6)*0.5 + 0.5;
        float ok = (pc.w > 0.0 && puv.x > 0.002 && puv.x < 0.998 && puv.y > 0.002 && puv.y < 0.998) ? 1.0 : 0.0;
        vec3 h = clamp(histCR(puv).rgb, lo, hi);
        // suavizar algo menos si el desplazamiento en pantalla es muy rápido (evita estelas al girar deprisa)
        float vel = length((puv - vUv)*res);
        float w = histW * ok * (1.0 - 0.35*smoothstep(6.0, 28.0, vel));
        gl_FragColor = vec4(mix(cur.rgb, h, w), cur.a); }` });
    this.uni.tInk.value = this.rtHist[0].texture;
    // --- 8. composición (contorno ya calculado; ruido anclado al mundo; rayado en el plano de cada superficie) ---
    this.matComp = new THREE.ShaderMaterial({ uniforms: this.uni, vertexShader: VERT, depthTest: false, depthWrite: false,
      fragmentShader: COMMON + ANCHOR + `
      uniform sampler2D tScene, tDepth, tWash, tGlow, tGlow2, tAdapt, tNoise, tPaper, tBeam, tInk;
      uniform vec2 res; uniform float dpr, time, boil; uniform mat4 camWorld; uniform mat3 viewRot;
      uniform float keyLin, expStrength, expMin, expMax, expBias, wbAmt, contrast, pivot, black, white, gamma, gradeAmt, localSat, sat; uniform vec3 gH[5]; uniform float gL[5]; uniform vec3 paperHi;
      uniform float washNear, washFar, poolAmt, aoAmt; uniform vec3 aoColor;
      uniform vec3 ink; uniform float inkAmt, texInk, fogDensity;
      uniform float hatchStart, hatchAmt, hatchPeriod, hatchAO; uniform float waterY; uniform vec4 waterBox;
      uniform float glowAmt, fireAmt, fireGlowAmt, flameAmt; uniform vec3 fireC[5], fireGlowC, flameC; uniform int nBeams;
      uniform float paperAmt, granAmt, vignAmt, vignTop; uniform vec3 paperTint, vignColor; uniform int debug;
      varying vec2 vUv;
      vec3 hueRamp(float L){ vec3 h = gH[0];
        for (int i=0;i<4;i++){ if (L > gL[i]) h = mix(gH[i], gH[i+1], clamp((L-gL[i])/(gL[i+1]-gL[i]), 0.0, 1.0)); }
        return h; }
      vec3 fireRamp(float t){ float x = clamp(t, 0.0, 1.0)*4.0;
        vec3 c = mix(fireC[0], fireC[1], clamp(x, 0.0, 1.0)); c = mix(c, fireC[2], clamp(x - 1.0, 0.0, 1.0));
        c = mix(c, fireC[3], clamp(x - 2.0, 0.0, 1.0)); return mix(c, fireC[4], clamp(x - 3.0, 0.0, 1.0)); }
      // Rayado de pluma ANCLADO A LA SUPERFICIE. p = coordenadas del plano (metros); dpx, dpy = cuánto cambian por píxel.
      // Los renglones están en múltiplos de P = 2^n m (la octava cuyo paso en pantalla queda entre periodPx/2 y periodPx); los
      // impares no existen en la octava siguiente y se desvanecen al alejarse → nunca se apelmazan ni saltan. El borde del trazo
      // se suaviza con su distancia en píxeles (antialias analítico): un trazo de 0,6 px no aparece y desaparece.
      float hatchW(vec2 p, vec2 dpx, vec2 dpy, float ang, float periodPx, float wPx, float seed){
        vec2 d = vec2(cos(ang), sin(ang)); vec2 nn = vec2(-d.y, d.x);
        float s = dot(p, nn), a = dot(p, d);
        float fw = max(abs(dot(dpx, nn)) + abs(dot(dpy, nn)), 1e-6);
        float Pi = fw*periodPx; float Lg = log2(Pi); float L0 = floor(Lg); float f = Lg - L0; float P = exp2(L0);
        // temblor del renglón: campo anclado (octavas P y 2P fundidas con f: al cambiar de octava no hay quiebro)
        vec2 wq = vec2(a*0.065, s*0.21) + seed*P;   // como el original: 1 vuelta cada ~15 renglones a lo largo, ~5 a través
        float wob = mix(texture2D(tNoise, wq/P).r, texture2D(tNoise, wq/(2.0*P) + 0.5).r, f) - 0.5;
        float s2 = s + wob*0.5*Pi;
        float k = floor(s2/P + 0.5); float dist = abs(s2 - k*P)/fw;
        float keep = mod(k, 2.0) > 0.5 ? exp2(1.0 - f) - 1.0 : 1.0;     // tinta por píxel constante: 2^f·(1+keep)/2 = 1
        float idx = k*P;                                          // el renglón en metros: el mismo en las dos octavas
        float dash = texture2D(tNoise, vec2(a*0.9 + idx*7.31, idx*3.17 + seed)).g;
        float ww = wPx*dpr*(0.6 + 0.8*dash);
        return (1.0 - smoothstep(ww*0.5 - 0.7, ww*0.5 + 0.7, dist)) * smoothstep(0.18, 0.34, dash) * keep;
      }
      void main(){
        vec2 px = 1.0/res; vec2 uv = vUv; float asp = res.x/res.y;
        // ---- superficie bajo el píxel: posición, normal y derivadas (lado más suave de la cruz: robusto en las siluetas) ----
        float dc = texture2D(tDepth, uv).x; float zc = linZ(dc); bool sky = dc >= 0.99999;
        vec3 P = vpos(uv, zc);
        vec2 ox = vec2(px.x, 0.0), oy = vec2(0.0, px.y);
        vec3 Pr = vpos(uv+ox, linZ(texture2D(tDepth, uv+ox).x)), Pl = vpos(uv-ox, linZ(texture2D(tDepth, uv-ox).x));
        vec3 Pu = vpos(uv+oy, linZ(texture2D(tDepth, uv+oy).x)), Pd = vpos(uv-oy, linZ(texture2D(tDepth, uv-oy).x));
        vec3 ddx = (abs(Pr.z-P.z) < abs(P.z-Pl.z)) ? Pr-P : P-Pl; vec3 ddy = (abs(Pu.z-P.z) < abs(P.z-Pd.z)) ? Pu-P : P-Pd;
        vec3 Nv = normalize(cross(ddx, ddy)); if (dot(Nv, -P) < 0.0) Nv = -Nv; vec3 Nw = viewRot*Nv;
        vec3 Pw = (camWorld*vec4(P, 1.0)).xyz; vec3 dPx = viewRot*ddx, dPy = viewRot*ddy;
        vec4 nz = anchorNoise(tNoise, Pw, zc, 2.0*tanFov.y/2.3, vec2(0.0));
        // ---- tinta (pasadas 6–7): conserva el antialias suave sin amplificar fluctuaciones ----
        vec4 inkT = texture2D(tInk, uv);
        float edge = smoothstep(0.02, 0.92, inkT.r); float tl = smoothstep(0.02, 0.92, inkT.g);
        float fogF = 1.0 - exp(-pow(fogDensity*zc, 2.0));
        // ---- color: aguada con leve registro imperfecto (atenuado en aristas y vidrio para no emborronar líneas finas) ----
        float regAmp = sky ? 0.0 : (1.0 - smoothstep(0.15, 0.65, edge)) * 1.1;
        vec2 cuv = uv + (nz.zw-0.5)*px*regAmp*dpr;
        vec4 sc4 = texture2D(tScene, cuv); vec3 sharp = sc4.rgb;
        float fire = sky ? 0.0 : (1.0 - clamp(sc4.a, 0.0, 1.0))*(1.0 - 0.85*fogF)*fireAmt;   // llama (marca de look.js)
        float flameF = sky ? 0.0 : clamp((sc4.a - 1.0)*2.0, 0.0, 1.0); float flameL = flameF*flameF*(1.0 - fogF)*flameAmt;
        vec4 Wc = texture2D(tWash, cuv); vec3 washB = textureLod(tWash, cuv, 2.5).rgb;
        float wm = mix(washNear, washFar, smoothstep(10.0, 140.0, zc));
        // sobre el cielo o paisaje lejano, si sharp es más oscuro que la aguada (plomos del vidrio emplomado sin profundidad), conservar su nitidez
        if (zc > 35.0) {
          float ls = luma(sharp), lw = luma(Wc.rgb);
          float thinDark = smoothstep(0.06, 0.25, (lw - ls) / max(lw, 0.04));
          wm *= (1.0 - 0.92 * thinDark);
        }
        vec3 c = mix(sharp, Wc.rgb, wm);
        float lc = luma(c), lb = luma(washB);
        c *= 1.0 - poolAmt*smoothstep(0.0, 0.35, (lb-lc)/(lb+0.02));
        float ao = sky ? 1.0 : inkT.b;   // oclusión estabilizada (pasada 7)
        c *= mix(vec3(1.0), mix(aoColor, vec3(1.0), ao), aoAmt);
        vec3 beam = nBeams > 0 ? texture2D(tBeam, uv).rgb : vec3(0.0);
        vec3 glow = texture2D(tGlow, uv).rgb*0.6 + texture2D(tGlow2, uv).rgb*0.9; glow *= 0.85 + 0.25*nz.x;
        float gwarm = smoothstep(1.5, 2.4, glow.r/max(glow.g, 1e-4));
        float gW = (1.0 - exp(-luma(glow)*glowAmt*0.9))*gwarm*fireGlowAmt;
        vec3 A = texture2D(tAdapt, vec2(0.5)).rgb; float avg = A.r;
        vec3 meanHue = vec3(A.g, (1.0 - 0.2126*A.g - 0.0722*A.b)/0.7152, A.b);
        c /= mix(vec3(1.0), clamp(meanHue, 0.4, 2.5), wbAmt);
        float expo = clamp(pow(keyLin/max(avg, 1e-4), expStrength), expMin, expMax)*expBias;
        c = c*expo + beam*expBias + glow*glowAmt*(1.0 - 0.7*gwarm);
        vec3 v = pow(1.0 - exp(-1.6*max(c, 0.0)), vec3(1.0/2.2));
        float L = luma(v);
        float L2 = max((L - pivot)*contrast + pivot, 0.0);
        L2 = L2 < 0.72 ? L2 : 0.72 + 0.23*(1.0 - exp(-(L2 - 0.72)/0.23));
        L2 = pow(clamp((L2 - black)/(white - black), 0.0, 1.0), gamma);
        vec3 ratio = v/max(L, 1e-3); ratio = mix(vec3(1.0), ratio, localSat);
        vec3 graded = L2*hueRamp(L2)*ratio; graded = mix(graded, paperHi*(L2/0.85), smoothstep(0.8, 1.0, L2));
        v = mix(v*(L2/max(L,1e-3)), graded, gradeAmt); L = luma(v); v = max(mix(vec3(L), v, sat), 0.0);
        if (flameL > 0.003) v = mix(v, min(flameC*(L/luma(flameC)), vec3(1.0)), flameL);
        if (gW > 0.002) v = 1.0 - (1.0 - v)*(1.0 - fireGlowC*min(gW, 0.85));
        if (fire > 0.003) {
          float rr = 1.5 + 2.0*dpr; float nb = 0.0, nb2 = 0.0;
          for (int k = 0; k < 6; k++) { float a = float(k)*1.0471976 + nz.x*1.7; vec2 d = vec2(cos(a), sin(a))*rr*px;
            nb += 1.0 - clamp(texture2D(tScene, cuv + d).a, 0.0, 1.0); nb2 += 1.0 - clamp(texture2D(tScene, cuv + d*3.0).a, 0.0, 1.0); }
          nb /= 6.0; nb2 /= 6.0;
          float up = 1.0 - clamp(texture2D(tScene, cuv + vec2(0.0, 2.2*rr)*px).a, 0.0, 1.0);
          float heat = smoothstep(0.4, 2.0, luma(sharp)); float white = smoothstep(0.08, 0.45, sharp.b/max(sharp.r, 1e-3));
          float ft = mix(0.25, 0.62, heat) + 0.12*white + 0.15*smoothstep(0.3, 0.95, nb) + 0.32*smoothstep(0.55, 1.0, nb2) - 0.18*(1.0 - up) + (nz.y - 0.5)*0.2;
          v = mix(v, fireRamp(ft), fire);
        }
        // ---- llamas cercanas: sin tinta encima (leído del canal alfa de rtInk: 0 lecturas extra) ----
        float fireN = sky ? 0.0 : max(fire, inkT.a);
        // ---- tinta de textura ----
        // (v59) agua de la caverna: espejo limpio, sin rayado de pluma ni tinta de textura (solo los contornos de lo que asoma)
        float wat = 0.0;
        if (waterY > -1e8 && !sky) wat = (1.0 - smoothstep(0.02, 0.07, abs(Pw.y - waterY))) * smoothstep(0.85, 0.95, Nw.y)
          * step(waterBox.x, Pw.x) * step(Pw.x, waterBox.y) * step(waterBox.z, Pw.z) * step(Pw.z, waterBox.w);
        if (!sky) v = mix(v, ink, tl*texInk*(1.0 - wat));
        // ---- rayado de pluma en sombras y rincones (anclado a la superficie) ----
        if (!sky) {
          float shade = smoothstep(hatchStart, hatchStart - 0.2, L);
          float shade2 = smoothstep(hatchStart - 0.1, hatchStart - 0.28, L);
          float aoS = smoothstep(0.78, 0.25, ao)*hatchAO; // (29-nov) más suave y solo en rincones hondos: la trama de oclusión cambiaba al moverse y titilaba
          shade = max(shade, aoS*0.9); shade2 = max(shade2, aoS*smoothstep(0.6, 0.25, ao));
          float hfade = (1.0 - fogF) * (1.0 - smoothstep(25.0, 70.0, zc));
          if ((shade > 0.01 || shade2 > 0.01) && hfade > 0.001) {
            // plano dominante: suelo/techo (x, z); muros (horizontal hacia la derecha de quien mira el muro, y)
            vec3 aN = abs(Nw); vec2 p2, dx2, dy2; float ang;
            if (aN.y > 0.72) { p2 = Pw.xz; dx2 = dPx.xz; dy2 = dPy.xz; ang = 0.12; }
            else if (aN.x > aN.z) { float sg = Nw.x > 0.0 ? -1.0 : 1.0; p2 = vec2(Pw.z*sg, Pw.y); dx2 = vec2(dPx.z*sg, dPx.y); dy2 = vec2(dPy.z*sg, dPy.y); ang = 1.15; }
            else { float sg = Nw.z > 0.0 ? 1.0 : -1.0; p2 = vec2(Pw.x*sg, Pw.y); dx2 = vec2(dPx.x*sg, dPx.y); dy2 = vec2(dPy.x*sg, dPy.y); ang = 1.15; }
            // en una arista viva (derivada desbocada) no se raya: ahí ya hay contorno
            float mpp = zc*2.0*tanFov.y/res.y; float sane = 1.0 - smoothstep(3.5, 7.0, /* (29-nov) antes 8–16: en caras oblicuas (bajo un travesaño, derrames) el rayado se apretaba y titilaba */ (length(dx2) + length(dy2))/max(mpp, 1e-6));
            float h1 = shade > 0.01 ? hatchW(p2, dx2, dy2, ang, hatchPeriod*dpr, 0.6 + 1.1*shade, 0.0) * shade : 0.0;
            float h2 = shade2 > 0.01 ? hatchW(p2, dx2, dy2, ang + 1.35, hatchPeriod*1.15*dpr, 0.5 + 1.0*shade2, 0.5) * shade2 : 0.0;
            // (29-nov) caras que miran hacia abajo (bajo travesaños, dinteles, vigas): sin rayado; vistas desde abajo la rejilla se
            // apretaba en una tira fina y titilaba al moverse. Siguen oscuras por su propia sombra.
            float bajo = 1.0 - smoothstep(-0.55, -0.8, Nw.y);
            v = mix(v, ink, clamp(h1 + h2*0.85, 0.0, 1.0)*hatchAmt*hfade*sane*bajo*(1.0 - fireN)*(1.0 - wat));
          }
        }
        // ---- contorno ----
        v = mix(v, ink, edge*inkAmt*(1.0 - fireN));
        if (debug == 1) v = vec3(ao); if (debug == 2) v = vec3(edge); if (debug == 3) v = Nw*0.5+0.5; if (debug == 4) v = beam*4.0; if (debug == 5) v = vec3(expo*0.25, avg*4.0, 0.0); if (debug == 6) v = vec3(flameL/max(flameAmt, 1e-3)); if (debug == 7) v = vec3(tl);
        if (debug == 8) v = pow(1.0 - exp(-1.6*Wc.rgb*expo), vec3(1.0/2.2)); if (debug == 9) v = pow(1.0 - exp(-1.6*sharp*expo), vec3(1.0/2.2));
        vec3 cl = clamp(v, 0.0, 1.0);
        // alfa guarda la luminancia perceptiva para FXAA (pasada 9) sin coste extra
        gl_FragColor = vec4(cl, luma(cl));
      }` });
    // --- 9. FXAA ligero sobre el trazo ya compuesto + grano de papel y viñeta (el papel queda nítido encima) ---
    this.matFXAA = new THREE.ShaderMaterial({
      uniforms: { tSrc: U(this.rtComp.texture), tPaper: B.tPaper, tNoise: B.tNoise, res: B.res, dpr: B.dpr,
        paperAmt: B.paperAmt, granAmt: B.granAmt, paperTint: B.paperTint, vignAmt: B.vignAmt, vignTop: B.vignTop, vignColor: B.vignColor, debug: B.debug },
      vertexShader: VERT, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D tSrc, tPaper, tNoise; uniform vec2 res; uniform float dpr, paperAmt, granAmt, vignAmt, vignTop;
      uniform vec3 paperTint, vignColor; uniform int debug; varying vec2 vUv;
      void main(){
        vec2 px = 1.0/res; vec2 uv = vUv; float asp = res.x/res.y;
        vec4 m = texture2D(tSrc, uv); vec3 v = m.rgb; float L = m.a;
        if (debug == 0) {
          // FXAA 3.11 (suavizado direccional de escalones en arcos góticos, tracerías, barandillas y contornos de tinta)
          float lN = texture2D(tSrc, uv + vec2(0.0, px.y)).a, lS = texture2D(tSrc, uv - vec2(0.0, px.y)).a;
          float lE = texture2D(tSrc, uv + vec2(px.x, 0.0)).a, lW = texture2D(tSrc, uv - vec2(px.x, 0.0)).a;
          float lMin = min(L, min(min(lN, lS), min(lE, lW)));
          float lMax = max(L, max(max(lN, lS), max(lE, lW)));
          float range = lMax - lMin;
          if (range >= max(0.04, lMax * 0.11)) {
            float lNW = texture2D(tSrc, uv + vec2(-px.x, px.y)).a, lNE = texture2D(tSrc, uv + vec2(px.x, px.y)).a;
            float lSW = texture2D(tSrc, uv + vec2(-px.x,-px.y)).a, lSE = texture2D(tSrc, uv + vec2(px.x,-px.y)).a;
            float lNS = lN + lS, lEW = lE + lW;
            float edgeH = abs(-2.0*lW + lNW + lSW) + abs(-2.0*L + lNS)*2.0 + abs(-2.0*lE + lNE + lSE);
            float edgeV = abs(-2.0*lN + lNW + lNE) + abs(-2.0*L + lEW)*2.0 + abs(-2.0*lS + lSW + lSE);
            bool isH = edgeH >= edgeV;
            float l1 = isH ? lS : lW, l2 = isH ? lN : lE;
            float g1 = abs(l1 - L), g2 = abs(l2 - L);
            bool is1Steep = g1 >= g2;
            float gradScaled = 0.25 * max(g1, g2);
            float stepLen = isH ? px.y : px.x;
            float lLocalAvg = 0.5 * (L + (is1Steep ? l1 : l2));
            if (is1Steep) stepLen = -stepLen;
            vec2 curUv = uv + (isH ? vec2(0.0, stepLen * 0.5) : vec2(stepLen * 0.5, 0.0));
            vec2 off = isH ? vec2(px.x, 0.0) : vec2(0.0, px.y);
            vec2 uv1 = curUv - off, uv2 = curUv + off;
            float e1 = texture2D(tSrc, uv1).a - lLocalAvg, e2 = texture2D(tSrc, uv2).a - lLocalAvg;
            bool r1 = abs(e1) >= gradScaled, r2 = abs(e2) >= gradScaled;
            for (int k = 0; k < 5; k++) {
              if (!r1) { uv1 -= off * 1.5; e1 = texture2D(tSrc, uv1).a - lLocalAvg; r1 = abs(e1) >= gradScaled; }
              if (!r2) { uv2 += off * 1.5; e2 = texture2D(tSrc, uv2).a - lLocalAvg; r2 = abs(e2) >= gradScaled; }
              if (r1 && r2) break;
            }
            float d1 = isH ? (uv.x - uv1.x) : (uv.y - uv1.y);
            float d2 = isH ? (uv2.x - uv.x) : (uv2.y - uv.y);
            bool d1Near = d1 < d2;
            float dMin = min(d1, d2), dSpan = max(d1 + d2, 1e-5);
            float pixelOff = -dMin / dSpan + 0.5;
            bool lSmall = L < lLocalAvg;
            bool goodSpan = ((d1Near ? e1 : e2) < 0.0) != lSmall;
            float subOff = goodSpan ? pixelOff : 0.0;
            // suavizado subpíxel moderado (conserva la nitidez de la pluma)
            float lAvg = (2.0*(lNS + lEW) + (lNW + lNE + lSW + lSE)) / 12.0;
            float sub1 = clamp(abs(lAvg - L) / range, 0.0, 1.0);
            float sub2 = (-2.0*sub1 + 3.0)*sub1*sub1;
            float subF = sub2 * sub2 * 0.65;
            float finalOff = max(subOff, subF);
            vec2 fUv = uv + (isH ? vec2(0.0, finalOff * stepLen) : vec2(finalOff * stepLen, 0.0));
            vec4 res4 = texture2D(tSrc, fUv);
            v = res4.rgb; L = res4.a;
          }
          // papel y viñeta DESPUÉS del FXAA para mantener el grano de papel nítido y quieto
          vec4 pp = texture2D(tPaper, gl_FragCoord.xy/(512.0*max(1.0,dpr*0.75)));
          v *= paperTint * (1.0 + paperAmt*(pp.r - 0.5)*0.9 + 0.035*(pp.g-0.5));
          v *= 1.0 - granAmt*(1.0 - L)*(pp.b - 0.45)*1.6;
          vec2 q = (uv - 0.5)*vec2(asp/1.6, 1.0);
          float vd = length(q)*1.55 + (texture2D(tNoise, uv*0.7 + 0.31).r - 0.5)*0.22;
          v *= mix(vec3(1.0), vignColor, vignAmt*smoothstep(0.42, 1.05, vd));
          v *= 1.0 - vignTop*smoothstep(0.55, 1.0, uv.y + (texture2D(tNoise, uv*vec2(1.3,0.6) + 0.71).g - 0.5)*0.15);
        }
        gl_FragColor = vec4(clamp(v, 0.0, 1.0), 1.0);
      }` });
    this.setSize(innerWidth, innerHeight);
  }
  // escena con o sin multimuestreo (y la composición correspondiente): para comparar el acabado anterior en la misma sesión
  setAA(on) {
    on = !!on; if (on === this.aa) return; this.aa = on;
    const old = this.rtScene; this.depthTex = new THREE.DepthTexture(Math.max(1, this.W || 1), Math.max(1, this.H || 1), THREE.UnsignedIntType);
    this.rtScene = rt(this.W || 1, this.H || 1, { depth: true, depthTexture: this.depthTex, samples: on ? this.msaa : 0 });
    try { old.dispose(); } catch (e) {}
    this.matWash.uniforms.soft.value = on ? 1 : 0; this._bindScene(); this.histOK = false;
  }
  _bindScene() {
    const t = this.rtScene.texture, d = this.depthTex;
    this.matAO.uniforms.tDepth.value = d; this.matWash.uniforms.tColor.value = t; this.matBright.uniforms.tColor.value = t;
    this.matLum.uniforms.tColor.value = t; this.matLum.uniforms.tDepth.value = d; this.uni.tScene.value = t; this.uni.tDepth.value = d;
  }
  setSize(w, h) {
    const pr = this.renderer.getPixelRatio(); const W = Math.max(1, Math.floor(w * pr)), H = Math.max(1, Math.floor(h * pr));
    this.W = W; this.H = H; this.dprEff = pr;
    this.rtScene.setSize(W, H); this.depthTex.image.width = W; this.depthTex.image.height = H;
    const hw = Math.max(1, W >> 1), hh = Math.max(1, H >> 1), qw = Math.max(1, W >> 2), qh = Math.max(1, H >> 2);
    this.rtAO.setSize(hw, hh); this.rtWash.setSize(hw, hh); this.rtBeam.setSize(hw, hh); this.rtBright.setSize(qw, qh); this.rtBlurA.setSize(qw, qh); this.rtBlurB.setSize(qw, qh); this.rtBlurC.setSize(Math.max(1, W >> 3), Math.max(1, H >> 3)); this.rtBlurD.setSize(Math.max(1, W >> 3), Math.max(1, H >> 3));
    this.matAO.uniforms.res.value.set(hw, hh); this.matAO.uniforms.fullRes.value.set(W, H);
    this.matWash.uniforms.srcPx.value.set(1 / W, 1 / H); this.matWash.uniforms.aoPx.value.set(1 / hw, 1 / hh);
    this.matBright.uniforms.srcPx.value.set(1 / W, 1 / H);
    this.rtInk.setSize(W, H); this.rtHist[0].setSize(W, H); this.rtHist[1].setSize(W, H); this.rtComp.setSize(W, H); this.histOK = false;
    this.uni.res.value.set(W, H); this.uni.dpr.value = pr;
  }
  readAdapt() { const b = new Uint16Array(4); this.renderer.readRenderTargetPixels(this.rtAdapt[1 - this.adaptIdx], 0, 0, 1, 1, b); return Array.from(b, x => THREE.DataUtils.fromHalfFloat(x)); }
  pass(mat, target) { this.quad.material = mat; this.renderer.setRenderTarget(target); this.renderer.render(this.qScene, this.qCam); }
  render(time) {
    const r = this.renderer, s = this.scene, c = this.camera;
    if (this.lastT !== null) this.dt = Math.min(0.1, Math.max(0, time - this.lastT)); this.lastT = time;
    if (!this.enabled) { this.histOK = false; r.setRenderTarget(null); r.render(s, c); return; }
    const ac = r.autoClear; r.autoClear = true;
    // cámara
    const tf = Math.tan(THREE.MathUtils.degToRad(c.fov) * 0.5);
    for (const m of [this.matAO, this.matComp]) { m.uniforms.near.value = c.near; m.uniforms.far.value = c.far; m.uniforms.tanFov.value.set(tf * c.aspect, tf); }
    c.updateMatrixWorld(); this.uni.camWorld.value.copy(c.matrixWorld); this.uni.viewRot.value.setFromMatrix4(c.matrixWorld);
    const eu = this._eu || (this._eu = new THREE.Euler()); eu.setFromQuaternion(c.quaternion, "YXZ");
    const focal = (this.H / this.dprEff) * 0.5 / tf; this.uni.camOff.value.set(-eu.y * focal, eu.x * focal);
    this.uni.time.value = time; this.uni.boil.value = this.aa ? 0.0 : Math.floor(time * 4.0);
    // 1. escena
    r.setRenderTarget(this.rtScene); r.setClearColor(0x000000, 1); r.clear(); r.render(s, c);
    // 2. oclusión  3. aguada  4. halo
    this.pass(this.matAO, this.rtAO);
    this.pass(this.matWash, this.rtWash);
    if (this.uni.nBeams.value > 0) this.pass(this.matBeam, this.rtBeam);
    this.pass(this.matBright, this.rtBright);
    this.matBlur.uniforms.tSrc.value = this.rtBright.texture; this.matBlur.uniforms.dir.value.set(1 / this.rtBright.width, 0); this.pass(this.matBlur, this.rtBlurA);
    this.matBlur.uniforms.tSrc.value = this.rtBlurA.texture; this.matBlur.uniforms.dir.value.set(0, 1 / this.rtBright.height); this.pass(this.matBlur, this.rtBlurB);
    this.matBlur.uniforms.tSrc.value = this.rtBlurB.texture; this.matBlur.uniforms.dir.value.set(1 / this.rtBlurC.width, 0); this.pass(this.matBlur, this.rtBlurC);
    this.matBlur.uniforms.tSrc.value = this.rtBlurC.texture; this.matBlur.uniforms.dir.value.set(0, 1 / this.rtBlurC.height); this.pass(this.matBlur, this.rtBlurD);
    // 5. luminancia + adaptación
    this.pass(this.matLum, this.rtLum);
    const prev = this.rtAdapt[this.adaptIdx], next = this.rtAdapt[1 - this.adaptIdx];
    this.matAdapt.uniforms.tPrev.value = prev.texture; this.matAdapt.uniforms.k.value = (this.fast || !this.adaptInit) ? 1 : 1 - Math.exp(-this.dt * 1.6);
    this.pass(this.matAdapt, next); this.adaptIdx = 1 - this.adaptIdx; this.adaptInit = true;
    this.uni.tAdapt.value = next.texture; this.uni.tGlow2.value = this.rtBlurD.texture;
    if (this.aa) {
      // 6. tinta  7. tinta estable (memoria reproyectada). Sin memoria tras un salto de cámara (teletransporte, lámina) o un cambio de tamaño
      this.curVP.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
      const cd = this._cd || (this._cd = new THREE.Vector3()); c.getWorldDirection(cd);
      const jump = this.prevCamP.distanceTo(c.position) > 1.5 || this.prevCamD.dot(cd) < 0.7;
      this.pass(this.matInk, this.rtInk);
      const T = this.matTemporal.uniforms, h0 = this.rtHist[this.histIdx], h1 = this.rtHist[1 - this.histIdx];
      T.tCur.value = this.rtInk.texture; T.tHist.value = h0.texture; T.histW.value = (this.histOK && !jump) ? 0.84 : 0.0;
      this.pass(this.matTemporal, h1); this.histIdx = 1 - this.histIdx; this.uni.tInk.value = h1.texture; this.histOK = true;
      this.prevVP.copy(this.curVP); this.prevCamP.copy(c.position); this.prevCamD.copy(cd);
      // 8. composición → rtComp  9. FXAA direccional + papel y viñeta → pantalla
      this.pass(this.matComp, this.rtComp);
      this.pass(this.matFXAA, null);
    } else this.pass(this.matCompV1, null);   // acabado anterior (sin antialias)
    r.autoClear = ac;
  }
}

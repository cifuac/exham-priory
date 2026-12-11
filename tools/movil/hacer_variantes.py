#!/usr/bin/env python3
"""Variantes «móvil» de los modelos y texturas del recorrido (assets/movil/).

En el teléfono las texturas de 2048 px no se distinguen de las de 1024 (la pantalla es pequeña y el pincel de gouache las
suaviza), pero ocupan cuatro veces más memoria: con todas cargadas, Safari de iPhone pasaba de su límite y cerraba la
pestaña. Este script copia cada GLB (servido como .wasm) cuyas imágenes internas pasan de MAX px, con esas imágenes
reducidas a MAX px y la geometría intacta byte a byte (mismas mallas, nombres, colisiones y piezas soldadas), y hace lo
mismo con las texturas sueltas grandes. js/movil.js las pide en lugar de las originales solo en teléfonos.

Uso:  python3 tools/movil/hacer_variantes.py        (desde la raíz del repositorio; requiere Pillow)
Escribe assets/movil/<ruta>/<archivo> y assets/movil/lista.json (las rutas originales que tienen variante).
Vuelve a ejecutarlo cuando cambie un modelo: rehace todas las variantes.
"""
import io, json, os, shutil, struct, sys
from PIL import Image

MAX = 1024
RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SALIDA = os.path.join(RAIZ, "assets", "movil")
# texturas sueltas (no GLB) que se cargan como textura WebGL y pasan de MAX (el cielo panorámico se queda: abarca 360°)
SUELTAS = ["assets/criaturas/monton_huesos3.jpg", "assets/criaturas/suelo_huesos2.jpg"]


def reducir(datos, mime):
    im = Image.open(io.BytesIO(datos)); w, h = im.size
    if max(w, h) <= MAX: return None
    k = MAX / max(w, h); im2 = im.resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)
    out = io.BytesIO(); icc = im.info.get("icc_profile")
    if mime == "image/png":
        im2.save(out, "PNG", optimize=True, **({"icc_profile": icc} if icc else {}))
    else:
        if im2.mode not in ("RGB", "L"): im2 = im2.convert("RGB")
        im2.save(out, "JPEG", quality=90, optimize=True, **({"icc_profile": icc} if icc else {}))
    return out.getvalue(), (w, h), im2.size


def variante_glb(ruta):
    d = open(ruta, "rb").read()
    if d[:4] != b"glTF": return None
    jl = struct.unpack("<I", d[12:16])[0]; j = json.loads(d[20:20 + jl])
    bo = 20 + jl; bl, bt = struct.unpack("<II", d[bo:bo + 8]); bin_ = d[bo + 8:bo + 8 + bl]
    if bt != 0x004E4942 or len(j.get("buffers", [])) != 1 or "uri" in j["buffers"][0]: return None
    vistas = j.get("bufferViews", []); nuevas = {}; cambios = []
    for im in j.get("images", []):
        if "bufferView" not in im: continue
        v = vistas[im["bufferView"]]; o = v.get("byteOffset", 0)
        r = reducir(bin_[o:o + v["byteLength"]], im.get("mimeType", "image/jpeg"))
        if r: nuevas[im["bufferView"]] = r[0]; cambios.append((r[1], r[2]))
    if not cambios: return None
    salida = bytearray()
    for i, v in enumerate(vistas):
        o = v.get("byteOffset", 0); trozo = nuevas.get(i, bin_[o:o + v["byteLength"]])
        while len(salida) % 4: salida.append(0)
        v["byteOffset"] = len(salida); v["byteLength"] = len(trozo); salida += trozo
    while len(salida) % 4: salida.append(0)
    j["buffers"][0]["byteLength"] = len(salida)
    js = json.dumps(j, separators=(",", ":"), ensure_ascii=False).encode("utf8")
    while len(js) % 4: js += b" "
    total = 12 + 8 + len(js) + 8 + len(salida)
    glb = struct.pack("<4sII", b"glTF", 2, total) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(salida), 0x004E4942) + bytes(salida)
    return glb, cambios


def main():
    if os.path.isdir(SALIDA): shutil.rmtree(SALIDA)
    lista, antes, despues = [], 0, 0
    for base, _, archivos in os.walk(os.path.join(RAIZ, "assets")):
        if base.startswith(SALIDA): continue
        for a in sorted(archivos):
            if not a.endswith((".wasm", ".glb")): continue
            ruta = os.path.join(base, a); rel = os.path.relpath(ruta, RAIZ)
            r = variante_glb(ruta)
            if not r: continue
            destino = os.path.join(SALIDA, os.path.relpath(ruta, os.path.join(RAIZ, "assets")))
            os.makedirs(os.path.dirname(destino), exist_ok=True); open(destino, "wb").write(r[0])
            antes += os.path.getsize(ruta); despues += len(r[0]); lista.append(rel)
            print(f"{rel}: {os.path.getsize(ruta) / 1e6:.1f} → {len(r[0]) / 1e6:.1f} MB ({len(r[1])} imágenes reducidas)")
    for rel in SUELTAS:
        ruta = os.path.join(RAIZ, rel); mime = "image/png" if rel.endswith(".png") else "image/jpeg"
        r = reducir(open(ruta, "rb").read(), mime)
        if not r: continue
        destino = os.path.join(SALIDA, os.path.relpath(ruta, os.path.join(RAIZ, "assets")))
        os.makedirs(os.path.dirname(destino), exist_ok=True); open(destino, "wb").write(r[0])
        antes += os.path.getsize(ruta); despues += len(r[0]); lista.append(rel)
        print(f"{rel}: {os.path.getsize(ruta) / 1e6:.1f} → {len(r[0]) / 1e6:.1f} MB")
    json.dump({"max": MAX, "archivos": sorted(lista)}, open(os.path.join(SALIDA, "lista.json"), "w"), ensure_ascii=False, indent=1)
    print(f"{len(lista)} variantes: {antes / 1e6:.0f} → {despues / 1e6:.0f} MB")


if __name__ == "__main__":
    sys.exit(main())

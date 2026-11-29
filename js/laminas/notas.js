// Anotaciones al margen del códice: el cuaderno de quien recorre Exham Priory.
// Cada nota señala con a, b, c un detalle VISIBLE de la ilustración y lo ata al cuento (lo que va entre «» es literal de
// la traducción de Valdemar; se comprueba con un script contra el texto). Nada contradice el cuento: donde el dibujo se
// toma licencias (más gatos, la luz que cae del techo…) la nota no las afirma.
// x, y: posición de la marca en la ilustración ORIGINAL (0-1), el mismo espacio de film/laminas_anim/regiones.json;
// codice.js las pasa al encuadre recortado con «recorte». La marca va JUNTO al detalle, nunca encima de la cara, de la
// llama o de la inscripción que señala.
export const NOTAS = {
  L01: [
    { x: 0.60, y: 0.17, t: "torres góticas sobre «una infraestructura sajona o románica»" },
    { x: 0.13, y: 0.45, t: "«un desolado valle», tres millas al oeste de Anchester" },
    { x: 0.835, y: 0.10, t: "grajos: en 1921, ruinas «acribilladas de nidos»" },
  ],
  L02: [
    { x: 0.47, y: 0.30, t: "lo restaurado: «las partes nuevas armonizaban a la perfección»" },
    { x: 0.66, y: 0.27, t: "«ventanas con parteluces», de la obra de 1923" },
    { x: 0.36, y: 0.66, t: "los cimientos se funden con «la sólida caliza del precipicio»" },
  ],
  L03: [
    { x: 0.404, y: 0.575, t: "Negrito «olisqueaba constantemente los muros»" },
    { x: 0.50, y: 0.09, t: "«abovedados techos», recién restaurados" },
    { x: 0.745, y: 0.70, t: "Delapore y los «antiguos documentos» de la familia" },
  ],
  L04: [
    { x: 0.14, y: 0.40, t: "la «triple ventana gótica» sobre el precipicio" },
    { x: 0.79, y: 0.42, t: "«un criado» viene a contarle lo de los gatos" },
    { x: 0.215, y: 0.75, t: "Negrito «arañaba el nuevo artesonado»" },
  ],
  L05: [
    { x: 0.845, y: 0.645, t: "el gato «se había arrojado materialmente sobre el tapiz»" },
    { x: 0.832, y: 0.47, t: "debajo, «un antiguo y húmedo muro de piedra»" },
    { x: 0.57, y: 0.45, t: "Delapore, en la cama: «no volví a conciliar el sueño»" },
  ],
  L06: [
    { x: 0.135, y: 0.47, t: "los criados «bajaron sendos sofás»" },
    { x: 0.535, y: 0.555, t: "los faroles «aún encendidos»" },
    { x: 0.70, y: 0.80, t: "Negrito araña «la base del gran altar»" },
  ],
  L07: [
    { x: 0.478, y: 0.30, t: "«DIV… OPS… MAGNA. MAT…»" },
    { x: 0.535, y: 0.555, t: "la llama oscila: «una corriente de aire que no soplaba antes»" },
    { x: 0.80, y: 0.56, t: "el sol de rayos: «no era de origen romano»" },
  ],
  L08: [
    { x: 0.17, y: 0.66, t: "el pasadizo, «labrado desde abajo»" },
    { x: 0.55, y: 0.66, t: "«la huella de mordeduras de roedores»" },
    { x: 0.636, y: 0.085, t: "sir William y su «especie de palanca»" },
  ],
  L09: [
    { x: 0.245, y: 0.22, t: "«luz solar filtrada» por las fisuras del precipicio" },
    { x: 0.69, y: 0.545, t: "Negrito, «subido encima de una montaña de huesos»" },
    { x: 0.86, y: 0.86, t: "«como un mar de espuma», los huesos" },
  ],
  L10: [
    { x: 0.16, y: 0.46, t: "«un extraño túmulo»" },
    { x: 0.37, y: 0.49, t: "«un imponente círculo de monolitos»" },
    { x: 0.835, y: 0.43, t: "«una primitiva construcción inglesa de madera»" },
  ],
  L11: [
    { x: 0.18, y: 0.24, t: "diez celdas «con herrumbrosos barrotes»" },
    { x: 0.31, y: 0.50, t: "esqueletos «de grado superior»" },
    { x: 0.485, y: 0.615, t: "en el «huesudo dedo índice», el sello de armas" },
  ],
  L12: [
    { x: 0.305, y: 0.41, t: "Norrys «no podía caminar derecho al salir»" },
    { x: 0.668, y: 0.14, t: "inscripciones «de fecha tan cercana como 1610»" },
    { x: 0.605, y: 0.77, t: "«una carnicería y una cocina»" },
  ],
  L13: [
    { x: 0.215, y: 0.465, t: "«en latín, en griego y en la lengua de Frigia»" },
    { x: 0.79, y: 0.44, t: "el doctor Trask: «examinar e identificar los cráneos»" },
    { x: 0.885, y: 0.24, t: "«nichos con huesos alineados»" },
  ],
  L14: [
    { x: 0.52, y: 0.27, t: "«salvo al capitán Norrys no pude ver a nadie»" },
    { x: 0.55, y: 0.70, t: "«un horrible foso abierto»" },
    { x: 0.72, y: 0.76, t: "«inmundos pozos de quebrados y descarnados huesos»" },
  ],
  L15: [
    { x: 0.70, y: 0.47, t: "Negrito, «como si fuese un alado dios egipcio»" },
    { x: 0.40, y: 0.53, t: "«Mi foco se apagó»" },
    { x: 0.525, y: 0.40, t: "en la sombra, la silueta rechoncha de Norrys" },
  ],
  L16: [
    { x: 0.12, y: 0.15, t: "«esta enrejada habitación de Hanwell»" },
    { x: 0.50, y: 0.25, t: "«las ratas que ellos no pueden oír»" },
    { x: 0.56, y: 0.45, t: "las ratas «corretean tras los acolchados muros»" },
  ],
};

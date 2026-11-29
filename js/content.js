// Contenido pedagógico del recorrido. Fuentes: Lovecraft, "Las ratas de las paredes" (Valdemar);
// Hogle, "Introducción. El gótico en la cultura occidental" (Cambridge Companion to Gothic Fiction, 2002).
// Cada lámina une un LUGAR exacto del priorato con un CONCEPTO de Hogle.

export const NIVELES = [
  { id: "L0", numeral: "I",    nombre: "Exterior · el precipicio y los huertos", y: 0 },
  { id: "L1", numeral: "II",    nombre: "Planta baja · la gran sala", y: 0 },
  { id: "L2", numeral: "III",   nombre: "Segundo piso · el estudio", y: 7.5 },
  { id: "L3", numeral: "IV",  nombre: "Torre oeste · la cámara", y: 15 },
  { id: "L4", numeral: "V",   nombre: "Sótano · la cripta romana", y: -12 },
  { id: "L5", numeral: "VI",    nombre: "Bajo el altar · la escalera de huesos", y: -16 },
  { id: "L6", numeral: "VII",   nombre: "La gruta", y: -40 },
  { id: "L7", numeral: "VIII",  nombre: "La caverna nocturna", y: -42 },
  { id: "L8", numeral: "IX", nombre: "Hanwell · epílogo", y: 0 },
];

// Puntos de aparición por nivel (para el mapa M). Coordenadas three.js: x este, z sur.
export const SPAWNS = {
  L0: { pos: [70, 1.7, 0], yaw: Math.PI / 2 },
  L1: { pos: [10.5, 1.7, 2.5], yaw: Math.PI / 2 },
  L2: { pos: [-7.5, 9.2, 0], yaw: Math.PI / 2 },
  L3: { pos: [-11.5, 16.7, -11.5], yaw: Math.PI / 2 },
  L4: { pos: [-10.5, -10.3, 14.5], yaw: Math.PI / 2 },
  L5: { pos: [-20.8, -13.2, 12], yaw: Math.PI / 2 },
  L6: { pos: [-14, -38.3, 46], yaw: -Math.PI / 2 },
  L7: { pos: [36, -40.3, 134.5], yaw: Math.PI },
  L8: { pos: [300, 1.7, 1.2], yaw: 0 },
};

const ORD = ["primera","segunda","tercera","cuarta","quinta","sexta","séptima","octava","novena","décima","undécima","duodécima","decimotercera","decimocuarta","decimoquinta","decimosexta"];
const ROM = ["I","II","III","IV","V","VI","VII","VIII","IX","X","XI","XII","XIII","XIV","XV","XVI"];

export const LAMINAS = [
  {
    id: "L01", nivel: "L0", pos: [62, 0, 0], r: 11,
    lugar: "El camino desde Anchester, entre los huertos",
    tema: "Hogle · Walpole · el nacimiento del género",
    titulo: "Una «historia gótica»",
    cita: { texto: "La ficción gótica apenas es «gótica» en realidad. Es un fenómeno completamente posterior a la Edad Media e incluso a la época del Renacimiento. […] La primera obra publicada que se autodenominó «Una historia gótica» fue un cuento medieval falso publicado mucho después de la Edad Media: El castillo de Otranto de Horace Walpole, impreso bajo un seudónimo en Inglaterra en 1764 y reimpreso en 1765 en una segunda edición con un nuevo prefacio que abogaba abiertamente por una «mezcla de los dos tipos de romance, el antiguo y el moderno».", fuente: "Hogle, Introducción, sobre Walpole (1764–1765)" },
    exham: "Llegamos a Exham Priory por el este, desde Anchester: el priorato domina «un desolado valle que se extendía tres millas al oeste del pueblo». El recorrido imagina junto al camino «aquellos enormes huertos» que, según la leyenda, alimentaban a una legión de diablos con alas de vampiro (en la gruta se sabrá a quién alimentaban de verdad). Lo que vemos es ya una mezcla de los «dos tipos de romance» que Walpole pedía: la imaginación improbable (torres góticas sobre un templo druida) y las reglas de la vida cotidiana (un yanqui de Massachusetts que paga una restauración). Lovecraft, en 1923, escribe una historia gótica consciente de serlo.",
    cuento: "Exham Priory quedó abandonado […] y fue objeto de numerosos estudios como consecuencia de su singular arquitectura, consistente en unas torres góticas levantadas sobre una infraestructura sajona o románica, cuyos cimientos a su vez eran de un estilo o mezcla de estilos de época anterior: romano y hasta druida o el címrico originario.",
    video: "assets/laminas/explica/linea_tiempo.mp4", videoPoster: "assets/laminas/explica/linea_tiempo.webp",
    videoAlt: "Línea de tiempo del gótico de 1764 a 1923: Walpole y El castillo de Otranto, el prefacio de 1765, Sophia Lee, Radcliffe, Lewis, Coleridge y Wollstonecraft, Mary Shelley, Maturin, Poe, Brontë, Stevenson, Stoker, Leroux y, por último, Lovecraft, que escribe «Las ratas de las paredes» en 1923; se marca el período romántico. Para cerrar, Hogle recuerda que la ficción gótica apenas es «gótica» en realidad: es un fenómeno posterior a la Edad Media e incluso al Renacimiento.",
    imagen: "assets/illustrations/01_exterior.jpg",
    pista: "Avanza hacia el oeste: el priorato se alza al borde del precipicio, sobre el valle desolado."
  },
  {
    id: "L02", nivel: "L0", pos: [24, 0, 0], r: 6.5,
    lugar: "La puerta principal, restaurada en 1923",
    tema: "Hogle · signos de signos · la falsificación",
    titulo: "Fantasmas de falsificaciones",
    cita: { texto: "El gótico se basa en un uso cuasi-anticuario de símbolos que son claramente signos solo de signos antiguos; para la época del renacimiento gótico en la arquitectura del siglo XVIII, ya existían renacimientos «góticos», incluso en la Edad Media. […] Un uso así del pasado, reducido a meras apariencias en «fantasmas de falsificaciones», ha permitido, por consiguiente, que el neo-gótico se llene de repositorios obsoletos en los que las problemáticas modernas pueden proyectarse y rechazarse simultáneamente.", fuente: "Hogle, Introducción" },
    exham: "Delapore reconstruye el priorato «según los cánones medievales» con un interior «absolutamente nuevo»: no había «detalle medieval que no estuviera diestramente reproducido». Lo que cruzamos es una copia de un castillo que a su vez copiaba un priorato que copiaba un templo. Como Strawberry Hill, la casa neogótica de Walpole, Exham es un signo de signos: un pasado vacío en el que el presente proyecta lo que no quiere ver.",
    cuento: "No había detalle medieval que no estuviera diestramente reproducido, y las partes nuevas armonizaban a la perfección con los muros y cimientos originales. […] Aunque Exham Priory estaba construido según los cánones medievales, su interior era absolutamente nuevo y se hallaba libre de vetustos fantasmas y nocivas alimañas.",
    imagen: "assets/illustrations/01_exterior.jpg",
    soloLibro: true, lema: "fantasmas de falsificaciones", // comparte ilustración con otra lámina: abre solo el cuaderno, sin imagen; el lema (de la cita de Hogle) ocupa la portadilla
    pista: "Cruza la puerta gótica. Dentro, la gran sala de la planta baja."
  },
  {
    id: "L03", nivel: "L1", pos: [0, 0, 0], r: 6.5,
    lugar: "La gran sala de la planta baja: muros revestidos y techos abovedados",
    tema: "Hogle · el espacio antiguo",
    titulo: "El espacio antiguo",
    cita: { texto: "Una historia gótica generalmente se desarrolla (al menos en parte) en un espacio antiguo o que parece antiguo: ya sea un castillo, un palacio extranjero, una abadía, una vasta prisión, una cripta subterránea, un cementerio […]. Dentro de este espacio, o una combinación de tales espacios, se esconden algunos secretos del pasado (a veces del pasado reciente) que atormentan a los personajes, psicológicamente, físicamente o de alguna otra manera, durante la mayor parte de la historia.", fuente: "Hogle, Introducción" },
    exham: "Exham Priory no es un espacio antiguo: es la combinación de varios de los que Hogle enumera, apilados en vertical. Castillo gótico arriba, abadía (el priorato del año 1000), cripta subterránea romana, prisión (las diez celdas sajonas) y cementerio (los pozos de huesos) abajo. Aquí, entre «revestidos muros» y «abovedados techos» recién restaurados, todo es nuevo salvo la piedra; y es la piedra lo que inquieta a Negrito el 22 de julio, seis días después de la mudanza: olisquea precisamente «los muros que formaban parte de la estructura gótica». El secreto no está en lo restaurado, sino debajo.",
    cuento: "Una vez terminada la obra, algo más de dos años después de iniciada, pude contemplar aquel conjunto de amplias habitaciones, revestidos muros, abovedados techos, ventanas con parteluces y anchas escaleras […]. Mi viejo gato negro, cuyo humor tan bien conozco, estaba indudablemente alerta e inquieto […]. Iba de una habitación a otra, dando la impresión de estar intranquilo y preocupado por algo, y olisqueaba constantemente los muros que formaban parte de la estructura gótica.",
    video: "assets/laminas/explica/espacio_antiguo.mp4", videoPoster: "assets/laminas/explica/espacio_antiguo.webp",
    videoAlt: "Aparecen los espacios antiguos que enumera Hogle (castillo, abadía, vasta prisión, cripta subterránea, cementerio, casa grande, fábrica, laboratorio…). Dentro se esconden secretos del pasado de los que emergen fantasmas y crímenes sin resolver. En Exham son tres: el priorato sobre un templo druida y romano, la cripta romana en lo más hondo de los cimientos y la gruta bajo la cripta, «la antesala del infierno».",
    imagen: "assets/illustrations/02_estancia.jpg",
    pista: "La ancha escalera, al norte, sube al estudio. La puerta del sótano está al sur."
  },
  {
    id: "L04", nivel: "L2", pos: [-12, 7.5, 0], r: 5,
    lugar: "El estudio: la triple ventana gótica sobre el valle",
    tema: "Hogle · Freud · los dos inconscientes",
    titulo: "Los dos inconscientes",
    cita: { texto: "Esta tensión […] puede obligarlos, en primer lugar, a confrontar aquello que está psicológicamente enterrado en individuos o grupos […]. Al mismo tiempo, las posiciones conflictivas de los personajes centrales de la literatura gótica pueden revelar que están atormentados por un segundo «inconsciente» de profundos dilemas sociales e históricos, a menudo de muchos tipos a la vez, que se vuelven más aterradores cuanto más los personajes y los lectores intentan ocultarlos.", fuente: "Hogle, Introducción" },
    exham: "En el estudio un criado le informa de la inquietud de los gatos mientras Negrito araña «el nuevo artesonado que cubría la antigua piedra»; aquí baja Delapore, vela en mano, la noche en que los muros «bullían de ratas», y aquí vela hasta el alba. El estudio mira al oeste, al valle: hacia lo que no se puede ver. El primer inconsciente es el suyo: el sobre lacrado quemado en Carfax, la reticencia de generaciones. El segundo es social: la Guerra Civil americana, el primo Randolph «oficiante del rito vudú», el dinero yanqui comprando un linaje inglés. Ambos están enterrados bajo este artesonado nuevo.",
    cuento: "Yo me encontraba en mi estudio, una habitación de techo alto y orientada al occidente que había en el segundo piso, con arcos de aristas artesonado de roble oscuro y una triple ventana gótica que daba al precipicio de roca caliza y desde la que se divisaba el inhóspito valle. […] Los muros de artesonado de roble bullían de ratas que se deslizaban y se arremolinaban en un inusitado frenesí […]. Aquellas criaturas, en número al parecer incalculable, estaban embarcadas en un impresionante movimiento migratorio desde inimaginables alturas hasta una profundidad desconocida.",
    imagen: "assets/illustrations/03_estudio.jpg",
    pista: "Por la puerta norte, una escalinata de piedra y una pequeña galería llevan a la cámara de la torre."
  },
  {
    id: "L05", nivel: "L3", pos: [-20, 15, -12], r: 5.5,
    lugar: "La cámara de la torre oeste: la cama de dosel y los tapices",
    tema: "Hogle · lo que emerge del espacio",
    titulo: "Lo que emerge: las ratas",
    cita: { texto: "Estos fenómenos pueden adoptar muchas formas, pero frecuentemente asumen las características de fantasmas, espectros o monstruos (mezclando rasgos de diferentes ámbitos de la existencia, a menudo vida y muerte) que emergen del espacio antiguo, o a veces lo invaden desde reinos ajenos, para manifestar crímenes o conflictos sin resolver que ya no pueden ser ocultados.", fuente: "Hogle, Introducción" },
    exham: "Las ratas son el espectro de Exham: nadie las ve, solo Delapore y los gatos las oyen, los cepos saltan vacíos. Emergen literalmente del espacio antiguo, de «un antiguo y húmedo muro de piedra» bajo el tapiz, para manifestar el crimen sin resolver de los De la Poer. El propio narrador lo sabe «trillado»: el gato que gruñe como «el inevitable perro del cuento de fantasmas». Lovecraft usa la convención y la supera: el fantasma es un sonido migratorio hacia abajo.",
    cuento: "Lo que sí puedo jurar es que detrás de los tapices oí un ruido, leve pero nítido, como de ratas o ratones escabulléndose precipitadamente. No había transcurrido un segundo cuando ya el gato se había arrojado materialmente sobre el tapiz de matizados colores […] dejando al descubierto un antiguo y húmedo muro de piedra.",
    imagen: "assets/illustrations/04_torre.jpg",
    pista: "Las ratas bajan. Síguelas: por el estudio, hasta la puerta del sótano, donde maúllan los gatos."
  },
  {
    id: "L06", nivel: "L4", pos: [-12, -12, 15], r: 4.5,
    lugar: "La entrada de la cripta romana: la gran puerta de roble",
    tema: "Hogle · terror y horror",
    titulo: "Terror y horror: el continuo",
    cita: { texto: "Esta oscilación puede abarcar un continuo entre lo que se ha llegado a denominar «gótico del terror» por un lado y «gótico del horror» por el otro. El primero de estos mantiene a los personajes y a los lectores principalmente en una angustiosa suspensión, preocupados por amenazas a la vida, la seguridad y la cordura, que se mantienen en gran medida fuera de la vista o en las sombras, o a través de sugerencias de un pasado oculto, mientras que el segundo confronta a los personajes principales con la violencia explícita de la disolución física o psicológica.", fuente: "Hogle, Introducción" },
    exham: "Hasta esta puerta el cuento es terror: ruidos tras los tapices, cepos que saltan vacíos, gatos que arañan la madera; al otro lado, una llama que oscila. Desde que el altar se desplaza será horror: huesos roídos, un mar de esqueletos, un cuerpo a medio devorar. Lovecraft construye el relato como un descenso por el continuo de Hogle, y cada nivel de este edificio es un paso más hacia la disolución.",
    cuento: "Juzgamos oportuno cerrar herméticamente la gran puerta de roble —una réplica moderna con rendijas para la ventilación— y, seguidamente, nos retiramos con los faroles aún encendidos a aguardar cuanto pudiera depararnos la noche.",
    video: "assets/laminas/explica/terror_horror.mp4", videoPoster: "assets/laminas/explica/terror_horror.webp",
    videoAlt: "Una línea va del gótico del terror (suspensión, amenazas fuera de la vista, un pasado oculto) al del horror (violencia explícita, consecuencias repugnantes). Siete momentos del cuento avanzan por ella: Negrito olisquea los muros, ruido tras los tapices, los cepos vacíos, la llama que oscila junto al altar, huesos roídos, la gruta como un mar de huesos y el cuerpo de Norrys. Para cerrar, según Hogle, las ficciones góticas oscilan «entre las leyes terrenales de la realidad convencional y las posibilidades de lo sobrenatural».",
    imagen: "assets/illustrations/05_cripta.jpg",
    pista: "Los arcos son romanos: «no del estilo degradado de los chapuceros sajones»."
  },
  {
    id: "L07", nivel: "L4", pos: [-18, -12, 12], r: 3.4,
    lugar: "El altar central de la cripta romana",
    tema: "Hogle · Kristeva · la abyección",
    titulo: "Magna Mater: la abyección",
    cita: { texto: "La versión más primordial de este «intermedio» es la multiplicidad que recordamos visceralmente desde el momento del nacimiento, en el que estábamos tanto dentro como fuera de la madre y, por lo tanto, tanto vivos como aún no existentes (en ese sentido, muertos). […] Lo que sea que nos amenace con algo parecido a esta condición intermedia, incluso viva y muerta, concluye Kristeva, es lo que arrojamos […] en manifestaciones desfamiliarizadas, que a partir de entonces tememos y deseamos porque amenazan con volvernos a engullir y prometen devolvernos a nuestros orígenes primarios.", fuente: "Hogle sobre Kristeva, Powers of Horror (1980)" },
    exham: "Bajo el altar central de la cripta, entre inscripciones a la Magna Mater (Cibeles), la diosa madre cuyo culto Roma prohibió en vano, se abre el pasadizo hacia los que no son ni humanos ni bestias, ni vivos ni muertos. El priorato entero descansa sobre lo materno arcaico que la familia quiso enterrar y de lo que se alimentó. La llama del farol oscila: por la rendija sube el aliento de ese «intermedio».",
    cuento: "En el sótano podían aún verse inscripciones con letras tan inconfundibles como «DIV… OPS… MAGNA. MAT…», signo de la Magna Mater cuyo tenebroso culto fue en vano prohibido a los ciudadanos romanos. […] La llama del farol colocado junto al altar oscilaba, ligera pero evidentemente, debido a una corriente de aire que no soplaba antes.",
    video: "assets/laminas/explica/abyeccion.mp4", videoLimpio: true, videoPoster: "assets/laminas/explica/abyeccion.webp",
    videoAlt: "La abyección según Kristeva: lo intermedio y ambiguo (vivo y muerto, humano y animal, dentro y fuera de la madre) se arroja fuera y vuelve como el monstruo. En Exham: la Magna Mater bajo el priorato, las ratas que se alimentan de vivos y muertos, los esqueletos semihumanos y Delapore. Cierra con Hogle, que sigue a Kristeva: debemos «separarnos para poder ser» una persona definible, y lo abyecto que arrojamos nos amenaza y a la vez nos atrae.",
    imagen: "assets/illustrations/05_cripta.jpg",
    soloLibro: true, lema: "tanto vivos como aún no existentes", // comparte ilustración con otra lámina: abre solo el cuaderno, sin imagen; el lema (de la cita de Hogle) ocupa la portadilla
    pista: "Sir William desplazó el altar con una palanca. Baja por el orificio."
  },
  {
    id: "L08", nivel: "L5", pos: [-22, -16.5, 12], r: 3.2,
    lugar: "La escalera desgastada, cubierta de huesos roídos",
    tema: "Hogle · Coleridge · alto y bajo",
    titulo: "Alto y bajo: la nivelación",
    cita: { texto: "Para 1797, cuando Samuel Taylor Coleridge reseñó «The Monk» (1796) de Matthew Lewis, […] «la multitud de los creadores» de lo «horrible y lo sobrenatural» para el amplio «gusto del público» se había asociado tanto con un estilo oximorónico que mezclaba clases («frases las más triviales y coloquiales» aplicadas a temas elevados que requerían «severidad y solemnidad de expresión») como con una «nivelación» de «todos los eventos… en una masa común» donde eventos de diferentes esferas de la existencia «se vuelven casi igualmente probables».", fuente: "Hogle, Introducción, citando a Coleridge (1797)" },
    exham: "En esta escalera se nivelan todas las esferas: cráneos que no son «de seres con un alto grado de idiocia» junto a otros «semihumanos», y más abajo «pitecántropos, celtas, romanos e ingleses» en una misma masa. El gótico, dice Hogle, nace de un «matrimonio incómodo» entre alta y baja cultura; aquí los barones y los aldeanos desaparecidos acaban igualados en una pila, y la prosa de Lovecraft mezcla el informe arqueológico con el grito.",
    cuento: "Se veía un horrible amasijo de huesos de origen humano o, cuando menos, semihumano. Los esqueletos que conservaban su postura original evidenciaban actitudes de infernal pánico, y en todos los huesos se apreciaba la huella de mordeduras de roedores.",
    imagen: "assets/illustrations/06_escalera.jpg",
    pista: "El pasadizo fue labrado desde abajo. Sopla una brisa fresca: hay luz al fondo."
  },
  {
    id: "L09", nivel: "L6", pos: [-12, -40, 46], r: 9,
    lugar: "La boca de la gruta: el mar de huesos",
    tema: "Hogle · las oposiciones que no se sostienen",
    titulo: "Oposiciones que no se sostienen",
    cita: { texto: "La razón por la cual los elementos góticos […] pueden revelar innumerables contradicciones culturales y psicológicas […] es porque esos personajes, imágenes y escenarios espectrales albergan la realidad oculta de que las oposiciones de todo tipo no pueden mantener sus separaciones, que cada «término menor» está contenido en su contraparte.", fuente: "Hogle, Introducción" },
    exham: "Humano/animal, culto/salvaje, vivo/muerto, antiguo/moderno: la gruta disuelve cada par. El doctor Trask concluye que «algunos de aquellos esqueletos debían descender de cuadrúpedos a lo largo de las veinte o más generaciones que les precedieron», y la evolución se convierte en involución. Como Drácula, que es a la vez aristócrata y animal, oriental y occidental, los De la Poer eran a la vez barones y ganaderos de hombres.",
    cuento: "Nos encontrábamos ante una gruta iluminada por una tenue luz y enormemente alta, que se prolongaba más allá del campo de nuestra visión. […] Como un mar de espuma, aquellos huesos cubrían todo el ámbito que abarcaba la vista, unos sueltos, otros articulados total o parcialmente como esqueletos.",
    imagen: "assets/illustrations/07_gruta.jpg",
    pista: "Túmulo, círculo de monolitos, ruina romana, pira sajona, edificio de madera: cinco épocas en una sala."
  },
  {
    id: "L10", nivel: "L6", pos: [36, -40, 56], r: 10,
    lugar: "El círculo de monolitos y el túmulo",
    tema: "Hogle · el pasado despojado de contenido",
    titulo: "Estratos: el pasado vaciado",
    cita: { texto: "El término «gótico» ha sido durante mucho tiempo utilizado para proyectar preocupaciones modernas en un pasado deliberadamente vago, e incluso ficcionalizado. […] El gótico está intrínsecamente conectado con una explotación del pasado despojado de su contenido para simbolizar y disimular preocupaciones presentes, incluidas los prejuicios.", fuente: "Hogle, Introducción" },
    exham: "Lovecraft apila épocas como un anticuario: címrico, druida, romano, sajón, normando, inglés de 1610. Pero ninguna conserva su contenido: el culto de Cibeles se convierte al cristianismo «sin cambiar en lo fundamental sus creencias», y el ritual que sir William traduce es una dieta. Los monolitos son un pasado vago sobre el que el narrador de 1923 proyecta sus propios prejuicios: nótese que Trask mide esa «mezcolanza degradada» con el hombre de Piltdown, un fraude científico desenmascarado en 1953.",
    cuento: "Con una mirada presa de terror divisé un extraño túmulo, un imponente círculo de monolitos, unas ruinas romanas de baja bóveda, una pira funeraria sajona derruida y una primitiva construcción inglesa de madera.",
    video: "assets/laminas/explica/estratos.mp4", videoLimpio: true, videoPoster: "assets/laminas/explica/estratos.webp",
    videoAlt: "Corte del precipicio con los estratos de Exham Priory, de abajo arriba: la caverna nocturna, la gruta prehistórica, la ruina romana, la pira y las celdas sajonas, el edificio inglés de 1610, la cripta romana, la base sajona, las torres góticas y la restauración de 1921–1923. Para cerrar, como señala Hogle, el gótico explota un pasado «despojado de su contenido» para simbolizar y disimular preocupaciones presentes.",
    imagen: "assets/illustrations/07_gruta.jpg",
    soloLibro: true, lema: "un pasado despojado de su contenido", // comparte ilustración con otra lámina: abre solo el cuaderno, sin imagen; el lema (de la cita de Hogle) ocupa la portadilla
    pista: "Al sur, el edificio sajón bajo. Su puerta de roble está en el suelo."
  },
  {
    id: "L11", nivel: "L6", pos: [-10, -40, 105], r: 7,
    lugar: "Las diez celdas sajonas y el sello de armas",
    tema: "Hogle · Fiedler · el hijo y el padre",
    titulo: "El hijo que mata al padre",
    cita: { texto: "La culpa que subyace a [gran parte de la] literatura gótica, romántica e incluso estadounidense, y que motiva sus tramas, es la culpa del revolucionario, atormentado por el (patriarcal) pasado que ha estado intentando destruir […]. De alguna manera, el estilo gótico suele tratar sobre un «hijo» que, al mismo tiempo, desea matar y aspira a ser el «padre», sintiéndose así temeroso y culpable por aquello que más anhela.", fuente: "Hogle, Introducción, citando a Fiedler" },
    exham: "Walter de la Poer mató a su padre, a tres hermanos y dos hermanas mientras dormían, «unas dos semanas después de un sorprendente descubrimiento» que el narrador no logra conjeturar: probablemente, esto. Un esqueleto «de grado superior» con el sello de los De la Poer en el dedo índice: un pariente encerrado por su propia familia, quizá un heredero «de inclinaciones más saludables». Delapore, el hijo lejano, restaura la casa del padre para redimirla y acaba repitiendo el crimen. La culpa del revolucionario y el deseo de ser el padre, en una sola estirpe.",
    cuento: "Me encontré una impresionante hilera de diez celdas de piedra con herrumbrosos barrotes. Tres tenían ocupantes, todos ellos esqueletos de grado superior, y en el huesudo dedo índice de uno de ellos pude ver un sello con mi escudo de armas.",
    imagen: "assets/illustrations/08_celdas.jpg",
    pista: "La construcción inglesa de madera, al este, era «una carnicería y una cocina»."
  },
  {
    id: "L12", nivel: "L6", pos: [50, -40, 74], r: 6.5,
    lugar: "El edificio inglés de madera: carnicería y cocina, 1610",
    tema: "Hogle · Punter · la violencia desplazada",
    titulo: "La violencia desplazada",
    cita: { texto: "Ha sido un vehículo ideal a lo largo de su historia, en el que, como señala David Punter, «la clase media desplaza la violencia oculta de las estructuras sociales presentes, la evoca de nuevo como pasado, y rápidamente cae bajo su hechizo».", fuente: "Hogle, Introducción, citando a Punter, Literature of Terror" },
    exham: "Norrys, «acostumbrado como estaba a la vida de las trincheras», no puede caminar derecho al salir de aquí; Delapore ni siquiera se atreve a entrar. Dentro: utensilios ingleses corrientes, inscripciones de 1610, una cocina. El horror no es exótico sino doméstico. Delapore, descendiente de hacendados de Virginia arruinados en la Guerra Civil y enriquecido después como comerciante en Massachusetts, encuentra en el pasado inglés la violencia que su propio presente oculta: el cuento desplaza al año 1610 lo que 1923 no quiere mirar.",
    cuento: "El edificio en cuestión era una carnicería y una cocina —justo lo que Norrys esperaba encontrar—, pero ya no era tan normal ver utensilios ingleses familiares en semejante lugar y poder leer inscripciones inglesas que resultaban conocidas, algunas de fecha tan cercana como 1610.",
    imagen: "assets/illustrations/09_cocina.jpg",
    pista: "Bajo la capilla romana hay dos criptas más. La más baja está llena de nichos."
  },
  {
    id: "L13", nivel: "L6", pos: [0, -47.5, 80], r: 5.5,
    lugar: "La cripta de nichos bajo la capilla romana",
    tema: "Hogle · Kahane · lo femenino reprimido",
    titulo: "Lo femenino reprimido",
    cita: { texto: "Lo femenino reprimido, arcaico y, por tanto, profundamente inconsciente, es un nivel fundamental del ser al que la mayoría del gótico finalmente se refiere, a menudo en desplazamientos que parecen viejas estructuras patriarcales, y todas las oposiciones difusas que los personajes góticos abocan a monstruos o espectros enfrentan su disolución definitiva en un caos primordial al acercarse a este nadir feminizado que es tanto el Otro último como el fundamento básicamente infundado del yo.", fuente: "Hogle, Introducción" },
    exham: "El nadir del priorato es un culto a la Madre: arriba, en la cripta romana, las inscripciones a la Magna Mater y a Atys; aquí abajo, nichos con huesos e «inscripciones geométricas esculpidas en latín, en griego y en la lengua de Frigia», la tierra de Cibeles. Las mujeres del cuento quedan en los márgenes: Lady Margaret Trevor, «diabólica heroína» de un romance, y Lady Mary de la Poer, asesinada por su marido y la madre de este, absueltos ambos por el sacerdote al que se confesaron; la madre de Delapore apenas se nombra. Lo materno, expulsado de la casa, gobierna sus cimientos. Como la guarida del fantasma de Leroux, centrada en el boudoir de su madre, el lugar «al que todas las cosas de la Ópera deben descender», todo en Exham desciende hacia aquí.",
    cuento: "Debajo había una cripta de techo bajo llena de nichos con huesos alineados, algunos de los cuales mostraban terribles inscripciones geométricas esculpidas en latín, en griego y en la lengua de Frigia.",
    imagen: "assets/illustrations/12_nichos.jpg",
    pista: "Al sur de la gruta empieza la oscuridad total. Allí no llega la luz de las fisuras."
  },
  {
    id: "L14", nivel: "L7", pos: [30, -42, 140], r: 9,
    lugar: "La caverna nocturna: el foso abierto",
    tema: "Hogle · Burke · lo sublime",
    titulo: "Lo sublime: el abismo",
    cita: { texto: "La definición de Burke limita lo sublime […] a «todo lo que se adapta de alguna forma para excitar las ideas de dolor y peligro», incluyendo la amenaza de «muerte» y la disolución del yo, «operando de manera análoga al terror» para producir «la emoción más fuerte de la que la mente es capaz» […]. La sublimidad se despierta así para Burke y luego Walpole por expansiones lingüísticas o artísticas hacia la «Inmensidad» o el «Infinito» […] porque amenazan aterradoramente con la aniquilación del yo.", fuente: "Hogle, Introducción, citando a Burke, Enquiry (1757)" },
    exham: "«Jamás sabremos qué invisibles mundos estigios se abrían más allá». Aquí el relato pasa de la arqueología a lo sublime: pozos sin fondo, un «Tártaro», un río de grasa bajo «infinitos puentes de ónix». Burke advertía que lo sublime es placentero solo a distancia, cuando el peligro es ficción. El pie de Delapore «casi se introdujo en un horrible foso abierto»: la distancia desaparece y el yo se disuelve.",
    cuento: "En cierta ocasión mi pie casi se introdujo en un horrible foso abierto, haciéndome pasar unos instantes de terror extático. […] Mi foco se apagó, pero no por ello dejé de correr. Oía voces, alaridos y ecos, pero por encima de todo percibía ligeramente aquel abominable e inconfundible corretear.",
    imagen: "assets/illustrations/10_caverna.jpg",
    pista: "No hay luz. Sigue el corretear de las ratas."
  },
  {
    id: "L15", nivel: "L7", pos: [46, -42, 152], r: 6,
    lugar: "Donde encontraron a Delapore sobre el cuerpo de Norrys",
    tema: "Hogle · el retorno de lo reprimido",
    titulo: "El retorno de lo reprimido",
    cita: { texto: "El gótico existe claramente, en parte, para plantear la posibilidad de que todas las «anomalías» que nos separaríamos de nosotros mismos sean parte de nosotros mismos, profunda y omnipresente (por lo tanto, de forma aterradora), aunque ofrece métodos cuasi-anticuados para ayudarnos a situar tales «desviaciones» en una distancia definida, aunque inquietante, de nosotros.", fuente: "Hogle, Introducción" },
    exham: "El monólogo final retrocede por la lengua (en el original inglés: inglés moderno, inglés isabelino y medieval, latín, gaélico, gruñidos). Delapore, que vino a demostrar que «un De la Poer no tenía por qué ser un ser diabólico», es encontrado agazapado sobre el cuerpo «a medio devorar» de Norrys. Lo reprimido vuelve como herencia: «¿Por qué no iban a comer las ratas a un De la Poer si los De la Poer no se recataban de comer cosas prohibidas?». La anomalía no estaba en la gruta sino en él.",
    cuento: "¡Magna Mater! ¡Magna Mater!… Atys… Dia ad aghaidh ad aodaun… ¡agus bas dunach ort!… ¡Dhonas dholas ort, agus eat-sa!… Ungl… ungl… rrlh… […] Estas cosas y otras, según cuentan, decía yo cuando me encontraron en medio de las tinieblas tres horas después. Estaba agazapado […] sobre el cuerpo rechoncho y a medio devorar del capitán Norrys.",
    imagen: "assets/illustrations/10_caverna.jpg",
    soloLibro: true, lema: "parte de nosotros mismos", // comparte ilustración con otra lámina: abre solo el cuaderno, sin imagen; el lema (de la cita de Hogle) ocupa la portadilla
    pista: "Cuando todo termine, despertarás en Hanwell."
  },
  {
    id: "L16", nivel: "L8", pos: [300, 0, 0], r: 3.5,
    lugar: "La habitación enrejada de Hanwell",
    tema: "Hogle · conservador o revolucionario · el fulcro",
    titulo: "El fulcro de la elección",
    cita: { texto: "Siempre estamos en el fulcro de esta elección cuando leemos o consideramos ficciones góticas: ¿dejamos que nos protejan y justifiquen principalmente tal como somos […] o dejamos que nos inciten a reconsiderar y criticar las normas convencionales de la cultura de clase media occidental, que puede enfrentarse a desafíos disfrazados en el gótico (si se lo permitimos) de forma más vívida que en cualquier otro lugar?", fuente: "Hogle, Introducción (cierre)" },
    exham: "Exham Priory «ha volado por los aires»; la ciencia y la ley encierran a Delapore y silencian los hallazgos: el final conservador que restaura el orden. Pero las ratas siguen correteando «tras los acolchados muros», y el narrador insiste en que fueron ellas. ¿Leemos el cuento como la condena de un linaje degenerado, con sus prejuicios de 1923 intactos, o como la revelación de que la casa de la civilización se alimenta de lo que entierra? Esa elección es tuya, no del priorato.",
    cuento: "Deberían saber que fueron las ratas, las escurridizas e insaciables ratas con su continuo ajetreo que no me deja conciliar el sueño, las endiabladas ratas que corretean tras los acolchados muros de la habitación en que ahora me encuentro […], las ratas que ellos no pueden oír, las ratas, las ratas de las paredes.",
    imagen: "assets/illustrations/11_hanwell.jpg",
    pista: "Fin del recorrido. Pulsa M para volver a cualquier estación del recorrido."
  },
];

LAMINAS.forEach((l, i) => { l.numero = i + 1; l.numeral = ROM[i]; l.ordinal = ORD[i]; });

// Puntos de interés con cita breve (se muestran como rótulo al acercarse, sin abrir lámina)
export const PUNTOS = [
  { pos: [-18, 10.5, 0], r: 3, texto: "Triple ventana gótica que daba al precipicio de roca caliza.", nivel: "L2" },
  { pos: [-9, 8, 3], r: 2, texto: "El único sillón confortable del gabinete que mi medieval diseño del mobiliario no logró proscribir.", nivel: "L2" },
  { pos: [-20, 16, -17], r: 2.5, texto: "La angosta ventana que daba al norte y tenía justo frente a mí. Un esbozo de aurora se dibujaba en el cielo destacando la siempre grata silueta de las primorosas tracerías de la ventana.", nivel: "L3" },
  { pos: [-24.5, 16, -12.5], r: 2, texto: "Cuando examiné el cepo circular que había colocado en la habitación, pude ver que todos los orificios se encontraban forzados, aunque no quedase rastro de lo que debió escaparse tras caer en la trampa.", nivel: "L3" },
  { pos: [-20, 16, -10.5], r: 2.2, texto: "La taraceada y endoselada cama coronada por cuatro baldaquines, con el venerable gato en su habitual lugar a mis pies.", nivel: "L3" },
  // la puerta cerrada del sótano es la gran puerta de roble de la cripta, «al pie de la escalinata de piedra»
  { pos: [-7, -10.5, 17], r: 2.4, texto: "Todos los gatos de la casa […] hasta llegar ante la puerta cerrada del sótano, donde se agazaparon sin dejar de maullar.", nivel: "L4" },
  { pos: [-24, -11, 6], r: 2.2, texto: "Una especie de sol del que salían unos rayos en todas las direcciones […]: aquellos altares que provendrían de un templo más antiguo y probablemente aborigen levantado sobre aquel mismo suelo.", nivel: "L4" },
  { pos: [-12, -11, 7], r: 2, texto: "En uno de aquellos bloques se advertían unas manchas marrones que me dieron que pensar.", nivel: "L4" },
  { pos: [-27, -11, 12], r: 2.5, texto: "«DIV… OPS… MAGNA. MAT…»", nivel: "L4" },
  { pos: [-18, -11, 3], r: 2.5, texto: "«P. GETAE. PROP… TEMP… DONA…»", nivel: "L4" },
  { pos: [-14, -11, 21], r: 2.5, texto: "«L. PRAEC… VS… PONTIFI… ATYS…» […] La referencia a Atys me produjo un estremecimiento.", nivel: "L4" },
  { pos: [10, -39, 50], r: 7, texto: "El doctor Trask había abierto uno de los túmulos prehistóricos descubriendo en su interior unos cráneos de escasa capacidad, poco más desarrollados que los de los gorilas, con unos signos ideográficos indescifrables.", nivel: "L6" },
  { pos: [26, -39, 86], r: 5, texto: "Una pira funeraria sajona derruida.", nivel: "L6" },
  { pos: [30, -39, 106], r: 6, texto: "Los seres cuadrúpedos —y sus ocasionales reclutas procedentes de las filas bípedas— habían vivido encerrados en cuévanos de piedra.", nivel: "L6" },
  { pos: [41, -39, 97], r: 5, texto: "Las verduras ordinarias cuyos residuos podían aún encontrarse a modo de ponzoñoso ensilaje en el fondo de grandes recipientes de piedra prerromanos. Ahora comprendía por qué mis antepasados tenían aquellos huertos tan inmensos.", nivel: "L6" },
  { pos: [30, -39, 70], r: 4, texto: "Mi gato permaneció imperturbable ante todo aquel espectáculo. En una ocasión lo vi pavorosamente subido encima de una montaña de huesos, y me pregunté qué secretos podrían ocultarse tras aquellos relampagueantes ojos amarillos.", nivel: "L6" },
  { pos: [56, -39, 48], r: 5, texto: "¡Qué inmundos pozos de quebrados y descarnados huesos y abiertos cráneos! […] la luz de nuestros focos no llegaba siquiera al fondo.", nivel: "L6" },
  { pos: [0, -39, 80], r: 5, texto: "Sir William, de pie y enfocando con su linterna la ruina romana, tradujo en voz alta el más sorprendente ritual que jamás haya conocido.", nivel: "L6" },
  { pos: [5, -43, 80], r: 4, texto: "Una cripta con celdas aún más antiguas debajo de la capilla romana, pero en este caso las celdas estaban vacías.", nivel: "L6" },
  { pos: [60, -41, 188], r: 10, texto: "Aquellas intrincadas cavernas del centro de la tierra donde Nyarlathotep, el enloquecido dios sin rostro, aúlla a ciegas en la más tenebrosa oscuridad a los acordes de dos necios y amorfos flautistas.", nivel: "L7" },
];

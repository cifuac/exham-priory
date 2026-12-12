# Exham Priory · un recorrido por «Las ratas de las paredes»

Recorrido en 3D por el priorato de Exham, tal como lo describe el cuento de H. P. Lovecraft
«Las ratas de las paredes» (1924), con 16 láminas ilustradas que explican conceptos de la
*Introducción* al gótico de Jerrold E. Hogle.

**Abrir el recorrido:** https://cifuac.github.io/exham-priory/

## Cómo se usa
- **W A S D** o flechas: caminar · **ratón**: mirar · **Mayús**: correr
- **E**: abrir la lámina del lugar · **L**: abrir el libro de la lámina · **M**: mapa del recorrido
- **N**: silenciar el sonido · **Esc**: soltar el cursor

En teléfono y tableta: arrastra para mirar, camina con el mando de la esquina y toca el
aviso de una lámina (o toca dos veces la escena) para abrirla.

> **En iPhone, desactiva el modo oscuro antes de abrirlo.** El modo oscuro de Safari cambia los
> colores de la página: si ves blancas las letras de la portada o café las hojas del libro, es
> eso. Desactívalo y vuelve a cargar la página.

En el teléfono el recorrido va en horizontal y a pantalla completa. En Android, al tocar
«Entrar en el priorato» la página pasa sola a pantalla completa y gira. Safari de iPhone no
permite ninguna de las dos cosas, así que allí la página se encarga: si sostienes el teléfono
en vertical, dibuja el recorrido apaisado (basta girar el teléfono, aunque el giro esté
bloqueado), y en horizontal pide deslizar una vez hacia arriba, que es como Safari esconde
sus barras. También se puede agregar a la pantalla de inicio (Compartir › Ver más › Agregar a
Inicio) y abrirla desde su icono, sin barras desde el principio. Para ello, en el iPhone la
página se abre dentro de un marco de sí misma (`?dentro=1`); `?directo=1` lo desactiva.

Funciona en navegadores de escritorio recientes (Chrome, Edge, Safari, Firefox) y en
Safari de iPhone y Chrome de Android. La carga inicial descarga unos 180 MB en escritorio;
los teléfonos cargan copias con texturas de 1024 px (`assets/movil/`, unos 60 MB menos) y
usan menos memoria gráfica: además, cada teléfono comprime las texturas en su propia tarjeta
gráfica (ASTC, `js/comprimir.js`) y aligera las mallas (`js/aligerar.js`). Mientras se ve la portada, el recorrido prepara las texturas, los shaders y
las salas, para que no se detenga al entrar en ellas por primera vez. Si un teléfono aun así se queda
sin memoria, la página lo avisa y, al volver a cargar, usa texturas todavía más ligeras. Si el
sistema cierra la página mientras carga, la siguiente carga es la ligera; tras dos cierres seguidos,
la página lo explica antes de volver a intentarlo.

Para forzar un perfil: `?movil=1` (teléfono), `?movil=bajo` (teléfono de poca memoria),
`?movil=0` (escritorio). Si se cambian los modelos, las copias para teléfono se rehacen con
`python3 tools/movil/hacer_variantes.py`.

Proyecto docente. Ilustraciones y modelos hechos para este recorrido.

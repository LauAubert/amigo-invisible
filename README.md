# Amigo invisible

![Amigo invisible: el árbol de Navidad con la tarjeta "Te toca regalarle a Ana"](docs/img/banner.png)

Un amigo invisible para grupos, con árbol de Navidad. Alguien arma el árbol y manda el link. Cada persona cuelga su adorno y deja pistas sobre sí misma. Cuando sale el sorteo, cada uno agita el árbol y el adorno que se cae le dice a quién le regala.

El sorteo corre en el navegador de quien organiza y se guarda cifrado. Ni el servidor ni el organizador ven quién le regala a quién.

No hay cuentas ni mails. Tampoco dependencias: es Node con un archivo SQLite.

<p align="center">
  <img src="docs/img/sorteo.webp" width="380" alt="El árbol se sacude, se cae un adorno, se abre y muestra el nombre de la persona a la que le regalás">
</p>

## Cómo se juega

### 1. Armar el árbol

![Portada con el botón para armar un árbol y el campo para entrar con un código](docs/img/portada.png)

En la portada tocás **Armar el árbol**. No hace falta registrarse: el navegador guarda tu sesión de organizador y además te damos un link para volver desde otro dispositivo. Cada árbol es una sala con un código de seis letras.

### 2. Anotarse

![El árbol a medio decorar, con los hitos a la izquierda y los últimos en anotarse a la derecha](docs/img/sala-arbol.png)

Cada persona entra con el link, pone su nombre y elige su adorno: esfera, estrella, bastón o campanita, en siete colores. Después deja pistas sobre sí misma (qué le gusta, qué toma, qué no le regalen). Esas pistas las ve solo quien le toque regalarle.

El árbol se decora a medida que se suman: guirnaldas, festón, la estrella que se prende y lluvia de brillos, hasta llegar al árbol completo. Al anotarse, cada uno recibe su link personal para volver desde el celular o desde otra compu.

### 3. El sorteo

![La tarjeta que se abre después de que cae el adorno: "Te toca regalarle a Ana"](docs/img/sorteo.png)

Cuando cierra la inscripción, el organizador sortea. Es un solo sorteo y es definitivo. Cada uno entra cuando quiere, agita el árbol y ve caer el adorno de su persona. Después puede taparlo para que nadie lo vea de reojo.

### 4. Antes del intercambio

![Tu lugar: a la izquierda lo que regalás, con pistas, preguntas, el botón "Ya lo compré" y la nota del duende; a la derecha lo que te llega](docs/img/tu-lugar.png)

**Tu lugar** tiene dos columnas: lo que regalás y lo que te llega.

- Ves las pistas de tu persona y le podés hacer preguntas sin firmar. Le llegan como "una pregunta de quien te regala" y responde ahí mismo.
- **Ya lo compré** suma un paquete debajo del árbol. No dice de quién es ni para quién.
- El duende guarda una nota sin firma para tu persona y se la entrega el día del intercambio. Va cifrada para quien la recibe.

### 5. Después del intercambio

![Juego de adivinar: las pistas de quien te regaló y los nombres para elegir](docs/img/adivinar.png)

El día del intercambio se publica la llave de revelación. Cada uno ve las pistas de quien le regaló y tiene hasta tres intentos para adivinar quién fue.

![Tabla de adivinos con el puesto, la cantidad de intentos y el premio al más misterioso](docs/img/tabla.png)

La tabla de adivinos ordena por intentos. Cuando jugaron todos (o a los dos días) se anuncia el premio al más misterioso: quien regaló sin que lo descubrieran.

### El panel del organizador

![Panel del organizador: links, configuración, sorteo y modo de prueba](docs/img/admin.png)

Ahí están las fechas, el presupuesto, el lugar y cuántas personas esperan (con eso se reparten los adornos en el árbol). También el link para invitar, tu link de organizador y mensajes listos para pegar en el chat del grupo en cada etapa.

Antes de compartir podés probar: ver la animación del sorteo, ver el árbol lleno o sumar tres personas de prueba y hacer un sorteo de punta a punta. Lo de prueba se borra con un botón.

## Correrlo

Necesita Node 22.13 o más nuevo (usa `node:sqlite`, que viene con Node).

```bash
git clone https://github.com/LauAubert/amigo-invisible.git
cd amigo-invisible
npm start
```

Queda en `http://localhost:3000` y la base se guarda en `data/amigo.db`.

| Variable | Para qué | Por defecto |
|---|---|---|
| `PORT` | Puerto del servidor | `3000` |
| `DB_FILE` | Archivo SQLite | `data/amigo.db` |
| `ALLOW_CLOCK` | Con `1`, deja mover el reloj de una sala. Solo para pruebas | apagado |

### Probar todas las etapas sin esperar

```bash
npm run dev
```

Levanta el servidor con recarga automática y el reloj de prueba habilitado. Desde la consola del navegador, dentro de una sala, `await Backend.setClock(10 * 864e5)` adelanta esa sala diez días. Así pasás por inscripción, sorteo e intercambio en un rato. Para volver al presente, `Backend.setClock(0)`.

### Tests

```bash
npm test
```

Prueban el sorteo y el cifrado con la WebCrypto de Node (con 3, 4, 7 y 20 personas) y la API con sus permisos: quién puede escribir qué, que lo privado no se filtre y que un token no sirva en otra sala.

## Desplegarlo

Necesita un proceso Node que quede corriendo y un disco donde guardar el archivo SQLite: Render, Railway, Fly.io o un VPS. No sirve en plataformas serverless sin disco.

Con Docker:

```bash
docker build -t amigo-invisible .
docker run -p 3000:3000 -v amigo-data:/data amigo-invisible
```

Tres cosas a tener en cuenta:

- **HTTPS.** El cifrado del navegador (WebCrypto) solo funciona en contextos seguros: HTTPS o `localhost`.
- **Actualizaciones en vivo.** Van por Server-Sent Events. El servidor manda `X-Accel-Buffering: no` para que nginx no las retenga; si usás otro proxy, desactivá el buffering para `/api/rooms/*/events`.
- **Backups.** Todo está en el archivo de `DB_FILE` (más sus `-wal` y `-shm` mientras corre). Con copiarlo alcanza.

## Cómo está hecho

```
server/
  index.js      servidor HTTP: archivos estáticos, API de salas y eventos en vivo (SSE)
  store.js      SQLite: salas, sesiones y documentos JSON por sala
  rules.js      quién puede leer y escribir cada documento
public/
  index.html    portada: armar un árbol o entrar con un código
  sala.html     la sala: árbol, Tu lugar, reglas, tabla y panel del organizador
  js/app.js     la lógica de la sala: sorteo, cifrado, árbol, animaciones y sonido
  js/backend.js conexión con el servidor: una base de documentos con suscripciones
test/           sorteo y cifrado, y API con permisos
```

El frontend es HTML, CSS y JavaScript sin framework ni build. El árbol es SVG con física de péndulo para los adornos, los fuegos artificiales van en canvas y los sonidos se generan con Web Audio.

### Sesiones

No hay usuarios globales. Cada persona tiene un token por sala que vive en el `localStorage` de su navegador. El servidor guarda solo el hash del token. El link personal (`/s/CODIGO#k=TOKEN`) lleva el token en el fragmento de la URL, que el navegador nunca manda al servidor, así que no queda en logs.

### Documentos y permisos

Cada sala guarda documentos JSON por ruta (`participants/<id>`, `draw/result`, `notes/<id>`…) y el servidor aplica estas reglas:

- `data/users/<id>/…` es privado de cada persona. Nadie más lo lee, tampoco el organizador.
- `meta`, `draw` y `reveal` los escribe solo el organizador.
- `participants`, `bought` y `guesses`: cada uno escribe el suyo y el organizador puede sacar a alguien.
- `questions` y `notes` las puede escribir cualquiera con sesión en la sala. Son anónimas a propósito.

### El secreto

Cada persona genera un par de llaves RSA-OAEP en su navegador al anotarse. La pública queda en su inscripción; la privada, en su parte privada.

El sorteo arma un solo ciclo al azar (Fisher-Yates) y lo valida antes de guardar: nadie queda sin regalo, nadie recibe dos, nadie se regala a sí mismo y no hay subgrupos que se regalen entre ellos. Después guarda solo datos cifrados:

- A quién le regala cada uno, cifrado con la llave pública de esa persona.
- Quién le regaló a cada uno, cifrado dos veces: con la llave de quien recibe y con una llave de revelación (AES-GCM) que el organizador publica el día del intercambio.
- La nota del duende, con cifrado híbrido (AES-GCM, y esa llave envuelta con RSA) para quien la recibe.

### Límites conocidos

- Las llaves privadas viven en el servidor, en la parte privada de cada persona. Es lo que permite entrar desde otro dispositivo con el link personal, pero quien opere el servidor podría leerlas.
- Las preguntas y respuestas se guardan sin cifrar. Son anónimas (no dicen quién preguntó), pero no secretas para quien opere el servidor.
- El organizador tiene la llave de revelación desde el sorteo, así que podría enterarse antes de tiempo de quién le regala a él. Del resto no.
- El organizador puede mover la fecha del intercambio después del sorteo, y con eso adelantar la revelación.
- Si abrís el link personal de otra persona, tu navegador pasa a ser esa persona en esa sala.

Para un grupo de amigos o de trabajo alcanza. No está pensado para nada donde haya plata o premios de por medio.

## Licencia

[MIT](LICENSE).

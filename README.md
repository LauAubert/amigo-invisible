# Amigo invisible

Un amigo invisible con árbol de Navidad. Alguien arma un árbol, comparte el link y cada persona cuelga su adorno y deja pistas sobre sí misma. El organizador sortea y cada uno agita el árbol: el adorno que se cae le dice a quién le regala. Nadie más lo sabe, ni siquiera quien organiza.

Antes del intercambio, cada uno puede hacerle preguntas sin firmar a la persona que le toca, marcar que ya compró el regalo y dejarle una nota con el duende, que se abre el día del intercambio. Después del intercambio, cada uno ve las pistas de quien le regaló y tiene que adivinar quién fue. Hay tabla de adivinos y premio al más misterioso.

## Cómo se usa

1. En la portada, **Armar el árbol**. No hace falta cuenta: el navegador guarda tu sesión de organizador.
2. En el panel del organizador cargás fechas, presupuesto y lugar. Ahí mismo están el **link para invitar** y **tu link de organizador**. Guardá este último: con él volvés a administrar desde cualquier dispositivo.
3. Cada persona entra con el link, pone su nombre, elige su adorno y deja pistas. Al anotarse recibe su propio **link personal** para volver desde otro dispositivo.
4. Cuando cierra la inscripción, el organizador sortea. El sorteo es uno solo y definitivo.
5. Después del intercambio, la primera vez que el organizador abre la página se publica la revelación y empieza el juego de adivinar.

## Cómo está hecho

Sin dependencias: Node 22.13 o más nuevo, con `node:http` y `node:sqlite`.

```
server/
  index.js   servidor HTTP: archivos estáticos, API de salas y actualizaciones en vivo (SSE)
  store.js   SQLite: salas, sesiones y documentos JSON por sala
  rules.js   quién puede leer y escribir cada documento
public/
  index.html portada (armar un árbol o entrar con un código)
  sala.html  la sala: árbol, Tu lugar, reglas, tabla y panel del organizador
  js/app.js  toda la lógica de la sala (sorteo, cifrado, animaciones)
  js/backend.js conexión con el servidor: imita una base de documentos con suscripciones
test/        sorteo y cifrado (con la WebCrypto de Node) y API con permisos
```

Cada sala guarda documentos JSON por ruta (`participants/<id>`, `draw/result`, `notes/<id>`…). El servidor aplica estas reglas:

- `data/users/<id>/…` es privado de cada persona. Nadie más lo lee, tampoco el organizador.
- `meta`, `draw` y `reveal` los escribe solo el organizador.
- `participants`, `bought` y `guesses`: cada uno escribe el suyo. El organizador puede sacar a alguien.
- `questions` y `notes` las puede escribir cualquiera con sesión en la sala. Son anónimas a propósito.

### El secreto

El sorteo corre en el navegador del organizador. Arma un solo ciclo al azar y lo valida: nadie queda sin regalo, nadie recibe dos y nadie se regala a sí mismo. Después guarda solo datos cifrados:

- A quién le regala cada uno va cifrado con la llave pública de esa persona (RSA-OAEP).
- Quién le regaló a cada uno va cifrado dos veces: con la llave de quien recibe y con una llave de revelación que el organizador publica después del intercambio.
- La nota del duende va cifrada para quien la recibe.

Las llaves privadas se guardan en la parte privada de cada persona. Las mantiene el servidor, porque así cada uno puede entrar desde otro dispositivo con su link personal. Quien opere el servidor podría leerlas: es el mismo modelo de confianza que tenía la versión original.

## Correrlo

```bash
npm start
```

Abre en `http://localhost:3000`. La base queda en `data/amigo.db`.

Variables de entorno:

| Variable | Para qué | Por defecto |
|---|---|---|
| `PORT` | Puerto del servidor | `3000` |
| `DB_FILE` | Archivo SQLite | `data/amigo.db` |
| `ALLOW_CLOCK` | Con `1`, permite mover el reloj de una sala (solo para pruebas) | apagado |

`npm run dev` levanta el servidor con recarga automática y el reloj de prueba habilitado. Desde la consola del navegador, `Backend.setClock(ms)` adelanta la sala esa cantidad de milisegundos, así podés pasar por inscripción, sorteo e intercambio sin esperar.

```bash
npm test
```

## Desplegarlo

Necesita un proceso Node que quede corriendo y un disco donde guardar el archivo SQLite (Render, Railway, Fly.io o un VPS). Con Docker:

```bash
docker build -t amigo-invisible .
docker run -p 3000:3000 -v amigo-data:/data amigo-invisible
```

Ponelo detrás de HTTPS. El cifrado del navegador (WebCrypto) solo funciona en contextos seguros: HTTPS o `localhost`.

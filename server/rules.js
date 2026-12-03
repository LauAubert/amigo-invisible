/* Quién puede leer y escribir cada documento de una sala.
   Son las mismas reglas que tenía la versión artifact:
   - data/users/<uid>/...: privado de cada persona (ni el organizador lo ve).
   - meta, draw, reveal: solo el organizador.
   - participants, bought, guesses: cada uno el suyo; el organizador puede tocar cualquiera.
   - questions, notes: cualquiera con sesión en la sala (son anónimas por diseño).
   Quien no tiene sesión puede mirar, pero no escribir. */

export const COLLECTIONS = new Set(["meta", "draw", "reveal", "participants", "questions", "notes", "bought", "guesses", "data"]);
const SEGMENT = /^[A-Za-z0-9_\-.~:@+]{1,120}$/;

/* Una ruta de documento: cantidad par de segmentos (colección/doc/colección/doc...) */
export function validPath(path, {allowClock = false} = {}){
  if (typeof path !== "string" || path.length > 300) return false;
  const s = path.split("/");
  if (s.length < 2 || s.length > 6 || s.length % 2 !== 0 || !s.every(x => SEGMENT.test(x))) return false;
  if (s[0] === "__clock") return allowClock;
  if (!COLLECTIONS.has(s[0])) return false;
  if (s[0] === "data" && (s[1] !== "users" || s.length < 4)) return false;
  return true;
}

export function canRead(path, who){
  const s = path.split("/");
  if (s[0] === "data") return !!who && s[2] === who.uid;
  return true;
}

export function canWrite(path, who){
  if (!who) return false;
  const s = path.split("/"), [c, id] = s;
  if (c === "__clock") return true;
  if (c === "data") return s[2] === who.uid;
  if (c === "meta" || c === "draw" || c === "reveal") return who.owner;
  if (c === "participants" || c === "bought" || c === "guesses") return who.owner || id === who.uid;
  if (c === "questions" || c === "notes") return true;
  return false;
}

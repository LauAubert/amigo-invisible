/* Servidor del amigo invisible: archivos estáticos + API de salas + actualizaciones en vivo (SSE).
   Sin dependencias: node:http y node:sqlite. Requiere Node 22.13 o más nuevo. */
import http from "node:http";
import {readFile} from "node:fs/promises";
import {join, extname, normalize} from "node:path";
import {fileURLToPath} from "node:url";
import {openStore} from "./store.js";
import {validPath, canRead, canWrite} from "./rules.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PUBLIC = join(ROOT, "public");
const PORT = +(process.env.PORT || 3000);
const DB_FILE = process.env.DB_FILE || join(ROOT, "data", "amigo.db");
const ALLOW_CLOCK = process.env.ALLOW_CLOCK === "1"; // solo para pruebas: deja mover el reloj de una sala
const store = openStore(DB_FILE);

const TYPES = {".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".js":"text/javascript; charset=utf-8",
  ".png":"image/png", ".svg":"image/svg+xml", ".ico":"image/x-icon", ".webmanifest":"application/manifest+json"};
const SECURITY = {
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer"
};

/* ---------- Límite simple de pedidos por IP ---------- */
const hits = new Map();
function limited(ip, key, max, windowMs){
  const k = key + ":" + ip, now = Date.now(), h = hits.get(k);
  if (!h || now - h.t > windowMs){ hits.set(k, {t:now, n:1}); return false; }
  h.n++; return h.n > max;
}
setInterval(() => { const now = Date.now(); for (const [k, h] of hits) if (now - h.t > 3600e3) hits.delete(k); }, 600e3).unref();

/* ---------- Escuchas en vivo por sala ---------- */
const listeners = new Map(); // code -> Set<{res, who}>
function broadcast(code, path, data){
  for (const l of listeners.get(code) || []){
    if (!canRead(path, l.who)) continue;
    l.res.write(`event: doc\ndata: ${JSON.stringify({path, data})}\n\n`);
  }
}

/* ---------- Utilidades HTTP ---------- */
function send(res, status, body, headers = {}){
  const isJson = typeof body !== "string" && !Buffer.isBuffer(body);
  res.writeHead(status, {...SECURITY, "Cache-Control":"no-store", ...(isJson ? {"Content-Type":"application/json; charset=utf-8"} : {}), ...headers});
  res.end(isJson ? JSON.stringify(body) : body);
}
const fail = (res, status, error) => send(res, status, {error});
async function readJson(req, max = 200 * 1024){
  let size = 0; const chunks = [];
  for await (const c of req){ size += c.length; if (size > max) throw Object.assign(new Error("pedido demasiado grande"), {status:413}); chunks.push(c); }
  if (!size) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw Object.assign(new Error("JSON inválido"), {status:400}); }
}
const bearer = req => { const h = req.headers.authorization || ""; return h.startsWith("Bearer ") ? h.slice(7).trim() : ""; };
const ipOf = req => (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket.remoteAddress || "";
const cleanName = n => String(n || "").replace(/\s+/g, " ").trim().slice(0, 40);

async function serveFile(res, file, cache = "no-cache"){
  try {
    const body = await readFile(file);
    send(res, 200, body, {"Content-Type": TYPES[extname(file)] || "application/octet-stream", "Cache-Control": cache});
  } catch { send(res, 404, "No existe", {"Content-Type":"text/plain; charset=utf-8"}); }
}

/* ---------- Rutas ---------- */
async function route(req, res){
  const url = new URL(req.url, "http://x"), p = url.pathname, m = req.method;

  if (m === "GET" && (p === "/" || p === "/index.html")) return serveFile(res, join(PUBLIC, "index.html"));
  if (m === "GET" && /^\/s\/[A-Za-z0-9]{4,12}\/?$/.test(p)) return serveFile(res, join(PUBLIC, "sala.html"));
  if (m === "GET" && !p.startsWith("/api/")){
    const file = normalize(join(PUBLIC, p));
    if (!file.startsWith(PUBLIC + "/") || p.includes("..") || p.split("/").some(s => s.startsWith("_"))) return fail(res, 404, "no existe");
    return serveFile(res, file);
  }

  if (m === "POST" && p === "/api/rooms"){
    if (limited(ipOf(req), "create", 20, 3600e3)) return fail(res, 429, "Creaste muchas salas seguidas. Probá más tarde.");
    const body = await readJson(req);
    const r = store.createRoom(cleanName(body.name));
    return send(res, 201, {code:r.code, token:r.token, uid:r.uid});
  }

  const rm = p.match(/^\/api\/rooms\/([A-Za-z0-9]{4,12})(\/[a-z]+)?$/);
  if (!rm) return fail(res, 404, "no existe");
  const code = rm[1].toUpperCase(), sub = rm[2] || "", room = store.room(code);
  if (!room) return fail(res, 404, "Esa sala no existe.");
  const who = store.who(code, bearer(req));

  if (m === "GET" && sub === "") return send(res, 200, {code, createdAt:room.createdAt});

  if (m === "POST" && sub === "/join"){
    if (who) return send(res, 200, {uid:who.uid, reused:true});
    if (limited(ipOf(req), "join", 60, 3600e3)) return fail(res, 429, "Demasiados intentos. Probá más tarde.");
    const body = await readJson(req), name = cleanName(body.name);
    if (!name) return fail(res, 400, "Falta tu nombre.");
    const s = store.join(code, name);
    return send(res, 201, s);
  }

  if (sub === "/me"){
    if (!who) return fail(res, 401, "Sin sesión en esta sala.");
    if (m === "POST"){ const body = await readJson(req), name = cleanName(body.name); if (!name) return fail(res, 400, "Falta tu nombre."); store.rename(code, who.uid, name); return send(res, 200, {ok:true, name}); }
    return send(res, 200, {uid:who.uid, name:who.name, isOwner:who.owner, clock:ALLOW_CLOCK});
  }

  if (m === "GET" && sub === "/docs"){
    const docs = {};
    for (const d of store.docs(code)) if (canRead(d.path, who)) docs[d.path] = d.data;
    return send(res, 200, {docs});
  }

  if (m === "GET" && sub === "/names") return send(res, 200, store.names(code));

  if (m === "POST" && sub === "/write"){
    if (!who) return fail(res, 401, "Sin sesión en esta sala.");
    if (limited(code + ":" + who.uid, "write", 600, 600e3)) return fail(res, 429, "Demasiados cambios seguidos.");
    const {op, path, data} = await readJson(req);
    if (!["set", "update", "delete"].includes(op)) return fail(res, 400, "Operación inválida.");
    if (!validPath(path, {allowClock:ALLOW_CLOCK})) return fail(res, 400, "Ruta inválida.");
    if (!canWrite(path, who)) return fail(res, 403, "No tenés permiso para eso.");
    if (op !== "delete" && (!data || typeof data !== "object" || Array.isArray(data))) return fail(res, 400, "Datos inválidos.");
    const r = store.write(code, path, op, data);
    broadcast(code, path, r.data);
    return send(res, 200, {data:r.data});
  }

  if (m === "GET" && sub === "/events"){
    res.writeHead(200, {...SECURITY, "Content-Type":"text/event-stream", "Cache-Control":"no-store", "Connection":"keep-alive", "X-Accel-Buffering":"no"});
    res.write(": hola\n\n");
    const l = {res, who};
    if (!listeners.has(code)) listeners.set(code, new Set());
    listeners.get(code).add(l);
    const ping = setInterval(() => res.write(": ping\n\n"), 25e3);
    req.on("close", () => { clearInterval(ping); const set = listeners.get(code); if (set){ set.delete(l); if (!set.size) listeners.delete(code); } });
    return;
  }

  return fail(res, 404, "no existe");
}

const server = http.createServer((req, res) => {
  route(req, res).catch(e => {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    if (!res.headersSent) fail(res, status, status === 500 ? "Error del servidor." : e.message);
  });
});
server.listen(PORT, () => console.log(`Amigo invisible en http://localhost:${PORT}`));
const stop = () => { server.close(); store.close(); process.exit(0); };
process.on("SIGTERM", stop); process.on("SIGINT", stop);

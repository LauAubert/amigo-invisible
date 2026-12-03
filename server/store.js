/* Persistencia en SQLite (node:sqlite, sin dependencias).
   Una sala es un código; cada documento es JSON guardado por (sala, ruta), como la base del artifact. */
import {DatabaseSync} from "node:sqlite";
import {randomBytes, createHash} from "node:crypto";
import {mkdirSync} from "node:fs";
import {dirname} from "node:path";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sin 0/O ni 1/I/L
export const MAX_DOC_BYTES = 64 * 1024;
export const MAX_DOCS_PER_ROOM = 3000;
export const MAX_SESSIONS_PER_ROOM = 300;

const sha = s => createHash("sha256").update(s).digest("hex");
const b64url = n => randomBytes(n).toString("base64url");

export function openStore(file){
  if (file !== ":memory:") mkdirSync(dirname(file), {recursive:true});
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, owner_uid TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, room TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
      uid TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS sessions_room ON sessions(room, uid);
    CREATE TABLE IF NOT EXISTS docs (
      room TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE, path TEXT NOT NULL,
      data TEXT NOT NULL, version INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (room, path));
  `);
  const q = {
    room: db.prepare("SELECT code, owner_uid AS ownerUid, created_at AS createdAt FROM rooms WHERE code = ?"),
    addRoom: db.prepare("INSERT INTO rooms (code, owner_uid, created_at) VALUES (?, ?, ?)"),
    session: db.prepare("SELECT room, uid, name FROM sessions WHERE token_hash = ?"),
    addSession: db.prepare("INSERT INTO sessions (token_hash, room, uid, name, created_at) VALUES (?, ?, ?, ?, ?)"),
    rename: db.prepare("UPDATE sessions SET name = ? WHERE room = ? AND uid = ?"),
    countSessions: db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE room = ?"),
    names: db.prepare("SELECT uid, name FROM sessions WHERE room = ?"),
    docs: db.prepare("SELECT path, data, version FROM docs WHERE room = ?"),
    doc: db.prepare("SELECT data, version FROM docs WHERE room = ? AND path = ?"),
    countDocs: db.prepare("SELECT COUNT(*) AS n FROM docs WHERE room = ?"),
    upsert: db.prepare(`INSERT INTO docs (room, path, data, version, updated_at) VALUES (?, ?, ?, 1, ?)
      ON CONFLICT(room, path) DO UPDATE SET data = excluded.data, version = docs.version + 1, updated_at = excluded.updated_at`),
    del: db.prepare("DELETE FROM docs WHERE room = ? AND path = ?")
  };

  function newCode(){
    for (let tries = 0; tries < 50; tries++){
      const bytes = randomBytes(6); let code = "";
      for (const b of bytes) code += CODE_CHARS[b % CODE_CHARS.length];
      if (!q.room.get(code)) return code;
    }
    throw new Error("no se pudo generar un código");
  }
  function newSession(room, name){
    const token = b64url(32), uid = "u_" + b64url(16).slice(0, 22);
    q.addSession.run(sha(token), room, uid, String(name || "").slice(0, 60), Date.now());
    return {token, uid};
  }

  return {
    createRoom(name){
      const code = newCode(), s = {token:b64url(32), uid:"u_" + b64url(16).slice(0, 22)};
      db.exec("BEGIN");
      try {
        q.addRoom.run(code, s.uid, Date.now());
        q.addSession.run(sha(s.token), code, s.uid, String(name || "").slice(0, 60), Date.now());
        db.exec("COMMIT");
      } catch(e){ db.exec("ROLLBACK"); throw e; }
      return {code, ...s};
    },
    room: code => q.room.get(code) || null,
    join(room, name){
      if (q.countSessions.get(room).n >= MAX_SESSIONS_PER_ROOM) throw Object.assign(new Error("sala llena"), {status:409});
      return newSession(room, name);
    },
    /* Devuelve quién es el dueño de un token en esa sala, o null */
    who(room, token){
      if (!token) return null;
      const s = q.session.get(sha(token));
      if (!s || s.room !== room) return null;
      const r = q.room.get(room);
      return {uid:s.uid, name:s.name, owner: !!r && r.ownerUid === s.uid};
    },
    rename(room, uid, name){ q.rename.run(String(name || "").slice(0, 60), room, uid); },
    names(room){ return Object.fromEntries(q.names.all(room).map(r => [r.uid, r.name])); },
    docs(room){ return q.docs.all(room).map(r => ({path:r.path, data:JSON.parse(r.data), version:r.version})); },
    doc(room, path){ const r = q.doc.get(room, path); return r ? {data:JSON.parse(r.data), version:r.version} : null; },
    write(room, path, op, data){
      const cur = q.doc.get(room, path);
      if (op === "delete"){ if (cur) q.del.run(room, path); return {data:null}; }
      if (op === "update" && !cur) throw Object.assign(new Error("no existe"), {status:404});
      const next = op === "update" ? {...JSON.parse(cur.data), ...data} : data;
      const json = JSON.stringify(next);
      if (Buffer.byteLength(json) > MAX_DOC_BYTES) throw Object.assign(new Error("documento demasiado grande"), {status:413});
      if (!cur && q.countDocs.get(room).n >= MAX_DOCS_PER_ROOM) throw Object.assign(new Error("demasiados documentos"), {status:409});
      q.upsert.run(room, path, json, Date.now());
      return {data:next};
    },
    close(){ db.close(); }
  };
}

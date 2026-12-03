/* Levanta el servidor con una base temporal y prueba salas, sesiones y permisos */
import {test, before, after} from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

const PORT = 3900 + Math.floor(Math.random() * 90), BASE = `http://127.0.0.1:${PORT}`;
const dir = mkdtempSync(join(tmpdir(), "amigo-test-"));
let proc;

before(async () => {
  proc = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", "server/index.js"], {env:{...process.env, PORT:String(PORT), DB_FILE:join(dir, "t.db")}, stdio:"ignore"});
  for (let i = 0; i < 50; i++){ try { await fetch(BASE + "/"); return; } catch { await new Promise(r => setTimeout(r, 100)); } }
  throw new Error("el servidor no arrancó");
});
after(() => { proc.kill(); rmSync(dir, {recursive:true, force:true}); });

const call = async (path, {token, method = "GET", body} = {}) => {
  const r = await fetch(BASE + path, {method, headers:{"Content-Type":"application/json", ...(token ? {Authorization:"Bearer " + token} : {})}, body: body ? JSON.stringify(body) : undefined});
  let j = null; try { j = await r.json(); } catch {}
  return {status:r.status, body:j};
};
const write = (code, token, op, path, data) => call(`/api/rooms/${code}/write`, {token, method:"POST", body:{op, path, data}});

test("salas, sesiones y permisos", async () => {
  const room = await call("/api/rooms", {method:"POST", body:{name:"Ana"}});
  assert.equal(room.status, 201);
  const {code, token:owner} = room.body;
  assert.match(code, /^[A-Z0-9]{6}$/);

  assert.equal((await call(`/api/rooms/${code}`)).status, 200);
  assert.equal((await call(`/api/rooms/ZZZZZZ`)).status, 404);

  const me = await call(`/api/rooms/${code}/me`, {token:owner});
  assert.equal(me.body.isOwner, true);
  assert.equal(me.body.name, "Ana");

  assert.equal((await call(`/api/rooms/${code}/join`, {method:"POST", body:{name:""}})).status, 400, "sin nombre no se anota");
  const beto = (await call(`/api/rooms/${code}/join`, {method:"POST", body:{name:"Beto"}})).body;
  assert.ok(beto.token && beto.uid);

  /* Sin sesión no se escribe */
  assert.equal((await write(code, null, "set", "questions/q1", {q:"hola"})).status, 401);
  /* El organizador configura; un participante no */
  assert.equal((await write(code, owner, "set", "meta/config", {goal:5})).status, 200);
  assert.equal((await write(code, beto.token, "set", "meta/config", {goal:9})).status, 403);
  assert.equal((await write(code, beto.token, "set", "draw/result", {x:1})).status, 403);
  /* Cada uno escribe su inscripción y no la de otro */
  assert.equal((await write(code, beto.token, "set", `participants/${beto.uid}`, {name:"Beto"})).status, 200);
  assert.equal((await write(code, beto.token, "set", `participants/${me.body.uid}`, {name:"x"})).status, 403);
  assert.equal((await write(code, owner, "delete", `participants/${beto.uid}`)).status, 200, "el organizador puede sacar a alguien");
  /* Lo privado de cada uno no lo ve nadie más, tampoco el organizador */
  assert.equal((await write(code, beto.token, "set", `data/users/${beto.uid}/key`, {priv:"secreto"})).status, 200);
  assert.equal((await write(code, owner, "set", `data/users/${beto.uid}/key`, {priv:"pisado"})).status, 403);
  const seenByOwner = (await call(`/api/rooms/${code}/docs`, {token:owner})).body.docs;
  assert.equal(seenByOwner[`data/users/${beto.uid}/key`], undefined);
  const seenByBeto = (await call(`/api/rooms/${code}/docs`, {token:beto.token})).body.docs;
  assert.equal(seenByBeto[`data/users/${beto.uid}/key`].priv, "secreto");
  /* Rutas raras y colecciones que no existen */
  assert.equal((await write(code, owner, "set", "otra/cosa", {a:1})).status, 400);
  assert.equal((await write(code, owner, "set", "meta/../x", {a:1})).status, 400);
  assert.equal((await write(code, owner, "set", "__clock/offset", {ms:1})).status, 400, "el reloj solo existe en modo prueba");
  /* Un token de otra sala no sirve acá */
  const other = (await call("/api/rooms", {method:"POST", body:{}})).body;
  assert.equal((await call(`/api/rooms/${code}/me`, {token:other.token})).status, 401);
});

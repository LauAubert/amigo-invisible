/* Prueba la lógica del sorteo y el cifrado tal como corre en el navegador:
   toma el bloque de cifrado de public/js/app.js y lo ejecuta con la WebCrypto de Node. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const src = readFileSync(new URL("../public/js/app.js", import.meta.url), "utf8");
const block = src.slice(src.indexOf("const RSA = "), src.indexOf("/* ---------- Personas ---------- */"));
const lib = new Function(`${block}; return {makeKeys, buildDraw, openCipher, openFrom, checkAssignment, sealFor, unseal};`)();

async function people(n){
  const list = [];
  for (let i = 0; i < n; i++){ const k = await lib.makeKeys(); list.push({uid:"u" + i, pub:k.pub, priv:k.priv}); }
  return list;
}

test("rechaza asignaciones inválidas", () => {
  const ids = ["a", "b", "c", "d"];
  assert.equal(lib.checkAssignment({a:"b", b:"c", c:"d", d:"a"}, ids), true);
  assert.equal(lib.checkAssignment({a:"a", b:"c", c:"d", d:"b"}, ids), false, "alguien se regala a sí mismo");
  assert.equal(lib.checkAssignment({a:"b", b:"a", c:"d", d:"c"}, ids), false, "dos ciclos separados");
  assert.equal(lib.checkAssignment({a:"b", b:"c", c:"b", d:"a"}, ids), false, "alguien recibe dos regalos");
  assert.equal(lib.checkAssignment({a:"b", b:"a"}, ["a", "b"]), false, "menos de 3 personas");
});

for (const n of [3, 4, 7, 20]){
  test(`sorteo cifrado de ${n} personas: un solo ciclo y quién te regaló coincide`, async () => {
    const list = await people(n), byUid = Object.fromEntries(list.map(p => [p.uid, p]));
    const d = await lib.buildDraw(list.map(({uid, pub}) => ({uid, pub})));
    const map = {};
    for (const p of list) map[p.uid] = await lib.openCipher(d.ciphers[p.uid], p.priv);
    assert.equal(lib.checkAssignment(map, list.map(p => p.uid)), true);
    for (const p of list){
      const giver = await lib.openFrom(d.from[p.uid], d.key, p.priv);
      assert.equal(map[giver], p.uid);
    }
    /* Con la llave de otro no se abre */
    const other = list[1];
    await assert.rejects(lib.openCipher(d.ciphers[list[0].uid], other.priv));
  });
}

test("la nota del duende solo la abre quien la recibe", async () => {
  const [a, b] = await people(2);
  const c = await lib.sealFor(a.pub, "ojo que es frágil");
  assert.equal(await lib.unseal(c, a.priv), "ojo que es frágil");
  await assert.rejects(lib.unseal(c, b.priv));
});

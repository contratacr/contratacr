// Run: node --test tests/datos/copias.test.mjs
// A table that an area brings whole and that the others read as a copy (registro.ts). No area does it yet: here `negocios` is given a small `dir_places` of its own, and the saved lists, which embed it
// and point at it, are asked with `negocios` in every state. Everybody is invented.
import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { cliente, motor, SITIO, uid } from "./_motor.mjs";
import { siembra } from "./_siembra.mjs";

const PROPIA = "{nombre:'dir_places',en:'datos_prueba_lugar',clave:['id'],columnas:columnas('id:uuid slug:texto name:texto?'),permisos:{service_role:{select:true,insert:true,update:true}}}";
const CAMBIOS = [["negocios/index.ts", "nombre:'negocios',tablas:[", `nombre:'negocios',tablas:[${PROPIA},`], ["negocios/index.ts", "import {argumentos,", "import {argumentos,columnas,"]];
const bien = (r) => { assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };
const COPIA = uid(101), PROPIO = uid(9901);
/** Items are never taken away: each state has its list. */
let lista, n = 0;

let m, d;
before(async () => {
  m = await motor({ cambios: CAMBIOS }); await siembra(m);
  await m.datos.prepare("create table datos_prueba_lugar(id text primary key,slug text not null,name text) without rowid").run();
  // The same place with another name, and one that only the area has.
  await m.datos.prepare("insert into datos_prueba_lugar values(?1,'soda-uno','La de verdad'),(?2,'nueva','Recien creada')").bind(COPIA, PROPIO).run();
  d = cliente(m, SITIO); await m.estado("listas", "d1");
}, { timeout: 120_000 });
after(() => m.stop());

const otra = async () => { lista = uid(9910 + ++n); bien(await d.rpc("dir_saved_list_mutate", { p_actor: uid(1), p_input: { actionId: uid(9930 + n), action: "create", listId: lista, name: `Lista ${n}` } })); };
const mete = (place) => d.from("dir_saved_list_items").insert({ list_id: lista, place_id: place });
const nombres = async () => bien(await d.from("dir_saved_list_items").select("place_id,dir_places(name)").eq("list_id", lista).order("place_id")).map((r) => r.dir_places?.name ?? null);

test("while its area is in Supabase the others see the copy: embeds, keys and a request for it", { timeout: 60_000 }, async () => {
  for (const estado of ["base", "yendo"]) {
    await m.estado("negocios", estado); await otra();
    bien(await mete(COPIA)); const [nombre] = await nombres(); assert.ok(nombre && nombre !== "La de verdad", estado);
    assert.equal((await mete(PROPIO)).error?.code, "23503", estado);
  }
  await m.estado("negocios", "base"); assert.equal((await d.from("dir_places").select("name")).error?.code, "PASO");
});

test("once its area is here, the embeds, the keys and a request for it are of its own table", { timeout: 60_000 }, async () => {
  await m.estado("negocios", "d1"); await otra();
  bien(await mete(COPIA)); bien(await mete(PROPIO)); assert.deepEqual(await nombres(), ["La de verdad", "Recien creada"]);
  assert.equal((await mete(uid(102))).error?.code, "23503", "in the copy and not in the table of the area");
  assert.deepEqual(bien(await d.from("dir_places").select("name").order("id")).length, 2);
  // Coming back nobody writes it, and it is still the good one.
  await m.estado("negocios", "volviendo"); assert.deepEqual(await nombres(), ["La de verdad", "Recien creada"]);
});

test("a function of another area still reads the copy by its name, in both states", { timeout: 60_000 }, async () => {
  for (const estado of ["base", "d1"]) {
    await m.estado("negocios", estado);
    const mias = bien(await d.rpc("dir_saved_lists_mine", { p_actor: uid(1), p_slug: "soda-uno" })); assert.ok(JSON.stringify(mias).includes(lista), estado);
  }
});

// Several people saving at the same time while a business goes to its object or comes back, for lugar.test.mjs and for the rehearsal (scripts/pro/ensayo-negocio-local.mjs). Not a test.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

/** Another copy of the site: what one remembers of where a business is, the other does not know. */
export const APART = ["core/place-today.ts", 'Symbol.for("contratacr.pro.place")', 'Symbol.for("contratacr.pro.place.otra")'];

/** `doors`: each one saves something with the id that it is given and says with which answer. All of them, again and again, until `stop`; `mark` says where the list goes. */
export function crowd(doors, every = 25) {
  const said = []; let on = true;
  const all = doors.map(async (door, n) => { while (on) { const id = randomUUID(), from = Date.now(), status = await door(id, n); said.push({ id, door: n, status, from, to: Date.now() }); await new Promise((r) => setTimeout(r, every)); } });
  return { said, mark: () => Date.now(), stop: async () => { on = false; await Promise.all(all); return said; } };
}
/**
 * What was said to be saved is where the business is, once, and nowhere else what was saved after it moved; what was refused is in neither.
 * `there`: the ids where the business is now; `behind`: the ids in the place that it left; `moved`: from when nothing may be written in that place.
 */
export function nothingLost(said, { there, behind, moved }) {
  const yes = said.filter((s) => s.status === 200), no = said.filter((s) => s.status !== 200); assert.ok(yes.length && no.length, `some were saved (${yes.length}) and some were refused (${no.length})`);
  assert.deepEqual(yes.filter((s) => !there.includes(s.id)), [], "saved, and it is not where the business is"); assert.equal(new Set(there).size, there.length, "one is there twice");
  assert.deepEqual(no.filter((s) => there.includes(s.id) || behind.includes(s.id)), [], "refused, and it is there"); assert.deepEqual(yes.filter((s) => s.from > moved && behind.includes(s.id)), [], "saved in the old place after it moved");
  assert.deepEqual([...new Set(no.map((s) => s.status))], [503], "they are told to try again");
  return { yes: yes.length, no: no.length };
}

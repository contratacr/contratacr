import { buildSync } from "esbuild";
import vm from "node:vm";
import assert from "node:assert/strict";
const module = { exports: {} };
const compiled = buildSync({ stdin: { contents: `export * from './src/lib/display-name'; export * from './src/lib/auth/provider-display-name'; export * from './src/lib/nombre-corto';`, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "cjs", platform: "node" }).outputFiles[0].text;
vm.runInNewContext(compiled, { module });
const exports = module.exports;

// Public names (owner 2026-12-21): CARDS and LISTS show the first name and the first surname; the PROFILE shows the full
// name. Both with initial capitals. A compound given name stays whole; business names are never shortened.
// [stored name, card, profile]
const people = [
  ["Isaac Alberto Sanchez Monge", "Isaac Sanchez", "Isaac Alberto Sanchez Monge"],
  ["LORNA TERESA RODRIGUEZ ARLEY", "Lorna Rodriguez", "Lorna Teresa Rodriguez Arley"],
  ["Mateo Herrera Solís", "Mateo Herrera", "Mateo Herrera Solís"],
  ["Juan Carlos Vargas Rojas", "Juan Carlos Vargas", "Juan Carlos Vargas Rojas"],
  ["María José Vargas Rojas", "María José Vargas", "María José Vargas Rojas"],
  ["Ana María López", "Ana María López", "Ana María López"],
  ["Luis de la Cruz", "Luis de la Cruz", "Luis de la Cruz"],
];
for (const [stored, card, profile] of people) {
  // Cards: the same on every viewport.
  for (const mode of ["desktop", "mobile"]) assert.equal(exports.formatPersonDisplayName(stored, mode), card, `card (${mode}): ${stored}`);
  assert.equal(exports.nombreVisible(stored, null), card, `card name: ${stored}`);
  assert.equal(exports.nombreCorto(stored), card, `short name: ${stored}`);
  // Profile: the full name.
  assert.equal(exports.formatFullPersonName(stored), profile, `profile: ${stored}`);
  assert.equal(exports.nombreVisible(stored, null, "perfil"), profile, `profile name: ${stored}`);
  const pro = exports.getProfessionalDisplayName(stored, null);
  assert.equal(pro.primaryMobile, card, `pro card (phone): ${stored}`);
  assert.equal(pro.primaryDesktop, card, `pro card (computer): ${stored}`);
  // Header and menu: first name and both surnames (2026-12-31).
  assert.equal(pro.primaryFull, exports.formatPersonSurnamesName(stored), `pro profile header: ${stored}`);
  assert.equal(pro.personFull, profile, `pro person full: ${stored}`);
}

// Businesses: never shortened, on any surface; all-caps names get initial capitals and keep their acronyms.
for (const [stored, shown] of [["Servicios Electricos del Valle", "Servicios Electricos del Valle"], ["SG SOLUTIONS", "SG Solutions"], ["CONSTRUCTORA S.A.", "Constructora S.A."]]) {
  assert.equal(exports.formatBusinessName(stored), shown, `business: ${stored}`);
}
assert.equal(exports.formatPersonDisplayName("Servicios Electricos del Valle"), "Servicios Electricos del Valle");
const business = exports.getProfessionalDisplayName("Isaac Alberto Sanchez Monge", "Empresa Uno Dos Tres");
assert.equal(business.primaryMobile, "Empresa Uno Dos Tres");
assert.equal(business.primaryFull, "Empresa Uno Dos Tres");
assert.equal(business.personMobile, "Isaac Sanchez");
assert.equal(business.personFull, "Isaac Alberto Sanchez Monge");
assert.equal(exports.nombreVisible("Isaac Alberto Sanchez Monge", "Empresa Uno Dos Tres", "perfil"), "Empresa Uno Dos Tres");

// Sign-in greeting from the provider (Apple relay addresses are never a name).
assert.equal(exports.providerDisplayName({ full_name: "relay123" }, "relay123@privaterelay.appleid.com"), "");
assert.equal(exports.providerDisplayName({ full_name: "", name: "Isaac Sanchez" }, "relay123@privaterelay.appleid.com"), "Isaac Sanchez");
assert.equal(exports.providerDisplayName({}, "someone@example.com"), "");
console.log("Public names (cards, profile, businesses) and provider greeting checks passed.");

// Run: node --test scripts/directory/
// ARESEP open data → fuel set (invented numbers).
import test from "node:test";
import assert from "node:assert/strict";
const { fromAresepOpenData, buildAresepPayloads } = await import("./import-aresep-fuel.mjs");

const row = (numeroResolucion, fechaRige, producto, precioFinal) => ({ numeroResolucion, fechaRige, fechaPublicacion: fechaRige, producto, precioFinal });
const set = (res, day, base) => [row(res, day, "Gasolina RON 95", base + 1), row(res, day, "Gasolina RON 91", base + 2),
  row(res, day, "Diésel para uso automotriz de 50 ppm de azufre", base + 3), row(res, day, "Gasolina RON 91 (pescadores)", null), row(res, day, "LPG (70-30)", 9)];

test("picks the newest resolution already in force, only the three station fuels", () => {
  const data = { value: [...set("RE-0001-IE-2099", "2099-01-02", 100), ...set("RE-0002-IE-2099", "2099-02-02", 200), ...set("RE-0003-IE-2099", "2099-03-02", 300)] };
  const file = fromAresepOpenData(data, new Date("2099-02-15T12:00:00Z"));
  assert.equal(file.resolution, "RE-0002-IE-2099");
  assert.equal(file.validFrom, "2099-02-02T00:00:00-06:00");
  assert.deepEqual(file.prices, [{ product: "super", pricePerLiter: 201 }, { product: "regular", pricePerLiter: 202 }, { product: "diesel", pricePerLiter: 203 }]);
  assert.equal(buildAresepPayloads(file).set.prices.length, 3);
});

test("an incomplete resolution is refused, never filled in", () => {
  const data = { value: set("RE-0002-IE-2099", "2099-02-02", 200).slice(1) };
  assert.throws(() => fromAresepOpenData(data, new Date("2099-03-01T00:00:00Z")));
});

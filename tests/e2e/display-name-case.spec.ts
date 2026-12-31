import { test, expect } from "playwright/test";
import { formatFullPersonName, formatPersonDisplayName, getProfessionalDisplayName } from "../../src/lib/display-name";

for (const [official, displayed] of [
  ["ISAAC ALBERTO SANCHEZ MONGE", "Isaac Sanchez"],
  ["ISAAC SANCHEZ MONGE", "Isaac Sanchez"],
  ["MARÍA JOSÉ DE LA CRUZ", "María José de la Cruz"],
  ["JUAN PABLO PÉREZ GÓMEZ", "Juan Pablo Pérez"],
  ["ANA DEL CARMEN O'NEILL", "Ana O'Neill"],
  ["ELENA PÉREZ-GÓMEZ", "Elena Pérez-Gómez"],
  ["  ISAAC   SANCHEZ MONGE  ", "Isaac Sanchez"],
  ["Ian McDonald O'Neill", "Ian McDonald"],
  ["João da Silva", "João da Silva"],
]) {
  test("personal name presentation: " + official, () => {
    expect(formatPersonDisplayName(official)).toBe(displayed);
  });
}
for (const [business, shown] of [["SG SOLUTIONS", "SG Solutions"], ["iPhone CR", "iPhone CR"], ["AB Servicios y Soluciones", "AB Servicios y Soluciones"], ["TALLER EL BUEN CAMINO", "Taller El Buen Camino"]]) {
  test("commercial name is never shortened, only case-normalized when all caps: " + business, () => {
    expect(getProfessionalDisplayName("ISAAC ALBERTO SANCHEZ MONGE", business).primaryDesktop).toBe(shown);
    expect(getProfessionalDisplayName("ISAAC ALBERTO SANCHEZ MONGE", business).primaryMobile).toBe(shown);
    expect(getProfessionalDisplayName("ISAAC ALBERTO SANCHEZ MONGE", business).primaryFull).toBe(shown);
    expect(getProfessionalDisplayName("ISAAC ALBERTO SANCHEZ MONGE").primaryFull).toBe("Isaac Sanchez Monge");
  });
}

import { nombreDeSaludo } from "../../src/lib/nombres";
test("official names stay complete in admin and natural in greetings", () => {
  const official = "ISAAC ALBERTO SANCHEZ MONGE";
  expect(formatFullPersonName(official)).toBe("Isaac Alberto Sanchez Monge");
  expect(nombreDeSaludo(official)).toBe("Isaac");
  expect(nombreDeSaludo("SG SOLUTIONS", true)).toBe("SG SOLUTIONS");
  expect(official).toBe("ISAAC ALBERTO SANCHEZ MONGE");
});

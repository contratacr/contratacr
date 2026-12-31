// Unit tests of the ONE public-name helper (owner 2026-12-21, prod review: «nombres en mayúsculas»).
// Cards and lists: first name + first surname. Profile: full name. Business names: never shortened, only case-normalized
// when written all in capitals, keeping acronyms. Stored data is never changed (presentation only).
import { test, expect } from "playwright/test";
import { formatBusinessName, formatFullPersonName, formatPersonDisplayName, formatPersonSurnamesName, getProfessionalDisplayName, nombreVisible } from "../../src/lib/display-name";

test.describe("nombre visible", () => {
  for (const [stored, own] of [
    ["Isaac Alberto Sánchez Monge", "Isaac Sánchez Monge"],
    ["ISAAC ALBERTO SÁNCHEZ MONGE", "Isaac Sánchez Monge"],
    ["MARÍA JOSÉ MORA DE LA O", "María José Mora de la O"],
    ["JUAN PABLO PÉREZ GÓMEZ", "Juan Pablo Pérez Gómez"],
    ["MARÍA DE LOS ÁNGELES PÉREZ SOTO", "María Pérez Soto"],
    ["PEDRO DE LA ROSA MORA", "Pedro de la Rosa Mora"],
    ["Mateo Herrera", "Mateo Herrera"],
    ["Ana Solís Rojas", "Ana Solís Rojas"],
    ["TALLER SÁNCHEZ Y MONGE", "Taller Sánchez y Monge"],
  ]) {
    test(`own name of ${stored}`, () => { expect(formatPersonSurnamesName(stored)).toBe(own); });
  }

  for (const [stored, card] of [
    ["MATEO HERRERA SOLÍS", "Mateo Herrera"],
    ["MATEO ANDRÉS HERRERA SOLÍS", "Mateo Herrera"],
    ["mateo herrera solís", "Mateo Herrera"],
    ["LORNA TERESA RODRIGUEZ ARLEY", "Lorna Rodriguez"],
    ["MARÍA FERNANDA ALEJANDRA RUIZ SOTO", "María Ruiz"],
    ["JUAN PABLO PÉREZ GÓMEZ", "Juan Pablo Pérez"],
    ["MARÍA JOSÉ DE LA CRUZ", "María José de la Cruz"],
    ["MARÍA DE LOS ÁNGELES PÉREZ SOTO", "María Pérez"],
    ["PEDRO DE LA ROSA MORA", "Pedro de la Rosa"],
    ["ELENA PÉREZ-GÓMEZ ARIAS", "Elena Pérez-Gómez"],
    ["JOÃO DA SILVA", "João da Silva"],
    ["ÁNGEL ÑAÑEZ ÚBEDA", "Ángel Ñañez"],
    ["Mateo Herrera", "Mateo Herrera"],
    ["Cliente", "Cliente"],
    ["", ""],
  ]) {
    test(`tarjeta: ${stored || "(vacío)"}`, () => {
      expect(formatPersonDisplayName(stored)).toBe(card);
      expect(nombreVisible(stored, null, "tarjeta")).toBe(card);
    });
  }

  for (const [stored, full] of [
    ["MATEO ANDRÉS HERRERA SOLÍS", "Mateo Andrés Herrera Solís"],
    ["MARÍA DE LOS ÁNGELES PÉREZ Y SOTO", "María de los Ángeles Pérez y Soto"],
    ["ELENA PÉREZ-GÓMEZ ARIAS", "Elena Pérez-Gómez Arias"],
    ["Ian McDonald O'Neill", "Ian McDonald O'Neill"],
  ]) {
    test(`perfil: ${stored}`, () => {
      expect(formatFullPersonName(stored)).toBe(full);
      expect(nombreVisible(stored, "", "perfil")).toBe(full);
      expect(getProfessionalDisplayName(stored).primaryFull).toBe(formatPersonSurnamesName(stored));
    });
  }

  for (const [stored, shown] of [
    ["ALCAN SECURITY", "Alcan Security"],
    ["CONSTRUCTORA HERNÁNDEZ Y ASOCIADOS S.A.", "Constructora Hernández y Asociados S.A."],
    ["CLÍNICA DE LA CCSS", "Clínica de la CCSS"],
    ["SERVICIOS SG SRL", "Servicios SG SRL"],
    ["FERRETERÍA EL PUENTE", "Ferretería El Puente"],
    ["MULTISERVICIOS AYA", "Multiservicios AyA"],
    ["KL Servicios Contables", "KL Servicios Contables"],
    ["iPhone CR", "iPhone CR"],
    ["OCR SOLUCIONES ELÉCTRICAS", "OCR Soluciones Eléctricas"],
  ]) {
    test(`negocio: ${stored}`, () => {
      expect(formatBusinessName(stored)).toBe(shown);
      expect(nombreVisible("LORNA TERESA RODRIGUEZ ARLEY", stored, "tarjeta")).toBe(shown);
      expect(nombreVisible("LORNA TERESA RODRIGUEZ ARLEY", stored, "perfil")).toBe(shown);
    });
  }

  test("un nombre de negocio guardado como persona no se recorta", () => {
    expect(formatPersonDisplayName("TALLER MECÁNICO HERMANOS ROJAS")).toBe("Taller Mecánico Hermanos Rojas");
  });

  test("no cambia el dato guardado", () => {
    const stored = "MATEO ANDRÉS HERRERA SOLÍS";
    nombreVisible(stored);
    expect(stored).toBe("MATEO ANDRÉS HERRERA SOLÍS");
  });
});

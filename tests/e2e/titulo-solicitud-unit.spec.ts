import { test, expect } from "playwright/test";
import { PROJECT_TITLE_MAX_LENGTH, deriveTitle, limitarSinCortarPalabras } from "../../src/lib/projects/titulo-solicitud";

// QA prod 2026-12-21: /solicitudes showed titles cut with «…» because they were stored that way (57 characters + «…»).
test("a request title keeps the whole first sentence and never ends in an ellipsis", () => {
  const largo = "¡Estamos buscando Técnicos de Moldeo para unirse a nuestro equipo en la planta de Cartago! Requisitos: experiencia.";
  expect(deriveTitle("Manufactura", largo)).toBe("¡Estamos buscando Técnicos de Moldeo para unirse a nuestro equipo en la planta de Cartago");
  expect(deriveTitle("Estética", "quiero una asesoría de cuidado facial para seleccionar productos adecuados para mi piel")).toBe("Quiero una asesoría de cuidado facial para seleccionar productos adecuados para mi piel");
  expect(deriveTitle("Plomería", "Fuga")).toBe("Plomería");
  const enorme = Array.from({ length: 60 }, (_, i) => `palabra${i}`).join(" ");
  const t = deriveTitle("X", enorme);
  expect(t.length).toBeLessThanOrEqual(PROJECT_TITLE_MAX_LENGTH);
  expect(t).not.toMatch(/…|\.\.\.$/);
  expect(enorme.startsWith(t.charAt(0).toLowerCase() + t.slice(1))).toBe(true);
  expect(enorme.charAt(t.length)).toBe(" ");
  expect(limitarSinCortarPalabras("  Hola mundo  ", 80)).toBe("Hola mundo");
});

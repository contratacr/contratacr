import { test, expect } from "playwright/test";
import { rutaInternaSegura } from "../../src/lib/navigation/ruta-interna";
import { claimGuestTicketsByEmail, mismoCorreo, patronDeCorreoExacto } from "../../src/lib/support/claim-guest-tickets";
import { leerCertificaciones } from "../../src/lib/professional-certifications";
import { pideCerrarSolicitud } from "../../src/lib/asistente/cerrar-solicitud";
import { etiquetaServicioDeOferta, lugarDeOferta } from "../../src/lib/offers-display";

// QA 2026-12-22, zone «cuentas, formularios y publicar». Pure functions: no server and no database.

test("a redirect never leaves the site, not even with characters the browser removes", () => {
  for (const mala of ["//example.com", "/\t/example.com/phish", "%2F%09%2Fexample.com", "/\n/example.com", "/\r/example.com", "\\example.com", "/\\example.com", "https://example.com", "javascript:alert(1)", ""]) {
    expect(rutaInternaSegura(mala), JSON.stringify(mala)).toBeNull();
  }
  expect(rutaInternaSegura("/dashboard/profesional?tab=soporte&ticket=1")).toBe("/dashboard/profesional?tab=soporte&ticket=1");
  // A draft with line breaks travels in the query and does not change the destination.
  expect(rutaInternaSegura("/mensajes?draftMessage=Hola%0AGracias")).toBe("/mensajes?draftMessage=Hola\nGracias");
});

test("guest tickets are claimed only for the exact email", async () => {
  expect(patronDeCorreoExacto("juan_perez%x@a.cr")).toBe("juan\\_perez\\%x@a.cr");
  expect(mismoCorreo("Juan@A.cr ", "juan@a.cr")).toBe(true);
  expect(mismoCorreo("", "")).toBe(false);
  // Even if the database matches too much («*» is a wildcard for PostgREST), only equal addresses are updated.
  const filas = [{ id: "1", email: "Juan_Perez@a.cr" }, { id: "2", email: "juan.perez@a.cr" }];
  const actualizados: string[][] = [];
  const db = { from: () => ({
    select: () => ({ is: () => ({ ilike: async () => ({ data: filas }) }) }),
    update: () => ({ is: () => ({ in: async (_columna: string, ids: string[]) => { actualizados.push(ids); return {}; } }) }),
  }) };
  await claimGuestTicketsByEmail(db as never, "u", "juan_perez@a.cr");
  expect(actualizados).toEqual([["1"]]);
});

test("certifications with a numeric year are read as text", () => {
  expect(leerCertificaciones([{ id: "a", name: "Técnico", year: 2013 }, null])).toEqual([{ id: "a", name: "Técnico", institution: undefined, year: "2013" }]);
  expect(leerCertificaciones(null)).toEqual([]);
});

test("the assistant recognises closing an own request and nothing else", () => {
  for (const si of ["¿Cómo cancelo una solicitud?", "¿Cómo cierro una solicitud que ya publiqué?", "quiero eliminar mi solicitud", "How do I cancel my request?", "close a request"]) expect(pideCerrarSolicitud(si), si).toBe(true);
  for (const no of ["¿Cómo publico una solicitud?", "necesito un cerrajero, publicar solicitud", "eliminar mi cuenta", "cancelar una cita", "cancelar la solicitud de empleo", "cambiar mi propuesta"]) expect(pideCerrarSolicitud(no), no).toBe(false);
});

test("a promotion shows its service and coverage in the reader's language", () => {
  const oferta = { service_category_id: "plomeria", service_label: "Plomería" };
  expect(etiquetaServicioDeOferta(oferta, "en")).toBe("Plumbing");
  expect(etiquetaServicioDeOferta(oferta, "es")).toBe("Fontanería");
  expect(etiquetaServicioDeOferta({ service_category_id: "no_existe_xyz", service_label: "Algo propio" }, "en")).toBe("Algo propio");
  expect(lugarDeOferta("Toda la provincia de Heredia", "en")).toBe("Entire province of Heredia");
  expect(lugarDeOferta("Entire province of Heredia", "es")).toBe("Toda la provincia de Heredia");
  expect(lugarDeOferta("All Costa Rica", "es")).toBe("Todo Costa Rica");
  expect(lugarDeOferta("Escazú, San José", "en")).toBe("Escazú, San José");
});

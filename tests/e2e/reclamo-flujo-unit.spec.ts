// Unit tests for the claim-flow helpers (owner test 2026-12-21, «Reclamar negocio» on mobile Safari):
//  - slugDeRutaDeReclamo: only /negocios/<slug>/reclamar (with or without /es|/en) puts the registration in claim mode.
//  - servicioParaNegocio: prefill of «Su categoría principal» from a business name or section, safe matches only.
import { test, expect } from "playwright/test";
import { slugDeRutaDeReclamo } from "../../src/lib/directory/reclamo-pendiente";
import { servicioParaNegocio } from "../../src/lib/directory/servicio-de-negocio";

test.describe("reclamo: ruta de vuelta", () => {
  test("solo la página de reclamo de un negocio", () => {
    expect(slugDeRutaDeReclamo("/negocios/soda-la-esquina/reclamar")).toBe("soda-la-esquina");
    expect(slugDeRutaDeReclamo("/en/negocios/soda-la-esquina/reclamar")).toBe("soda-la-esquina");
    expect(slugDeRutaDeReclamo("/es/negocios/soda-1/reclamar?x=1")).toBe("soda-1");
    expect(slugDeRutaDeReclamo("/negocios/soda-la-esquina")).toBeNull();
    expect(slugDeRutaDeReclamo("/dashboard/profesional")).toBeNull();
    expect(slugDeRutaDeReclamo("//evil.com/negocios/x/reclamar")).toBeNull();
    expect(slugDeRutaDeReclamo("/negocios/../admin/reclamar")).toBeNull();
    expect(slugDeRutaDeReclamo(null)).toBeNull();
  });
});

test.describe("servicio sugerido por el negocio", () => {
  test("por el nombre cuando lo dice claro", () => {
    expect(servicioParaNegocio("Taller Mecánico El Rayo")).toBe("mecanica");
    expect(servicioParaNegocio("Clínica Dental Sonrisa")).toBe("odontologia");
    expect(servicioParaNegocio("Electricista Pérez")).toBe("electricidad");
  });
  test("por la sección cuando es un solo servicio", () => {
    expect(servicioParaNegocio("Salón Ana", "beauty")).toBe("belleza");
    expect(servicioParaNegocio("Pet Center", "vet_pets")).toBe("veterinaria");
    expect(servicioParaNegocio("El Brillo", "car_wash")).toBe("lavado_vehiculos");
  });
  test("nada cuando no es un servicio claro", () => {
    expect(servicioParaNegocio("Soda La Esquina", "restaurant")).toBeNull();
    expect(servicioParaNegocio("Banco Popular", "banking")).toBeNull();
    expect(servicioParaNegocio("")).toBeNull();
  });
});

import test from "node:test";
import assert from "node:assert/strict";
import { cargar } from "../../scripts/asistente/_carga.mjs";
const { servicioDeUnaPalabra } = await cargar(new URL("../../", import.meta.url))("lib/data/service-from-word.ts");

test("el oficio en la dirección lleva a su servicio", () => {
  for (const [palabra, servicio] of Object.entries({
    electricista: "electricidad", electricistas: "electricidad", albanileria: "construccion", "albañil": "construccion", costurera: "costura_y_arreglos_de_ropa",
    plomero: "plomeria", fontanero: "plomeria", pintores: "pintura", techador: "techos", abogado: "legal", dentista: "odontologia", plumber: "plomeria",
  })) assert.equal(servicioDeUnaPalabra(palabra), servicio, palabra);
});

test("un perfil o una palabra desconocida no se tocan", () => {
  for (const palabra of ["juan-perez-k3d9f2a1", "estudio-delta-ae9caa2b1f", "electricista-perez-k3d9f2a1", "perez", "xyzabc", ""]) assert.equal(servicioDeUnaPalabra(palabra), null, palabra);
});

test("también los servicios que solo están en el catálogo de la base", () => {
  for (const [palabra, servicio] of Object.entries({ oftalmologo: "oftalmologia", oftalmologos: "oftalmologia", oculista: "oftalmologia", ophthalmologist: "oftalmologia" })) assert.equal(servicioDeUnaPalabra(palabra), servicio, palabra);
  // What another service already had stays there.
  assert.equal(servicioDeUnaPalabra("cardiologo"), "medico_especialista");
});

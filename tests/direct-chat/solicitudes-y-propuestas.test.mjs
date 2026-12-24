import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { recibePropuesta } from "../../src/lib/projects/solicitud-view.ts";
import { estadoDeRecibida, etapaDeRecibida } from "../../src/lib/projects/recibidas.ts";

const leer = (ruta) => readFileSync(new URL(`../../${ruta}`, import.meta.url), "utf8");

test("la propuesta solo se ofrece a quien el servidor se la va a recibir", () => {
  assert.equal(recibePropuesta({ status: "open", own: null }), true);
  assert.equal(recibePropuesta({ status: "open", own: { status: "pending" } }), true);
  assert.equal(recibePropuesta({ status: "open", own: null, sinPermiso: true }), false);
  assert.equal(recibePropuesta({ status: "in_progress", own: null }), false);
  assert.equal(recibePropuesta({ status: "open", own: { status: "declined" } }), false);
});

test("una solicitud pedida a un solo profesional nunca sale en el tablero", () => {
  assert.match(leer("src/lib/queries/proyectos-publicos.ts"), /\.is\("target_professional_id",null\)/);
  assert.match(leer("scripts/seed-cuentas-manuales.mjs"), /target_professional_id:proId,allow_direct_contact:false/);
});

test("lo que piden los clientes se ordena por lo que falta hacer", () => {
  const etapa = (status, propuesta) => etapaDeRecibida(estadoDeRecibida(status, propuesta));
  assert.equal(etapa("open", null), "por_responder");
  assert.equal(etapa("open", "pending"), "con_propuesta");
  assert.equal(etapa("in_progress", "accepted"), "con_propuesta");
  assert.equal(etapa("completed", "accepted"), "cerradas");
  assert.equal(etapa("in_progress", "declined"), "cerradas");
  assert.equal(etapa("cancelled", null), "cerradas");
  assert.equal(etapa("cancelled", "pending"), "cerradas");
});

test("el destino de una cotización es un sí o un no: app reciente o sin WhatsApp, a Mensajes", () => {
  const regla = leer("src/lib/direct-chat/availability.ts");
  const cuerpo = regla.slice(regla.indexOf("export async function requestArrivesInMessages"));
  assert.match(cuerpo, /whatsapp[\s\S]*?return true;\s*return \(await contactAvailability/);
  assert.match(regla, /FRESH_PUSH_DAYS = 30/);
  assert.match(leer("src/app/api/direct-chat/route.ts"), /\{ mensajes: await requestArrivesInMessages\(user\.id, cotizar\) \}/);
  assert.match(leer("src/components/professionals/solicitar-cotizacion.tsx"), /\{porMensajes && <RequestPhotosField/);
});

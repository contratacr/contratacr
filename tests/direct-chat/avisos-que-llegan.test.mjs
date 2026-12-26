import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const leer = (ruta) => readFileSync(new URL(`../../${ruta}`, import.meta.url), "utf8");
/** La última versión de una función de la base, la que queda vigente. */
function ultima(nombre) {
  const carpeta = new URL("../../supabase/migrations/", import.meta.url);
  let cuerpo = "";
  for (const archivo of readdirSync(carpeta).filter((f) => f.endsWith(".sql")).sort()) {
    const sql = readFileSync(new URL(archivo, carpeta), "utf8");
    for (const m of sql.matchAll(new RegExp(`create or replace function public\\.${nombre}\\([\\s\\S]*?(\\$[a-z_]*\\$)[\\s\\S]*?\\1`, "gi"))) cuerpo = m[0];
  }
  return cuerpo;
}

test("cada mensaje vuelve a la cola del teléfono, también con uno sin leer", () => {
  const sql = ultima("notify_direct_message_recipient");
  const repetido = sql.slice(sql.indexOf("if v_pendiente is not null"), sql.indexOf("end if;", sql.indexOf("if v_pendiente is not null")));
  assert.match(repetido, /insert into public\.notification_push_outbox/);
  assert.match(repetido, /status <> 'processing'/);
});

test("los mensajes y pedidos a un negocio llegan al teléfono", () => {
  assert.doesNotMatch(ultima("dir_place_thread_notify"), /push_suppressed/);
  for (const ruta of ["src/lib/directory/owner-notices.ts", "src/lib/directory/listing-request-notice.ts"]) assert.doesNotMatch(leer(ruta), /push_suppressed/);
});

test("lo que alguien espera también le llega a quien no tiene la app", () => {
  for (const [ruta, campana] of [["src/lib/projects/aviso-de-solicitud.ts", "aviso-cotizacion"], ["src/lib/projects/contar-propuesta.ts", "aviso-propuesta"], ["src/lib/projects/contar-propuesta.ts", "aviso-elegido"], ["src/app/api/jobs/applications/route.ts", "aviso-postulacion"]])
    assert.ok(leer(ruta).includes(`campana: "${campana}"`), campana);
  // Someone waits for an answer: a quote and an application always go by e-mail, also to who has the app.
  assert.match(leer("src/app/api/projects/route.ts"), /avisarPorCorreo\(correoDeCotizacion\(/);
  assert.doesNotMatch(leer("src/lib/jobs/contar-postulacion.ts"), /avisarPorCorreoSinApp/);
});

test("quien no aceptó las notificaciones puede activarlas después", () => {
  const hoja = leer("src/components/push/push-token-manager.tsx");
  assert.match(hoja, /visibilitychange/);
  assert.match(hoja, /EVENTO_PEDIR_AVISOS/);
  assert.match(leer("src/components/notifications/notifications-list.tsx"), /<AvisosApagados/);
});

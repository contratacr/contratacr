import "server-only";
import { avisar } from "@/lib/notifications/avisar";
import { avisarPorCorreoSinApp, mandarAviso } from "@/lib/notifications/aviso-por-correo";
import { AUTO_CLOSE_DAYS, cerrarQuietas } from "@/lib/projects/cerrar-quietas";
import { createAdminClient } from "@/lib/supabase/admin";
import { empleosPausados, empleosSinRevisar, mensajesSinContestar, recienVencidas, solicitudesSinContestar, whatsappAbiertos } from "./asuntos";
import { anotarVia, conCorreoHoy, pendientes, soltar, todas, tomar, type Db } from "./registro";
import type { Encendidas, Regla } from "./reglas";
import { reglasEncendidas } from "./reglas-server";
import { pausarSinRespuesta } from "./ronda-empleos";
import { correoDe, DIA, diaCR, enHorario, porPersona, type Asunto } from "./ronda-reglas";

/** Requests whose thirty days ended after the rule was turned on. The older ones close when their client opens the list, as before. */
async function cerrarSolicitudes(db: Db, desde: number, ahora: number): Promise<number> {
  const plazo = AUTO_CLOSE_DAYS * DIA;
  const filas = await todas<Parameters<typeof cerrarQuietas>[1][number]>((a, b) => db.from("projects").select("id,client_id,title,status,created_at,updated_at").eq("status", "open")
    .gte("updated_at", new Date(desde - plazo).toISOString()).lt("updated_at", new Date(ahora - plazo).toISOString()).order("updated_at").range(a, b), 1_000);
  let cerradas = 0;
  for (let i = 0; i < Math.min(filas.length, 200); i += 50) {
    const antes = new Map(filas.slice(i, i + 50).map((f) => [f.id, String(f.updated_at)]));
    for (const r of await cerrarQuietas(db, filas.slice(i, i + 50), ahora)) {
      cerradas++;
      await tomar(db, [{ rule: "stale", action: "cerrada", ref: r.id, episodio: antes.get(r.id)!, persona: r.client_id }], ahora, "aviso");
      await avisarPorCorreoSinApp({
        destinatarios: [r.client_id], eventId: `sin-movimiento:${r.id}:${antes.get(r.id)}`, asunto: "Cerramos su solicitud por inactividad", titular: `"${r.title}" llevaba ${AUTO_CLOSE_DAYS} días sin movimiento.`,
        parrafos: ["Si todavía la necesita, puede volver a publicarla con un toque."], boton: { texto: "Volver a publicar", ruta: "/dashboard/profesional?tab=sent_projects" },
        porQue: "Le llega porque publicó una solicitud en ContrataCR.", campana: "aviso-propuesta",
      });
    }
  }
  return cerradas;
}

/** One e-mail per person with everything of theirs, and what nothing told them before also in Notificaciones. */
async function contar(db: Db, asuntos: readonly Asunto[], yaHoy: ReadonlySet<string>, ahora: number) {
  const { envios, esperan } = porPersona(asuntos, yaHoy), cuenta = { correos: 0, avisos: 0, esperan, fallaron: 0 };
  for (const [persona, suyos] of envios) {
    const mios = await tomar(db, suyos, ahora);
    if (!mios.length) continue;
    try {
      const c = correoDe(mios);
      const correo = await mandarAviso({ destinatarios: [persona], eventId: `ronda:${persona}:${diaCR(ahora)}`, asunto: c.asunto, titular: c.titular, parrafos: c.parrafos, boton: c.boton, enlaces: c.enlaces, porQue: "Le llega por sus publicaciones, propuestas o mensajes en ContrataCR.", campana: "aviso-contacto" });
      // Not now, or already another one today: all of it waits for the next round.
      if (correo.fallaron || correo.yaEstaban) { cuenta.fallaron++; await soltar(db, mios); continue; }
      const conAviso = mios.filter((a) => a.aviso);
      if (conAviso.length) {
        const { nuevos, error } = await avisar(db, conAviso.map((a) => ({ llave: `ronda:${a.rule}:${a.action}:${a.ref}:${a.episodio}`, user_id: persona, ...a.aviso! })));
        if (error) console.error("[ronda] notice", error.message);
        cuenta.avisos += nuevos.length;
      }
      if (correo.enviados) { cuenta.correos++; await anotarVia(db, mios, "correo"); }
      else if (conAviso.length) await anotarVia(db, conAviso, "aviso");
    } catch (error) {
      cuenta.fallaron++;
      console.error("[ronda] one person", error instanceof Error ? error.message : "failed");
    }
  }
  return cuenta;
}

type Busca = (db: Db, desde: number, ahora: number) => Promise<Asunto[]>;
const BUSCAN: Partial<Record<Regla, Busca[]>> = {
  proposals: [solicitudesSinContestar], jobs: [empleosSinRevisar, (db, _desde, ahora) => empleosPausados(db, ahora)], expired: [recienVencidas], messages: [mensajesSinContestar], whatsapp_backup: [whatsappAbiertos],
};

/**
 * The rules of the publications, three times a day with the notices that did not go out (docs/infra/reglas-de-publicaciones.md). Only from 8 a.m. to 5 p.m. One
 * rule that fails does not stop the others. Gives counts, never who.
 */
export async function rondaDePublicaciones(ahora = Date.now(), reglas?: Encendidas) {
  const encendidas = reglas ?? await reglasEncendidas(true), db = createAdminClient() as unknown as Db;
  const resultado = { reglas: [...encendidas.keys()].filter((r) => r in BUSCAN || r === "stale"), pausados: 0, cerradas: 0, correos: 0, avisos: 0, esperan: 0, fallaron: 0, errores: 0 };
  if (!resultado.reglas.length) return resultado;
  if (!enHorario(ahora)) return { ...resultado, fueraDeHorario: true };
  // Without its record (937) nothing is sent: it could not know what it already did.
  const yaHoy = await conCorreoHoy(db, ahora), asuntos: Asunto[] = [];
  const intentar = async (que: string, hacer: () => Promise<void>) => { try { await hacer(); } catch (error) { resultado.errores++; console.error(`[ronda] ${que}`, (error as { message?: string })?.message ?? "failed"); } };
  const empleos = encendidas.get("jobs"), quietas = encendidas.get("stale");
  if (empleos !== undefined) await intentar("pause", async () => { resultado.pausados = (await pausarSinRespuesta(db, empleos, ahora)).pausados; });
  if (quietas !== undefined) await intentar("stale", async () => { resultado.cerradas = await cerrarSolicitudes(db, quietas, ahora); });
  for (const [regla, buscan] of Object.entries(BUSCAN) as [Regla, Busca[]][]) {
    const desde = encendidas.get(regla);
    if (desde !== undefined) for (const buscar of buscan) await intentar(regla, async () => { asuntos.push(...await pendientes(db, await buscar(db, desde, ahora))); });
  }
  return { ...resultado, ...await contar(db, asuntos, yaHoy, ahora) };
}

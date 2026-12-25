import type { SupabaseClient } from "@supabase/supabase-js";
import { despuesDeResponder } from "@/lib/after-response";
import { olvidarEnD1 } from "@/lib/account-deletion/olvidar";
import { momentoDeLaCopia } from "@/lib/contact/seguimientos-copia";
import { areaWrite, refreshAreas, settleArea, writeLed } from "@/lib/data-d1";

// A contact that somebody made and the question that follows it (docs/infra/seguimientos-d1.md, section 6). With FOLLOWUPS_D1_WRITE off
// (the default) Supabase saves it, as always. On, D1 saves it first. Only this: an answer, a review, and the contacts of a browser that pass
// to an account have effects in Supabase (the rule of who does not reply, the e-mails, the review itself) and are written there, after
// `contactosAlDia`. Server only.

// A los 3 días (eran 5): quien contrata decide en 1–3 días, y cuanto antes
// vuelve a entrar más probable es que vea la pregunta (8-oct-2026).
const FOLLOW_UP_DELAY_MS = 3 * 24 * 60 * 60 * 1000;
/** The same contact again within this time asks once, not twice. */
const MISMO_CONTACTO_MS = 7 * 24 * 60 * 60 * 1000;

export const contactosMandanEnD1 = () => areaWrite("seguimientos");
/** What this account and this browser contacted is already in Supabase. False: it could not be sent, and nothing should be decided there. */
export const contactosAlDia = (userId: string | null, hash: string | null) => settleArea("seguimientos", userId, hash);

export type Contacto = { professionalId: string; professionalName: string; serviceName: string | null; method: string; /** From the session. */ userId: string | null; /** Of the cookie of this browser. */ hash: string };
type Resultado = { id: string | null; error: { code?: string; message: string } | null };

/** `insistir`: also when it could not be seen whether the same contact was there. */
export async function registrarContacto(db: SupabaseClient, c: Contacto, { insistir = false } = {}): Promise<Resultado> {
  const ahora = Date.now(), pregunta = new Date(ahora + FOLLOW_UP_DELAY_MS).toISOString(), desde = new Date(ahora - MISMO_CONTACTO_MS).toISOString();
  const enSupabase = async (): Promise<Resultado> => {
    let query = db.from("whatsapp_contact_followups").select("id")
      .eq("professional_id", c.professionalId).eq("contact_method", c.method).gte("contacted_at", desde).in("status", ["contacted", "hire_intent"])
      .order("contacted_at", { ascending: false }).limit(1);
    query = c.serviceName ? query.eq("service_name", c.serviceName) : query.is("service_name", null);
    query = c.userId ? query.eq("client_id", c.userId) : query.eq("anonymous_token_hash", c.hash).is("client_id", null);
    const { data: mismo, error: noSeVio } = await query.maybeSingle();
    if (noSeVio && !insistir) return { id: null, error: noSeVio };
    if (noSeVio) console.error("[contact/follow-up] recent lookup failed:", noSeVio.message);
    if (mismo?.id) {
      const { error } = await db.from("whatsapp_contact_followups")
        .update({ follow_up_at: pregunta, status: "contacted", responded_at: null, updated_at: new Date().toISOString() }).eq("id", mismo.id);
      return { id: mismo.id, error };
    }
    const { data, error } = await db.from("whatsapp_contact_followups").insert({
      professional_id: c.professionalId, client_id: c.userId, anonymous_token_hash: c.userId ? null : c.hash,
      professional_name: c.professionalName, service_name: c.serviceName, contact_method: c.method, follow_up_at: pregunta,
    }).select("id").single();
    return { id: data?.id ?? null, error };
  };
  if (contactosMandanEnD1()) {
    const r = await writeLed<Resultado>("seguimientos", c.userId ?? c.hash, {
      table: "contact_followup_rows",
      one: {
        professional_id: c.professionalId.toLowerCase(), client_id: c.userId, visitor_hash: c.userId ? null : c.hash, professional_name: c.professionalName, service_name: c.serviceName,
        contact_method: c.method, status: "contacted", contacted_at: momentoDeLaCopia(new Date(ahora).toISOString()), follow_up_at: momentoDeLaCopia(pregunta), desde: momentoDeLaCopia(desde),
      },
      // As the search in Supabase, above.
      like: `${["client_id", "visitor_hash", "professional_id", "contact_method", "service_name"].map((x) => `t.${x} is json_extract(?3,'$.${x}')`).join(" and ")} and t.status in('contacted','hire_intent') and t.contacted_at>=json_extract(?3,'$.desde') order by t.contacted_at desc`,
      set: ["status", "follow_up_at"],
    }, enSupabase);
    return { id: r.id ?? null, error: r.error };
  }
  if (!(await contactosAlDia(c.userId, c.hash))) return { id: null, error: { message: "write pending" } };
  const r = await enSupabase();
  // La pregunta sale en tres días: la copia no hace esperar a quien va a escribir.
  if (!r.error) despuesDeResponder(refreshAreas("seguimientos"), "contact/follow-up copy");
  return r;
}

/** An account that is deleted: whom it contacted, and what others contacted of its profile (see olvidarEnD1). */
export const olvidarContactos = (db: SupabaseClient, userId: string) => olvidarEnD1("seguimientos", async () => {
  const { data, error } = await db.from("professionals").select("id").eq("profile_id", userId);
  if (error) throw new Error(error.message);
  return [
    { table: "contact_followup_rows", column: "client_id", values: [userId] },
    { table: "contact_followup_rows", column: "professional_id", values: (data as { id: string }[]).map((row) => row.id) },
  ];
});

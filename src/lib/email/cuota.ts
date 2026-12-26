import { createAdminClient } from "@/lib/supabase/admin";
import { readArea } from "@/lib/data-d1";

/**
 * Una sola puerta para todo el correo del app.
 *
 * El plan gratuito de Brevo son 300 al día, y ese mismo cupo lo comparten los
 * correos que el app NECESITA mandar con los que solo son útiles y con una
 * campaña. Sin contador, una campaña de 200 se come el día y a la persona 201
 * que crea una cuenta no le llega el código: se queda afuera sin que nadie se
 * entere. Por eso cada nivel se corta a distinta altura.
 */
const TOPE_DIARIO = 300;

export type NivelDeCorreo = "critico" | "normal" | "masivo";

/**
 * Cuántos correos tienen que quedar libres para que este nivel siga enviando.
 *
 *  · `critico` tiene prioridad para cuenta y soporte. Si se alcanza el límite
 *    del proveedor, la cola conserva la solicitud hasta que haya cupo.
 *  · `normal` se corta con 40 libres: los avisos del app. Molesta perderlos,
 *    pero nadie se queda afuera.
 *  · `masivo` se corta con 50 libres: campañas. Son lo primero que cede. La
 *    reserva era de 100 y dejaba la tanda en 200, que no alcanzaba para
 *    terminar una campaña de 404 cuentas en dos días. Medido en Brevo: el app
 *    gasta unos 10 correos al día, así que 50 libres siguen siendo cinco veces
 *    el uso real y nadie se queda sin crear su cuenta ni sin recuperar su
 *    contraseña.
 */
const RESERVA: Record<NivelDeCorreo, number> = {
  critico: 0,
  normal: 40,
  masivo: 50,
};

/** EL DÍA DE BREVO, no el nuestro.
 *
 *  Este contador existe para no pasarse del tope diario de Brevo, y ese tope
 *  se reinicia a medianoche UTC. Se estaba contando por el día de Costa Rica
 *  (UTC-6), así que entre las 18:00 y la medianoche de acá Brevo ya había
 *  reiniciado —decía 0 correos enviados— y nuestro contador seguía con los de
 *  la mañana: seis horas al día en las que el panel decía «quedan 0 para
 *  campañas» aunque hubiera 300 disponibles. Pasó el 24-sep-2026. La ventana
 *  que se cuenta tiene que ser la misma que la que se quiere respetar. */
function diaDelProveedor(): string {
  return new Date().toISOString().slice(0, 10);
}

export type ResumenDeCuota = {
  dia: string;
  tope: number;
  enviados: number;
  porNivel: Record<NivelDeCorreo, number>;
  restantes: number;
  reservados: number;
  /** Cuántos quedan ANTES de que cada nivel deje de enviar. */
  margenPorNivel: Record<NivelDeCorreo, number>;
  /** El nivel más alto que todavía puede enviar. */
  puedeEnviar: Record<NivelDeCorreo, boolean>;
};

export async function resumenDeCuota(): Promise<ResumenDeCuota> {
  const dia = diaDelProveedor();
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("email_cuota_diaria")
    .select("nivel, enviados")
    .eq("dia", dia);

  if (error) throw error;
  const { count: held, error: reservationError } = await admin.from("email_deliveries")
    .select("id", { count: "exact", head: true }).in("status", ["sending", "uncertain"])
    .eq("reserved_day", dia).is("accepted_at", null);
  if (reservationError) throw reservationError;
  const reservados = held ?? 0;
  const porNivel: Record<NivelDeCorreo, number> = { critico: 0, normal: 0, masivo: 0 };
  for (const fila of data ?? []) {
    const nivel = fila.nivel as NivelDeCorreo;
    if (nivel in porNivel) porNivel[nivel] = Number(fila.enviados ?? 0);
  }
  const enviados = porNivel.critico + porNivel.normal + porNivel.masivo;
  const restantes = Math.max(0, TOPE_DIARIO - enviados - reservados);

  const margenPorNivel = {
    critico: restantes,
    normal: Math.max(0, restantes - RESERVA.normal),
    masivo: Math.max(0, restantes - RESERVA.masivo),
  };

  return {
    dia,
    tope: TOPE_DIARIO,
    enviados,
    porNivel,
    restantes,
    reservados,
    margenPorNivel,
    puedeEnviar: {
      critico: restantes > 0,
      normal: margenPorNivel.normal > 0,
      masivo: margenPorNivel.masivo > 0,
    },
  };
}

/** Los topes del plan gratuito de Resend (códigos de acceso). */
const RESEND = { topeDia: 100, topeMes: 3000 };

/**
 * Para el panel: lo que salió este mes por Brevo y un cálculo de Resend. Los códigos los manda Supabase por Resend sin pasar por
 * aquí, así que se cuentan las cuentas nuevas (un código por cada una): es un mínimo, y el panel lo dice.
 */
export async function serviciosDeCorreo(resumen: ResumenDeCuota) {
  const admin = createAdminClient();
  const mes = `${resumen.dia.slice(0, 7)}-01`;
  const cuentasDesde = (dia: string) => admin.from("profiles").select("id", { count: "exact", head: true }).gte("created_at", `${dia}T00:00:00Z`);
  const [enviados, hoy, delMes] = await Promise.all([
    // Only for the panel; whether something may be sent is always asked to the database (resumenDeCuota).
    readArea("envios", admin).from("email_cuota_diaria").select("enviados").gte("dia", mes),
    cuentasDesde(resumen.dia), cuentasDesde(mes),
  ]);
  const error = enviados.error ?? hoy.error ?? delMes.error;
  if (error) throw error;
  return {
    brevo: { hoy: resumen.tope - resumen.restantes, tope: resumen.tope, mes: (enviados.data ?? []).reduce((suma, fila) => suma + Number(fila.enviados ?? 0), 0) },
    resend: { hoy: hoy.count ?? 0, mes: delMes.count ?? 0, ...RESEND },
  };
}

/**
 * Read-only estimate for callers. The database claim makes the final atomic
 * reservation; unknown results retain a slot until the provider confirms them.
 */
export async function hayCupoPara(nivel: NivelDeCorreo): Promise<boolean> {
  try {
    const resumen = await resumenDeCuota();
    return resumen.puedeEnviar[nivel];
  } catch {
    // The persistent queue retains the request until its quota can be checked.
    return false;
  }
}

/** Suma uno al contador del día. Nunca lanza: contar no puede tumbar un envío. */
export async function registrarEnvio(nivel: NivelDeCorreo): Promise<void> {
  try {
    await createAdminClient().rpc("registrar_envio_de_correo", { p_nivel: nivel });
  } catch {
    /* el envío ya salió; perder la cuenta de uno no justifica un error */
  }
}

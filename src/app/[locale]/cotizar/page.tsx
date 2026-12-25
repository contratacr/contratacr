import { tarjetaSocial } from "@/lib/seo/imagen-social";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeGetUser } from "@/lib/supabase/get-user";
import { paginaDeOrigen } from "@/lib/navigation/pagina-de-origen";
import { CotizarSinSesion } from "@/components/quotes/cotizar-sin-sesion";
import { HACERLO_CON_EL_ASISTENTE } from "@/lib/asistente/en-herramientas";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const en = locale === "en";
  const title = en ? "Make a quote · ContrataCR" : "Hacer una cotización · ContrataCR";
  const description = en ? "Build a free quote, ready to send on WhatsApp." : "Arme una cotización gratis, lista para enviar por WhatsApp.";
  return { title, description, ...tarjetaSocial(locale, title, description, "/cotizar") };
}

/**
 * HACER UNA COTIZACIÓN SIN CUENTA (4-oct-2026). Se llena completa aquí; al
 * enviarla se guarda y se pide entrar o registrarse como profesional. Con
 * cuenta profesional, va directo al editor de Cotizaciones del panel.
 */
export default async function CotizarPage({ searchParams }: { searchParams: Promise<{ borrador?: string; ia?: string }> }) {
  const locale = await getLocale();
  const query = await searchParams;
  const conBorrador = query.borrador === "1";
  // «Hacerla con el asistente»: the conversation asks step by step, like the résumé (owner 2026-12-23).
  if (HACERLO_CON_EL_ASISTENTE && query.ia === "1") redirect(`${prefijoDeIdioma(locale)}/asistente?q=${encodeURIComponent((await getTranslations("quotes"))("aiRequest"))}&desde=cotizaciones`);
  const supabase = await createClient();
  const user = await safeGetUser(supabase);
  // La flecha vuelve a la página de la que se vino.
  if (!user) return <CotizarSinSesion volverA={(await paginaDeOrigen()) ?? "/"} />;
  // Con la llave del servidor y el id ya verificado de la sesión: recién
  // convertida en profesional, la sesión de la cookie todavía es la vieja y
  // las reglas de acceso no le dejaban ver su propio perfil. El registro (que
  // sí lo ve) la devolvía aquí y esta página al registro, en bucle.
  const { data: professional } = await createAdminClient().from("professionals").select("id").eq("profile_id", user.id).maybeSingle();
  if (!professional) {
    const volver = `${prefijoDeIdioma(locale)}/cotizar${conBorrador ? "?borrador=1" : ""}`;
    redirect(`${prefijoDeIdioma(locale)}/registro/profesional?redirect=${encodeURIComponent(volver)}`);
  }
  redirect(`${prefijoDeIdioma(locale)}/dashboard/profesional?mode=offer&tab=quotes&nueva=1${conBorrador ? "&borrador=1" : ""}`);
}

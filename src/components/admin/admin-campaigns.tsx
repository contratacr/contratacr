"use client";

import { useEffect, useState } from "react";
import { Megaphone, Send, Loader2, Star, History } from "lucide-react";
import { useAppDialog } from "@/hooks/use-app-dialog";
import { AdminMetaGrowth } from "./admin-meta-growth";
import { AdminAutomaticEmails, AdminEmailServices, type CorreoAutomatico, type ResultadoDeCampana, type ServiciosDeCorreo } from "./admin-email-overview";
import { REVIEW_CAMPAIGN } from "@/lib/email/campaign-policy";

const PLANTILLAS = [REVIEW_CAMPAIGN];
const PUBLICO: Record<string, string> = { pros_sin_resenas: "Profesionales activos con perfil de al menos 7 días y sin reseñas, con correo habilitado" };

const correoDeCampana = (c: { key: string; subject: string; days: number; audience: string; enabled: boolean }): CorreoAutomatico => ({
  key: c.key, nombre: c.subject, activo: c.enabled,
  publico: c.audience.startsWith("professional") ? "Profesionales" : "Clientes y profesionales",
  cuando: `una vez, desde ${c.days} días después de ${c.audience === "professional" ? "crear el perfil" : "registrarse"}`,
});
const correoDeSeguimiento = (f: { kind: string; nombre: string; audience: string; cuando: string; enabled: boolean }): CorreoAutomatico => ({
  key: f.kind, nombre: f.nombre, activo: f.enabled, publico: f.audience === "professional" ? "Profesionales" : "Clientes", cuando: f.cuando,
});

export function AdminCampaigns() {
  const { dialogNode, showMessage, confirm } = useAppDialog();
  const [clientes, setClientes] = useState<number | null>(null);
  // Cuántos faltan de ESTA campaña y cuándo se puede mandar la próxima tanda.
  const [tanda, setTanda] = useState({ porTanda: 200, enviados: 0, restantes: 0, horasParaLaProxima: 0, abiertos: 0, clics: 0, rebotes: 0, midiendo: false, sinConfirmar: 0 });
  const [adminEmail, setAdminEmail] = useState("");
  const [correos, setCorreos] = useState<CorreoAutomatico[]>([]);
  const [resultados, setResultados] = useState<Record<string, ResultadoDeCampana>>({});
  const [servicios, setServicios] = useState<ServiciosDeCorreo | null>(null);
  // Cuánto queda HOY en Brevo para campañas: los 300 diarios se comparten con los avisos y soporte. Los códigos de acceso
  // salen por Resend (admin-email-overview.tsx).
  const [cuota, setCuota] = useState<{ enviados: number; tope: number; restantes: number; margenMasivo: number } | null>(null);
  const [resena, setResena] = useState<{ cuentas: number; yaTienen: number; restantes: number; historialSinConfirmar: number } | null>(null);
  const [resenaError, setResenaError] = useState("");
  const [campaignError, setCampaignError] = useState("");
  const [invitando, setInvitando] = useState(false);
  const [rescatando, setRescatando] = useState(false);
  const [rescate, setRescate] = useState<string | null>(null);

  useEffect(() => {
    void fetch("/api/admin/invitar-resena")
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "No se pudo comprobar el historial.");
        return d;
      })
      .then((d) => setResena(d))
      .catch((error: Error) => setResenaError(error.message));
  }, []);

  async function invitarResenas() {
    setInvitando(true);
    try {
      const r = await fetch("/api/admin/invitar-resena", { method: "POST" });
      const d = await r.json();
      await showMessage({
        title: r.ok ? "Aviso enviado" : "No se pudo enviar",
        description: r.ok ? `Se crearon ${d.enviadas} invitaciones nuevas. Quedan ${d.restantes} cuentas elegibles.` : String(d.error ?? ""),
        tone: r.ok ? "success" : "danger",
      });
      if (r.ok) { setResena(d); setResenaError(""); }
      else setResenaError(d.error || "No se pudo comprobar el historial.");
    } catch {
      setResenaError("No se pudo confirmar el resultado. Actualice el estado antes de reintentar.");
    } finally {
      setInvitando(false);
    }
  }
  const [plantilla, setPlantilla] = useState(PLANTILLAS[0]);
  const [subject, setSubject] = useState(PLANTILLAS[0].subject);
  const [body, setBody] = useState(PLANTILLAS[0].body);
  const [ctaLabel, setCtaLabel] = useState(PLANTILLAS[0].ctaLabel);
  const [ctaPath, setCtaPath] = useState(PLANTILLAS[0].ctaPath);
  const [enviando, setEnviando] = useState<"test" | "all" | null>(null);

  async function cargarEstado() {
    try {
      const response = await fetch(`/api/admin/campanas?campaignId=${plantilla.id}&audiencia=${plantilla.audiencia}`);
      const d = await response.json();
      if (!response.ok) throw new Error(d.error || "No se pudo comprobar el historial.");
      setCampaignError("");
      setClientes(Number(d.clients ?? 0));
      setAdminEmail(String(d.adminEmail ?? ""));
      setCorreos([...(d.automation ?? []).map(correoDeCampana), ...(d.followups ?? []).map(correoDeSeguimiento)]);
      setResultados(d.porCampana ?? {});
      setTanda({
        porTanda: Number(d.porTanda ?? 200),
        enviados: Number(d.enviados ?? 0),
        restantes: Number(d.restantes ?? d.clients ?? 0),
        horasParaLaProxima: Number(d.horasParaLaProxima ?? 0),
        abiertos: Number(d.abiertos ?? 0),
        clics: Number(d.clics ?? 0),
        rebotes: Number(d.rebotes ?? 0),
        midiendo: Boolean(d.midiendo),
        sinConfirmar: Number(d.sinConfirmar ?? 0),
      });
    } catch (error) { setClientes(0); setCampaignError(error instanceof Error ? error.message : "No se pudo comprobar el historial."); }
    try {
      const c = await (await fetch("/api/admin/correo")).json();
      if (c?.servicios) setServicios(c.servicios);
      if (typeof c?.enviados === "number") {
        setCuota({
          enviados: c.enviados,
          tope: c.tope,
          restantes: c.restantes,
          margenMasivo: c.margenPorNivel?.masivo ?? 0,
        });
      }
    } catch { /* el contador es informativo: si falla, la pantalla sigue */ }
  }
  // El estado se pide en el cuadro siguiente: llamarlo derecho dentro del
  // efecto encadena renders (lo marca el linter), y aquí no corre prisa.
  useEffect(() => {
    const id = requestAnimationFrame(() => { void cargarEstado(); });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plantilla.id, plantilla.audiencia]);



  function usarPlantilla(id: string) {
    const p = PLANTILLAS.find((x) => x.id === id) ?? PLANTILLAS[0];
    setPlantilla(p); setSubject(p.subject); setBody(p.body); setCtaLabel(p.ctaLabel); setCtaPath(p.ctaPath);
  }

  async function enviar(mode: "test" | "all") {
    if (mode === "all") {
      const { confirmed, value } = await confirm({
        title: `¿Enviar a ${Math.min(tanda.porTanda, tanda.restantes)} cuentas?`,
        description: `Sale ahora a las primeras ${tanda.porTanda} que faltan (quedan ${tanda.restantes} de ${clientes ?? 0}). Solo se incluyen cuentas pendientes, sin baja ni rebote, y sin otro correo de campaña en los últimos 14 días. El resto queda pendiente para otra tanda. No se puede deshacer.`,
        confirmLabel: "Enviar ahora",
        tone: "danger",
        input: { label: "Escriba ENVIAR para confirmar", placeholder: "ENVIAR" },
      });
      if (!confirmed || value !== "ENVIAR") return;
    }
    setEnviando(mode);
    try {
      const res = await fetch("/api/admin/campanas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subject, body, ctaLabel, ctaPath, mode, audiencia: plantilla.audiencia, campaignId: plantilla.id, confirm: mode === "all" ? "ENVIAR" : undefined }) });
      const d = await res.json();
      if (!res.ok) { await showMessage({ title: "No se pudo enviar", description: d.error ?? "Intente de nuevo.", tone: "danger" }); return; }
      if (mode === "test") await showMessage({ title: d.ok ? "Prueba enviada" : d.status === "queued" ? "La prueba está en espera" : d.status === "uncertain" ? "No se sabe si la prueba salió" : "La prueba no salió", description: d.ok ? `Revise ${d.to}.` : String(d.detail ?? ""), tone: d.ok ? "success" : "danger" });
      else {
        await showMessage({
          title: d.sinConfirmar > 0 ? "Tanda pendiente de confirmación" : d.completa ? "Campaña completa" : "Tanda enviada",
          description: `Aceptados ${d.sent} · en cola ${d.queued ?? 0} · sin confirmar ${d.failed} · omitidos ${d.skipped}. ${d.completa ? "No quedan destinatarios elegibles pendientes." : `Quedan ${d.restantes} destinatarios elegibles pendientes.`}`,
          tone: "success",
        });
        await cargarEstado();
      }
    } catch {
      await showMessage({ title: "No se pudo confirmar el resultado", description: "Actualice el estado antes de reintentar. Los destinatarios reservados no se volverán a enviar automáticamente.", tone: "danger" });
      await cargarEstado();
    } finally {
      setEnviando(null);
    }
  }

  const campo = "w-full rounded-xl border border-[#e5e7eb] bg-white px-3 py-2.5 text-sm text-[#162543] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#009FD9]";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-[#162543]"><Megaphone className="h-6 w-6 text-[#009FD9]" />Campañas por correo</h1>
        <p className="mt-1 text-sm text-[#68778d]">Qué correos salen, cuándo, por cuál servicio y cuántos quedan.</p>
      </div>

      {servicios && <AdminEmailServices servicios={servicios} />}

      {correos.length > 0 && <AdminAutomaticEmails correos={correos} resultados={resultados} />}
      {campaignError && <p role="alert" className="text-sm text-red-700">{campaignError}</p>}
      {tanda.sinConfirmar > 0 && <p className="text-sm text-amber-800">{tanda.sinConfirmar} envíos pendientes de confirmación. No se reenvían automáticamente.</p>}
      <h2 className="text-lg font-extrabold text-[#162543]">Enviar una campaña a mano</h2>
      {cuota && <p className={`text-[13px] leading-snug ${cuota.margenMasivo > 0 ? "text-[#52627a]" : "text-amber-800"}`}>{cuota.margenMasivo > 0 ? `Hoy quedan ${cuota.margenMasivo} correos para campañas. Los otros ${cuota.restantes - cuota.margenMasivo} se guardan para avisos y soporte.` : `Hoy ya no salen campañas: los ${cuota.restantes} correos que quedan se guardan para avisos y soporte. El cupo se renueva a las 6:00 p. m.`}</p>}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4 rounded-2xl border border-[#e5e7eb] bg-white p-5">
          <div className="flex flex-wrap gap-2">
            {PLANTILLAS.map((p) => (
              <button key={p.id} type="button" onClick={() => usarPlantilla(p.id)} className={`inline-flex h-9 items-center rounded-full border px-3.5 text-[13px] font-bold transition-colors ${plantilla.id === p.id ? "border-[#009FD9] bg-[#009FD9] text-white" : "border-[#d7e1ea] bg-white text-[#162543] hover:border-[#009FD9]"}`}>{p.nombre}</button>
            ))}
          </div>
          <p className="text-[13px] text-[#4b5b70]" data-publico-campana>Se envía a: <strong className="text-[#162543]">{PUBLICO[plantilla.audiencia] ?? PUBLICO.todas}</strong>{clientes != null ? ` (${clientes} cuentas)` : ""}</p>
          <label className="block"><span className="mb-1 block text-xs font-bold uppercase tracking-wide text-[#68778d]">Asunto</span><input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={120} className={campo} /></label>
          <label className="block"><span className="mb-1 block text-xs font-bold uppercase tracking-wide text-[#68778d]">Texto (párrafos separados por una línea en blanco)</span><textarea value={body} onChange={(e) => setBody(e.target.value)} rows={9} maxLength={4000} className={`${campo} resize-y`} /></label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className="mb-1 block text-xs font-bold uppercase tracking-wide text-[#68778d]">Botón</span><input value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} maxLength={60} className={campo} /></label>
            <label className="block"><span className="mb-1 block text-xs font-bold uppercase tracking-wide text-[#68778d]">Ruta del botón</span><input value={ctaPath} onChange={(e) => setCtaPath(e.target.value)} placeholder="/servicios/electricidad" className={campo} /></label>
          </div>
          <div className="flex flex-col gap-2 border-t border-[#eef2f6] pt-4 sm:flex-row">
            <button type="button" disabled={!!enviando} onClick={() => void enviar("test")} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-[#d7e1ea] bg-white px-5 text-sm font-bold text-[#162543] transition hover:border-[#b9c8d6] hover:bg-[#f6f9fb] disabled:opacity-60">
              {enviando === "test" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Enviarme una prueba{adminEmail ? ` (${adminEmail})` : ""}
            </button>
            <button type="button" disabled={!!enviando || !clientes || tanda.restantes === 0 || tanda.horasParaLaProxima > 0} onClick={() => void enviar("all")} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#009FD9] px-5 text-sm font-bold text-white transition hover:bg-[#0089bb] disabled:opacity-60">
              {enviando === "all" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Megaphone className="h-4 w-4" />}{tanda.horasParaLaProxima > 0 ? `Disponible en ${tanda.horasParaLaProxima} h` : tanda.restantes === 0 ? "Sin destinatarios pendientes" : `Enviar a ${Math.min(tanda.porTanda, tanda.restantes)} (quedan ${tanda.restantes})`}
            </button>
          </div>

          {/* «Se enviaron 200» es trabajo hecho, no resultado. Lo que decide si
              vale la pena mandar la siguiente es cuántos la abrieron y cuántos
              tocaron el botón. */}
          {tanda.enviados > 0 && (
            <div className="mt-5 border-t border-[#e5e7eb] pt-4">
              <p className="mb-3 text-xs font-bold uppercase tracking-wide text-[#68778d]">Resultado de esta campaña</p>
              {tanda.midiendo ? (
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    { etiqueta: "Enviados", valor: tanda.enviados, de: null },
                    { etiqueta: "La abrieron", valor: tanda.abiertos, de: tanda.enviados },
                    { etiqueta: "Tocaron el botón", valor: tanda.clics, de: tanda.enviados },
                    { etiqueta: "No llegaron", valor: tanda.rebotes, de: tanda.enviados },
                  ].map((m) => (
                    <div key={m.etiqueta} className="rounded-xl border border-[#e5e7eb] bg-white px-4 py-3">
                      <dt className="text-[12px] font-bold uppercase tracking-wide text-[#68778d]">{m.etiqueta}</dt>
                      <dd className="mt-1 text-[19px] font-extrabold text-[#162543]">{m.valor}</dd>
                      {m.de ? <dd className="text-[12px] font-semibold text-[#007fae]">{Math.round((m.valor / m.de) * 100)}% de {m.de}</dd> : null}
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-[13px] leading-6 text-[#52627a]">
                  Salieron {tanda.enviados} correos. Todavía no se sabe cuántos los abrieron: falta conectar el aviso de Brevo
                  (webhook a <span className="font-semibold">/api/webhooks/brevo</span> con la clave del entorno).
                </p>
              )}

              {/* Las tandas que salieron antes del webhook no están perdidas:
                  Brevo guarda 30 días de eventos con el asunto, y el asunto es
                  de donde sale el nombre de la campaña. */}
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={rescatando}
                  onClick={async () => {
                    setRescatando(true);
                    setRescate(null);
                    try {
                      const r = await (await fetch("/api/admin/campanas/recuperar", { method: "POST" })).json();
                      setRescate(r.error ? `No se pudo: ${r.error}` : `Se revisaron ${r.revisados} eventos y se anotaron ${r.anotados}.`);
                      await cargarEstado();
                    } catch { setRescate("No se pudo consultar a Brevo."); }
                    setRescatando(false);
                  }}
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full border border-[#d7e1ea] bg-white px-4 text-[13px] font-bold text-[#162543] transition hover:border-[#b9c8d6] hover:bg-[#f6f9fb] disabled:opacity-60"
                >
                  {rescatando ? <Loader2 className="h-4 w-4 animate-spin" /> : <History className="h-4 w-4" />}
                  Traer resultados de lo ya enviado
                </button>
                {rescate && <span className="text-[12px] font-semibold text-[#52627a]">{rescate}</span>}
              </div>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#e5e7eb] bg-white p-5">
          <p className="mb-3 text-xs font-bold uppercase tracking-wide text-[#68778d]">Vista previa</p>
          <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
            <p className="text-[15px] font-extrabold text-[#162543]">{subject || "—"}</p>
            <div className="mt-3 space-y-3 text-[14px] leading-6 text-[#162543]">
              {body.split(/\n{2,}/).map((p, i) => <p key={i} className="whitespace-pre-line">{p}</p>)}
            </div>
            {ctaLabel && ctaPath && <span className="mt-4 inline-flex min-h-10 items-center rounded-full bg-[#009FD9] px-5 text-sm font-bold text-white">{ctaLabel}</span>}
            <p className="mt-5 text-[11px] leading-5 text-[#68778d]">Recibe este correo porque tiene una cuenta en ContrataCR. <span className="underline">No quiero recibir novedades</span>.</p>
          </div>
        </div>
      </div>
      {dialogNode}

      {/* LA INVITACIÓN A RESEÑAR EN GOOGLE. Va al FINAL y separada por una
          línea, no entre las tarjetas de correo: no es una campaña ni gasta
          cupo: es un aviso de la campanita. Metida arriba se leía como otro
          bloque de correo y no se entendía de qué era. */}
      <div className="border-t border-[#e5e7eb] pt-6">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-[#162543]">
          <Star className="h-5 w-5 text-[#009FD9]" />Pedir reseñas en Google
        </h2>
        <p className="mt-1 text-sm text-[#68778d]">
          Un aviso en la campanita del app, no un correo: no gasta del cupo diario. Invita a dejar una reseña del negocio en Google.
        </p>
        <div className="mt-3 rounded-2xl border border-[#d7e1ea] bg-white p-4">
          <p className="text-[15px] font-bold text-[#162543]">
            {resena
              ? `${resena.restantes} cuentas elegibles pendientes de ${resena.cuentas} cuentas activas`
              : resenaError ? "No se pudo comprobar el historial" : "Cargando…"}
          </p>
          <p className="mt-1 text-[13px] leading-snug text-[#68778d]">
            Solo se invita a quien ya usó la app y no tiene un envío registrado. Borrar el aviso no permite recibirlo otra vez. Las cuentas nuevas reciben la invitación después de una interacción real, no al registrarse. Los recordatorios se separan por al menos 24 horas.
          </p>
          {resenaError && <p role="alert" className="mt-2 text-sm text-red-700">{resenaError}</p>}
          {!!resena?.historialSinConfirmar && <p className="mt-2 text-sm text-amber-800">{resena.historialSinConfirmar} cuentas anteriores tienen historial sin confirmar. Se excluyen para evitar repetir una invitación que pudieron haber borrado.</p>}

          <button
            type="button"
            disabled={invitando || !resena || !!resenaError || resena.restantes === 0}
            onClick={() => void invitarResenas()}
            className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-full bg-[#009FD9] px-4 text-sm font-bold text-white hover:bg-[#0089bb] disabled:opacity-60"
          >
            {invitando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Star className="h-4 w-4" />}
            {invitando
              ? "Enviando…"
              : resena?.restantes === 0
                ? "Sin invitaciones pendientes"
                : `Pedir reseña a ${resena?.restantes ?? ""} cuenta(s)`}
          </button>
        </div>
      </div>
      <AdminMetaGrowth />
    </div>
  );
}

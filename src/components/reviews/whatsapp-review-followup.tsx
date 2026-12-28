"use client";

import {followUpLifecycle} from "@/lib/follow-up-lifecycle";
import { trackMetaConversion } from "@/lib/analytics/meta-pixel";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { esRutaDeBusqueda, rutaDeBusqueda } from "@/lib/buscar-url";
import { esServicioDelCatalogo } from "@/lib/data/categories";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { alCambiarElTurno, hayAlguienEnTurno } from "@/lib/turno-en-pantalla";
import { Search, Star } from "lucide-react";
import { BOTON_DECISION_PRINCIPAL, BOTON_DECISION_SECUNDARIO, BOTON_DECISION_TERCERO, VentanaDeDecision } from "@/components/ui/ventana-de-decision";
import { useLocale, useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { useAuth } from "@/hooks/use-auth";
import { cerrarYAbrir } from "@/hooks/use-cerrar-con-atras";
import { LeaveReviewModal } from "@/components/professionals/leave-review-modal";

type FollowUp = {
  id: string;
  professional_id: string;
  professional_name: string;
  service_name?: string | null;
  contact_method?: "whatsapp" | "phone" | "email" | null;
  status: "contacted" | "hire_intent";
};

type ReviewTarget = {
  contactId: string;
  professionalId: string;
  professionalName: string;
  /** Sin cuenta: la reseña se publica pidiendo solo el nombre. */
  needsName?: boolean;
  /** Con cuenta: la reseña puede llevar fotos. */
  conFotos?: boolean;
};

export function WhatsAppReviewFollowUp() {
  const locale = useLocale();
  const t = useTranslations("seguimientoContacto");
  const { loading: authLoading } = useAuth();
  // SOLO EN PANTALLAS TRANQUILAS. La tarjeta se montaba en toda ruta y salía
  // encima de la franja de contactar de la ficha (justo sobre el botón que la
  // persona iba a tocar), en medio del registro y en los flujos de publicar.
  // Pedir una reseña es una conversación aparte: va en la portada, en Buscar,
  // o en el panel. Mensajes queda libre para leer y responder conversaciones.
  const pathname = usePathname();
  const ruta = (pathname ?? "/").replace(/^\/(?:es|en)(?=\/|$)/u, "") || "/";
  const pantallaTranquila = /^\/(?:dashboard(?:\/[^/]+)?)?\/?$/u.test(ruta) || esRutaDeBusqueda(ruta, esServicioDelCatalogo);
  const [followUp, setFollowUp] = useState<FollowUp | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [reviewTarget, setReviewTarget] = useState<ReviewTarget | null>(null);
  // Tras «No me respondió»: la tarjeta ofrece buscar a otra persona para ese servicio.
  const [sinRespuesta, setSinRespuesta] = useState<{ servicio: string } | null>(null);
  const reseñaPublicada = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const handledFollowUpId = useRef<string | null>(null);
  // La persona dijo «Aún no» en esta visita: no se le pregunta nada más hasta la próxima.
  const enPausa = useRef(false);
  const lifecycleRef=useRef<ReturnType<typeof followUpLifecycle>|null>(null);
  const lastFollowUpCheckAt=useRef(0);

  const act = useCallback(async (item: Pick<FollowUp, "id">, action: "hired" | "not_now" | "not_hired" | "no_response" | "review_later") => {
    const response = await fetch("/api/contact/follow-up", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, action }),
    });
    const payload = await response.json().catch(() => ({}));
    if (response.status === 401 && payload.authRequired) {
      window.location.assign(`${prefijoDeIdioma(locale)}/login`);
      return null;
    }
    if (!response.ok) throw new Error(payload.error || "Follow-up failed");
    trackMetaConversion(payload.metaConversion);
    return payload as { review?: ReviewTarget };
  }, [locale]);

  const checkFollowUp = useCallback(async (isActive:()=>boolean, signal:AbortSignal) => {
    if (!isActive() || enPausa.current) return;
    try {
      const response = await fetch("/api/contact/follow-up", { cache: "no-store", signal });
      const payload = await response.json();
      const item = payload.followUp as FollowUp | null;
      if (!isActive()) return;
      setPendingCount(Number(payload.pendingCount ?? (item ? 1 : 0)));
      if (!item) {
        setFollowUp(null);
        return;
      }
      if (item.id === handledFollowUpId.current) {
        setFollowUp(null);
        return;
      }

      // «hire_intent»: ya dijo que sí (o pidió el recordatorio de la reseña):
      // se abre directo el formulario, con o sin cuenta.
      if (item.status === "hire_intent") {
        const result = await act(item, "hired");
        if (isActive() && result?.review) setReviewTarget(result.review);
        return;
      }
      setFollowUp(item);
    } catch {
      // Follow-up is optional and must never interrupt the page being used.
    } finally {if(isActive())lastFollowUpCheckAt.current=Date.now();}
  }, [act]);

  useEffect(() => {
    if (authLoading) return;
    if (!pantallaTranquila) return;
    const lifecycle=followUpLifecycle(checkFollowUp,window,document,()=>Date.now()-lastFollowUpCheckAt.current>=60*1000);
    lifecycleRef.current=lifecycle;
    const onWhatsAppContacted=()=>lifecycle.schedule(65*1000);
    window.addEventListener('contratacr:whatsapp-contacted',onWhatsAppContacted);
    return()=>{lifecycle.dispose();if(lifecycleRef.current===lifecycle)lifecycleRef.current=null;window.removeEventListener('contratacr:whatsapp-contacted',onWhatsAppContacted);};
  }, [authLoading, checkFollowUp, pantallaTranquila]);

  async function handle(action: "hired" | "not_now" | "not_hired" | "no_response") {
    if (!followUp || submitting) return;
    setSubmitting(true);
    try {
      const result = await act(followUp, action);
      if (result?.review) {
        reseñaPublicada.current = false;
        setReviewTarget(result.review);
      } else {
        // «No me respondió»: primero se le ofrece buscar a alguien más; la
        // siguiente pendiente espera a que cierre esa tarjeta.
        const servicio = action === "no_response" ? followUp.service_name?.trim() : "";
        if (servicio) setSinRespuesta({ servicio });
        handledFollowUpId.current = followUp.id;
        // «Aún no» (o la X) también quiere decir «ahora no me pregunten»: no se
        // pasa a la siguiente pendiente en esta visita. Con un «No» sí: ahí la
        // persona está contestando y terminar la lista le toma un toque más.
        if (action === "not_now") enPausa.current = true;
        else if (!servicio) lifecycleRef.current?.schedule(500);
      }
      setFollowUp(null);
    } catch {
      // Keep the card visible so the user can retry.
    } finally {
      setSubmitting(false);
    }
  }

  const service = followUp?.service_name?.trim();
  const method = followUp?.contact_method ?? "whatsapp";
  const title = followUp ? t("titulo", { nombre: followUp.professional_name }) : "";
  const subtitle = followUp ? [t("comoContactaste", { metodo: t(`metodo.${method}`) }), service].filter(Boolean).join(" · ") : "";
  const pendingLabel = pendingCount > 1 ? t("pendientes", { n: pendingCount }) : "";

  // Desde 2026-12-24 es una ventana en el centro (dueño: que la persona decida ahí). No sale mientras haya otra ventana
  // abierta: puede esperar, y vuelve cuando la otra se cierra.
  const [hayVentana, setHayVentana] = useState(false);

  // Y también se aparta cuando el aviso de notificaciones PIDIÓ el turno, aunque
  // todavía no haya pintado nada. Mirar si hay un diálogo abierto no alcanzaba:
  // esa medición corre cada 500 ms y la hoja de notificaciones tarda 2,5 s en
  // aparecer, así que al entrar por primera vez esta tarjeta se asomaba medio
  // segundo y enseguida quedaba tapada. El turno se reserva al instante.
  // `useSyncExternalStore` y no un efecto con `useState`: esto es suscribirse a
  // algo de afuera de React, que es exactamente para lo que existe. En el
  // servidor siempre vale `false` —allá no hay turno que pedir— y así el HTML
  // pintado coincide con el primer render del navegador.
  const turnoAjeno = useSyncExternalStore(alCambiarElTurno, hayAlguienEnTurno, () => false);
  useEffect(() => {
    if (!followUp && !sinRespuesta) return;
    const medir = () => {
      // Solo cuenta una ventana que SE VE. El menú lateral vive montado y
      // escondido en todas las pantallas (role="dialog"): contándolo, la tarjeta
      // se asomaba medio segundo y se escondía para siempre.
      const ajena = Array.from(document.querySelectorAll<HTMLElement>('.app-modal-screen, [role="dialog"]'))
        .some((el) => {
          if (el.classList.contains("ccr-seguimiento-servicio")) return false;
          const caja = el.getBoundingClientRect();
          const estilo = getComputedStyle(el);
          return caja.width > 0 && caja.height > 0 && estilo.visibility !== "hidden" && estilo.display !== "none" && Number(estilo.opacity) > 0;
        });
      setHayVentana((previo) => (previo === ajena ? previo : ajena));
    };
    medir();
    const repaso = window.setInterval(medir, 500);
    return () => {
      window.clearInterval(repaso);
    };
  }, [followUp, sinRespuesta]);

  return (
    <>
      {followUp && pantallaTranquila && !hayVentana && !turnoAjeno && (
        <VentanaDeDecision key={followUp.id} etiqueta={t("aria")} cerrar={t("cerrar")} onCerrar={() => void handle("not_now")} className="ccr-seguimiento-servicio">
          {() => (
            <>
              <div className="px-7 text-center">
                {pendingLabel && <p className="mb-1.5 text-[12.5px] font-bold text-[#007fae]">{pendingLabel}</p>}
                <p className="break-words text-[20px] font-extrabold leading-snug text-[#162543]">{title}</p>
                <p className="mt-1.5 text-[14.5px] leading-relaxed text-[#5b6b82]">{subtitle}</p>
              </div>
              <div className="mt-5 grid gap-2">
                <button type="button" disabled={submitting} onClick={() => void handle("hired")} className={BOTON_DECISION_PRINCIPAL}><Star className="h-4 w-4 shrink-0" />{t("si")}</button>
                {/* Dos «no» distintos: no haberlo contratado no dice nada malo del profesional; que no contestara, sí. */}
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" disabled={submitting} onClick={() => void handle("not_hired")} className={BOTON_DECISION_SECUNDARIO}>{t("no")}</button>
                  <button type="button" disabled={submitting} onClick={() => void handle("no_response")} className={BOTON_DECISION_SECUNDARIO}>{t("sinRespuesta")}</button>
                </div>
                <button type="button" disabled={submitting} onClick={() => void handle("not_now")} className={BOTON_DECISION_TERCERO}>{t("aunNo")}</button>
              </div>
            </>
          )}
        </VentanaDeDecision>
      )}

      {sinRespuesta && !followUp && pantallaTranquila && !hayVentana && !turnoAjeno && (
        <VentanaDeDecision etiqueta={t("aria")} cerrar={t("cerrar")} onCerrar={() => { setSinRespuesta(null); lifecycleRef.current?.schedule(500); }} className="ccr-seguimiento-servicio">
          {(salir) => {
            const destino = `${prefijoDeIdioma(locale)}${rutaDeBusqueda({ q: sinRespuesta.servicio })}`;
            return (
              <>
                <p className="px-7 text-center text-[20px] font-extrabold leading-snug text-[#162543]">{t("graciasTitulo")}</p>
                <p className="mt-1.5 text-center text-[14.5px] leading-relaxed text-[#5b6b82]">{t("graciasCuerpo", { servicio: sinRespuesta.servicio })}</p>
                <a href={destino} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); salir(cerrarYAbrir(() => setSinRespuesta(null), () => window.location.assign(destino))); }} className={`${BOTON_DECISION_PRINCIPAL} mt-5`}>
                  <Search className="h-4 w-4 shrink-0" /><span className="break-words">{t("verOtros")}</span>
                </a>
              </>
            );
          }}
        </VentanaDeDecision>
      )}

      {reviewTarget && (
        <LeaveReviewModal
          contactId={reviewTarget.contactId}
          professionalId={reviewTarget.professionalId}
          professionalName={reviewTarget.professionalName}
          pedirNombre={!!reviewTarget.needsName}
          conFotos={!!reviewTarget.conFotos}
          onSuccess={() => { reseñaPublicada.current = true; }}
          onClose={() => {
            // Cerró sin publicar: un solo recordatorio en 2 días (lo decide el servidor).
            if (!reseñaPublicada.current) void act({ id: reviewTarget.contactId }, "review_later").catch(() => {});
            setReviewTarget(null);
          }}
        />
      )}
    </>
  );
}

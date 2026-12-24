"use client";

import { avisarMomentoDeNotificacion } from "@/lib/push-moment";
import { withBar } from "@/components/layout/tap-feedback";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocale } from "next-intl";
import { CheckCircle2, MessageSquare, Star } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { WhatsAppLogo } from "@/components/ui/whatsapp-logo";
import { useAppDialog } from "@/hooks/use-app-dialog";
import { usePathname } from "next/navigation";
import { proposalPriceLabel, PROPOSAL_MESSAGE_MAX, START_WHEN, startWhenLabel, type StartWhen } from "@/lib/projects/guided-questions";
import type { ProposalView, SolicitudVista } from "@/lib/projects/solicitud-view";
import { agruparMiles } from "@/lib/pricing";
import { SelectMenu } from "@/components/ui/select-menu";
import { cn } from "@/lib/utils";

/**
 * La parte de la ficha de una solicitud con propuestas (migración 650). Todo llega del servidor en el primer dibujo
 * (ver vistaDeSolicitud en /solicitudes/[id]/page.tsx): no se pide nada al abrir, así que no hay esqueleto ni vacío
 * que parpadee.
 *  - Todos: las respuestas guiadas; las fotos del problema solo el dueño y los profesionales.
 *  - Dueño: las propuestas lado a lado, de la más nueva a la más vieja, y "Elegir".
 *  - Profesional: su propuesta (enviar, cambiar) o el resultado (le eligieron / se cerró). Nunca la de otro.
 */

const COPY = {
  es: {
    detalles: "Detalles",
    fotos: "Fotos",
    fotosPrivadas: (n: number) => `${n} ${n === 1 ? "foto" : "fotos"}. Las ven los profesionales con cuenta.`,
    propuestas: (n: number) => (n === 1 ? "1 propuesta" : `${n} propuestas`),
    sinPropuestas: "Todavía no hay propuestas. Le avisamos con cada una.",
    elegir: "Elegir a este profesional",
    confirmarTitulo: (n: string) => `¿Elegir a ${n}?`,
    confirmarTexto: "La solicitud se cerrará, le compartiremos su WhatsApp a este profesional y avisaremos a los demás.",
    confirmar: "Elegir",
    cancelar: "Cancelar",
    elegido: "Elegido",
    noElegido: "No elegido",
    sinResenas: "Sin reseñas todavía",
    resenas: (n: number) => `${n} ${n === 1 ? "reseña" : "reseñas"}`,
    empieza: "Puede empezar",
    verPerfil: "Ver perfil",
    trabajos: "Trabajos de su perfil",
    eligio: (n: string) => `Usted eligió a ${n}`,
    eligioTexto: "Coordinen los detalles por Mensajes o por WhatsApp.",
    abrirChat: "Abrir conversación",
    whatsapp: "WhatsApp",
    errorElegir: "No pudimos elegir esta propuesta. Intente de nuevo.",
    cerrada: "Esta solicitud ya se cerró.",
    // profesional
    enviarTitulo: "Enviar propuesta",
    suPropuesta: "Su propuesta",
    esperando: "El cliente todavía no elige. Le avisamos cuando lo haga.",
    cambiar: "Cambiar propuesta",
    precio: "Precio",
    fijo: "Precio fijo",
    rango: "Rango",
    visitar: "Necesito visitar para cotizar",
    monto: "Monto en colones",
    minimo: "Desde (colones)",
    maximo: "Hasta (colones)",
    cuando: "¿Cuándo puede empezar?",
    mensaje: "Mensaje para el cliente",
    mensajeAyuda: "Corto y concreto: qué incluye y qué necesita saber.",
    elija: "Elija una opción",
    leEligieron: "El cliente le eligió",
    leEligieronTexto: "Ya puede escribirle. Su WhatsApp queda disponible solo para usted.",
    otroElegido: "El cliente eligió a otro profesional. Gracias por enviar su propuesta.",
    noRecibe: "Esta solicitud ya no recibe propuestas.",
    privacidad: "El cliente comparte su WhatsApp cuando elige una propuesta.",
    invitadoTitulo: "Envíe su propuesta",
    invitado: "Entre con su cuenta profesional para enviar una propuesta con precio y disponibilidad.",
    ingresar: "Ingresar",
    crearCuenta: "Crear cuenta profesional",
    sinPerfil: "Para enviar propuestas necesita un perfil profesional.",
    crearPerfil: "Crear perfil profesional",
    errorEnviar: "No pudimos enviar la propuesta. Intente de nuevo.",
  },
  en: {
    detalles: "Details",
    fotos: "Photos",
    fotosPrivadas: (n: number) => `${n} photo${n === 1 ? "" : "s"}. Professionals with an account can see them.`,
    propuestas: (n: number) => (n === 1 ? "1 proposal" : `${n} proposals`),
    sinPropuestas: "No proposals yet. We will let you know about each one.",
    elegir: "Choose this professional",
    confirmarTitulo: (n: string) => `Choose ${n}?`,
    confirmarTexto: "The request will close, we will share your WhatsApp with this professional and let the others know.",
    confirmar: "Choose",
    cancelar: "Cancel",
    elegido: "Chosen",
    noElegido: "Not chosen",
    sinResenas: "No reviews yet",
    resenas: (n: number) => `${n} review${n === 1 ? "" : "s"}`,
    empieza: "Can start",
    verPerfil: "View profile",
    trabajos: "Work from their profile",
    eligio: (n: string) => `You chose ${n}`,
    eligioTexto: "Coordinate the details through Messages or WhatsApp.",
    abrirChat: "Open conversation",
    whatsapp: "WhatsApp",
    errorElegir: "We could not choose this proposal. Try again.",
    cerrada: "This request is already closed.",
    enviarTitulo: "Send a proposal",
    suPropuesta: "Your proposal",
    esperando: "The client has not chosen yet. We will let you know when they do.",
    cambiar: "Change proposal",
    precio: "Price",
    fijo: "Fixed price",
    rango: "Range",
    visitar: "I need to visit to quote",
    monto: "Amount in colones",
    minimo: "From (colones)",
    maximo: "To (colones)",
    cuando: "When can you start?",
    mensaje: "Message for the client",
    mensajeAyuda: "Short and specific: what it includes and what you need to know.",
    elija: "Choose an option",
    leEligieron: "The client chose you",
    leEligieronTexto: "You can message them now. Their WhatsApp is available only to you.",
    otroElegido: "The client chose another professional. Thank you for sending your proposal.",
    noRecibe: "This request is no longer taking proposals.",
    privacidad: "The client shares their WhatsApp when they choose a proposal.",
    invitadoTitulo: "Send your proposal",
    invitado: "Sign in with your professional account to send a proposal with price and availability.",
    ingresar: "Sign in",
    crearCuenta: "Create a professional account",
    sinPerfil: "You need a professional profile to send proposals.",
    crearPerfil: "Create a professional profile",
    errorEnviar: "We could not send the proposal. Try again.",
  },
} as const;
type Copy = (typeof COPY)["es"] | (typeof COPY)["en"];

const fmt = (n: number | null, locale: "es" | "en") => (n === null ? "" : agruparMiles(n, { en: ",", es: "." }[locale]));
const digits = (v: string) => v.replace(/\D/g, "").slice(0, 9);

/** What the page's button must say about the form below it. `null`: there is no form on screen. */
export type EstadoPropuesta = "escribiendo" | "enviando" | null;
const ESTADO = "ccr:propuesta-estado", CAMBIAR = "ccr:propuesta-cambiar";
let estadoPropuesta: EstadoPropuesta = null;
const ponerEstado = (nuevo: EstadoPropuesta) => { if (nuevo === estadoPropuesta) return; estadoPropuesta = nuevo; window.dispatchEvent(new Event(ESTADO)); };
export function useEstadoPropuesta(): EstadoPropuesta {
  return useSyncExternalStore((avisar) => { window.addEventListener(ESTADO, avisar); return () => window.removeEventListener(ESTADO, avisar); }, () => estadoPropuesta, () => null);
}

/** ONE SEND BUTTON (owner 2026-12-23: «Enviar propuesta» was there twice): the page's own button, always in view, sends and
 *  changes the proposal; the form has none. With `enviar`: a form already written or on screen is sent (or says what is
 *  missing); one further down is brought into view; a proposal already sent opens to be changed. */
export function irAPropuesta({ enviar = false }: { enviar?: boolean } = {}): boolean {
  const el = document.getElementById("propuesta");
  if (!el) return false;
  const escrita = enviar ? el.querySelector<HTMLFormElement>("form[data-proposal-form][data-proposal-written]") : null;
  const formulario = el.querySelector<HTMLFormElement>("form[data-proposal-form]");
  const aLaVista = !!formulario && formulario.getBoundingClientRect().top < window.innerHeight / 2;
  if (enviar && (escrita || aLaVista)) { formulario!.requestSubmit(); return true; }
  if (enviar && !formulario) window.dispatchEvent(new Event(CAMBIAR));
  el.scrollIntoView({ behavior: "smooth", block: "start" });
  el.querySelector<HTMLElement>("[data-proposal-first]")?.focus({ preventScroll: true });
  return true;
}

export function SolicitudPropuestas({ vista, parte }: { vista: SolicitudVista; parte: "detalles" | "propuestas" }) {
  const locale = useLocale() === "en" ? "en" : "es";
  const t = COPY[locale];
  if (parte === "propuestas") {
    return (
      <div className="mt-7" data-solicitud-propuestas data-viewer={vista.viewer}>
        {vista.viewer === "owner" ? <Comparar vista={vista} t={t} locale={locale} /> : <ParaProfesional vista={vista} t={t} locale={locale} />}
      </div>
    );
  }
  return (
    <div className="mt-6" data-solicitud-guiada>
      {(vista.answers.length > 0 || vista.photoCount > 0) && (
        <section data-solicitud-detalles>
          {vista.answers.length > 0 && (
            <>
              <h3 className="text-lg font-bold text-[#162543]">{t.detalles}</h3>
              {/* Label and value, one row each, divided by a hairline (2026-12-10: was a box per answer). */}
              <dl className="mt-2 divide-y divide-[#eef2f6] border-y border-[#eef2f6]">
                {vista.answers.map((row) => (
                  <div key={row.id} className="min-w-0 py-3">
                    <dt className="text-[13px] text-[#68778d]">{row.label}</dt>
                    <dd className="mt-0.5 break-words text-[15px] font-semibold text-[#162543] [overflow-wrap:anywhere]">{row.value}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          {vista.photos.length > 0 ? (
            <div className="mt-5" data-solicitud-fotos>
              <h3 className="text-lg font-bold text-[#162543]">{t.fotos}</h3>
              <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                {vista.photos.map((url) => (
                  <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="block aspect-square overflow-hidden rounded-xl bg-[#eef2f6]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />
                  </a>
                ))}
              </div>
            </div>
          ) : vista.photoCount > 0 ? (
            <p className="mt-4 text-sm text-[#52627a]">{t.fotosPrivadas(vista.photoCount)}</p>
          ) : null}
        </section>
      )}
    </div>
  );
}

function Estrellas({ p, t }: { p: ProposalView; t: Copy }) {
  if (p.reviewCount <= 0) return <span className="text-[13px] text-[#68778d]">{t.sinResenas}</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-[13px] font-semibold text-[#162543]">
      <Star className="h-3.5 w-3.5 fill-[#f5a623] text-[#f5a623]" aria-hidden />
      {p.rating.toFixed(1)} <span className="font-normal text-[#68778d]">({t.resenas(p.reviewCount)})</span>
    </span>
  );
}

function Comparar({ vista, t, locale }: { vista: SolicitudVista; t: Copy; locale: "es" | "en" }) {
  const router = useRouter();
  const { dialogNode, confirm, showMessage } = useAppDialog();
  const [eligiendo, setEligiendo] = useState<string | null>(null);
  const lista = vista.proposals ?? [];
  const abierta = vista.status === "open";
  const elegida = lista.find((p) => p.status === "accepted") ?? null;

  async function elegir(p: ProposalView) {
    const ok = await confirm({ title: t.confirmarTitulo(p.proName), description: t.confirmarTexto, confirmLabel: t.confirmar, cancelLabel: t.cancelar });
    if (!ok) return;
    setEligiendo(p.id);
    try {
      const res = await fetch("/api/projects/proposals", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ proposalId: p.id, action: "choose" }) });
      const data = (await res.json().catch(() => ({}))) as { conversationId?: string | null; whatsappHref?: string | null; error?: string; code?: string };
      if (!res.ok) { await showMessage({ title: p.proName, description: data.code === "cerrada" ? t.cerrada : data.error || t.errorElegir }); router.refresh(); return; }
      // Elegir abre la conversación con ese profesional (o su WhatsApp si no hay chat).
      if (data.conversationId) { router.push(withBar(`/mensajes?conversation=${encodeURIComponent(data.conversationId)}`)); return; }
      if (data.whatsappHref) window.open(data.whatsappHref, "_blank", "noopener,noreferrer");
      router.refresh();
    } finally {
      setEligiendo(null);
    }
  }

  return (
    <section id="propuestas" data-propuestas data-propuestas-count={lista.length}>
      {elegida && <Elegido p={elegida} projectId={vista.projectId} title={vista.title} t={t} locale={locale} />}
      <h3 className="text-lg font-bold text-[#162543]">{t.propuestas(lista.length)}</h3>
      {lista.length === 0 ? (
        <p className="mt-2 text-sm text-[#52627a]">{abierta ? t.sinPropuestas : t.cerrada}</p>
      ) : (
        <>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2" data-propuestas-lista>
            {lista.map((p) => (
              <li key={p.id} data-propuesta={p.id} data-propuesta-estado={p.status} className={cn("flex min-w-0 flex-col rounded-2xl border bg-white p-4", p.status === "accepted" ? "border-[#0f7a4a]" : "border-[#e5e7eb]", p.status === "declined" && "opacity-75")}>
                <div className="flex min-w-0 items-start gap-3">
                  {p.proAvatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.proAvatar} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover" />
                  ) : (
                    <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#eaf7fc] font-extrabold text-[#0089bb]">{p.proName.slice(0, 1).toUpperCase()}</span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-extrabold text-[#162543]">{p.proName}</p>
                    <Estrellas p={p} t={t} />
                  </div>
                  {p.status !== "pending" && (
                    <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-bold", p.status === "accepted" ? "bg-[#e7f6ee] text-[#0f7a4a]" : "bg-[#f1f5f9] text-[#52627a]")}>{p.status === "accepted" ? t.elegido : t.noElegido}</span>
                  )}
                </div>
                <p className="mt-3 break-words text-xl font-extrabold text-[#007fae]" data-propuesta-precio>{proposalPriceLabel({ price: p.price, price_max: p.priceMax, needs_visit: p.needsVisit }, locale)}</p>
                {p.startWhen && <p className="mt-1 break-words text-sm text-[#43536b]"><span className="font-semibold text-[#162543]">{t.empieza}: </span>{startWhenLabel(p.startWhen, locale)}</p>}
                <p className="mt-2 whitespace-pre-line break-words text-sm leading-6 text-[#43536b]">{p.message}</p>
                {p.workPhotos.length > 0 && (
                  <div className="mt-3">
                    <p className="text-xs font-bold text-[#7a899d]">{t.trabajos}</p>
                    <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                      {p.workPhotos.map((url) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={url} src={url} alt="" loading="lazy" className="aspect-square w-full rounded-lg bg-[#eef2f6] object-cover" />
                      ))}
                    </div>
                  </div>
                )}
                <div className="mt-auto flex flex-col gap-2 pt-4">
                  {abierta && p.status === "pending" && (
                    <Button type="button" size="lg" className="h-11 w-full" loading={eligiendo === p.id} disabled={eligiendo !== null} onClick={() => void elegir(p)} data-elegir-propuesta>
                      <span className="break-words">{t.elegir}</span>
                    </Button>
                  )}
                  {p.proSlug && <Link href={`/profesionales/${p.proSlug}`} className="inline-flex min-h-10 items-center justify-center rounded-full border border-[#b9d9e8] px-4 text-sm font-bold text-[#007fae] hover:bg-[#f1f9fc]">{t.verPerfil}</Link>}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {dialogNode}
    </section>
  );
}

/** Después de elegir: con quién sigue y por dónde. */
function Elegido({ p, projectId, title, t, locale }: { p: ProposalView; projectId: string; title: string; t: Copy; locale: "es" | "en" }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"chat" | "wa" | null>(null);
  async function chat() {
    setBusy("chat");
    try {
      const res = await fetch("/api/direct-chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ professionalId: p.professionalId, projectId, openConversation: true }) });
      const data = (await res.json().catch(() => ({}))) as { conversationId?: string };
      if (data.conversationId) router.push(withBar(`/mensajes?conversation=${encodeURIComponent(data.conversationId)}`));
    } finally { setBusy(null); }
  }
  async function wa() {
    setBusy("wa");
    try {
      const res = await fetch("/api/contact/whatsapp-link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ proposalId: p.id, contextTitle: title, locale }) });
      const data = (await res.json().catch(() => ({}))) as { href?: string };
      if (data.href) window.open(data.href, "_blank", "noopener,noreferrer");
    } finally { setBusy(null); }
  }
  return (
    <div data-propuesta-elegida className="mb-5 rounded-2xl border border-[#bfe5d0] bg-[#f1faf5] p-4">
      <p className="flex items-start gap-2 break-words font-extrabold text-[#0f5f3a]"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />{t.eligio(p.proName)}</p>
      <p className="mt-1 text-sm text-[#2f5d46]">{t.eligioTexto}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Button type="button" size="lg" className="h-11 w-full" loading={busy === "chat"} disabled={busy !== null} onClick={() => void chat()}><MessageSquare className="h-4 w-4" aria-hidden />{t.abrirChat}</Button>
        <Button type="button" size="lg" variant="whatsapp" className="h-11 w-full" loading={busy === "wa"} disabled={busy !== null} onClick={() => void wa()}><WhatsAppLogo />{t.whatsapp}</Button>
      </div>
    </div>
  );
}

function ParaProfesional({ vista, t, locale }: { vista: SolicitudVista; t: Copy; locale: "es" | "en" }) {
  const own = vista.own ?? null;
  const [editando, setEditando] = useState(!own);
  const abierta = vista.status === "open";
  const ref = useRef<HTMLElement>(null);
  const pathname = usePathname();
  useEffect(() => {
    const cambiar = () => setEditando(true);
    window.addEventListener(CAMBIAR, cambiar);
    return () => window.removeEventListener(CAMBIAR, cambiar);
  }, []);
  useEffect(() => { if (vista.openForm) requestAnimationFrame(() => irAPropuesta()); }, [vista.openForm]);

  let cuerpo: React.ReactNode;
  if (vista.viewer === "guest") {
    const volver = `?redirect=${encodeURIComponent(pathname ?? "/solicitudes")}`;
    cuerpo = (
      <div className="border-t border-[#e5e7eb] pt-6">
        <h3 className="text-lg font-bold text-[#162543]">{t.invitadoTitulo}</h3>
        <p className="mt-1 text-sm text-[#52627a]">{t.invitado}</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <Link data-proposal-first href={`/login${volver}`} className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#009FD9] px-4 text-sm font-bold text-white hover:bg-[#0089bb]">{t.ingresar}</Link>
          <Link href={`/registro/profesional${volver}`} className="inline-flex min-h-11 items-center justify-center rounded-full border border-[#d6dde5] px-4 text-center text-sm font-bold text-[#162543] hover:bg-[#f8fafc]">{t.crearCuenta}</Link>
        </div>
      </div>
    );
  } else if (vista.viewer === "user") {
    cuerpo = (
      <div className="border-t border-[#e5e7eb] pt-6">
        <p className="text-sm text-[#52627a]">{t.sinPerfil}</p>
        <Link data-proposal-first href="/registro/profesional" className="mt-3 inline-flex min-h-11 items-center justify-center rounded-full border border-[#b9d9e8] px-5 text-sm font-bold text-[#007fae] hover:bg-[#f1f9fc]">{t.crearPerfil}</Link>
      </div>
    );
  } else if (own && vista.status === "cancelled") {
    cuerpo = <p className="border-t border-[#e5e7eb] pt-6 text-[15px] text-[#43536b]" data-propuesta-cerrada>{t.cerrada}</p>;
  } else if (own?.status === "accepted") {
    cuerpo = <LeEligieron projectId={vista.projectId} t={t} />;
  } else if (own?.status === "declined" || (!abierta && own)) {
    cuerpo = <p className="border-t border-[#e5e7eb] pt-6 text-[15px] text-[#43536b]" data-propuesta-cerrada>{t.otroElegido}</p>;
  } else if (!abierta) {
    cuerpo = <p className="border-t border-[#e5e7eb] pt-6 text-[15px] text-[#43536b]">{t.noRecibe}</p>;
  } else if (own && !editando) {
    cuerpo = (
      <div className="border-t border-[#e5e7eb] pt-6" data-propuesta-propia>
        <h3 className="text-lg font-bold text-[#162543]">{t.suPropuesta}</h3>
        <p className="mt-2 break-words text-xl font-extrabold text-[#007fae]">{proposalPriceLabel({ price: own.price, price_max: own.priceMax, needs_visit: own.needsVisit }, locale)}</p>
        {own.startWhen && <p className="mt-1 text-sm text-[#43536b]"><span className="font-semibold text-[#162543]">{t.empieza}: </span>{startWhenLabel(own.startWhen, locale)}</p>}
        <p className="mt-2 whitespace-pre-line break-words text-sm text-[#43536b]">{own.message}</p>
        <p className="mt-3 text-xs text-[#68778d]">{t.esperando}</p>
      </div>
    );
  } else {
    cuerpo = <FormularioPropuesta projectId={vista.projectId} own={own} t={t} onDone={() => setEditando(false)} />;
  }
  return <section id="propuesta" ref={ref} className="scroll-mt-24" data-propuesta-profesional>{cuerpo}</section>;
}

function LeEligieron({ projectId, t }: { projectId: string; t: Copy }) {
  const [busy, setBusy] = useState(false);
  const { dialogNode, showMessage } = useAppDialog();
  async function abrir() {
    setBusy(true);
    try {
      const res = await fetch("/api/contact/project-lead", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId }) });
      const data = (await res.json().catch(() => ({}))) as { href?: string; error?: string };
      if (!res.ok || !data.href) { await showMessage({ title: t.whatsapp, description: data.error || t.privacidad }); return; }
      window.open(data.href, "_blank", "noopener,noreferrer");
    } finally { setBusy(false); }
  }
  return (
    <div className="rounded-2xl border border-[#bfe5d0] bg-[#f1faf5] p-5" data-le-eligieron>
      <p className="flex items-start gap-2 break-words font-extrabold text-[#0f5f3a]"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />{t.leEligieron}</p>
      <p className="mt-1 text-sm text-[#2f5d46]">{t.leEligieronTexto}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Button type="button" size="lg" variant="whatsapp" className="h-11 w-full" data-proposal-first loading={busy} onClick={() => void abrir()}><WhatsAppLogo />{t.whatsapp}</Button>
        <Link href="/mensajes" className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-[#b9d9e8] px-4 text-sm font-bold text-[#007fae] hover:bg-[#f1f9fc]"><MessageSquare className="h-4 w-4" aria-hidden />{t.abrirChat}</Link>
      </div>
      {dialogNode}
    </div>
  );
}

function FormularioPropuesta({ projectId, own, t, onDone }: { projectId: string; own: ProposalView | null; t: Copy; onDone: () => void }) {
  const router = useRouter();
  const locale = useLocale() === "en" ? "en" : "es";
  const [modo, setModo] = useState<"price" | "range" | "visit">(own?.needsVisit ? "visit" : own?.priceMax ? "range" : "price");
  const [precio, setPrecio] = useState(own?.price ? String(own.price) : "");
  const [maximo, setMaximo] = useState(own?.priceMax ? String(own.priceMax) : "");
  const [cuando, setCuando] = useState<StartWhen | "">((own?.startWhen as StartWhen) ?? "");
  const [mensaje, setMensaje] = useState(own?.message ?? "");
  const [error, setError] = useState<{ field?: string; text: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const avisoRef = useRef<HTMLParagraphElement>(null);
  const input = "h-12 w-full rounded-xl border border-[#e5e7eb] bg-white px-4 text-[15px] text-[#162543] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#009FD9] aria-[invalid=true]:border-red-400";

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando) return;
    setError(null);
    setEnviando(true);
    try {
      const res = await fetch("/api/projects/proposals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, mode: modo, price: precio ? Number(precio) : null, priceMax: maximo ? Number(maximo) : null, startWhen: cuando, message: mensaje }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; field?: string };
      if (!res.ok) { setError({ field: data.field, text: data.error || t.errorEnviar }); return; }
      avisarMomentoDeNotificacion("mensaje");
      onDone();
      router.refresh();
    } catch {
      setError({ text: t.errorEnviar });
    } finally {
      setEnviando(false);
    }
  }

  useEffect(() => { ponerEstado(enviando ? "enviando" : "escribiendo"); }, [enviando]);
  useEffect(() => () => ponerEstado(null), []);
  // El botón fijo de la ficha puede enviar desde cualquier altura: el aviso de lo que falta se trae a la vista.
  useEffect(() => { if (error) avisoRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [error]);
  const escrita = precio !== (own?.price ? String(own.price) : "") || maximo !== (own?.priceMax ? String(own.priceMax) : "")
    || cuando !== (own?.startWhen ?? "") || mensaje !== (own?.message ?? "");

  return (
    <form noValidate onSubmit={enviar} className="border-t border-[#e5e7eb] pt-6" data-proposal-form data-proposal-written={escrita || undefined}>
      <h3 className="text-lg font-bold text-[#162543]">{own ? t.cambiar : t.enviarTitulo}</h3>
      <p className="mt-1 text-xs text-[#68778d]">{t.privacidad}</p>
      <fieldset className="mt-4">
        <div data-proposal-first tabIndex={-1} className="outline-none">
          <SelectMenu id="proposal-mode" campo="proposal-mode" label={t.precio} value={modo} onChange={(v) => setModo(v as typeof modo)}
            options={[{ value: "price", label: t.fijo }, { value: "range", label: t.rango }, { value: "visit", label: t.visitar }]} />
        </div>
        {modo !== "visit" && (
          <div className={cn("mt-3 grid gap-3", modo === "range" && "sm:grid-cols-2")}>
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-[#43536b]">{modo === "range" ? t.minimo : t.monto}</span>
              <input inputMode="numeric" autoComplete="off" name="price" value={fmt(precio ? Number(precio) : null, locale)} onChange={(e) => setPrecio(digits(e.target.value))} aria-invalid={error?.field === "price"} className={input} placeholder={fmt(25000, locale)} />
            </label>
            {modo === "range" && (
              <label className="block">
                <span className="mb-1 block text-sm font-semibold text-[#43536b]">{t.maximo}</span>
                <input inputMode="numeric" autoComplete="off" name="priceMax" value={fmt(maximo ? Number(maximo) : null, locale)} onChange={(e) => setMaximo(digits(e.target.value))} aria-invalid={error?.field === "priceMax"} className={input} placeholder={fmt(40000, locale)} />
              </label>
            )}
          </div>
        )}
      </fieldset>
      <SelectMenu className="mt-5" id="start-when" campo="start-when" label={t.cuando} placeholder={t.elija} value={cuando} onChange={(v) => setCuando(v as StartWhen)}
        options={START_WHEN.map((id) => ({ value: id, label: startWhenLabel(id, locale) }))} />
      <label className="mt-5 block">
        <span className="mb-1 block text-[15px] font-semibold text-[#162543]">{t.mensaje}</span>
        <span className="mb-2 block text-xs text-[#68778d]">{t.mensajeAyuda}</span>
        <textarea name="message" value={mensaje} onChange={(e) => setMensaje(e.target.value.slice(0, PROPOSAL_MESSAGE_MAX))} maxLength={PROPOSAL_MESSAGE_MAX} aria-invalid={error?.field === "message"} className="min-h-[112px] w-full resize-none break-words rounded-xl border border-[#e5e7eb] bg-white px-4 py-3 text-[15px] text-[#162543] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#009FD9] aria-[invalid=true]:border-red-400" />
      </label>
      {error && <p ref={avisoRef} role="alert" data-proposal-error className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-700">{error.text}</p>}
    </form>
  );
}

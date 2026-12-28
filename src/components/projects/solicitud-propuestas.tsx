"use client";

import { FotosEnGrande } from "@/components/ui/fotos-en-grande";
import { withBar } from "@/components/layout/tap-feedback";
import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { CheckCircle2, MessageSquare, Star } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { WhatsAppLogo } from "@/components/ui/whatsapp-logo";
import { useAppDialog } from "@/hooks/use-app-dialog";
import { usePathname } from "next/navigation";
import { proposalPriceLabel, startWhenLabel } from "@/lib/projects/guided-questions";
import { olvidarPropuesta, useVistaConPropuesta } from "@/lib/projects/propuestas-enviadas";
import { recibePropuesta, type CanalDeElegida, type ProposalView, type SolicitudVista } from "@/lib/projects/solicitud-view";
import { CotizarSolicitud } from "@/components/projects/cotizar-solicitud";
import { propuestaConCotizacion } from "@/lib/projects/cotizar-solicitud";
import { EnviarPropuesta } from "@/components/projects/enviar-propuesta";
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
    eligioOtro: "Si no se ponen de acuerdo, puede elegir a otro en la lista de abajo, sin cerrar la solicitud.",
    abrirChat: "Abrir conversación",
    preguntar: "Preguntar",
    errorChat: "No pudimos abrir la conversación. Intente de nuevo.",
    elegirOtro: "Elegir a este en su lugar",
    otroTexto: (n: string) => `Ahora sigue con ${n}. Si cambia, ${n} ya no podrá ver su WhatsApp, se lo compartiremos a este profesional y les avisaremos a los dos. La solicitud no se cierra.`,
    yaNoDisponible: "Este profesional ya no está disponible en ContrataCR.",
    whatsapp: "WhatsApp",
    soloMensajes: "Coordinen los detalles por Mensajes.",
    sinWhatsapp: "No pudimos abrir el WhatsApp de este profesional. Escríbale por Mensajes.",
    errorElegir: "No pudimos elegir esta propuesta. Intente de nuevo.",
    cerrada: "Esta solicitud ya se cerró.",
    // profesional
    suPropuesta: "Su propuesta",
    esperando: "El cliente todavía no elige. Le avisamos cuando lo haga.",
    respaldoEspera: "El cliente todavía no elige. Si no le contesta en 3 días, podrá escribirle por WhatsApp.",
    respaldoPuede: "El cliente no ha contestado su propuesta. Ya puede escribirle por WhatsApp.",
    retirar: "Retirar propuesta",
    retirarTitulo: "¿Retirar su propuesta?",
    retirarTexto: "El cliente ya no la verá y le avisaremos. Mientras la solicitud siga abierta, puede enviar otra.",
    errorRetirar: "No pudimos retirar la propuesta. Intente de nuevo.",
    retirada: "Usted retiró su propuesta. Mientras la solicitud siga abierta, puede enviar otra.",
    retiradaCerrada: "Usted retiró su propuesta.",
    leEligieron: "El cliente le eligió",
    leEligieronTexto: "Ya puede escribirle. Su WhatsApp queda disponible solo para usted.",
    otroElegido: "El cliente eligió a otro profesional. Gracias por enviar su propuesta.",
    noRecibe: "Esta solicitud ya no recibe propuestas.",
    sinPermiso: "Usted no puede enviar una propuesta a esta solicitud.",
    privacidad: "El cliente comparte su WhatsApp cuando elige una propuesta.",
    invitadoTitulo: "Envíe su propuesta",
    invitado: "Entre con su cuenta profesional para enviar una propuesta con precio y disponibilidad.",
    ingresar: "Ingresar",
    crearCuenta: "Crear cuenta profesional",
    sinPerfil: "Para enviar propuestas necesita un perfil profesional.",
    crearPerfil: "Crear perfil profesional",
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
    eligioOtro: "If you do not reach an agreement, you can choose someone else in the list below, without closing the request.",
    abrirChat: "Open conversation",
    preguntar: "Ask a question",
    errorChat: "We could not open the conversation. Try again.",
    elegirOtro: "Choose this one instead",
    otroTexto: (n: string) => `You are going on with ${n} now. If you change, ${n} will no longer see your WhatsApp, we will share it with this professional and let both of them know. The request does not close.`,
    yaNoDisponible: "This professional is no longer available on ContrataCR.",
    whatsapp: "WhatsApp",
    soloMensajes: "Coordinate the details in Messages.",
    sinWhatsapp: "We could not open this professional's WhatsApp. Message them in Messages.",
    errorElegir: "We could not choose this proposal. Try again.",
    cerrada: "This request is already closed.",
    suPropuesta: "Your proposal",
    esperando: "The client has not chosen yet. We will let you know when they do.",
    respaldoEspera: "The client has not chosen yet. If they don't answer you in 3 days, you can write to them by WhatsApp.",
    respaldoPuede: "The client has not answered your proposal. You can now write to them by WhatsApp.",
    retirar: "Withdraw proposal",
    retirarTitulo: "Withdraw your proposal?",
    retirarTexto: "The client will no longer see it and we will let them know. While the request is open, you can send another one.",
    errorRetirar: "We could not withdraw the proposal. Try again.",
    retirada: "You withdrew your proposal. While the request is open, you can send another one.",
    retiradaCerrada: "You withdrew your proposal.",
    leEligieron: "The client chose you",
    leEligieronTexto: "You can message them now. Their WhatsApp is available only to you.",
    otroElegido: "The client chose another professional. Thank you for sending your proposal.",
    noRecibe: "This request is no longer taking proposals.",
    sinPermiso: "You cannot send a proposal to this request.",
    privacidad: "The client shares their WhatsApp when they choose a proposal.",
    invitadoTitulo: "Send your proposal",
    invitado: "Sign in with your professional account to send a proposal with price and availability.",
    ingresar: "Sign in",
    crearCuenta: "Create a professional account",
    sinPerfil: "You need a professional profile to send proposals.",
    crearPerfil: "Create a professional profile",
  },
} as const;
type Copy = (typeof COPY)["es"] | (typeof COPY)["en"];

const ABRIR = "ccr:propuesta-abrir";

/** The conversation of the two about this request, the same one for whoever opens it. */
async function abrirConversacion(professionalId: string, projectId: string): Promise<{ ruta?: string; error?: string }> {
  try {
    const res = await fetch("/api/direct-chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ professionalId, projectId, openConversation: true }) });
    const data = (await res.json().catch(() => ({}))) as { conversationId?: string; error?: string };
    return data.conversationId ? { ruta: withBar(`/mensajes?conversation=${encodeURIComponent(data.conversationId)}`) } : { error: data.error };
  } catch { return {}; }
}

/** ONE BUTTON (owner 2026-12-23): the page's own «Enviar propuesta», always in view, opens the window step by step. Who still
 *  needs an account goes to that block instead. */
export function irAPropuesta(): boolean {
  const el = document.getElementById("propuesta");
  if (!el) return false;
  if (el.hasAttribute("data-puede-proponer")) { window.dispatchEvent(new Event(ABRIR)); return true; }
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
              <FotosEnGrande fotos={vista.photos.map((url) => ({ url }))} titulo={t.fotos} className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5" tileClassName="block aspect-square rounded-xl bg-[#eef2f6]" />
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
  // Already chosen, with the request still going: somebody else can take the place.
  const puedeCambiar = vista.status === "in_progress" && !!elegida;
  const [preguntando, setPreguntando] = useState<string | null>(null);
  const ocupado = eligiendo !== null || preguntando !== null;

  async function preguntar(p: ProposalView) {
    setPreguntando(p.id);
    const { ruta, error } = await abrirConversacion(p.professionalId, vista.projectId);
    setPreguntando(null);
    if (ruta) router.push(ruta); else await showMessage({ title: p.proName, description: error || t.errorChat });
  }

  async function elegir(p: ProposalView) {
    const { confirmed } = await confirm({ title: t.confirmarTitulo(p.proName), description: puedeCambiar && elegida ? t.otroTexto(elegida.proName) : t.confirmarTexto, confirmLabel: t.confirmar, cancelLabel: t.cancelar });
    if (!confirmed) return;
    setEligiendo(p.id);
    try {
      const res = await fetch("/api/projects/proposals", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ proposalId: p.id, action: "choose", ...(puedeCambiar && elegida ? { insteadOf: elegida.professionalId } : {}) }) });
      const data = (await res.json().catch(() => ({}))) as { conversationId?: string | null; whatsappHref?: string | null; canal?: CanalDeElegida; error?: string; code?: string };
      if (!res.ok) { await showMessage({ title: p.proName, description: data.code === "cerrada" ? t.cerrada : data.error || t.errorElegir }); router.refresh(); return; }
      // One of the two only uses the web: the request stays here, with WhatsApp as the first button of whoever was chosen.
      if (data.canal === "whatsapp" && data.whatsappHref) { router.refresh(); document.getElementById("propuestas")?.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
      // Elegir abre la conversación con ese profesional (o su WhatsApp si no hay chat).
      if (data.conversationId) { router.push(withBar(`/mensajes?conversation=${encodeURIComponent(data.conversationId)}`)); return; }
      if (data.whatsappHref) window.open(data.whatsappHref, "_blank", "noopener,noreferrer");
      router.refresh();
    } finally {
      setEligiendo(null);
    }
  }

  return (
    <section id="propuestas" className="scroll-mt-24" data-propuestas data-propuestas-count={lista.length}>
      {elegida && <Elegido p={elegida} projectId={vista.projectId} title={vista.title} canal={vista.canal} hayOtros={puedeCambiar && lista.some((p) => p.status === "declined" && !p.unavailable)} t={t} locale={locale} />}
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
                <p className="ccr-justificado mt-2 whitespace-pre-line break-words text-sm leading-6 text-[#43536b]">{p.message}</p>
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
                  {p.unavailable && p.status !== "accepted" && <p data-propuesta-no-disponible className="text-sm text-[#52627a]">{t.yaNoDisponible}</p>}
                  {!p.unavailable && ((abierta && p.status === "pending") || (puedeCambiar && p.status === "declined")) && (
                    <Button type="button" size="lg" variant={puedeCambiar ? "outline" : undefined} className="h-auto min-h-11 w-full whitespace-normal py-2" loading={eligiendo === p.id} disabled={ocupado} onClick={() => void elegir(p)} data-elegir-propuesta={puedeCambiar ? "otro" : ""}>
                      <span className="break-words">{puedeCambiar ? t.elegirOtro : t.elegir}</span>
                    </Button>
                  )}
                  {!p.unavailable && abierta && p.status === "pending" && (
                    <Button type="button" size="lg" variant="outline" className="h-11 w-full" loading={preguntando === p.id} disabled={ocupado} onClick={() => void preguntar(p)} data-preguntar-propuesta>
                      <MessageSquare className="h-4 w-4" aria-hidden />{t.preguntar}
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
function Elegido({ p, projectId, title, canal, hayOtros, t, locale }: { p: ProposalView; projectId: string; title: string; canal?: CanalDeElegida; hayOtros: boolean; t: Copy; locale: "es" | "en" }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"chat" | "wa" | null>(null);
  const { dialogNode, showMessage } = useAppDialog();
  async function chat() {
    setBusy("chat");
    const { ruta, error } = await abrirConversacion(p.professionalId, projectId);
    setBusy(null);
    if (ruta) router.push(ruta); else await showMessage({ title: p.proName, description: error || t.errorChat });
  }
  async function wa() {
    setBusy("wa");
    try {
      const res = await fetch("/api/contact/whatsapp-link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ proposalId: p.id, contextTitle: title, locale }) });
      const data = (await res.json().catch(() => ({}))) as { href?: string; error?: string };
      if (!res.ok || !data.href) { await showMessage({ title: p.proName, description: data.error || t.sinWhatsapp }); return; }
      window.open(data.href, "_blank", "noopener,noreferrer");
    } catch {
      await showMessage({ title: p.proName, description: t.sinWhatsapp });
    } finally { setBusy(null); }
  }
  // WhatsApp first only when the server says so; the second one is drawn without fill.
  const primeroWhatsapp = canal === "whatsapp", conWhatsapp = canal !== "solo_mensajes";
  return (
    <div data-propuesta-elegida data-canal={canal} className="mb-5 rounded-2xl border border-[#bfe5d0] bg-[#f1faf5] p-4">
      <p className="flex items-start gap-2 break-words font-extrabold text-[#0f5f3a]"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />{t.eligio(p.proName)}</p>
      <p className="mt-1 text-sm text-[#2f5d46]">{conWhatsapp ? t.eligioTexto : t.soloMensajes}{hayOtros ? ` ${t.eligioOtro}` : ""}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Button type="button" size="lg" variant={primeroWhatsapp ? "outline" : undefined} className={cn("h-11 w-full", primeroWhatsapp && "order-2")} loading={busy === "chat"} disabled={busy !== null} onClick={() => void chat()}><MessageSquare className="h-4 w-4" aria-hidden />{t.abrirChat}</Button>
        {conWhatsapp && <Button type="button" size="lg" variant="whatsapp" className="h-11 w-full" loading={busy === "wa"} disabled={busy !== null} onClick={() => void wa()}><WhatsAppLogo />{t.whatsapp}</Button>}
      </div>
      {dialogNode}
    </div>
  );
}

function ParaProfesional({ vista: delServidor, t, locale }: { vista: SolicitudVista; t: Copy; locale: "es" | "en" }) {
  const vista = useVistaConPropuesta(delServidor);
  const own = vista.own ?? null;
  const router = useRouter();
  const { dialogNode, confirm, showMessage } = useAppDialog();
  const [retirando, setRetirando] = useState(false);
  async function retirar(propuesta: ProposalView) {
    const { confirmed } = await confirm({ title: t.retirarTitulo, description: t.retirarTexto, confirmLabel: t.retirar, cancelLabel: t.cancelar });
    if (!confirmed) return;
    setRetirando(true);
    try {
      const res = await fetch("/api/projects/proposals", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ proposalId: propuesta.id, action: "withdraw" }) });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) await showMessage({ title: t.retirar, description: data.error || t.errorRetirar });
      else olvidarPropuesta(vista.projectId);
      router.refresh();
    } catch {
      await showMessage({ title: t.retirar, description: t.errorRetirar });
    } finally { setRetirando(false); }
  }
  const [abierta, setAbierta] = useState(false);
  const [sugerida, setSugerida] = useState<{ precio: string; mensaje: string } | null>(null);
  const recibe = vista.viewer === "pro" && recibePropuesta(vista);
  const pathname = usePathname();
  useEffect(() => {
    if (!recibe) return;
    const abrir = () => setAbierta(true);
    window.addEventListener(ABRIR, abrir);
    return () => window.removeEventListener(ABRIR, abrir);
  }, [recibe]);
  // From the card in Mensajes or the board (?propuesta=1): the window opens once, and the address does not open it again.
  const llegaAbriendo = recibe && !!vista.openForm;
  useEffect(() => {
    if (!llegaAbriendo) return;
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      if (url.searchParams.get("propuesta") !== "1") return;
      url.searchParams.delete("propuesta");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      setAbierta(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [llegaAbriendo]);

  let cuerpo: React.ReactNode = null;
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
        <Link data-proposal-first href={`/registro/profesional?redirect=${encodeURIComponent(pathname ?? "/solicitudes")}`} className="mt-3 inline-flex min-h-11 items-center justify-center rounded-full border border-[#b9d9e8] px-5 text-sm font-bold text-[#007fae] hover:bg-[#f1f9fc]">{t.crearPerfil}</Link>
      </div>
    );
  } else if (own?.status === "withdrawn") {
    cuerpo = <p className="border-t border-[#e5e7eb] pt-6 text-[15px] text-[#43536b]" data-propuesta-retirada>{recibe ? t.retirada : t.retiradaCerrada}</p>;
  } else if (own && vista.status === "cancelled") {
    cuerpo = <p className="border-t border-[#e5e7eb] pt-6 text-[15px] text-[#43536b]" data-propuesta-cerrada>{t.cerrada}</p>;
  } else if (own?.status === "accepted") {
    cuerpo = <LeEligieron projectId={vista.projectId} canal={vista.canal} professionalId={own.professionalId} t={t} />;
  } else if (own?.status === "declined" || (vista.status !== "open" && own)) {
    cuerpo = <p className="border-t border-[#e5e7eb] pt-6 text-[15px] text-[#43536b]" data-propuesta-cerrada>{t.otroElegido}</p>;
  } else if (!recibe) {
    cuerpo = <p className="border-t border-[#e5e7eb] pt-6 text-[15px] text-[#43536b]" data-propuesta-no-recibe>{vista.sinPermiso ? t.sinPermiso : t.noRecibe}</p>;
  } else if (own) {
    cuerpo = (
      <div className="border-t border-[#e5e7eb] pt-6" data-propuesta-propia>
        <h3 className="text-lg font-bold text-[#162543]">{t.suPropuesta}</h3>
        <p className="mt-2 break-words text-xl font-extrabold text-[#007fae]">{proposalPriceLabel({ price: own.price, price_max: own.priceMax, needs_visit: own.needsVisit }, locale)}</p>
        {own.startWhen && <p className="mt-1 text-sm text-[#43536b]"><span className="font-semibold text-[#162543]">{t.empieza}: </span>{startWhenLabel(own.startWhen, locale)}</p>}
        <p className="ccr-justificado mt-2 whitespace-pre-line break-words text-sm text-[#43536b]">{own.message}</p>
        <p className="mt-3 text-xs text-[#68778d]">{vista.respaldo === "puede" ? t.respaldoPuede : vista.respaldo === "espera" ? t.respaldoEspera : t.esperando}</p>
        {vista.respaldo === "puede" && <EscribirAlCliente projectId={vista.projectId} t={t} />}
        {/* The one just sent has no number yet: it arrives with the next reading of the page. */}
        {own.id && <Button type="button" variant="outline" size="lg" className="mt-3 h-11" loading={retirando} disabled={retirando} onClick={() => void retirar(own)} data-retirar-propuesta>{t.retirar}</Button>}
      </div>
    );
  }
  return (
    <section id="propuesta" className="scroll-mt-24" data-propuesta-profesional data-puede-proponer={recibe ? "" : undefined}>
      {cuerpo}
      {vista.viewer === "pro" && !vista.sinPermiso && vista.professionalId && (recibe || (own?.status === "accepted" && vista.status === "in_progress")) && (
        <CotizarSolicitud vista={vista} professionalId={vista.professionalId} alProponer={recibe && (!own || own.status === "withdrawn") ? (q) => { setSugerida(propuestaConCotizacion(q, locale)); setAbierta(true); } : undefined} />
      )}
      {recibe && abierta && <EnviarPropuesta sugerida={sugerida} projectId={vista.projectId} title={vista.title} own={own?.status === "withdrawn" ? null : own} onClose={() => setAbierta(false)} />}
      {dialogNode}
    </section>
  );
}

/** The WhatsApp of the client: the server decides again whether it gives it (/api/contact/project-lead). */
function useWhatsappDelCliente(projectId: string, t: Copy) {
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
  return { busy, abrir, dialogNode, showMessage };
}

/** Three days without an answer, in a request whose client accepted it when they published. */
function EscribirAlCliente({ projectId, t }: { projectId: string; t: Copy }) {
  const { busy, abrir, dialogNode } = useWhatsappDelCliente(projectId, t);
  return (
    <>
      <Button type="button" size="lg" variant="whatsapp" className="mt-3 h-11 w-full sm:w-auto" data-respaldo-whatsapp loading={busy} onClick={() => void abrir()}><WhatsAppLogo />{t.whatsapp}</Button>
      {dialogNode}
    </>
  );
}

function LeEligieron({ projectId, professionalId, canal, t }: { projectId: string; professionalId: string; canal?: CanalDeElegida; t: Copy }) {
  const router = useRouter();
  const { busy, abrir, dialogNode, showMessage } = useWhatsappDelCliente(projectId, t);
  const [abriendo, setAbriendo] = useState(false);
  async function chat() {
    setAbriendo(true);
    const { ruta, error } = await abrirConversacion(professionalId, projectId);
    setAbriendo(false);
    if (ruta) router.push(ruta); else await showMessage({ title: t.abrirChat, description: error || t.errorChat });
  }
  const primeroMensajes = canal === "mensajes" || canal === "solo_mensajes", conWhatsapp = canal !== "solo_mensajes";
  return (
    <div className="rounded-2xl border border-[#bfe5d0] bg-[#f1faf5] p-5" data-le-eligieron data-canal={canal}>
      <p className="flex items-start gap-2 break-words font-extrabold text-[#0f5f3a]"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />{t.leEligieron}</p>
      <p className="mt-1 text-sm text-[#2f5d46]">{conWhatsapp ? t.leEligieronTexto : t.soloMensajes}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {conWhatsapp && <Button type="button" size="lg" variant="whatsapp" className={cn("h-11 w-full", primeroMensajes && "order-2")} data-proposal-first={primeroMensajes ? undefined : ""} loading={busy} disabled={busy || abriendo} onClick={() => void abrir()}><WhatsAppLogo />{t.whatsapp}</Button>}
        <Button type="button" size="lg" variant={primeroMensajes ? undefined : "outline"} className="h-11 w-full" data-proposal-first={primeroMensajes ? "" : undefined} loading={abriendo} disabled={busy || abriendo} onClick={() => void chat()}><MessageSquare className="h-4 w-4" aria-hidden />{t.abrirChat}</Button>
      </div>
      {dialogNode}
    </div>
  );
}

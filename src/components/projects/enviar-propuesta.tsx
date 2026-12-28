"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { SelectMenu } from "@/components/ui/select-menu";
import { ResumenDePasos, TITULO_PASO } from "@/components/ui/formulario-por-pasos";
import { PasosDelFormulario } from "@/components/ui/pasos-en-cabecera";
import { withBar } from "@/components/layout/tap-feedback";
import { caminoDePasos, cerrarYAbrir, usePasosConAtras } from "@/hooks/use-cerrar-con-atras";
import { sendKeys } from "@/lib/direct-chat/llave-de-envio";
import { avisarMomentoDeNotificacion } from "@/lib/push-moment";
import { agruparMiles } from "@/lib/pricing";
import { proposalPriceLabel, PROPOSAL_MESSAGE_MAX, START_WHEN, startWhenLabel, type StartWhen } from "@/lib/projects/guided-questions";
import { guardarAMedias, leerAMedias, olvidarAMedias } from "@/lib/borrador-a-medias";
import { useAuth } from "@/hooks/use-auth";
import { anotarPropuesta } from "@/lib/projects/propuestas-enviadas";
import type { ProposalView } from "@/lib/projects/solicitud-view";
import { cn } from "@/lib/utils";

/**
 * «Enviar propuesta» step by step (owner 2026-12-24), like «Solicitar cotización»: price, when it can start, message and
 * review, one per screen. It reaches the client in Mensajes. What was written stays, also after reloading, until it is sent.
 */
const COPY = {
  es: {
    titulo: "Enviar propuesta",
    cambiar: "Cambiar propuesta",
    precio: "¿Cuánto cobra?",
    tipo: "Tipo de precio",
    fijo: "Precio fijo",
    rango: "Rango",
    visitar: "Necesito visitar para cotizar",
    monto: "Monto en colones",
    minimo: "Desde (colones)",
    maximo: "Hasta (colones)",
    cuando: "¿Cuándo puede empezar?",
    cuandoCorto: "Puede empezar",
    elija: "Elija una opción",
    mensaje: "Mensaje para el cliente",
    mensajeAyuda: "Corto y concreto: qué incluye y qué necesita saber.",
    revisar: "Revise su propuesta",
    precioFila: "Precio",
    mensajeFila: "Mensaje",
    cancelar: "Cancelar",
    atras: "Atrás",
    siguiente: "Siguiente",
    enviar: "Enviar propuesta",
    guardar: "Guardar cambios",
    enviando: "Enviando",
    faltaPrecio: "Escriba el precio en colones.",
    faltaMaximo: "El precio máximo tiene que ser mayor que el mínimo.",
    faltaCuando: "Elija cuándo puede empezar.",
    faltaMensaje: "Escriba un mensaje corto para el cliente.",
    error: "No pudimos enviar la propuesta. Intente de nuevo.",
  },
  en: {
    titulo: "Send a proposal",
    cambiar: "Change proposal",
    precio: "How much do you charge?",
    tipo: "Price type",
    fijo: "Fixed price",
    rango: "Range",
    visitar: "I need to visit to quote",
    monto: "Amount in colones",
    minimo: "From (colones)",
    maximo: "To (colones)",
    cuando: "When can you start?",
    cuandoCorto: "Can start",
    elija: "Choose an option",
    mensaje: "Message for the client",
    mensajeAyuda: "Short and specific: what it includes and what you need to know.",
    revisar: "Review your proposal",
    precioFila: "Price",
    mensajeFila: "Message",
    cancelar: "Cancel",
    atras: "Back",
    siguiente: "Next",
    enviar: "Send proposal",
    guardar: "Save changes",
    enviando: "Sending",
    faltaPrecio: "Enter the price in colones.",
    faltaMaximo: "The maximum price must be higher than the minimum.",
    faltaCuando: "Choose when you can start.",
    faltaMensaje: "Write a short message for the client.",
    error: "We could not send the proposal. Try again.",
  },
} as const;

type Modo = "price" | "range" | "visit";
type Borrador = { modo: Modo; precio: string; maximo: string; cuando: StartWhen | ""; mensaje: string; paso: number };
type Fallo = { field?: string; text: string };

const PASO_DE_CAMPO: Record<string, number> = { price: 0, priceMax: 0, startWhen: 1, message: 2 };
const REVISAR = 3;
const enCurso = new Map<string, Borrador>();
const digits = (v: string) => v.replace(/\D/g, "").slice(0, 9);

export function EnviarPropuesta({ projectId, title, own, sugerida = null, onClose }: {
  projectId: string; title: string; own: ProposalView | null;
  /** From the quote just sent: its price, and a message that names it if nothing was written. */
  sugerida?: { precio: string; mensaje: string } | null;
  onClose: () => void;
}) {
  const locale = useLocale() === "en" ? "en" : "es";
  const t = COPY[locale];
  const router = useRouter();
  const { user } = useAuth();
  const cuenta = user?.id ?? null, clave = `propuesta:${projectId}`;
  const [previo] = useState(() => enCurso.get(projectId) ?? leerAMedias<Borrador>(clave, cuenta) ?? undefined);
  const [modo, setModo] = useState<Modo>(sugerida?.precio ? "price" : previo?.modo ?? (own?.needsVisit ? "visit" : own?.priceMax ? "range" : "price"));
  const [precio, setPrecio] = useState((sugerida?.precio || previo?.precio) ?? (own?.price ? String(own.price) : ""));
  const [maximo, setMaximo] = useState(previo?.maximo ?? (own?.priceMax ? String(own.priceMax) : ""));
  const [cuando, setCuando] = useState<StartWhen | "">(previo?.cuando ?? (own?.startWhen as StartWhen | null | undefined) ?? "");
  const [mensaje, setMensaje] = useState((previo?.mensaje || sugerida?.mensaje) ?? own?.message ?? "");
  const [paso, setPaso] = useState(sugerida ? 0 : previo?.paso ?? 0);
  // «Editar» from the review: once that step is answered, it returns to the review.
  const [editando, setEditando] = useState(false);
  const [error, setError] = useState<Fallo | null>(null);
  const [enviando, setEnviando] = useState(false);
  const avisoRef = useRef<HTMLParagraphElement>(null);
  const terminado = useRef(false);

  useEffect(() => {
    if (terminado.current) return;
    const escrito = { modo, precio, maximo, cuando, mensaje, paso };
    enCurso.set(projectId, escrito);
    guardarAMedias(clave, cuenta, escrito);
  }, [projectId, clave, cuenta, modo, precio, maximo, cuando, mensaje, paso]);
  useEffect(() => { if (error) avisoRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [error]);

  const irA = (n: number, desdeRevisar = false) => { setError(null); setEditando(desdeRevisar); setPaso(n); };
  const soltar = usePasosConAtras({
    camino: caminoDePasos(paso, editando ? REVISAR : undefined),
    alVolver: (n) => { if (n === null) onClose(); else irA(n); },
  });
  const [enTelefono] = useState(() => window.matchMedia("(max-width: 639px)").matches);
  const olvidar = () => { terminado.current = true; enCurso.delete(projectId); olvidarAMedias(clave); };

  /** What is missing in a step, with the same rules and words as the server. */
  function falta(n: number): Fallo | null {
    if (n === 0 && modo !== "visit" && !Number(precio)) return { field: "price", text: t.faltaPrecio };
    if (n === 0 && modo === "range" && Number(maximo) <= Number(precio)) return { field: "priceMax", text: t.faltaMaximo };
    if (n === 1 && !cuando) return { field: "startWhen", text: t.faltaCuando };
    if (n === 2 && mensaje.trim().length < 2) return { field: "message", text: t.faltaMensaje };
    return null;
  }
  const atras = () => irA(editando ? REVISAR : paso - 1);
  function avanzar() {
    const fallo = falta(paso);
    if (fallo) { setError(fallo); return; }
    irA(editando ? REVISAR : paso + 1);
  }
  function mostrar(fallo: Fallo) {
    const n = fallo.field ? PASO_DE_CAMPO[fallo.field] : undefined;
    if (n !== undefined) irA(n, true);
    setError(fallo);
  }

  // The same proposal keeps its key in a retry (docs/infra/envio-una-vez.md); changed, it is another message.
  const [llaves] = useState(() => sendKeys("propuesta", null));
  async function enviar() {
    if (enviando) return;
    const fallo = falta(0) ?? falta(1) ?? falta(2);
    if (fallo) { mostrar(fallo); return; }
    setError(null);
    setEnviando(true);
    try {
      const res = await fetch("/api/projects/proposals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, mode: modo, price: precio ? Number(precio) : null, priceMax: maximo ? Number(maximo) : null, startWhen: cuando, message: mensaje,
          sendKey: llaves.take(projectId, [modo, precio, maximo, cuando, mensaje]) }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; field?: string; conversationId?: string | null };
      if (!res.ok) { mostrar({ field: data.field, text: data.error || t.error }); return; }
      llaves.forget(projectId);
      avisarMomentoDeNotificacion("mensaje");
      olvidar();
      anotarPropuesta(projectId, { price: precio && modo !== "visit" ? Number(precio) : null, priceMax: modo === "range" && maximo ? Number(maximo) : null, needsVisit: modo === "visit", startWhen: cuando || null, message: mensaje.trim() });
      const conversacion = data.conversationId;
      if (!own && conversacion) { soltar(cerrarYAbrir(onClose, () => router.push(withBar(`/mensajes?conversation=${encodeURIComponent(conversacion)}`)))); return; }
      onClose();
      router.refresh();
    } catch {
      setError({ text: t.error });
    } finally {
      setEnviando(false);
    }
  }

  const miles = (v: string) => (v ? agruparMiles(Number(v), { en: ",", es: "." }[locale]) : "");
  const input = "h-12 w-full rounded-xl border border-[#e5e7eb] bg-white px-4 text-[15px] text-[#162543] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#009FD9] aria-[invalid=true]:border-red-400";
  const boton = "h-12 flex-1 max-sm:px-2 sm:min-w-[190px] sm:flex-none sm:px-6";

  return (
    <Modal
      manageFocus
      historial={false}
      open
      onClose={onClose}
      onBack={enTelefono && paso > 0 ? atras : undefined}
      title={own ? t.cambiar : t.titulo}
      subtitle={title}
      size="lg"
      mobilePresentation="fullscreen"
      footer={(
        <div className="flex w-full gap-2 sm:justify-end">
          {paso > 0
            ? <Button type="button" variant="outline" size="lg" onClick={atras} className={cn(boton, "max-sm:hidden")} data-propuesta-atras>{t.atras}</Button>
            : <Button type="button" variant="outline" size="lg" onClick={() => { olvidar(); onClose(); }} className={cn(boton, "max-sm:hidden")}>{t.cancelar}</Button>}
          {paso === REVISAR
            ? <Button type="button" size="lg" className={boton} loading={enviando} disabled={enviando} onClick={() => void enviar()} data-propuesta-enviar>{enviando ? t.enviando : own ? t.guardar : t.enviar}</Button>
            : <Button type="button" size="lg" className={boton} onClick={avanzar} data-propuesta-siguiente>{t.siguiente}</Button>}
        </div>
      )}
    >
      <div className="flex flex-col gap-5" data-proposal-form data-propuesta-paso={paso + 1}>
        <PasosDelFormulario en={locale === "en"} paso={paso + 1} total={REVISAR + 1} />
        {paso === 0 && (
          <div>
            <p className={cn(TITULO_PASO, "mb-3")}>{t.precio}</p>
            <SelectMenu id="proposal-mode" campo="proposal-mode" label={t.tipo} value={modo} onChange={(v) => { setError(null); setModo(v as Modo); }}
              options={[{ value: "price", label: t.fijo }, { value: "range", label: t.rango }, { value: "visit", label: t.visitar }]} />
            {modo !== "visit" && (
              <div className={cn("mt-4 grid gap-4", modo === "range" && "sm:grid-cols-2")}>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium text-[#374151]">{modo === "range" ? t.minimo : t.monto}</span>
                  <input inputMode="numeric" autoComplete="off" name="price" value={miles(precio)} onChange={(e) => setPrecio(digits(e.target.value))} aria-invalid={error?.field === "price"} className={input} placeholder={miles("25000")} />
                </label>
                {modo === "range" && (
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-medium text-[#374151]">{t.maximo}</span>
                    <input inputMode="numeric" autoComplete="off" name="priceMax" value={miles(maximo)} onChange={(e) => setMaximo(digits(e.target.value))} aria-invalid={error?.field === "priceMax"} className={input} placeholder={miles("40000")} />
                  </label>
                )}
              </div>
            )}
          </div>
        )}
        {paso === 1 && (
          <SelectMenu id="start-when" campo="start-when" label={t.cuando} placeholder={t.elija} value={cuando} onChange={(v) => { setError(null); setCuando(v as StartWhen); }}
            options={START_WHEN.map((id) => ({ value: id, label: startWhenLabel(id, locale) }))} />
        )}
        {paso === 2 && (
          <label className="block">
            <span className={cn(TITULO_PASO, "block")}>{t.mensaje}</span>
            <span className="mb-3 mt-1 block text-[13px] text-[#68778d]">{t.mensajeAyuda}</span>
            <textarea name="message" value={mensaje} onChange={(e) => setMensaje(e.target.value.slice(0, PROPOSAL_MESSAGE_MAX))} maxLength={PROPOSAL_MESSAGE_MAX} aria-invalid={error?.field === "message"}
              className="min-h-[140px] w-full resize-none break-words rounded-xl border border-[#e5e7eb] bg-white px-4 py-3 text-[15px] text-[#162543] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#009FD9] aria-[invalid=true]:border-red-400" />
          </label>
        )}
        {paso === REVISAR && (
          <div>
            <p className={cn(TITULO_PASO, "mb-3")}>{t.revisar}</p>
            <ResumenDePasos en={locale === "en"} onEditar={(n) => irA(n, true)} filas={[
              { id: "precio", label: t.precioFila, paso: 0, value: proposalPriceLabel({ price: modo === "visit" ? null : Number(precio), price_max: modo === "range" ? Number(maximo) : null, needs_visit: modo === "visit" }, locale) },
              { id: "cuando", label: t.cuandoCorto, paso: 1, value: cuando ? startWhenLabel(cuando, locale) : t.elija },
              { id: "mensaje", label: t.mensajeFila, paso: 2, value: mensaje.trim() },
            ]} />
          </div>
        )}
        {error && <p ref={avisoRef} role="alert" data-proposal-error className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-700">{error.text}</p>}
      </div>
    </Modal>
  );
}

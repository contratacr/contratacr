"use client";

import {ConnectedQuotes} from "@/components/pro/connected-quotes";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { leerBorrador } from "@/lib/borrador-sin-sesion";
import { HACERLO_CON_EL_ASISTENTE } from "@/lib/asistente/en-herramientas";
import { AvisoDeBorrador } from "@/components/ui/aviso-de-borrador";
import { useCachedResource } from "@/hooks/use-cached-resource";
import { useLocale, useTranslations } from "next-intl";
import { ChevronRight, Plus, FileSignature, PenLine, RotateCcw, Sparkles } from "lucide-react";
import { ROW_ICON } from "@/lib/visuals/row-icon";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { OpcionDeInicio } from "@/components/ui/opcion-de-inicio";
import { pricingLocale } from "@/lib/pricing";
import { totalDeQuote, isQuoteExpired, type Quote } from "@/lib/quotes";
import { volverAlOrigenDelPanel } from "@/lib/volver-por-historial";
import { QuoteEditorModal, type BorradorDeCotizacion } from "@/components/quotes/quote-editor-modal";
import { QuoteDetailModal } from "@/components/quotes/quote-detail-modal";
import { SectionHeadline } from "@/components/dashboard/section-headline";
import { PanelEmptyState, PanelListSkeleton } from "@/components/ui/content-loading";
import { COTIZACION_ABRIR } from "@/components/dashboard/cv-events";
import { ASISTENTE_GUARDO } from "@/lib/asistente/eventos";
import { useAuth } from "@/hooks/use-auth";

const DATE_LOCALE: Record<string, string> = { es: "es-CR", en: "en-US" };

/**
 * La sección "Cotizaciones" del profesional: la lista de lo que ha cotizado y
 * el botón para hacer una nueva. Creada, se abre lista para mandar.
 */
/** Las cotizaciones de la cuenta (también las precarga el panel al abrir). */

/** Los datos de una cotización enviada como borrador del editor (para "Duplicar y editar"). */
function borradorDesde(q: Quote): BorradorDeCotizacion {
  const dias = q.valid_until ? Math.round((new Date(q.valid_until).getTime() - new Date(q.created_at).getTime()) / 86_400_000) : 15;
  return {
    cedula: q.client_cedula ?? "", clientName: q.client_name ?? "", clientPhone: q.client_phone ?? "", clientEmail: q.client_email ?? "", title: q.title ?? "",
    rows: q.items.map((it) => ({ description: it.description, quantity: String(it.quantity), unit_price: String(it.unit_price) })),
    documentLang: q.items.find((it) => it.lang)?.lang, taxMode: q.tax_mode, notes: q.notes ?? "", // La vigencia se elige entre 7, 15 y 30 días: se toma la más cercana.
    validDays: [7, 15, 30].reduce((a, b) => (Math.abs(b - dias) < Math.abs(a - dias) ? b : a), 15),
  };
}

/** Whether the assistant makes quotes in the chat (ASISTENTE_COTIZACIONES, answered with the list). While it does not, that
 *  choice would only bring the person back here: «Nueva cotización» opens the editor at once. */
let hazloConElAsistente = false;

export async function cargarCotizaciones(): Promise<Quote[]> {
  const r = await fetch("/api/quotes");
  const d = await r.json();
  hazloConElAsistente = d.conAsistente === true;
  const filas = Array.isArray(d.quotes) ? d.quotes : [];
  // Un renglón mal formado (items que no es lista) no puede romper la sección.
  return filas.map((q: Quote) => ({ ...q, items: Array.isArray(q.items) ? q.items : [] }));
}

function BasicQuotesSection({ proName, proSlug, proId, puedeCrear = true }: { proName: string; proSlug?: string | null; proId?: string | null; puedeCrear?: boolean; proEnabled?: boolean }) {
  const t = useTranslations("quotes");
  const tBorrador = useTranslations("borradorGuardado");
  const tSub = useTranslations("proPanel.subtitles");
  const locale = useLocale();
  // Igual que las demás secciones del panel: lo que este navegador ya tiene se
  // pinta de una vez y la red lo confirma por detrás. Antes cada entrada a
  // Cotizaciones arrancaba en cero y enseñaba el esqueleto aunque se hubiera
  // salido un segundo antes.
  const { data: quotesCargadas, loading, setData: setQuotes, refresh: releerCotizaciones } = useCachedResource<Quote[]>(
    // Por el id, que no cambia. `proName` es el nombre para mostrar y llega
    // vacío o distinto mientras el perfil termina de cargar: con él en la clave,
    // la caché se invalidaba sola y la sección volvía a enseñar el esqueleto.
    `quotes:${proId ?? proSlug ?? proName}`,
    cargarCotizaciones,
    [],
  );
  const quotes: Quote[] | null = loading ? null : quotesCargadas;
  // Made in the assistant's window over this list (computer): the new quote shows up without reloading.
  useEffect(() => {
    const releer = () => void releerCotizaciones();
    window.addEventListener(ASISTENTE_GUARDO, releer);
    return () => window.removeEventListener(ASISTENTE_GUARDO, releer);
  }, [releerCotizaciones]);
  // `?nueva=1` (viene de /cotizar) abre el editor; con `&borrador=1`, lleno con
  // lo que se escribió antes de entrar.
  const searchParams = useSearchParams();
  const [editor, setEditor] = useState(() => searchParams.get("nueva") === "1" && searchParams.get("borrador") !== "1");
  // Opened by a link (a request, «Crear»): closing the editor returns to that screen, not to this list.
  const abiertoPorEnlace = useRef(editor || searchParams.get("nueva") === "1");
  // «Nueva cotización» asks first how to make it (owner 2026-12-23). It stays under the editor: back from the editor returns
  // here, and a created quote closes both. Links, «Continuar» and «Duplicar» go straight to the editor.
  const [eligiendo, setEligiendo] = useState(false);
  const empezar = () => (HACERLO_CON_EL_ASISTENTE && hazloConElAsistente ? setEligiendo(true) : setEditor(true));
  const [inicial, setInicial] = useState<BorradorDeCotizacion | null>(null);
  // La copia de una cotización enviada abre el editor lleno, sin el aviso de borrador.
  const [esCopia, setEsCopia] = useState(false);
  useEffect(() => {
    if (searchParams.get("borrador") !== "1") return;
    let vivo = true;
    void leerBorrador<BorradorDeCotizacion>("cotizacion").then((b) => {
      if (!vivo) return;
      setInicial(b?.datos ?? null);
      setEditor(true);
    });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al entrar
  }, []);
  const [detalle, setDetalle] = useState<{ quote: Quote; recien: boolean } | null>(null);
  // La cotización que se empezó y no se creó (14-dic-2026): queda en este dispositivo con "Continuar".
  const { user } = useAuth();
  const claveLocal = user?.id ? `ccr:cotizacion-borrador:${user.id}` : "";
  const [pendiente, setPendiente] = useState<{ datos: BorradorDeCotizacion; actualizado: number } | null>(null);
  const leerPendiente = () => {
    let hay: typeof pendiente = null;
    try {
      const p = JSON.parse((claveLocal && window.localStorage.getItem(claveLocal)) || "null") as { datos?: BorradorDeCotizacion; actualizado?: number } | null;
      if (p?.datos && Array.isArray(p.datos.rows)) hay = { datos: p.datos, actualizado: Number(p.actualizado) || 0 };
    } catch { /* sin almacenamiento */ }
    setPendiente(hay);
    return hay;
  };
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps -- se lee al entrar y al cerrar el editor
  useEffect(() => { if (!editor) leerPendiente(); }, [editor, claveLocal]);
  // This device keeps ONE unfinished quote and writing another replaces it: ask before (27-dic-2026).
  const [antesDeOtra, setAntesDeOtra] = useState<{ seguir: () => void } | null>(null);
  const sinPerderLaPendiente = (seguir: () => void) => (pendiente ? setAntesDeOtra({ seguir }) : seguir());
  const nueva = () => sinPerderLaPendiente(empezar);
  const [vuelta, setVuelta] = useState(0);
  const continuarPendiente = () => { if (!pendiente) return; setInicial(pendiente.datos); setEsCopia(true); setVuelta((v) => v + 1); setEditor(true); };
  // A link opens the empty editor at once: the question goes over it.
  const enlaceRevisado = useRef(false);
  useEffect(() => {
    if (!claveLocal || !editor || enlaceRevisado.current) return;
    enlaceRevisado.current = true;
    if (!abiertoPorEnlace.current || searchParams.get("borrador") === "1") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- once, on entering by a link
    if (leerPendiente()) setAntesDeOtra({ seguir: () => undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on entering by a link
  }, [claveLocal, editor]);
  const descartarPendiente = () => { try { if (claveLocal) window.localStorage.removeItem(claveLocal); } catch { /* sin almacenamiento */ } setPendiente(null); };
  // Abrir un documento por su id guardado (14-dic-2026).
  const abiertaPorAviso = useRef(false);
  useEffect(() => {
    if (!quotes) return;
    let id: string | null = null;
    try { id = window.sessionStorage.getItem(COTIZACION_ABRIR); if (id) window.sessionStorage.removeItem(COTIZACION_ABRIR); } catch { /* sin almacenamiento */ }
    // Desde el aviso de que respondieron (`&ver=<id>`): se abre esa, una sola vez.
    const ver = searchParams.get("ver");
    const porAviso = !id && !!ver && !abiertaPorAviso.current;
    const q = quotes.find((x) => x.id === (porAviso ? ver : id));
    if (q && porAviso) abiertaPorAviso.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- abrir una sola vez lo pedido desde otra pantalla
    if (q) setDetalle({ quote: q, recien: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la dirección se lee al llegar la lista
  }, [quotes]);

  // "Esperando respuesta" solo tiene sentido donde alguien PUEDE responder: en
  // una cita o un proyecto del app. Una cotización suelta es un documento que se
  // mandó por WhatsApp; ahí no hay respuesta que esperar y el rótulo prometía
  // algo que nunca iba a pasar.
  const enElApp = (q: Quote) => !!q.project_id;
  const estadoDe = (q: Quote) => {
    if (isQuoteExpired(q)) return "expired";
    if (q.status === "withdrawn") return "withdrawn";
    if (q.answer) return q.answer.answer;
    return enElApp(q) ? "enviada" : "documento";
  };
  // Solo lo que cambia qué se puede hacer con ella: vencida, retirada o ya respondida en su enlace. Que esté
  // dentro de una cita o de un proyecto se ve al abrirla, y como etiqueta se
  // leía como un estado más.
  const etiqueta = (q: Quote) => {
    const e = estadoDe(q);
    if (e === "expired") return t("statusExpired");
    if (e === "withdrawn") return t("statusWithdrawn");
    if (e === "accepted" || e === "declined") return t(e === "accepted" ? "statusAccepted" : "statusDeclined");
    return null;
  };
  // Cada estado con su color y su ícono: se lee de un vistazo cuál está viva.
  const marca = (q: Quote) => {
    const e = estadoDe(q);
    // Una cotización lleva SIEMPRE el mismo ícono y la misma caja que su fila en
    // Herramientas (22-dic-2026); el estado ya lo dice la pastilla de color.
    if (e === "accepted") return { pastilla: "bg-[#ecfdf3] text-[#067647]" };
    if (e === "enviada") return { pastilla: "bg-[#eaf7fc] text-[#0089bb]" };
    if (e === "documento") return { pastilla: "bg-[#eef3f8] text-[#52627a]" };
    return { pastilla: "bg-[#f3f4f6] text-[#6b7280]" };
  };
  // One list, one way of writing amounts, whatever the language of each document.
  const totalDe = (q: Quote) => totalDeQuote({ ...q, items: q.items.map((i) => ({ ...i, lang: pricingLocale(locale) })) });
  const fechaDe = (q: Quote) => new Date(q.created_at).toLocaleDateString(DATE_LOCALE[locale] ?? "es-CR", { day: "numeric", month: "short" });
  const lista = (quotes ?? []).filter((q) => !q.deleted_at);

  return (
    <div className="flex flex-col gap-4">
      {/* Qué es la sección a la izquierda y la acción a la derecha, la misma
          fila que en el resto del panel. */}
      <SectionHeadline subtitulo={tSub("quotes")}>
        {puedeCrear && (quotes?.length ?? 0) > 0 && (
          <Button type="button" onClick={nueva} data-testid="cotizacion-nueva" className="h-auto min-h-11 w-full whitespace-normal px-5 text-center leading-tight sm:w-auto"><Plus className="h-4 w-4" />{t("new")}</Button>
        )}
      </SectionHeadline>

      {pendiente && !editor && puedeCrear && (
        <div className="flex flex-col gap-3 rounded-2xl border border-[#f5d58b] bg-[#fffbeb] px-4 py-3 sm:flex-row sm:items-center" data-testid="cotizacion-sin-terminar">
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-extrabold text-[#7a4b00]">{t("pendingTitle")}</span>
            <span className="block break-words text-[14px] text-[#8a5a00]">{pendiente.datos.clientName?.trim() || pendiente.datos.title?.trim() || t("pendingNoClient")}</span>
          </span>
          <span className="grid shrink-0 grid-cols-2 gap-2">
            <button type="button" onClick={descartarPendiente} className="min-h-11 rounded-full border border-[#f5d58b] bg-white px-4 text-[14px] font-bold text-[#7a4b00] hover:bg-[#fff7e0]">{t("pendingDiscard")}</button>
            <button type="button" onClick={continuarPendiente} className="min-h-11 rounded-full bg-[#162543] px-4 text-[14px] font-bold text-white hover:bg-[#0f1b33]" data-testid="cotizacion-continuar">{t("pendingContinue")}</button>
          </span>
        </div>
      )}

      {quotes === null ? (
        // El MISMO esqueleto que el resto del panel: este se dibujaba a mano,
        // así que Cotizaciones cargaba distinto de todas las demás secciones.
        <PanelListSkeleton rows={3} compacto />
      ) : quotes.length === 0 ? (
        // El MISMO vacío que el resto del panel, en vez de uno dibujado a mano:
        // este llevaba esquinas más redondas, un título más grande y su propio
        // ícono, así que Cotizaciones era la única sección que se veía distinta
        // al no tener nada.
        <PanelEmptyState
          icon={FileSignature}
          title={t("emptyTitle")}
          description={t("emptyBody")}
          action={puedeCrear ? (
            <Button type="button" size="crear" onClick={nueva} data-testid="cotizacion-nueva">{t("new")}</Button>
          ) : undefined}
        />
      ) : (
        <>
          <div className="flex flex-col gap-2">
            {lista.map((q) => {
              const m = marca(q);
              return (
                <button key={q.id} type="button" onClick={() => setDetalle({ quote: q, recien: false })} className="group flex w-full items-center gap-3.5 rounded-2xl border border-[#e5e7eb] bg-white px-4 py-3.5 text-left transition-colors hover:border-[#bfe3f5] hover:bg-[#f8fcfe]">
                  <span className={ROW_ICON}><FileSignature aria-hidden /></span>
                  <span className="min-w-0 flex-1">
                    {/* Sin "…": el nombre y el título se ven completos y bajan de línea. */}
                    <span className="block break-words text-[15px] font-extrabold text-[#162543]">{q.client_name || q.title || t("noClientName")}</span>
                    {q.client_name && q.title && <span className="block break-words text-[13px] text-[#52627a]">{q.title}</span>}
                    {/* On a phone the amount goes under the client: beside it, a long name was left with half the row. */}
                    <span className="mt-1 flex flex-wrap items-baseline gap-x-2 sm:hidden">
                      <span className="whitespace-nowrap text-[17px] font-extrabold text-[#162543]">{totalDe(q)}</span>
                      <span className="whitespace-nowrap text-[13px] text-[#52627a]">{fechaDe(q)}</span>
                    </span>
                    {etiqueta(q) && <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${m.pastilla}`}>{etiqueta(q)}</span>}
                  </span>
                  <span className="hidden shrink-0 text-right sm:block">
                    <span className="block whitespace-nowrap text-[17px] font-extrabold text-[#162543]">{totalDe(q)}</span>
                    <span className="mt-0.5 block whitespace-nowrap text-[13px] text-[#52627a]">{fechaDe(q)}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#9aa8ba] transition-transform group-hover:translate-x-0.5" />
                </button>
              );
            })}
            {lista.length === 0 && <p className="rounded-2xl border border-[#e5e7eb] bg-white py-8 text-center text-[14px] text-[#68778d] shadow-sm">{t("emptyFilter")}</p>}
          </div>
        </>
      )}

      {eligiendo && (
        <Modal open onClose={() => setEligiendo(false)} title={t("new")} closeLabel={t("close")} size="md" mobilePresentation="sheet-compact">
          <div className="grid gap-3" data-testid="cotizacion-como">
            <p className="text-[15px] font-bold text-[#162543]">{t("howTitle")}</p>
            <OpcionDeInicio testid="cotizacion-con-ia" icono={Sparkles} etiqueta={t("howEasiest")} titulo={t("aiCta")} texto={t("howAiHint")} href={`/asistente?q=${encodeURIComponent(t("aiRequest"))}&desde=cotizaciones`}
              /* Computer: the assistant opens in its corner window (lanzador.tsx) and this choice leaves the way. */
              onClick={() => { if (window.matchMedia("(min-width: 1024px)").matches) setEligiendo(false); }} />
            <OpcionDeInicio testid="cotizacion-manual" icono={PenLine} titulo={t("howManual")} texto={t("howManualHint")} onClick={() => setEditor(true)} />
          </div>
        </Modal>
      )}
      {editor && (
        <>
        {inicial && !esCopia && <AvisoDeBorrador texto={tBorrador("cotizacion")} />}
        <QuoteEditorModal key={vuelta} open inicial={inicial} guardarLocal={claveLocal || undefined} onClose={() => { const porEnlace = abiertoPorEnlace.current; abiertoPorEnlace.current = false; if (porEnlace && volverAlOrigenDelPanel()) return; setEditor(false); setInicial(null); setEsCopia(false); }} onSent={(q) => { setQuotes((prev) => [q, ...(prev ?? [])]); abiertoPorEnlace.current = false; setEligiendo(false); setEditor(false); setInicial(null); setEsCopia(false); setDetalle({ quote: q, recien: true }); }} />
        </>
      )}
      {antesDeOtra && pendiente && (
        <Modal open onClose={() => setAntesDeOtra(null)} title={t("pendingTitle")} closeLabel={t("close")} size="md" mobilePresentation="sheet-compact">
          <div className="grid gap-3" data-testid="cotizacion-antes-de-otra">
            <OpcionDeInicio testid="cotizacion-seguir-pendiente" icono={RotateCcw} titulo={t("pendingContinueThis")} texto={pendiente.datos.clientName?.trim() || pendiente.datos.title?.trim() || t("pendingNoClient")} onClick={() => { setAntesDeOtra(null); continuarPendiente(); }} />
            <OpcionDeInicio testid="cotizacion-empezar-otra" icono={Plus} titulo={t("pendingStartOther")} texto={t("pendingStartOtherHint")} onClick={() => { const { seguir } = antesDeOtra; setAntesDeOtra(null); descartarPendiente(); seguir(); }} />
          </div>
        </Modal>
      )}
      {detalle && (
        <QuoteDetailModal quote={quotes?.find((x) => x.id === detalle.quote.id) ?? detalle.quote} role="pro" open proName={proName} proSlug={proSlug} recienCreada={detalle.recien} onClose={() => setDetalle(null)}
          onAnswered={(q) => { setQuotes((prev) => (prev ?? []).map((x) => (x.id === q.id ? { ...x, ...q } : x))); setDetalle({ quote: q, recien: false }); }}
          onDuplicar={(q) => { setDetalle(null); sinPerderLaPendiente(() => { setInicial(borradorDesde(q)); setEsCopia(true); setEditor(true); }); }}
          onChanged={(q) => { setQuotes((prev) => (prev ?? []).filter((x) => !(x.id === q.id && q.deleted_at)).map((x) => (x.id === q.id ? { ...x, ...q } : x))); setDetalle(null); }} />
      )}
    </div>
  );
}

export function QuotesSection(props:Parameters<typeof BasicQuotesSection>[0]){return props.proEnabled?<ConnectedQuotes {...props}/>:<BasicQuotesSection {...props}/>;}

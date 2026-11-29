"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ReceiptText, ChevronRight } from "lucide-react";
import { formatColones } from "@/lib/pricing";
import { isQuoteExpired, type Quote } from "@/lib/quotes";
import { actualizarCotizacion, agregarCotizacion, cargarCotizaciones, useCotizaciones } from "@/lib/quotes-store";
import { QuoteEditorModal } from "@/components/quotes/quote-editor-modal";
import { QuoteChoiceDetail } from "@/components/pro/quote-choices";
import { QuoteDetailModal } from "@/components/quotes/quote-detail-modal";
import {PRO_UI_ENABLED} from '@/lib/pro/enabled-client';

/**
 * Lo que ve cada parte dentro de una cita o un proyecto: la última cotización
 * con su estado y, para el profesional, el botón de enviar una.
 */
const DATE_LOCALE: Record<string, string> = { es: "es-CR", en: "en-US" };

// El botón de la fila de una cita comparte renglón con «Enviar mensaje» y con
// el menú: a cada uno le tocan unos 145 px, y «Enviar cotización» con su icono
// pide 160. Por eso debajo de 640 px el relleno se aprieta y el icono sale, y
// debajo de 420 px se deja solo la palabra que importa: con la frase entera la
// letra terminaba tocando los bordes de la pastilla.
const CLASE_BOTON_FILA = "inline-flex h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#d7e1ea] bg-white px-5 text-[13px] font-bold text-[#162543] transition-colors hover:border-[#b9c8d6] hover:bg-[#f6f9fb] max-sm:px-3.5 max-sm:[&>svg]:hidden";

function RotuloEnviarCotizacion({ t }: { t: (clave: string) => string }) {
  return (
    <>
      <span className="max-[419px]:hidden">{t("rowSend")}</span>
      <span className="hidden max-[419px]:inline">{t("rowSendShort")}</span>
    </>
  );
}

export function QuoteBlock({ projectId, role, canCreate = false, defaultTitle, professionalName, asButton = false, clientName}: {
  projectId?: string | null; role: "client" | "pro"; canCreate?: boolean; defaultTitle?: string; professionalName?: string | null;
  /** Solo el botón, con la forma de los demás botones de la tarjeta: va en la fila de acciones. */
  asButton?: boolean;
  /** Nombre del cliente de la cita o del proyecto, para mostrarlo en el editor. */
  clientName?: string | null;
}) {
  const t = useTranslations("quotes");
  const locale = useLocale();
  const projectCopy=useTranslations("ProProjectJourney"),opening=useRef(false),detailSequence=useRef(0);
  const [checking,setChecking]=useState(false),[detailError,setDetailError]=useState(false);
  useEffect(()=>()=>{detailSequence.current++;},[]);
  const [editor, setEditor] = useState(false);
  const [detail, setDetail] = useState<Quote | null>(null);
  const [choiceId,setChoiceId]=useState<string|null>(null);
  const key = projectId ?? "";
  async function openQuote(quote:Quote){
    if(role!=='client'||!PRO_UI_ENABLED||!projectId){setDetail(quote);return;}
    if(opening.current)return;opening.current=true;const sequence=++detailSequence.current;setChecking(true);setDetailError(false);
    try{const response=await fetch('/api/quotes?'+new URLSearchParams({projectId}),{cache:'no-store'}),body=await response.json(),fresh=(body.quotes as Quote[]|undefined)?.find(row=>row.id===quote.id&&row.project_id===projectId);if(!response.ok||!fresh)throw Error();const choices=await fetch('/api/pro/quote-choices?'+new URLSearchParams({quoteId:fresh.id}),{cache:'no-store'});if(!choices.ok&&choices.status!==404)throw Error();const state=choices.ok?await choices.json():null;if(state&&(state.quoteId!==fresh.id||state.side!=='client'))throw Error();if(sequence===detailSequence.current){if(state?.configured)setChoiceId(fresh.id);else setDetail(fresh);}}
    catch{if(sequence===detailSequence.current)setDetailError(true);}
    finally{if(sequence===detailSequence.current){opening.current=false;setChecking(false);}}
  }


  // Todas las cotizaciones se piden una sola vez para la pantalla entera; cada
  // bloque saca las suyas de ahí. Antes cada tarjeta hacía su propia consulta y
  // se veía cargar al abrirla.
  const { quotes: todas, unavailable } = useCotizaciones();
  useEffect(() => { cargarCotizaciones(); }, []);
  const quotes = useMemo(() => {
    if (todas === null) return null;
    return todas.filter((q) => (projectId ? q.project_id === projectId : false));
  }, [todas, projectId]);

  if (!key || unavailable) return null;
  if (quotes === null) {
    // La primera vez, el profesional que puede cotizar ve su botón de una: es
    // lo que hay en la enorme mayoría de las citas, y evita el pulso de carga.
    if (!canCreate || role !== "pro") return null;
    return asButton ? (
      <button type="button" onClick={() => setEditor(true)} className={CLASE_BOTON_FILA}>
        <ReceiptText className="h-4 w-4 shrink-0 text-[#009FD9]" />
        <RotuloEnviarCotizacion t={t} />
      </button>
    ) : (
      <button type="button" onClick={() => setEditor(true)} className="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-[#d7e1ea] bg-white px-4 text-[13px] font-bold text-[#162543] transition-colors hover:border-[#b9c8d6] hover:bg-[#f6f9fb]">
        {t("send")}
      </button>
    );
  }
  const ultima = quotes[0] ?? null;
  const conNombre = ultima ? { ...ultima, professional_name: ultima.professional_name ?? professionalName ?? null } : null;
  const abierta = !!ultima && ultima.status === "sent" && !isQuoteExpired(ultima);
  const estado = (q: Quote) => isQuoteExpired(q)
    ? t("statusExpired")
    : q.status === "withdrawn"
      ? t("statusWithdrawn")
      : t("sentOn", { date: new Date(q.created_at).toLocaleDateString(DATE_LOCALE[locale] ?? "es-CR", { day: "numeric", month: "long" }) });
  // Al cliente no se le muestra nada si nunca le cotizaron.
  if (!ultima && role === "client") return null;
  if (!ultima && !canCreate) return null;

  const resolvedStatus = conNombre && PRO_UI_ENABLED && conNombre.project_id && ["accepted", "declined"].includes(conNombre.status)
    ? `${t("blockTitle")} · ${projectCopy(conNombre.status === "accepted" ? "accepted" : "declined")}`
    : null;

  const modales = (
    <>
      {editor && (
        <QuoteEditorModal open onClose={() => setEditor(false)} projectId={projectId} defaultTitle={defaultTitle} clientName={clientName}
          onSent={(q) => { agregarCotizacion(q); setEditor(false); }} />
      )}
      {choiceId&&<QuoteChoiceDetail quoteId={choiceId} onClose={()=>setChoiceId(null)}/>}
      {detail && (
        <QuoteDetailModal quote={detail} role={role} open onClose={() => setDetail(null)}
          onChanged={(q) => { actualizarCotizacion(q); setDetail(null); }} />
      )}
    </>
  );

  // En la fila de acciones: un solo botón. Sin cotización, "Enviar cotización";
  // con una, su monto y estado, y al tocarlo se abre.
  if (asButton && role === "pro") {
    const clase = CLASE_BOTON_FILA;
    // Con cotización enviada, esto ya no es un botón más: es el dato de que
    // existe, con su número y su monto, y "Ver" para abrirla.
    return (
      <>
        {conNombre ? (
          <button type="button" disabled={checking} aria-busy={checking} onClick={() => void openQuote(conNombre)} className="flex w-full items-center gap-3 rounded-2xl border border-[#e5e7eb] bg-[#f8fbfd] px-3.5 py-2.5 text-left transition-colors hover:border-[#bfe3f5] hover:bg-[#f2f9fd]">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-[#009FD9]"><ReceiptText className="h-4 w-4" /></span>
            <span className="min-w-0 flex-1">
              {/* Una línea: qué pasó y cuánto. El número y la fecha viven adentro. */}
              <span className="block break-words text-[13px] font-extrabold text-[#162543]">
                {resolvedStatus ?? (isQuoteExpired(conNombre) || conNombre.status === "withdrawn" ? `${t("rowQuote")} · ${estado(conNombre)}` : t("rowSentTitle"))} · {formatColones(conNombre.total)}
              </span>
            </span>
            <span className="shrink-0 text-[13px] font-bold text-[#0089bb]">{t("view")}</span>
          </button>
        ) : canCreate ? (
          <button type="button" onClick={() => setEditor(true)} className={clase}>
            <ReceiptText className="h-4 w-4 shrink-0 text-[#009FD9]" />
            <RotuloEnviarCotizacion t={t} />
          </button>
        ) : null}
        {modales}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {conNombre && (
        <button type="button" disabled={checking} aria-busy={checking} onClick={() => void openQuote(conNombre)} className="flex w-full items-center gap-3 rounded-2xl border border-[#e5e7eb] bg-white px-3.5 py-3 text-left transition-colors hover:border-[#bfe3f5] hover:bg-[#f8fcfe]">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full ccr-caja-icono-plana"><ReceiptText className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-extrabold text-[#162543]">{resolvedStatus ?? (isQuoteExpired(conNombre) || conNombre.status === "withdrawn" ? `${t("blockTitle")} · ${estado(conNombre)}` : role === "client" ? t("rowReceivedTitle") : t("rowSentTitle"))} · {formatColones(conNombre.total)}</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-[#9aa8ba]" />
        </button>
      )}
      {role === "pro" && canCreate && !abierta && (
        <button type="button" onClick={() => setEditor(true)} className="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-[#d7e1ea] bg-white px-4 text-[13px] font-bold text-[#162543] transition-colors hover:border-[#b9c8d6] hover:bg-[#f6f9fb]">
          {ultima ? t("sendAnother") : t("send")}
        </button>
      )}
      {detailError&&<p role="alert" className="text-sm text-red-700">{projectCopy("readError")}</p>}
      {modales}
    </div>
  );
}

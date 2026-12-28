"use client";

import {QuoteChangeRequests} from "@/components/pro/quote-change-requests";
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, CopyPlus, Trash2, Undo2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { useAppDialog } from "@/hooks/use-app-dialog";
import { formatFullPersonName } from "@/lib/display-name";
import { cantidadDeRenglon, conIdioma, desgloseQuote, dineroDeQuote, enDolaresQuote, isQuoteExpired, montoDeRenglon, notaDelTotal, totalDeQuote, numeroCotizacion, type Quote } from "@/lib/quotes";
import { Button } from "@/components/ui/button";
import { MenuFicha } from "@/components/ui/menu-ficha";
import { BotonCompartirCotizacion, BotonDescargarCotizacion, QuoteShare, useHojaParaCompartir } from "@/components/quotes/quote-share";
import { RespuestaDelCliente } from "@/components/quotes/quote-own-answer";
import {PRO_UI_ENABLED} from '@/lib/pro/enabled-client';

const DATE_LOCALE: Record<string, string> = { es: "es-CR", en: "en-US" };

/**
 * La cotización completa. El cliente la acepta o no; el profesional la manda
 * (enlace, WhatsApp, imagen) y puede retirarla. `recienCreada` es la pantalla
 * de "lista para enviar" justo después de crearla.
 */
/** Subtotal + IVA = total. Con el IVA dentro del precio va solo el total, con el IVA en su nota. */
export function Totales({ quote }: { quote: Pick<Quote, "subtotal" | "tax_amount" | "total" | "tax_mode"> & Partial<Pick<Quote, "items">> }) {
  const t = useTranslations("quotes");
  const m = desgloseQuote(quote);
  const nota = notaDelTotal(quote, t), aparte = quote.tax_mode === "mas_iva";
  return (
    <div className="rounded-2xl border border-[#e5e7eb] bg-white px-4 py-3.5 text-[14px]">
      {aparte && <div className="flex justify-between text-[#52627a]"><span>{t("subtotal")}</span><span>{dineroDeQuote(quote, m.base)}</span></div>}
      {aparte && <div className="mt-1 flex justify-between text-[#52627a]"><span>{t("tax")}</span><span>{dineroDeQuote(quote, m.iva)}</span></div>}
      <div className={`flex items-baseline justify-between text-[17px] font-extrabold text-[#162543] ${aparte ? "mt-2.5 border-t border-[#e5e7eb] pt-2.5" : ""}`}>
        <span>{t("total")}</span><span>{dineroDeQuote(quote, m.total)}</span>
      </div>
      {nota && <p className="mt-0.5 text-right text-[13px] font-semibold text-[#52627a]">{nota}</p>}
    </div>
  );
}

export function QuoteDetailModal({ quote, role, open, onClose, onChanged, proName, proSlug, recienCreada = false, proActions, onResponseStateChange, onDuplicar, onAnswered }: {
  onResponseStateChange?:(state:{dirty:boolean;busy:boolean})=>void;
  proActions?: import("react").ReactNode;
  quote: Quote; role: "client" | "pro"; open: boolean; onClose: () => void; onChanged: (q: Quote) => void; proName?: string; proSlug?: string | null; recienCreada?: boolean;
  /** Una cotización enviada no se cambia (el cliente ya pudo verla): se duplica y se edita la copia, que sale con número nuevo. */
  onDuplicar?: (q: Quote) => void;
  /** Se registró o se deshizo lo que dijo el cliente: la ventana sigue abierta, con el cambio. */
  onAnswered?: (q: Quote) => void;
}) {
  const t = useTranslations("quotes");
  const locale = useLocale();
  const qc = useTranslations("ProQuoteModalCopy");
  const projectCopy=useTranslations("ProProjectJourney"),responseLock=useRef(false);
  const { dialogNode, confirm, showMessage } = useAppDialog();
  const [busy, setBusy] = useState(false);
  const [uncertain,setUncertain]=useState(false);
  const pendingResponse=useRef<{id:string;action:'accept'|'decline';clientActionId:string;expectedUpdatedAt:string}|null>(null);
  const responseListener=useRef(onResponseStateChange);
  useEffect(()=>{responseListener.current=onResponseStateChange;},[onResponseStateChange]);
  useEffect(()=>{responseListener.current?.({dirty:false,busy:busy||uncertain});return()=>responseListener.current?.({dirty:false,busy:false});},[busy,uncertain]);
  const conHoja = useHojaParaCompartir();
  const requestQuote=PRO_UI_ENABLED&&!!quote.source_request_id&&!!quote.updated_at;
  const expirada = isQuoteExpired(quote), deEl = conIdioma(quote, locale);
  // La cotización es un documento: no hay nada que "esperar". Solo se avisa
  // cuando ya no sirve (vencida) o cuando el profesional la retiró.
  const estado = expirada ? t("statusExpired") : quote.status === "withdrawn" ? t("statusWithdrawn") : quote.answer ? t(quote.answer.answer === "accepted" ? "statusAccepted" : "statusDeclined") : PRO_UI_ENABLED&&["accepted","declined"].includes(quote.status)?projectCopy(quote.status==='accepted'?'accepted':'declined'):null;
  const fecha = quote.valid_until ? new Date(`${quote.valid_until}T12:00:00`).toLocaleDateString(DATE_LOCALE[locale] ?? "es-CR", { day: "numeric", month: "long", year: "numeric" }) : null;

  async function actuar(action: "withdraw" | "delete") {
    const textos = action === "withdraw"
      ? { title: t("withdrawConfirmTitle"), description: t("withdrawConfirmBody"), confirmLabel: t("withdrawConfirm"), tone: "danger" as const }
      : { title: t("deleteConfirmTitle"), description: t("deleteConfirmBody"), confirmLabel: t("deleteConfirm"), tone: "danger" as const };
    const { confirmed } = await confirm(textos);
    if (!confirmed) return;
    setBusy(true);
    try {
      const res = await fetch("/api/quotes", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: quote.id, action }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { await showMessage({ title: t("errorTitle"), description: d.error ?? "", confirmLabel: t("close"), tone: "danger" }); return; }
      onChanged(action === "delete" ? { ...quote, deleted_at: new Date().toISOString() } : { ...quote, ...(d.quote as Partial<Quote>) });
      onClose();
    } finally { setBusy(false); }
  }

  async function respond(action:'accept'|'decline'){
    if(responseLock.current||busy)return;responseLock.current=true;setBusy(true);
    try{
      if(!pendingResponse.current){
        const answer=await confirm({title:projectCopy(action==='accept'?'acceptTitle':'declineTitle'),description:action==='accept'?projectCopy('acceptHint',{total:totalDeQuote(quote)}):projectCopy('declineHint'),confirmLabel:t(action),cancelLabel:projectCopy('cancel')});
        if(!answer.confirmed)return;
        if(requestQuote)pendingResponse.current={id:quote.id,action,clientActionId:crypto.randomUUID(),expectedUpdatedAt:quote.updated_at!};
      }
      const response=await fetch('/api/quotes',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(pendingResponse.current??{id:quote.id,action})});
      const body=await response.json();
      if(!response.ok){
        if(!uncertain&&[400,404,409,422].includes(response.status)){pendingResponse.current=null;setUncertain(false);}
        else if(requestQuote)setUncertain(true);
        await showMessage({title:t('errorTitle'),description:projectCopy('responseError'),confirmLabel:t('close'),tone:'danger'});return;
      }
      if(body.quote?.id!==quote.id)throw Error();
      pendingResponse.current=null;setUncertain(false);onChanged({...quote,...body.quote});onClose();
    }catch{if(requestQuote)setUncertain(true);await showMessage({title:t('errorTitle'),description:projectCopy('responseError'),confirmLabel:t('close'),tone:'danger'});}
    finally{responseLock.current=false;setBusy(false);}
  }

  const puedeRetirar = role === "pro" && quote.status === "sent" && !!quote.project_id;
  const puedeBorrar = role === "pro" && quote.status === "sent" && !quote.project_id;
  const abierta = quote.status === "sent" && !expirada;
  // El título del encabezado en UNA línea: el nombre del trabajo puede ser largo
  // y partido en tres renglones empujaba todo hacia abajo.
  // Recién creada o reabierta, la cabecera dice lo mismo: el número, que es lo
  // que identifica el documento. «Lista para enviar» + dos renglones de
  // explicación eran tres líneas de cabecera, y hablaban de citas que ya no hay.
  const titulo = <span className="block break-words">{quote.quote_number ? `${t("rowQuote")} ${qc("numberAbbr")} ${numeroCotizacion(quote)}` : (quote.title || t("detailTitle"))}</span>;
  // La cabecera decía número + cliente + trabajo, y en el teléfono se comía tres
  // renglones. El profesional ya sabe de quién es (la abrió desde su lista) y el
  // trabajo se lee en las líneas; al cliente sí le hace falta de quién viene.
  const subtitulo = role === "client" && quote.professional_name
      ? t("from", { name: quote.professional_name })
      : undefined;

  return (
    <>
      <Modal open={open} onClose={()=>{if(!busy&&!uncertain)onClose();}} title={titulo} subtitle={subtitulo} size="sm" mobilePresentation="fullscreen" closeLabel={t("close")} cabeceraCentrada
        // EL «···» ARRIBA Y LAS ACCIONES ABAJO. El pie lleva lo que la pantalla
        // viene a hacer —mandar la cotización y guardarla—; retirarla o borrarla
        // son cosas DEL REGISTRO y viven en el «···» de la cabecera, que es
        // donde están en la ficha de un empleo, de una promoción y de un
        // proyecto. Antes eran tres botones apilados a todo el ancho.
        accionCabecera={!recienCreada && (puedeRetirar || puedeBorrar || (role === "pro" && onDuplicar && !enDolaresQuote(quote))) ? (
          <MenuFicha
            opciones={[
              ...(role === "pro" && onDuplicar && !enDolaresQuote(quote) ? [{ id: "duplicar", icono: <CopyPlus className="h-4 w-4" />, texto: t("duplicateEdit"), etiqueta: t("duplicateEdit"), onSelect: () => onDuplicar(quote) }] : []),
              ...(puedeRetirar ? [{ id: "retirar", icono: <Undo2 className="h-4 w-4" />, texto: t("withdraw"), etiqueta: t("withdraw"), onSelect: () => void actuar("withdraw") }] : []),
              ...(puedeBorrar ? [{ id: "borrar", icono: <Trash2 className="h-4 w-4" />, texto: t("delete"), etiqueta: t("delete"), peligro: true, onSelect: () => void actuar("delete") }] : []),
            ]}
          />
        ) : undefined}
        // DESCARGAR VIVE EN EL PIE, no suelto al final del cuerpo. Era el unico
        // boton de la ventana que se desplazaba con el contenido: en una
        // cotizacion larga habia que bajar hasta el fondo para encontrarlo,
        // mientras la franja blanca de abajo se quedaba vacia.
        footer={role === "pro" ? (
          <BotonCompartirCotizacion quote={quote} proName={proName ?? quote.professional_name ?? ""} proSlug={proSlug} className="min-w-0 flex-1 sm:w-auto sm:flex-none" />
        ) : role === "client" && PRO_UI_ENABLED && (quote.project_id||requestQuote) && (abierta||uncertain) ? (
          <div className="flex w-full flex-wrap gap-2">{uncertain?<><p role="alert" className="w-full text-sm">{qc("responseUnverified")}</p><Button disabled={busy} onClick={()=>void respond(pendingResponse.current?.action??'accept')}>{qc("checkSavedResult")}</Button></>:<><Button variant="secondary" disabled={busy} onClick={()=>void respond('decline')}>{t("decline")}</Button><Button disabled={busy} onClick={()=>void respond('accept')}>{t("accept")}</Button></>}</div>
        ) : role === "client" ? (
          <BotonDescargarCotizacion quote={quote} proName={quote.professional_name ?? ""} className="w-full sm:w-auto" />
        ) : undefined}
        footerNotice={proActions}
        footerClassName="flex-row flex-wrap items-center gap-2 sm:justify-end">
        <div className="flex flex-col gap-4">
          {/* Just made: it is ready, and what comes next. */}
          {recienCreada && (
            <div role="status" data-testid="cotizacion-lista" className="flex items-start gap-3 rounded-2xl bg-[#ecfdf3] px-4 py-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#067647]" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-extrabold text-[#067647]">{t("createdTitle")}</span>
                <span className="mt-0.5 block text-[14px] leading-5 text-[#1f5c40]">{t(conHoja ? "createdShare" : "createdDownload")}</span>
              </span>
            </div>
          )}
          {/* Para el profesional, primero cómo mandarla: es a lo que viene. */}
          {!recienCreada && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
              {estado && <span className={`rounded-full px-2.5 py-1 font-bold ${quote.status === "accepted" ? "bg-[#eaf7fc] text-[#0089bb]" : abierta ? "bg-[#f4f7fa] text-[#52627a]" : "bg-[#f3f4f6] text-[#6b7280]"}`}>{estado}</span>}
              {fecha && quote.status === "sent" && <span className="text-[#68778d]">{t("validUntil", { date: fecha })}</span>}
            </div>
          )}
          {role === "pro" && onAnswered && <RespuestaDelCliente quote={quote} onChanged={onAnswered} />}
          {role === "pro" && (quote.client_name || quote.title) && (
            <div className="min-w-0 break-words text-[14px] leading-6 text-[#52627a]">
              {quote.client_name && <p className="text-[15px] font-bold text-[#162543]">{formatFullPersonName(quote.client_name)}</p>}
              {quote.title && <p>{quote.title}</p>}
            </div>
          )}
          <div className="divide-y divide-[#eef2f6] overflow-hidden rounded-2xl border border-[#e5e7eb]">
            {quote.items.map((it, i) => (
              <div key={i} className="flex items-start justify-between gap-3 px-4 py-3 text-[14px]">
                <span className="min-w-0 flex-1 break-words text-[#162543]">{it.description}<span className="block whitespace-nowrap text-[13px] text-[#52627a]">{cantidadDeRenglon(deEl, it)}</span></span>
                <span className="shrink-0 font-bold text-[#162543]">{montoDeRenglon(deEl, it) ?? t("itemFree")}</span>
              </div>
            ))}
          </div>
          <Totales quote={deEl} />
          {/* Sin rótulo, la nota quedaba como una frase suelta entre el total y
              los botones y no se sabía qué era. */}
          {quote.notes && (
            <div>
              <p className="text-[13px] font-bold text-[#52627a]">{t("notesHeading")}</p>
              <p className="ccr-justificado mt-0.5 whitespace-pre-line text-[14px] leading-6 text-[#52627a]">{quote.notes}</p>
            </div>
          )}
          {PRO_UI_ENABLED&&<fieldset disabled={busy||uncertain}><QuoteChangeRequests key={quote.id} quoteId={quote.id}/></fieldset>}
          {/* Mandarla vive en el pie. Aquí solo queda el aviso de a qué cita o
              proyecto está pegada, si lo está. */}
          {role === "pro" && abierta && <QuoteShare quote={quote} onChanged={onChanged} />}

        </div>
      </Modal>
      {dialogNode}
    </>
  );
}

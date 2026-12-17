"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocale } from "next-intl";
import { useRouter as useRouterDeNext } from "next/navigation";
import { Loader2, SendHorizontal } from "lucide-react";
import { useNativeApp } from "@/hooks/use-native-app";
import { ASSISTANT_COPY, AssistantMessageBubble, localizedDestination, useAssistantChat } from "@/components/landing/ai-concierge";
import { PrivacyLine, StarterChips, terminaEnPuntos } from "@/components/asistente/partes";

/**
 * El asistente único dentro de una hoja (Mi negocio): la misma conversación, ruta (/api/asistente) y tarjetas que la
 * ventana y /asistente, con las frases de la sección donde se abrió. Solo lo ve quien pasa la puerta de Pro (admins).
 */
export function ChatCompacto({ presets, onNavigate }: { presets?: string[]; onNavigate?: () => void }) {
  const lang = useLocale() === "en" ? "en" : "es";
  const copy = ASSISTANT_COPY[lang];
  const nativeApp = useNativeApp();
  const router = useRouterDeNext();
  const { loading, messages, suggestingIndex, ask, suggestService, confirmCard, cancelCard, editCard, starters } = useAssistantChat({ adminPro: true });
  const [borrador, setBorrador] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const finRef = useRef<HTMLDivElement>(null);
  const frases = [...starters, ...(presets ?? [])].filter((frase, i, todas) => todas.indexOf(frase) === i).slice(0, 5);

  useEffect(() => { finRef.current?.scrollIntoView({ block: "end" }); }, [messages.length, loading]);

  function enviar(texto: string) {
    const limpio = texto.trim();
    if (!limpio || loading) return;
    setBorrador("");
    void ask(limpio);
  }
  function alEnviar(event: FormEvent<HTMLFormElement>) { event.preventDefault(); enviar(borrador); }
  function navegar(href: string) {
    const destino = localizedDestination(href, lang);
    if (/^https?:\/\//.test(destino)) { window.location.assign(destino); return; }
    onNavigate?.();
    router.push(destino);
  }

  return (
    <div data-asistente-compacto className="min-w-0 space-y-4">
      {messages.length === 0 && (
        <StarterChips starters={frases} disabled={loading} onPick={(texto) => {
          if (terminaEnPuntos(texto)) { setBorrador(texto.replace(/…$/, "")); inputRef.current?.focus(); } else enviar(texto);
        }} />
      )}
      {messages.length > 0 && (
        <div className="space-y-4">
          {messages.map((message, index) => (
            <AssistantMessageBubble key={`${message.role}-${index}`} message={message} index={index} copy={copy} lang={lang} nativeApp={nativeApp}
              suggestingIndex={suggestingIndex} onNavigate={navegar} onSuggest={suggestService}
              busy={loading} onAsk={enviar} onConfirm={(i) => void confirmCard(i)} onCancel={cancelCard}
              onEdit={(i) => { const texto = editCard(i); if (texto) { setBorrador(texto.slice(0, 240)); inputRef.current?.focus(); } }} />
          ))}
          {loading && (
            <p role="status" className="inline-flex items-center gap-2 rounded-2xl border border-[#dbe7f0] bg-white px-4 py-3 text-sm font-semibold text-[#52627a]">
              <Loader2 aria-hidden className="h-4 w-4 animate-spin text-[#009FD9]" />{copy.thinking}
            </p>
          )}
        </div>
      )}
      <div ref={finRef} />
      <form onSubmit={alEnviar} data-asistente-compacto-form>
        <div className="flex items-center gap-1 rounded-full border-2 border-[#cfdbe4] bg-white pl-4 pr-1.5 focus-within:border-[#009FD9]">
          <input ref={inputRef} value={borrador} onChange={(e) => setBorrador(e.target.value.slice(0, 600))}
            placeholder={lang === "en" ? "Write what you need…" : "Escriba lo que necesita…"} aria-label={lang === "en" ? "Message to the assistant" : "Mensaje al asistente"}
            className="h-12 min-w-0 flex-1 bg-transparent text-[16px] font-medium outline-none placeholder:text-[#7b8da7]" />
          <button type="submit" disabled={loading || !borrador.trim()} aria-label={copy.send}
            className="grid h-11 w-11 place-items-center rounded-full bg-[#d8e4e9] text-white transition-colors enabled:bg-[#009FD9] enabled:hover:bg-[#008fca]">
            {loading ? <Loader2 aria-hidden className="h-5 w-5 animate-spin" /> : <SendHorizontal aria-hidden className="h-5 w-5" />}
          </button>
        </div>
        <PrivacyLine lang={lang} className="mt-2" />
      </form>
    </div>
  );
}

"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { soltarFoco } from "@/lib/soltar-foco";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { serviceSuggestionEditorLink } from "@/lib/service-suggestion-request";
import { Check, ChevronRight, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { rutaDeBusqueda } from "@/lib/buscar-url";
import { getCategoryLabel, searchCategories } from "@/lib/data/categories";

// Shared "¿No ves tu categoría? / ¿No ves tu profesión?" suggestion box.
// Used by category search and services editors so the UX and behavior stay identical.
export function CategorySuggestionBox({
  notListedLabel,
  placeholder,
  sendLabel,
  sendingLabel,
  cancelLabel,
  thanksLabel,
  className,
  prominent = false,
  variante = "pastilla",
  rowTitle,
  defaultName = "",
  onActiveChange,
  forOffering = false,
  onPick,
  allow,
}: {
  forOffering?: boolean;
  /** A category that already exists and looks like what is being written: chosen here instead of asking for it again. Without it, the row opens its results. */
  onPick?: (id: string) => void;
  /** Which of the existing ones can be chosen here (a request only takes some). */
  allow?: (id: string) => boolean;
  notListedLabel: string;
  placeholder: string;
  sendLabel: string;
  sendingLabel: string;
  cancelLabel: string;
  thanksLabel: string;
  className?: string;
  /** Prominent = no loose top divider + pill CTA style for contained cards. */
  prominent?: boolean;
  /** Botón: ocupa el ancho de su barra, como el de publicar en las demás pantallas. */
  variante?: "pastilla" | "boton";
  /** Título que encabeza el panel al abrirse. */
  rowTitle?: string;
  defaultName?: string;
  /** Lets hosts (like dropdowns) keep open while suggestion input is focused. */
  onActiveChange?: (active: boolean) => void;
}) {
  const [suggesting, setSuggesting] = useState(false);
  const [name, setName] = useState("");
  const [sent, setSent] = useState(false);
  const [availableCategory, setAvailableCategory] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const locale = useLocale();
  const tr = useTranslations("serviceRequests");
  const { user } = useAuth();
  const offering = forOffering && !!user;
  const written = useDeferredValue(name.trim());
  const similar = useMemo(() => (suggesting && written.length >= 3 ? searchCategories(written, locale).filter((c) => !allow || allow(c.id)).slice(0, 3) : []), [suggesting, written, locale, allow]);

  useEffect(() => {
    onActiveChange?.(suggesting || sent);
  }, [suggesting, sent, onActiveChange]);

  // ── Acomodar el panel encima del teclado ───────────────────────────────
  // Se apunta al BORDE INFERIOR del panel, no al centro del campo: así el campo
  // y sus dos botones quedan a la vista y el teclado empieza justo debajo de
  // "Cancelar" y "Enviar". La pantalla que lo contiene ya se encoge con el
  // teclado, así que el fondo de su zona desplazable es el borde del teclado.
  //
  // El teclado no aparece de inmediato ni de un salto: llega unos cientos de
  // milisegundos después y mueve todo mientras sube. Por eso no basta un solo
  // ajuste —de ahí el "en veces no se ve el campo"—: se repite mientras el
  // teclado se acomoda y cada vez que el área visible cambia de tamaño.
  const acomodar = useCallback((suave: boolean) => {
    panelRef.current?.scrollIntoView({ behavior: suave ? "smooth" : "auto", block: "end" });
  }, []);

  useEffect(() => {
    if (!suggesting) return;
    const cuadro = requestAnimationFrame(() => acomodar(true));
    const esperas = [160, 380, 620].map((espera) => window.setTimeout(() => acomodar(false), espera));
    const vv = window.visualViewport;
    const alCambiarElArea = () => {
      // Solo mientras se escribe aquí: si el foco ya salió, mover la pantalla
      // sería quitarle el sitio a otra cosa.
      if (panelRef.current?.contains(document.activeElement)) acomodar(false);
    };
    vv?.addEventListener("resize", alCambiarElArea);
    return () => {
      cancelAnimationFrame(cuadro);
      for (const id of esperas) window.clearTimeout(id);
      vv?.removeEventListener("resize", alCambiarElArea);
    };
  }, [suggesting, acomodar]);

  async function send() {
    const clean = name.trim();
    if (!clean) return;
    setSending(true);
    setError("");

    try {
      const response = await fetch("/api/categories/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: clean, locale }),
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        alreadyApproved?: boolean;
        categoryId?: string;
        error?: string;
      } | null;

      if (!response.ok || !payload?.ok) {
        setError(payload?.error ?? tr("suggestError"));
        return;
      }

      soltarFoco();
      setAvailableCategory(payload.alreadyApproved && offering ? payload.categoryId ?? null : null);
      setSent(true);
      setName("");
      setSuggesting(false);
    } catch {
      setError(tr("suggestError"));
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      ref={rootRef}
      className={cn(
        variante === "boton"
          ? ""
          : prominent
            ? (suggesting ? "w-full sm:w-auto sm:min-w-[360px]" : "")
            : cn("border-t border-[#eef2f6] px-3 py-3", !suggesting && !sent && "flex justify-center"),
        className,
      )}
    >
      {sent ? (
        <div className="space-y-2">
          <p className="inline-flex items-center gap-1.5 text-sm text-[#15803d]">
            <Check className="h-4 w-4 shrink-0" /> {availableCategory ? tr("alreadyAvailable") : thanksLabel}
          </p>
          {!user && <p className="text-sm leading-5 text-[#52627a]">{tr("guestExplanation")}</p>}
          {availableCategory && <Link href={serviceSuggestionEditorLink(availableCategory)} className="block text-sm font-bold text-[#009FD9]">{tr("complete")}</Link>}
        </div>
      ) : suggesting ? (
        <div ref={panelRef} className="scroll-mb-4 flex flex-col gap-3">
          {rowTitle && variante === "boton" && (
            <p className="text-sm font-semibold text-[#162543]">{rowTitle}</p>
          )}
          {/* The screens with their own title already say it: one explanation, never two. */}
          {(variante === "boton" || !prominent) && <p className="text-sm leading-5 text-[#52627a]">{tr(offering ? "offerExplanation" : "catalogExplanation")}</p>}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                send();
              }
            }}
            placeholder={placeholder}
            aria-label={placeholder}
            autoFocus
            onFocus={() => {
              window.setTimeout(() => acomodar(false), 0);
              window.setTimeout(() => acomodar(false), 240);
            }}
            className="h-12 w-full min-w-0 rounded-xl border border-[#d7e3ee] bg-white px-4 text-[15px] text-[#162543] placeholder:text-[#68778d] transition-shadow focus:border-[#009FD9] focus:outline-none focus:ring-4 focus:ring-[#009FD9]/15"
          />
          {similar.length > 0 && (
            <div className="text-left" data-suggestion-similar>
              <p className="text-xs font-semibold text-[#52627a]">{tr("similar")}</p>
              <ul className="mt-1.5 overflow-hidden rounded-xl border border-[#d7e3ee] bg-white">
                {similar.map((c) => {
                  const row = "flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm font-semibold text-[#162543] transition-colors hover:bg-[#f4f7fa]";
                  const inside = <><span className="min-w-0 break-words">{getCategoryLabel(c.id, locale)}</span><ChevronRight className="h-4 w-4 shrink-0 text-[#009FD9]" aria-hidden /></>;
                  return (
                    <li key={c.id} className="border-b border-[#eef2f6] last:border-b-0">
                      {onPick
                        ? <button type="button" className={row} onClick={() => { soltarFoco(); setSuggesting(false); onPick(c.id); }}>{inside}</button>
                        : <Link href={rutaDeBusqueda({ categoria: c.id })} className={row}>{inside}</Link>}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                soltarFoco();
                setSuggesting(false);
                setError("");
              }}
              className="h-11 flex-1 rounded-xl border border-[#d7e3ee] bg-white text-sm font-semibold text-[#162543] transition-colors hover:bg-[#f4f7fa]"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              disabled={!name.trim() || sending}
              onClick={send}
              // Tapping it must not blur the field first: on a phone the bars come back over the button and the tap is lost.
              onMouseDown={(event) => event.preventDefault()}
              className="h-11 flex-1 rounded-xl bg-[#009FD9] text-sm font-semibold text-white transition-colors hover:bg-[#0089bb] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {sending ? sendingLabel : sendLabel}
            </button>
          </div>
          {error && <p className="text-xs font-medium text-[#dc2626]">{error}</p>}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setError("");
            setName(defaultName.trim());
            setSuggesting(true);
          }}
          className={cn(
            variante === "boton"
              ? "flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#009FD9] px-4 text-sm font-bold text-white transition-colors hover:bg-[#0089bb]"
              : prominent
                ? "ccr-boton-tactil inline-flex items-center justify-center rounded-full bg-[#009FD9] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0089bb] transition-colors"
                : "ccr-boton-tactil inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-[#bfe3f3] bg-white px-5 text-sm font-semibold text-[#007fae] transition-colors hover:bg-[#f1f9fc]",
          )}
        >
          {variante === "boton" ? (
            <>
              <Plus className="h-4 w-4 shrink-0" />
              {notListedLabel}
            </>
          ) : (
            <>
              <Plus className="h-4 w-4 shrink-0" aria-hidden />
              {notListedLabel}
            </>
          )}
        </button>
      )}
    </div>
  );
}

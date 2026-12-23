"use client";

import type { RefObject } from "react";
import { cn } from "@/lib/utils";

/** What the server reads of one message (FLUJO_TEXTO_MAX in /api/asistente): a job description or a pasted list fits. */
export const MENSAJE_MAX = 4000;

/** The message box of both assistant screens: one line that grows with the text, so nothing written is hidden. Enter sends. */
export function CajaDeTexto({ caja, value, onChange, placeholder, className }: { caja: RefObject<HTMLTextAreaElement | null>; value: string; onChange: (texto: string) => void; placeholder: string; className?: string }) {
  return (
    <textarea ref={caja} rows={1} value={value} maxLength={MENSAJE_MAX} placeholder={placeholder} aria-label={placeholder} enterKeyHint="send"
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }}
      className={cn("max-h-36 min-w-0 flex-1 resize-none overflow-y-auto [field-sizing:content]", className)} />
  );
}

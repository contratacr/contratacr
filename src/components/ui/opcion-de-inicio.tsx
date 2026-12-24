import type { ElementType } from "react";
import { ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { IconBadge } from "@/lib/visuals/icon-badge";

/** One of the ways to start a document («¿Cómo quiere hacerlo?»): resume, letter and quote share this row and its icon. */
export function OpcionDeInicio({ icono, titulo, texto, etiqueta, onClick, href, testid }: { icono: ElementType; titulo: string; texto: string; /** Marks the recommended one. */ etiqueta?: string; onClick?: () => void; href?: string; testid: string }) {
  const clase = cn("flex w-full items-center gap-3 rounded-2xl border bg-white p-4 text-left transition-colors hover:bg-[#fafcfd]", etiqueta ? "border-[#9fd8ee] shadow-[0_10px_28px_-24px_rgba(0,127,174,0.9)]" : "border-[#e5e7eb]");
  const cuerpo = (
    <>
      <IconBadge icon={icono} active={!!etiqueta} className="h-11 w-11" glyphClassName="h-5 w-5" />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-[16px] font-black leading-5 text-[#162543]">{titulo}</span>
          {etiqueta && <span className="rounded-full bg-[#e6f6fc] px-2 py-0.5 text-[12px] font-bold text-[#006f9c]">{etiqueta}</span>}
        </span>
        <span className="mt-1 block text-[13px] leading-5 text-[#667085]">{texto}</span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-[#94a3b8]" aria-hidden />
    </>
  );
  return href ? <Link href={href} onClick={onClick} data-testid={testid} className={clase}>{cuerpo}</Link> : <button type="button" onClick={onClick} data-testid={testid} className={clase}>{cuerpo}</button>;
}

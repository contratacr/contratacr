"use client";
import { ChevronRight, FileSignature, FileUser, Mail, Tag, type LucideIcon } from "lucide-react";
import { useLocale } from "next-intl";
import { Link } from "@/i18n/navigation";
import { IconoMejorado } from "@/components/ui/icono-mejorado";

type Destino = "quotes" | "cv" | "carta";

// Same icon and tone as each tool in Herramientas (lib/pro/tools-catalog.ts freeTools, lib/iconos-tonos.ts): this list is
// what an account without Pro sees (PRO_UI off, e.g. test since Pro is admin-only), and it had lost the improved icons.
const ICONOS: Record<Destino, { icon: LucideIcon; clave: string }> = { quotes: { icon: FileSignature, clave: "quotes-free" }, cv: { icon: FileUser, clave: "cv" }, carta: { icon: Mail, clave: "letter" } };

const HERRAMIENTAS: { id: Destino; titulo: { es: string; en: string }; texto: { es: string; en: string }; soloProfesional?: boolean }[] = [
  { id: "quotes", soloProfesional: true, titulo: { es: "Cotizaciones", en: "Quotes" }, texto: { es: "Arme un presupuesto y envíelo a su cliente.", en: "Build a quote and send it to your client." } },
  { id: "cv", titulo: { es: "Crear CV", en: "Create a resume" }, texto: { es: "Llene sus datos y descargue un PDF ordenado.", en: "Fill in your details and download a tidy PDF." } },
  { id: "carta", titulo: { es: "Crear carta de presentación", en: "Create a cover letter" }, texto: { es: "Responda unas preguntas y la carta queda lista.", en: "Answer a few questions and your letter is ready." } },
];

/**
 * «Herramientas»: lo que uno arma y descarga. Las filas son las mismas de «Mi
 * perfil»: en computadora, una tarjeta con líneas entre filas y la descripción
 * debajo del título; en el teléfono, una tarjeta por fila (60 px, flecha).
 */
export function Herramientas({ esProfesional, alAbrir }: { esProfesional: boolean; alAbrir: (destino: Destino) => void }) {
  const idioma = useLocale() === "en" ? "en" : "es";
  const fila = "flex w-full items-center justify-between gap-3 border-[#eef2f6] px-4 py-4 text-left transition-colors hover:bg-[#fafafa] sm:px-5 max-sm:min-h-[60px] max-sm:rounded-2xl max-sm:border max-sm:border-[#e5e7eb] max-sm:bg-white max-sm:py-3.5";
  const cuerpo = (icon: LucideIcon, titulo: string, texto: string) => (
    <>
      <IconoMejorado icon={icon} tono="hielo" className="h-10 w-10 !shadow-none" glyphClassName="h-5 w-5" />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold leading-tight text-[#162543]">{titulo}</p>
        <p className="mt-1 text-[13px] text-[#52627a] max-sm:hidden">{texto}</p>
      </div>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center" aria-hidden="true">
        <ChevronRight className="h-5 w-5 text-[#94a3b8]" />
      </span>
    </>
  );
  return (
    <div
      data-testid="herramientas"
      className="overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white shadow-[0_10px_28px_-24px_rgba(15,23,42,0.65)] max-sm:flex max-sm:flex-col max-sm:gap-2.5 max-sm:overflow-visible max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:shadow-none"
    >
      <div className="divide-y divide-[#eef2f6] max-sm:contents">
        {HERRAMIENTAS.filter((h) => !h.soloProfesional || esProfesional).map((h) => (
          <button key={h.id} type="button" data-testid={`herramienta-${h.id}`} onClick={() => alAbrir(h.id)} className={fila}>
            {cuerpo(ICONOS[h.id].icon, h.titulo[idioma], h.texto[idioma])}
          </button>
        ))}
        {/* The public page has it for everyone; here it was missing (lib/pro/tools-catalog.ts freeTools). */}
        <Link href="/guias-de-precios" prefetch={false} data-testid="herramienta-guias" className={fila}>
          {idioma === "en" ? cuerpo(Tag, "Price guides", "See what each job usually costs, with its sources.") : cuerpo(Tag, "Guías de precios", "Vea cuánto suele costar cada trabajo, con sus fuentes.")}
        </Link>
      </div>
    </div>
  );
}

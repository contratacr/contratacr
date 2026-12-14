"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronRight, FileText, Mail, ReceiptText } from "lucide-react";
import { useLocale } from "next-intl";
import { useAuth } from "@/hooks/use-auth";
import { Skeleton } from "@/components/ui/content-loading";
import { TOOLS_ROW, TOOLS_ROW_ICON } from "@/lib/pro/tools-catalog";
import { cn } from "@/lib/utils";
import type { Quote } from "@/lib/quotes";
import { COTIZACION_ABRIR, CV_ABRIR } from "./cv-events";

/**
 * «MIS DOCUMENTOS» (14-dic-2026): al entrar a Herramientas se ve todo lo que la
 * persona ya hizo —currículums, cartas y cotizaciones— en una sola lista, del
 * más reciente al más viejo, y se abre con un toque. Antes había que entrar a
 * cada herramienta para encontrar lo suyo.
 *
 * Lee lo mismo que cada herramienta: los documentos de este dispositivo, los de
 * la cuenta (gana el editado más reciente) y las cotizaciones. No guarda nada.
 */

const CLAVE_DOCS = "ccr:cv-documentos:v3";

type Tipo = "cv" | "carta" | "quotes";
type Fila = { id: string; tipo: Tipo; titulo: string; detalle?: string; actualizado: number };
type DocLocal = { id: string; tipo: "cv" | "carta"; actualizado: number; borrador?: { etiqueta?: string; cv?: { titular?: string; nombre?: string }; carta?: { puesto?: string; empresa?: string } } };

function tituloLocal(d: DocLocal, en: boolean): string {
  const b = d.borrador ?? {};
  if (d.tipo === "cv") return b.etiqueta?.trim() || b.cv?.titular?.trim() || b.cv?.nombre?.trim() || (en ? "Resume" : "Currículum");
  return [b.carta?.puesto?.trim(), b.carta?.empresa?.trim()].filter(Boolean).join(" · ") || (en ? "Letter without a position" : "Carta sin puesto");
}

function leerLocales(uid: string, en: boolean): Fila[] {
  try {
    const lista = JSON.parse(window.localStorage.getItem(`${CLAVE_DOCS}:${uid}`) ?? "null") as DocLocal[] | null;
    if (!Array.isArray(lista)) return [];
    return lista.filter((d) => d?.id && (d.tipo === "cv" || d.tipo === "carta")).map((d) => ({ id: d.id, tipo: d.tipo, titulo: tituloLocal(d, en), actualizado: Number(d.actualizado) || 0 }));
  } catch { return []; }
}

export function MisDocumentos({ esProfesional, alAbrir }: { esProfesional: boolean; alAbrir: (tab: Tipo) => void }) {
  const en = useLocale() === "en";
  const { user } = useAuth();
  const uid = user?.id ?? "";
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [filtro, setFiltro] = useState<Tipo | "todos">("todos");
  const [todos, setTodos] = useState(false);

  useEffect(() => {
    if (!uid) return;
    let vivo = true;
    const locales = leerLocales(uid, en);
    const nube = import("@/lib/cv/nube").then(({ leerDeLaNube }) => leerDeLaNube()).catch(() => null);
    const cotizaciones = esProfesional
      ? fetch("/api/quotes").then((r) => (r.ok ? r.json() : null)).then((d) => (Array.isArray(d?.quotes) ? d.quotes as Quote[] : [])).catch(() => [] as Quote[])
      : Promise.resolve([] as Quote[]);
    void Promise.all([nube, cotizaciones]).then(([remotos, quotes]) => {
      if (!vivo) return;
      const porId = new Map(locales.map((f) => [f.id, f]));
      for (const r of remotos ?? []) {
        const local = porId.get(r.id);
        if (!local || r.actualizado > local.actualizado) porId.set(r.id, { id: r.id, tipo: r.tipo, titulo: r.titulo?.trim() || local?.titulo || (r.tipo === "cv" ? (en ? "Resume" : "Currículum") : (en ? "Letter" : "Carta")), actualizado: r.actualizado });
      }
      const docs = [...porId.values()];
      const cots: Fila[] = (quotes ?? []).filter((q) => !q.deleted_at).map((q) => ({
        id: q.id, tipo: "quotes",
        titulo: [q.title?.trim(), q.client_name?.trim()].filter(Boolean).join(" · ") || (en ? "Quote" : "Cotización"),
        detalle: q.quote_number ? `#${String(q.quote_number).padStart(4, "0")}` : undefined,
        actualizado: new Date(q.updated_at ?? q.created_at).getTime() || 0,
      }));
      setFilas([...docs, ...cots].sort((a, b) => b.actualizado - a.actualizado));
    });
    return () => { vivo = false; };
  }, [uid, en, esProfesional]);

  const tipos = useMemo(() => new Set((filas ?? []).map((f) => f.tipo)), [filas]);
  if (!uid) return null;
  const nombre: Record<Tipo, string> = { cv: en ? "Resume" : "Currículum", carta: en ? "Cover letter" : "Carta", quotes: en ? "Quote" : "Cotización" };
  const filtros: { id: Tipo | "todos"; texto: string }[] = [
    { id: "todos", texto: en ? "All" : "Todos" },
    ...(tipos.has("cv") ? [{ id: "cv" as const, texto: en ? "Resumes" : "Currículums" }] : []),
    ...(tipos.has("carta") ? [{ id: "carta" as const, texto: en ? "Letters" : "Cartas" }] : []),
    ...(tipos.has("quotes") ? [{ id: "quotes" as const, texto: en ? "Quotes" : "Cotizaciones" }] : []),
  ];
  const visibles = (filas ?? []).filter((f) => filtro === "todos" || f.tipo === filtro);
  const mostradas = todos ? visibles : visibles.slice(0, 5);
  const fecha = (t: number) => (t ? new Date(t).toLocaleDateString(en ? "en-US" : "es-CR", { day: "numeric", month: "short", year: "numeric" }) : "");
  const abrir = (f: Fila) => {
    try { window.sessionStorage.setItem(f.tipo === "quotes" ? COTIZACION_ABRIR : CV_ABRIR, f.id); } catch { /* sin almacenamiento: abre la lista de esa herramienta */ }
    alAbrir(f.tipo);
  };
  const Icono = ({ tipo }: { tipo: Tipo }) => (tipo === "cv" ? <FileText aria-hidden /> : tipo === "carta" ? <Mail aria-hidden /> : <ReceiptText aria-hidden />);

  return (
    <section className="grid gap-2" data-testid="mis-documentos" aria-busy={filas === null}>
      <h2 className="text-[15px] font-black text-[#162543]">{en ? "My documents" : "Mis documentos"}</h2>
      {filas === null ? (
        <div className="grid gap-2" data-testid="mis-documentos-cargando">
          <Skeleton className="h-[60px] w-full rounded-2xl" />
          <Skeleton className="h-[60px] w-full rounded-2xl" />
        </div>
      ) : filas.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[#d7e1ea] bg-white px-4 py-4 text-[13px] leading-5 text-[#667085]" data-testid="mis-documentos-vacio">
          {esProfesional
            ? (en ? "Your resumes, cover letters and quotes will appear here. Create the first one below." : "Aquí verá sus currículums, cartas y cotizaciones. Cree el primero abajo.")
            : (en ? "Your resumes and cover letters will appear here. Create the first one below." : "Aquí verá sus currículums y cartas. Cree el primero abajo.")}
        </p>
      ) : (
        <>
          {filtros.length > 2 && (
            <div className="flex flex-wrap gap-2" role="tablist" aria-label={en ? "Filter documents" : "Filtrar documentos"}>
              {filtros.map((f) => (
                <button key={f.id} type="button" role="tab" aria-selected={filtro === f.id} onClick={() => { setFiltro(f.id); setTodos(false); }}
                  className={cn("min-h-9 rounded-full px-3.5 text-[13px] font-bold transition-colors", filtro === f.id ? "bg-[#162543] text-white" : "border border-[#d7e1ea] bg-white text-[#475467] hover:border-[#009FD9]")}>
                  {f.texto}
                </button>
              ))}
            </div>
          )}
          <ul className="grid gap-2">
            {mostradas.map((f) => (
              <li key={`${f.tipo}:${f.id}`}>
                <button type="button" onClick={() => abrir(f)} className={TOOLS_ROW} data-testid="mis-documentos-fila" data-tipo={f.tipo}>
                  <span className={TOOLS_ROW_ICON}><Icono tipo={f.tipo} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words">{f.titulo}</span>
                    <span className="block text-[12px] font-medium text-[#667085]">{[nombre[f.tipo], f.detalle, fecha(f.actualizado)].filter(Boolean).join(" · ")}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#b6c4d4]" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          {visibles.length > 5 && (
            <button type="button" onClick={() => setTodos((v) => !v)} className="justify-self-start rounded-full px-2 py-2 text-[13px] font-bold text-[#007fae] hover:bg-[#eef6fb]">
              {todos ? (en ? "Show fewer" : "Ver menos") : (en ? `See all (${visibles.length})` : `Ver todos (${visibles.length})`)}
            </button>
          )}
        </>
      )}
    </section>
  );
}

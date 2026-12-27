"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Check, Search, X } from "lucide-react";
import { CategoryIcon } from "@/lib/visuals/section-icon";
import { CategorySuggestionBox } from "@/components/ui/category-suggestion";
import { pickerGroups as groupForPicker } from "@/lib/directory/picker-groups";
import { useSiteFeatures } from "@/components/site-features";
import { acceptsRequests } from "@/lib/data/accepts-requests";
import { useCustomCategories } from "@/lib/data/use-custom-categories";
import { getAllCategories, getAllCategoryGroups, getCategoryGroupLabel, getCategoryLabel, searchCategories } from "@/lib/data/categories";
import { cn } from "@/lib/utils";

/** Lo que más se pide en una solicitud; los que no existan o no acepten solicitudes se caen solos. */
const MAS_PEDIDOS = ["electricidad", "plomeria", "limpieza", "pintura", "mecanica", "jardineria", "aire_acondicionado", "construccion"];

/**
 * Primer paso de «Publicar solicitud» (2026-12-10, pedido del dueño): en vez del campo que abría una hoja con pastillas,
 * una pantalla ordenada. Arriba el buscador (palabras clave del catálogo, sin importar tildes), luego «Más pedidos» y
 * después todos los servicios por grupo, todo en filas divididas con el ícono del servicio. Tocar una fila la elige;
 * se avanza con «Siguiente».
 */
export function ServicioPicker({ value, onPick, error }: {
  value: string;
  onPick: (id: string) => void;
  error?: string;
}) {
  const t = useTranslations("publicarProyecto");
  const tc = useTranslations("categorySearch");
  const locale = useLocale();
  // Las categorías que aprobó el admin también se eligen aquí.
  const custom = useCustomCategories();
  const [query, setQuery] = useState("");

  const directoryOn = useSiteFeatures().directorySections.length > 0;
  const { pool, populares, grupos } = useMemo(() => {
    void custom;
    const pool = getAllCategories().filter((c) => acceptsRequests(c.id));
    const ids = new Set(pool.map((c) => c.id));
    const populares = MAS_PEDIDOS.filter((id) => ids.has(id));
    // Directory on: the divisions of Categorías; off: the catalogue groups in their own order.
    const grupos = directoryOn
      ? groupForPicker(pool, true, locale).map((g) => ({ id: g.id, nombre: g.label, items: g.items.map((c) => c.id) }))
      : getAllCategoryGroups()
        .map((g) => ({ id: g.id, nombre: getCategoryGroupLabel(g.id, locale), items: pool.filter((c) => c.groupId === g.id).map((c) => c.id) }))
        .filter((g) => g.items.length > 0);
    return { pool, populares, grupos };
  }, [custom, directoryOn, locale]);

  const resultados = useMemo(() => {
    if (!query.trim()) return [];
    const ids = new Set(pool.map((c) => c.id));
    return searchCategories(query, locale).filter((c) => ids.has(c.id)).map((c) => c.id);
  }, [query, locale, pool]);

  const filas = (ids: string[], etiqueta: string) => (
    <div role="radiogroup" aria-label={etiqueta} className="divide-y divide-[#eef2f6]">
      {ids.map((id) => {
        const sel = id === value;
        return (
          <button key={id} type="button" role="radio" aria-checked={sel} data-servicio-opcion={id} onClick={() => onPick(id)}
            className="flex min-h-14 w-full items-center gap-3 py-2.5 text-left transition-colors hover:bg-[#f8fafc] active:bg-[#f3f8fb]">
            <CategoryIcon id={id} size="md" active={sel} />
            <span className={cn("min-w-0 flex-1 break-words text-[15px] leading-snug text-[#162543]", sel ? "font-bold" : "font-semibold")}>{getCategoryLabel(id, locale)}</span>
            <span aria-hidden className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full border-2", sel ? "border-[#009FD9] bg-[#009FD9] text-white" : "border-[#c3cfdb]")}>{sel && <Check className="h-3.5 w-3.5" strokeWidth={3} />}</span>
          </button>
        );
      })}
    </div>
  );
  const titulo = "mt-6 text-[15px] font-bold text-[#162543]";

  return (
    <div data-servicio-picker>
      <div className="relative flex items-center">
        <Search aria-hidden className="pointer-events-none absolute left-3.5 h-[18px] w-[18px] text-[#68778d]" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("servicioBuscar")}
          aria-label={t("servicioBuscar")}
          enterKeyHint="search"
          data-servicio-buscar
          className={cn(
            "h-12 w-full rounded-full border bg-white pl-10 pr-10 text-base text-[#162543] placeholder:text-[#68778d] focus:border-[#009FD9] focus:outline-none focus:ring-2 focus:ring-[#009FD9]/20 [&::-webkit-search-cancel-button]:hidden",
            error ? "border-red-400" : "border-[#d7e1ea]",
          )}
        />
        {query && (
          <button type="button" onClick={() => setQuery("")} aria-label={t("clearSearch")} className="absolute right-2 grid h-9 w-9 place-items-center rounded-full text-[#68778d] hover:bg-[#f1f5f9]">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      {!query && <p className="mt-1.5 px-1 text-[13px] text-[#68778d]">{t("servicioEjemplo")}</p>}
      {error && <p role="alert" data-testid="category-field-error" className="mt-1.5 px-1 text-xs font-semibold text-red-600">{error}</p>}

      {query.trim() ? (
        resultados.length > 0 ? (
          <div className="mt-3" data-servicio-resultados>{filas(resultados, t("servicioBuscar"))}</div>
        ) : (
          <div className="mt-4">
            <p className="text-sm font-semibold text-[#374151]">{tc("noResults")}</p>
            <p className="mt-0.5 text-[13px] text-[#68778d]">{tc("noResultsHint")}</p>
            <CategorySuggestionBox
              className="mt-2"
              notListedLabel={tc("notListed")}
              placeholder={tc("suggestNamePlaceholder")}
              sendLabel={tc("send")}
              sendingLabel={tc("sending")}
              cancelLabel={tc("cancel")}
              thanksLabel={tc("suggestThanks")}
              defaultName={query}
              onPick={onPick}
              allow={acceptsRequests}
            />
          </div>
        )
      ) : (
        <>
          {populares.length > 0 && (
            <section data-servicio-mas-pedidos>
              <h3 className={titulo}>{t("masPedidos")}</h3>
              {filas(populares, t("masPedidos"))}
            </section>
          )}
          {grupos.map((g) => {
            const nombre = g.nombre;
            return (
              <section key={g.id} data-servicio-grupo={g.id}>
                <h3 className={titulo}>{nombre}</h3>
                {filas(g.items, nombre)}
              </section>
            );
          })}
          <CategorySuggestionBox
            className="mt-4"
            notListedLabel={tc("notListed")}
            placeholder={tc("suggestNamePlaceholder")}
            sendLabel={tc("send")}
            sendingLabel={tc("sending")}
            cancelLabel={tc("cancel")}
            thanksLabel={tc("suggestThanks")}
              defaultName={query}
              onPick={onPick}
              allow={acceptsRequests}
          />
        </>
      )}
    </div>
  );
}

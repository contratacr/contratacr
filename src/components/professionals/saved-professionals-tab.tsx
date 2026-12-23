"use client";
import { rutaEmpleo, rutaProyecto, rutaPromocion } from "@/lib/marketplace-url";
import { EMPLEOS_VISIBLE } from "@/lib/feature-flags";
import { cn } from "@/lib/utils";

import { createElement, useCallback, useEffect, useMemo, useState } from "react";
import { Bookmark, BriefcaseBusiness, ChevronRight, ClipboardList, ExternalLink, MapPin, Star, Tag, Trash2, Video, Wrench } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { PanelFilterEmpty, PanelListSkeleton } from "@/components/ui/content-loading";
import { StatusFilterTabs } from "@/components/dashboard/status-filter-tabs";
import { leerGuardados, quitarItem, type FilaGuardada } from "@/lib/saved/mis-guardados";
import { useAuth } from "@/hooks/use-auth";
import { formatServicePrice } from "@/lib/pricing";
import { r2Thumb } from "@/lib/r2-image-url";
import { getCategoryLabel } from "@/lib/data/categories";
import { applyPendingSavedPro, getSavedPros, syncSavedPros, unsaveProRemote, type SavedPro } from "./save-button";
import { getProfessionalDisplayName } from "@/lib/display-name";
import { ResponsiveVerifiedName } from "@/components/professionals/responsive-verified-name";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { useDashboardCacheSnapshot } from "@/hooks/use-cached-resource";
import { getDashboardCache, setDashboardCache } from "@/lib/dashboard-prefetch-cache";
import { useSiteFeatures } from "@/components/site-features";
import { SelectMenu } from "@/components/ui/select-menu";
import { BEEN_NAME, LISTS_EVENT, announceListsChanged, fetchLists, postListChange } from "@/components/saved/lists-client";
import type { SavedList, SavedListPlace } from "@/lib/directory/place-features";
import { verticalName } from "@/lib/directory/section-name";
import { sectionIconForVertical } from "@/lib/visuals/section-visuals";

// Al abrir algo desde Favoritos, el destino lleva de dónde salió: así el botón
// "Volver" de la oferta, el empleo o el perfil regresa a Favoritos y no al
// listado público, que era donde caía.
const RUTA_FAVORITOS = "/dashboard/profesional?tab=saved";

function volverAFavoritos(destino: string) {
  return `${destino}?from=${encodeURIComponent(RUTA_FAVORITOS)}`;
}

type SavedFilter = "professionals" | "offers" | "jobs" | "projects";
type SavedItem = FilaGuardada;

function text(value: unknown, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function SavedProCard({ pro, onUnsave }: { pro: SavedPro; onUnsave: (id: string) => void }) {
  const tSaved = useTranslations("savedPros");
  const tCard = useTranslations("card");
  const locale = useLocale();
  const physicalLocationLabel = [pro.cantonName, pro.provinceName].filter(Boolean).join(", ");
  const isVideoConsult = !physicalLocationLabel && (pro.videoconsulta || pro.coverage?.country);
  const locationLabel = physicalLocationLabel
    || (isVideoConsult ? tSaved("videoConsult") : tSaved("locationUnavailable"));
  const displayName = getProfessionalDisplayName(pro.fullName, pro.businessName).primaryDesktop;

  return (
    <div data-saved-item="" className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-3 gap-y-4 rounded-2xl border border-[#e5e7eb] bg-white p-4 shadow-sm transition-colors hover:bg-[#fafafa] sm:flex sm:items-center sm:gap-4">
      <div className="relative shrink-0">
        <div className={cn("flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl text-lg font-bold sm:h-14 sm:w-14", pro.avatarUrl ? "ccr-caja-imagen" : "ccr-caja-icono-plana")}>
          {pro.avatarUrl ? (
            <ProgressiveImage src={pro.avatarUrl} alt={displayName} fit="cover" wrapperClassName="h-full w-full" />
          ) : (
            displayName.split(" ").map((n) => n[0]).join("").slice(0, 2)
          )}
        </div>
      </div>

      <div className="min-w-0 flex-1">
        {/* Same verified mark as the /buscar card: the check sits right after the
            name and the name truncates before it, never the other way around. */}
        <div className="flex min-w-0 items-center text-sm font-semibold leading-5 text-[#162543]">
          <ResponsiveVerifiedName
            name={displayName}
            verified={pro.isVerified}
            verifiedLabel={tCard("verifiedShort")}
          />
        </div>
        <div className="mt-1 grid gap-1 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
          <span className="flex items-center gap-1 text-xs text-[#6b7280]">
            <Wrench className="h-3 w-3 shrink-0 text-[#374151]" /> {getCategoryLabel(pro.categoryId, locale)}
          </span>
          <span className="flex items-center gap-1 text-xs text-[#6b7280]">
            {isVideoConsult ? <Video className="h-3 w-3 shrink-0 text-[#374151]" /> : <MapPin className="h-3 w-3 shrink-0 text-[#374151]" />}
            {locationLabel}
          </span>
        </div>
        <div className="mt-1 flex items-center gap-1">
          {pro.reviewCount > 0 ? (
            <>
              <Star className="h-3 w-3 fill-yellow-400 text-yellow-400" />
              <span className="text-xs font-medium text-[#374151]">{pro.ratingAvg.toFixed(1)}</span>
              <span className="text-xs text-[#68778d]">({pro.reviewCount})</span>
            </>
          ) : null}
          {pro.hourlyRate && (
            <span className="ml-2 text-xs text-[#68778d]">
              · {formatServicePrice(pro.hourlyRate, "por_hora", locale)}
            </span>
          )}
        </div>
      </div>

      <div className="col-span-2 flex min-w-0 items-center gap-2 sm:col-span-1 sm:shrink-0">
        <Button variant="outline" size="sm" className="min-w-0 flex-1 sm:flex-none" asChild>
          <Link href={volverAFavoritos(`/profesionales/${pro.slug}`)}>
            <ExternalLink className="h-3.5 w-3.5" />
            {tSaved("viewProfile")}
          </Link>
        </Button>
        {/* El mismo basurero que en Ofertas y Empleos: las tres pestañas de
            Favoritos se ven juntas y la acción de quitar tiene que ser una sola.
            El marcador azul relleno además no informaba nada aquí —en una lista
            donde TODO está guardado, sale igual en cada fila— y no se leía como
            "quitar" hasta descubrir que era un interruptor. */}
        <button
          type="button"
          onClick={() => onUnsave(pro.id)}
          aria-label={tSaved("unsave")}
          className="rounded-xl p-2 text-[#8fa1b6] transition-colors hover:bg-red-50 hover:text-red-500"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/** Businesses the person saved: every list but «He estado» (places visited, not favourites), each place once. */
function savedPlacesOf(lists: SavedList[]): SavedListPlace[] {
  const bySlug = new Map<string, SavedListPlace>();
  for (const list of lists) if (list.name !== BEEN_NAME) for (const place of list.places) bySlug.set(place.slug, place);
  return [...bySlug.values()];
}

function SavedPlaceCard({ place, onUnsave }: { place: SavedListPlace; onUnsave: (slug: string) => void }) {
  const t = useTranslations("savedPros");
  const locale = useLocale();
  return (
    <div data-saved-item="" data-saved-place={place.slug} className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-3 gap-y-4 rounded-2xl border border-[#e5e7eb] bg-white p-4 shadow-sm transition-colors hover:bg-[#fafafa] sm:flex sm:items-center sm:gap-4">
      <div className="ccr-caja-icono !shadow-none flex h-16 w-16 shrink-0 items-center justify-center rounded-full sm:h-14 sm:w-14">{createElement(sectionIconForVertical(place.vertical), { className: "h-6 w-6", "aria-hidden": true })}</div>
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-semibold leading-5 text-[#162543]">{place.name}</p>
        <div className="mt-1 grid gap-1 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
          <span className="flex items-center gap-1 text-xs text-[#6b7280]"><Tag className="h-3 w-3 shrink-0 text-[#374151]" /> {verticalName(place.vertical, locale === "en")}</span>
          {place.area && <span className="flex items-center gap-1 text-xs text-[#6b7280]"><MapPin className="h-3 w-3 shrink-0 text-[#374151]" /> {place.area}</span>}
        </div>
      </div>
      <div className="col-span-2 flex min-w-0 items-center gap-2 sm:col-span-1 sm:shrink-0">
        <Button variant="outline" size="sm" className="min-w-0 flex-1 sm:flex-none" asChild>
          <Link href={volverAFavoritos(`/negocios/${place.slug}`)}><ExternalLink className="h-3.5 w-3.5" />{t("viewProfile")}</Link>
        </Button>
        <button type="button" onClick={() => onUnsave(place.slug)} aria-label={t("unsave")} className="rounded-xl p-2 text-[#8fa1b6] transition-colors hover:bg-red-50 hover:text-red-500"><Trash2 className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

function SavedGenericCard({ item, onRemove }: { item: SavedItem; onRemove: (item: SavedItem) => void }) {
  const t = useTranslations("savedPros");
  const snapshot = item.snapshot ?? {};
  const isJob = item.item_type === "job";
  const isProject = item.item_type === "project";
  const title = text(snapshot.title, isJob ? t("favoriteJob") : isProject ? t("favoriteProject") : t("favoriteOffer"));
  const owner = text(snapshot.employer_name ?? snapshot.professional_name, "ContrataCR");
  const image = text(snapshot.image_url ?? snapshot.employer_avatar_url ?? snapshot.professional_avatar_url);
  const meta = isJob || isProject
    ? [text(snapshot.location_label, "Costa Rica"), text(snapshot.salary)].filter(Boolean).join(" · ")
    : [text(snapshot.service_label), text(snapshot.price)].filter(Boolean).join(" · ");
  const ficha = { id: item.item_id, title: typeof snapshot.title === "string" ? snapshot.title : "" };
  const href = volverAFavoritos(isJob ? rutaEmpleo(ficha) : isProject ? rutaProyecto(ficha) : rutaPromocion(ficha));
  const Icon = isJob ? BriefcaseBusiness : isProject ? ClipboardList : Tag;

  return (
    <div data-saved-item="" className="grid grid-cols-[56px_minmax(0,1fr)] gap-3 rounded-2xl border border-[#e5e7eb] bg-white p-4 shadow-sm transition-colors hover:bg-[#fafafa] sm:flex sm:items-center">
      {/* La misma caja que la tarjeta del profesional de al lado: en Favoritos
          las cuatro pestañas se ven seguidas y esta traía su propio azul, así
          que la misma lista cambiaba de aspecto al cambiar de pestaña. */}
      <div className={cn("flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden", image ? "rounded-2xl ccr-caja-imagen" : "rounded-full ccr-caja-icono !shadow-none")}>
        {image ? <ProgressiveImage src={r2Thumb(image, 112)} alt={title} fit="cover" wrapperClassName="h-full w-full" /> : <Icon className="h-5 w-5" />}
      </div>
      {/* Sin etiqueta EMPLEO / OFERTA: lo dice el botón («Ver empleo» / «Ver
          oferta»), que se lee igual con pestañas y sin ellas. */}
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-extrabold text-[#162543]">{title}</h3>
        <p className="mt-0.5 break-words text-sm font-semibold text-[#53657d]">{owner}</p>
        {meta && <p className="mt-1 break-words text-xs font-semibold text-[#007fae]">{meta}</p>}
      </div>
      <div className="col-span-2 flex min-w-0 items-center gap-2 sm:col-span-1 sm:shrink-0">
        <Button variant="outline" size="sm" className="min-w-0 flex-1 sm:flex-none" asChild>
          <Link href={href}>
            <ExternalLink className="h-3.5 w-3.5" />
            {/* "Ver oferta" / "Ver empleo", no "Ver" a secas: las tres pestañas de
                Favoritos se ven juntas y la de profesionales ya decía "Ver perfil".
                El nombre dice qué se abre y las tres quedan con la misma forma. */}
            {isJob ? t("viewJob") : isProject ? t("viewProject") : t("viewOffer")}
          </Link>
        </Button>
        <button
          type="button"
          onClick={() => onRemove(item)}
          aria-label={t("unsave")}
          className="rounded-xl p-2 text-[#8fa1b6] transition-colors hover:bg-red-50 hover:text-red-500"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/**
 * Favoritos (owner 2026-12-22): with the directory on, professionals and businesses are ONE list («Perfiles»), like the
 * search, with a filter by category; «Mis listas» is a link next to it instead of a second place for saved businesses.
 */
export function SavedProfessionalsTab({ alAbrirListas }: { alAbrirListas?: () => void }) {
  const t = useTranslations("savedPros");
  const locale = useLocale();
  const directoryOn = useSiteFeatures().directorySections.length > 0;
  const [category, setCategory] = useState("");
  const { user, loading: authLoading } = useAuth();
  const prosKey = user ? `saved:professionals:${user.id}` : null;
  const itemsKey = user ? `saved:items:${user.id}` : null;
  const cachedPros = useDashboardCacheSnapshot<SavedPro[]>(prosKey);
  const cachedItems = useDashboardCacheSnapshot<SavedItem[]>(itemsKey);
  const placesKey = user && directoryOn ? `saved:places:${user.id}` : null;
  const cachedPlaces = useDashboardCacheSnapshot<SavedListPlace[]>(placesKey);
  const [placesState, setPlaces] = useState<SavedListPlace[]>([]);
  const [placesFailed, setPlacesFailed] = useState(false);
  const [prosState, setSavedPros] = useState<SavedPro[]>([]);
  const [itemsState, setSavedItems] = useState<SavedItem[]>([]);
  const [filter, setFilter] = useState<SavedFilter>("professionals");
  const [mounted, setMounted] = useState(false);
  const savedPros = !mounted && cachedPros !== null ? cachedPros : prosState;
  const savedItems = !mounted && cachedItems !== null ? cachedItems : itemsState;
  const savedPlaces = !mounted && cachedPlaces !== null ? cachedPlaces : placesState;

  const refreshPros = useCallback(() => {
    setSavedPros(user ? getSavedPros(user.id) : []);
  }, [user]);

  const refreshItems = useCallback(async () => {
    if (!user) {
      setSavedItems([]);
      return;
    }
    const data = await leerGuardados(user.id);
    if (!data) {
      // No se pudo leer: se queda lo que había, en pantalla o en el caché.
      setSavedItems((prev) => prev.length ? prev : getDashboardCache<SavedItem[]>(`saved:items:${user.id}`) ?? prev);
      return;
    }
    const filas = data.filter((item) => item.item_type === "offer" || item.item_type === "job" || item.item_type === "project");
    setSavedItems(filas);
    // Caché de sesión: la próxima entrada a Favoritos pinta esto de inmediato.
    setDashboardCache(`saved:items:${user.id}`, filas);
  }, [user]);

  const refreshPlaces = useCallback(async () => {
    if (!placesKey) return;
    const lists = await fetchLists();
    setPlacesFailed(!lists);
    if (!lists) return;
    const rows = savedPlacesOf(lists);
    setPlaces(rows);
    setDashboardCache(placesKey, rows);
  }, [placesKey]);

  useEffect(() => {
    // Los profesionales guardados viven en el navegador: se leen de una vez, sin
    // esperar la sincronización con el servidor. Antes se leían DESPUÉS de ella,
    // así que la pestaña —que abre en Profesionales— alcanzaba a pintar «no
    // tenés profesionales guardados» con el favorito ya en el disco.
    refreshPros();
    queueMicrotask(async () => {
      if (user) {
        await applyPendingSavedPro(user.id);
        await Promise.all([syncSavedPros(user.id, true), refreshItems(), refreshPlaces()]);
      }
      if (user) setDashboardCache(`saved:professionals:${user.id}`, getSavedPros(user.id));
      setMounted(true);
      refreshPros();
    });
    const refreshAll = () => {
      refreshPros();
      void refreshItems();
    };
    const refreshLists = () => void refreshPlaces();
    window.addEventListener(LISTS_EVENT, refreshLists);
    window.addEventListener("savedProsChanged", refreshAll);
    window.addEventListener("savedItemsChanged", refreshAll);
    return () => {
      window.removeEventListener(LISTS_EVENT, refreshLists);
      window.removeEventListener("savedProsChanged", refreshAll);
      window.removeEventListener("savedItemsChanged", refreshAll);
    };
  }, [refreshItems, refreshPlaces, refreshPros, user]);

  async function handleUnsavePro(id: string) {
    setSavedPros((prev) => prev.filter((p) => p.id !== id));
    if (user) await unsaveProRemote(id, user.id);
  }

  async function handleUnsavePlace(slug: string) {
    const lists = (await fetchLists()) ?? [];
    const results = await Promise.all(lists.filter((l) => l.name !== BEEN_NAME && l.places.some((p) => p.slug === slug))
      .map((l) => postListChange({ action: "remove", listId: l.listId, revision: l.revision, slug })));
    if (results.length > 0 && results.every((r) => r.ok)) setPlaces((prev) => prev.filter((p) => p.slug !== slug));
    announceListsChanged();
  }

  async function handleRemoveItem(item: SavedItem) {
    if (!user) return;
    // Sale al tocar; si no se pudo quitar, vuelve a su lugar.
    const antes = savedItems;
    setSavedItems((prev) => prev.filter((current) => current.id !== item.id));
    if (!await quitarItem(user.id, item.item_type, item.item_id)) {
      setSavedItems((prev) => prev.some((p) => p.id === item.id) ? prev : antes.filter((i) => i.id === item.id || prev.some((p) => p.id === i.id)));
      return;
    }
    window.dispatchEvent(new CustomEvent("savedItemsChanged"));
  }

  const offers = useMemo(() => savedItems.filter((item) => item.item_type === "offer"), [savedItems]);
  const jobs = useMemo(() => savedItems.filter((item) => item.item_type === "job"), [savedItems]);
  const projects = useMemo(() => savedItems.filter((item) => item.item_type === "project"), [savedItems]);
  // One list by name; its categories are only the ones something saved belongs to.
  const profiles = useMemo(() => [
    ...savedPros.map((pro) => ({ key: `pro-${pro.id}`, name: getProfessionalDisplayName(pro.fullName, pro.businessName).primaryDesktop, category: getCategoryLabel(pro.categoryId, locale), pro, place: null })),
    ...savedPlaces.map((place) => ({ key: `place-${place.slug}`, name: place.name, category: verticalName(place.vertical, locale === "en"), pro: null, place })),
  ].sort((a, b) => a.name.localeCompare(b.name, locale)), [savedPros, savedPlaces, locale]);
  const categories = useMemo(() => [...new Set(profiles.map((p) => p.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, locale)), [profiles, locale]);
  const shownCategory = categories.includes(category) ? category : "";
  const shownProfiles = shownCategory ? profiles.filter((p) => p.category === shownCategory) : profiles;
  const total = profiles.length + offers.length + jobs.length + projects.length;
  // Los filtros de Favoritos son por TIPO, no por etapa: un profesional, una
  // promoción y un empleo son cosas distintas y se revuelven si se juntan. Se
  // dibujan siempre, con su conteo.
  const todoJunto = false as boolean;
  const showPros = todoJunto || filter === "professionals";
  const showOffers = todoJunto || filter === "offers";
  const showJobs = todoJunto || filter === "jobs";
  const showProjects = todoJunto || filter === "projects";

  // Los tres tipos que se pueden guardar. Se abre en Profesionales, que es lo
  // que casi siempre se viene a buscar.
  const availableFilters: SavedFilter[] = (["professionals", "offers", "jobs", "projects"] as SavedFilter[]).filter((f) => EMPLEOS_VISIBLE || f !== "jobs");

  const selectedCount = todoJunto ? total : filter === "professionals" ? shownProfiles.length : filter === "offers" ? offers.length : filter === "projects" ? projects.length : jobs.length;

  // Esqueleto mientras la pestaña que se está viendo no tenga nada que pintar.
  // Antes bastaba con que CUALQUIER tipo tuviera algo (`total`): con las
  // promociones en caché y los profesionales todavía en camino, la sección se
  // daba por cargada y enseñaba el vacío de Profesionales durante medio
  // segundo. Un vacío es una respuesta —«no hay nada»—, y mientras se carga
  // todavía no se sabe.
  const selectedCached = filter === "professionals" ? cachedPros !== null && (!placesKey || cachedPlaces !== null) : cachedItems !== null;
  if (authLoading || (!mounted && !selectedCached && (filter === "professionals" || selectedCount === 0))) return <PanelListSkeleton rows={3} withTabs />;

  const tabs = availableFilters.map((id) => ({ id }));
  const tabLabels: Record<string, string> = {
    professionals: directoryOn ? t("profilesTab") : t("professionalsTab"),
    offers: t("offersTab"),
    jobs: t("jobsTab"),
    projects: t("projectsTab"),
  };
  const selectedEmptyLabel = todoJunto
    ? t("emptyNothingSaved")
    : filter === "professionals"
    ? (placesFailed ? t("placesError") : directoryOn ? t("emptyProfiles") : t("emptyProfessionals"))
    : filter === "offers"
      ? t("emptyOffers")
      : filter === "jobs"
        ? t("emptyJobs")
      : filter === "projects"
        ? t("emptyProjects")
        : t("emptyNothingSaved");

  return (
    <div className="ccr-native-safe-list-end space-y-4">
      <StatusFilterTabs
        tabs={tabs}
        value={filter}
        onChange={(id) => setFilter(id as SavedFilter)}
        labelFor={(id) => tabLabels[id] ?? id}
        variant="chips"
        limpiable={false}
      />

      {directoryOn && filter === "professionals" && (categories.length > 1 || alAbrirListas) && (
        <div className="flex items-center justify-between gap-4">
          {categories.length > 1 ? (
            <div data-saved-category className="min-w-0 flex-1 sm:max-w-64">
              <SelectMenu value={shownCategory} onChange={setCategory} options={[{ value: "", label: t("allCategories") }, ...categories.map((c) => ({ value: c, label: c }))]} placeholder={t("allCategories")} />
            </div>
          ) : <span />}
          {alAbrirListas && (
            <button type="button" onClick={alAbrirListas} data-saved-companies className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm font-bold text-[#007fae] hover:underline">
              {t("myLists")}<ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>
      )}
      {placesFailed && selectedCount > 0 && filter === "professionals" && <p role="alert" className="text-sm font-semibold text-[#b42318]">{t("placesError")}</p>}

      {/* Tarjetas separadas, como Citas, Proyectos y Postulaciones: en el teléfono
          cada favorito ocupa tres o cuatro renglones y termina con su propia fila
          de botón, así que es un elemento, no un renglón de directorio. Unidos,
          esa fila de botón se pegaba al siguiente favorito. */}
      <div className="flex flex-col gap-3.5">
        {showPros && shownProfiles.map((p) => p.pro ? <SavedProCard key={p.key} pro={p.pro} onUnsave={handleUnsavePro} /> : p.place ? <SavedPlaceCard key={p.key} place={p.place} onUnsave={handleUnsavePlace} /> : null)}
        {showOffers && offers.map((item) => <SavedGenericCard key={item.id} item={item} onRemove={handleRemoveItem} />)}
        {showJobs && jobs.map((item) => <SavedGenericCard key={item.id} item={item} onRemove={handleRemoveItem} />)}
        {showProjects && projects.map((item) => <SavedGenericCard key={item.id} item={item} onRemove={handleRemoveItem} />)}
        {/* El mismo vacío que el resto del app —tarjeta blanca de borde continuo—
            en lugar de un bloque suelto sobre el gris: aquí se veía distinto de
            Ofertas, Empleos o Soporte. */}
        {selectedCount === 0 && (
          <PanelFilterEmpty
            icon={Bookmark}
            title={selectedEmptyLabel}
            action={filter === "professionals" ? <Button asChild><Link href="/profesionales">{t("searchPros")}</Link></Button> : undefined}
          />
        )}
      </div>
    </div>
  );
}

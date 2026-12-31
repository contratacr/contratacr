"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft, Bell, Menu, Sparkles, X } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useAuth } from "@/hooks/use-auth";
import { ContrataCRMark } from "@/components/brand/brand-logo";
import { cerrarYAbrir, useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";
import { CABECERA_BOTON, CABECERA_GLIFO, CABECERA_TITULO } from "@/components/layout/cabecera";
import { PANEL_LATERAL } from "@/components/layout/panel-lateral";
import { SaveStatusProvider } from "@/components/dashboard/save-status-context";
import { useSiteFeatures } from "@/components/site-features";
import { NavMessagesIcon } from "@/components/layout/nav-messages-icon";
import { AlCuerpo } from "@/components/ui/al-cuerpo";
import { PanelBodyReady } from "@/components/ui/section-skeletons";
import { EsqueletosSinEspera } from "@/components/ui/skeleton-continuity";
import { cabeceraLlevaAsistente } from "@/lib/asistente/donde-se-muestra";
import { documentoRecienAbierto, iniciarSeccionArriba, noInsistirArriba } from "@/lib/ir-al-inicio";
import { useDarkStatusBar } from "@/lib/native-status-bar";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { OPEN_IN_BUSINESS } from "@/lib/pro/business-tab";
import { proHubItemActive } from "@/lib/pro/hub-sections";
import { PRO_PATH_CHANGED, backPro, currentProPath, navigatePro, panelProTab, proMayLeave, proUp, proUpFromSection, pushProPath, setProNavigationAccount } from "@/lib/pro/navigation";
import { useProPlaceHub } from "@/lib/pro/place-hub-client";
import { PRO_MENU_HOME_ICON, panelProGroup, panelProTitle, proMenuGroups, proMenuHomeLabel, proMenuItemModule, proMenuStartLabel, type ProMenuGroup, type ProMenuItem } from "@/lib/pro/pro-menu";
import { menuWithout } from "@/lib/pro/parts-by-route";
import type { NegocioInicial } from "@/lib/pro/pro-space-profile";
import { serverSimpleMode, useProSimpleModeState } from "@/lib/pro/simple-mode-client";
import { cn } from "@/lib/utils";
import { regresoPorHistorial, salirDelPanel } from "@/lib/volver-por-historial";
import { EnPanelDeNegocio } from "./en-panel-de-negocio";
import { openProMenuItem } from "./management-shell";
import { ProSectionLoading } from "./pro-section-loading";
import { FirstSteps, HomeStepsBar } from "./home-guide";
import { EsqueletoDeHoy } from "./esqueleto-de-seccion";
import { TilesDelNegocio } from "./tiles-del-negocio";
import { ProAccessConfirmed } from "./use-local-pro-access";
import { NegocioDelMiembro } from "./use-cuenta-del-negocio";
import { EnSuObjeto, hasRoute } from "./use-has-route";
import { useIsProDesktop, useIsProPhone } from "./use-is-pro-phone";
import { useJobSeed } from "./job-opening";
import { openJobOf, useProSearchParams } from "./use-pro-search-params";
import { PRO_JOB_BACK } from "@/lib/pro/job-open";
import { jobSectionLabel } from "@/lib/pro/job-sections";

// The sections are drawn in the browser only, so the server bundle of the Pro Worker does not carry them (size budget,
// docs/infra/pro-worker-split.md). The frame, the menu, the title and the home are in the server's HTML.
const NegocioSecciones = dynamic(() => import("./negocio-secciones").then((m) => m.NegocioSecciones), { ssr: false, loading: () => <ProSectionLoading /> });

// The bell only exists with a session, in the browser: loaded apart so the server bundle of the Pro Worker does not grow. Its place is kept.
const NotificationBell = dynamic(() => import("@/components/notifications/notification-bell").then((m) => m.NotificationBell), { ssr: false, loading: () => <Bell aria-hidden className="h-5 w-5" /> });
/** The sections of this panel; any other `tab` that belongs to the business (old ones) opens its home. */
const SECCIONES = new Set(["pro_tools", "pro_company", "pro_projects", "pro_files", "pro_tasks", "pro_hours", "pro_notifications", "pro_leads", "pro_team", "pro_editions", "pro_estimates", "pro_reports", "pro_agenda", "pro_clients", "pro_inventory", "pro_expenses", "pro_payments", "pro_billing"]);
/** The header slot some sections fill with their own «+» or «…». Only one per id: the header shown at this width has it. */
const HUECOS: Record<string, string> = { pro_files: "pro-company-file-actions", pro_leads: "pro-lead-actions", pro_estimates: "pro-estimate-actions" };

/** A page of the panel with its own address (the team, the restaurant, the inventory): what follows /dashboard/pro/. An open project is
 * not one of them: it is drawn with the sections (negocio-secciones.tsx). */
const paginaDe = (ruta: string) => /\/dashboard\/pro\/(?!trabajo(?:\/|$))(.+?)\/?$/.exec(ruta)?.[1] ?? null;
/** The title of each page; the team is a section of the menu. */
const TITULOS = { asistente: "asistente", "reservas-mesa": "reservas-mesa", menu: "menu", lugar: "lugar", "inventario/vehiculos": "vehiculos", "inventario/inmuebles": "inmuebles" } as const;

/** A plain click is ours; with a key or the middle button it is the browser's (another tab). */
const esToqueNormal = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/**
 * «Mi negocio», a panel of its own (owner 2026-12-29: «un panel aparte, como el de administración», computer and phone). It draws only
 * the frame, once: moving to another section changes the title, the row that is marked and the body, never the frame. Who may enter is
 * decided by the server (requirePro) and by each route; nothing here grants anything.
 * `cuenta`: the account the server let in; without it (a member of a company) the sections wait for their own check.
 * `negocio`: the business such a member works in (use-cuenta-del-negocio.ts).
 * `suelto`: drawn by the page and not by the layout (first visit): another address loads the document, which brings the shared frame.
 * `children`: the page of this address (dashboard/pro/layout.tsx); empty for the sections, which are drawn here and stay mounted while a page is open.
 */
export function NegocioPanel({ cuenta, negocio, inicial, suelto = false, children }: { cuenta?: string; negocio?: string; inicial: NegocioInicial; suelto?: boolean; children?: ReactNode }) {
  const t = useTranslations("NegocioPanel");
  const tCabecera = useTranslations("header");
  const locale = useLocale();
  const en = locale === "en";
  const base = `${prefijoDeIdioma(locale)}/dashboard`;
  const params = useProSearchParams();
  const router = useRouter();
  const ruta = usePathname() ?? "", busqueda = useSearchParams()?.toString() ?? "";
  const pagina = paginaDe(ruta);
  // The router commits an address without telling the screens that read it from the browser: they are told before the paint.
  useLayoutEffect(() => { window.dispatchEvent(new Event(PRO_PATH_CHANGED)); }, [ruta, busqueda]);
  const pedida = panelProTab(params.get("tab") ?? "pro_tools");
  const tab = SECCIONES.has(pedida) ? pedida : "pro_tools";
  const grupo = params.get("grupo");
  const preparando = params.get("prepararVisita") === "1";
  const enInicio = !pagina && tab === "pro_tools" && !preparando;
  const inicio = enInicio && !grupo;

  // The server's answer is painted at once and stored for the sections.
  useLayoutEffect(() => { if (inicial.sencillo !== undefined) serverSimpleMode(inicial.sencillo); }, [inicial.sencillo]);
  const sencillo = (useProSimpleModeState() ?? inicial.sencillo) === true;
  const lugar = useProPlaceHub(true) ?? inicial.lugar;
  const grupos = useMemo(() => menuWithout(proMenuGroups(en, lugar, sencillo), (route) => hasRoute(inicial.enSuObjeto, route)), [en, lugar, sencillo, inicial.enSuObjeto]);
  const items = useMemo(() => grupos.flatMap((g) => g.items), [grupos]);
  // A project is one more screen of this panel: its name (or its open section) in this header, and «Proyectos» marked in the menu.
  const proyecto = pagina ? null : openJobOf(params);
  const semilla = useJobSeed(proyecto);
  const pestanaDelMenu = proyecto ? "pro_projects" : tab === "pro_estimates" ? "quotes" : tab;
  const activo = (item: ProMenuItem) => pagina
    ? pagina === "equipo" ? item.tab === "pro_team" : !!item.href?.endsWith(`/dashboard/pro/${pagina}`)
    : proHubItemActive(item, items, pestanaDelMenu, params);
  const titulo = proyecto ? jobSectionLabel(params.get("vistaTrabajo"), en) ?? semilla?.name ?? <span aria-label={en ? "Project" : "Proyecto"} className="ccr-skeleton-shimmer inline-block h-5 w-44 max-w-full rounded-full align-middle" />
    : (pagina ? pagina in TITULOS ? t(`pages.${TITULOS[pagina as keyof typeof TITULOS]}`) : panelProTitle(en, lugar, "pro_team", new URLSearchParams(), sencillo) : panelProTitle(en, lugar, tab, params, sencillo)) ?? proMenuHomeLabel(en);
  const volverA = proyecto ? (params.get("vistaTrabajo") ? t("backToProject") : t("backToList")) : t("backToHome");

  const { user } = useAuth();
  const actor = user?.id ?? cuenta ?? null;
  useEffect(() => { setProNavigationAccount(actor); return () => setProNavigationAccount(null); }, [actor]);
  useDarkStatusBar(true, true);
  const telefono = useIsProPhone();
  // The phone header is hidden on a computer by CSS: its Mensajes and bell are there from the first paint, and leave once it is known.
  const escritorio = useIsProDesktop();
  const conCuenta = !!(user || cuenta);
  const hueco = pagina ? null : HUECOS[tab] ?? null;
  const conAsistente = useSiteFeatures().directorySections.length > 0 && cabeceraLlevaAsistente("/dashboard/pro", params.get("tab"));

  const pantalla = pagina ?? `${tab}|${grupo ?? ""}|${params.get("empresa") ?? ""}|${proyecto ?? ""}`;
  // The header names what was asked for at once; its body is pro-keep-alive.tsx's.
  const cabeza = { pantalla, titulo, inicio, volverA, hueco };

  // Every section opens at its top; coming back through the history puts it where it was left (owner 2026-12-31). The browser cannot:
  // it restores before the screen it goes back to is drawn.
  const primera = useRef(true);
  const arriba = cabeza.pantalla;
  useLayoutEffect(() => {
    const alAbrir = primera.current;
    primera.current = false;
    if (alAbrir && documentoRecienAbierto() || regresoPorHistorial()) return;
    iniciarSeccionArriba();
  }, [arriba]);
  // The place of each address drawn here (a section, a filter, an open record). A scroll counts only while the address is still that one.
  const lugarDibujado = `${arriba}?${params.toString()}`;
  const alturas = useRef(new Map<string, number>());
  const pantallaAnterior = useRef(arriba);
  useLayoutEffect(() => {
    const otraPantalla = pantallaAnterior.current !== arriba;
    pantallaAnterior.current = arriba;
    const direccionSuya = currentProPath();
    const anotar = () => { if (currentProPath() === direccionSuya) alturas.current.set(lugarDibujado, window.scrollY); };
    const altura = alturas.current.get(lugarDibujado) ?? (otraPantalla ? 0 : undefined);
    // A return right after entering a section: that section's own «stay at the top» must not undo it.
    if (regresoPorHistorial() && altura !== undefined) { noInsistirArriba(); window.scrollTo({ top: altura, behavior: "instant" }); }
    window.addEventListener("scroll", anotar, { passive: true });
    return () => window.removeEventListener("scroll", anotar);
  }, [lugarDibujado, arriba]);

  /** Another address of this panel: the frame stays and only the content changes. The open editor is asked first. */
  const irDentro = useCallback((destino: string, enSuLugar = false) => {
    if (!proMayLeave(destino)) return;
    if (suelto) window.location[enSuLugar ? "replace" : "assign"](destino);
    // A section needs nothing from the server: it opens at once, whatever the page that is left was waiting for.
    else if (!paginaDe(destino.split("?")[0])) {
      const estado = { ...window.history.state };
      for (const propio of ["__NA", "_N", "ccrProNavigation", "ccrUnsavedGuard", "ccrPasoInterno"]) delete estado[propio];
      if (enSuLugar) window.history.replaceState(estado, "", destino); else window.history.pushState(estado, "", destino);
      window.dispatchEvent(new Event(PRO_PATH_CHANGED));
    } else if (enSuLugar) router.replace(destino, { scroll: false }); else router.push(destino, { scroll: false });
  }, [router, suelto]);
  /** A link of a page to another address of the panel does not load the document again. */
  const alTocarEnlace = (e: MouseEvent<HTMLElement>) => {
    const enlace = (e.target as Element).closest?.<HTMLAnchorElement>("a[href]");
    if (!enlace || e.defaultPrevented || !esToqueNormal(e) || enlace.target && enlace.target !== "_self" || enlace.hasAttribute("download") || enlace.origin !== window.location.origin) return;
    if (!enlace.pathname.startsWith(`${base}/pro/`) && enlace.pathname !== `${base}/pro` || enlace.pathname === window.location.pathname && enlace.hash) return;
    e.preventDefault();
    irDentro(enlace.pathname + enlace.search);
  };

  // The assistant, open over the panel, asks for one of its screens: no page load.
  useEffect(() => {
    const abrir = (evento: Event) => {
      const ruta = (evento as CustomEvent<{ ruta?: string }>).detail?.ruta;
      if (!ruta) return;
      evento.preventDefault();
      if (paginaDe(window.location.pathname)) irDentro(ruta); else pushProPath(ruta);
    };
    window.addEventListener(OPEN_IN_BUSINESS, abrir);
    return () => window.removeEventListener(OPEN_IN_BUSINESS, abrir);
  }, [irDentro]);

  const [menu, setMenu] = useState(false);
  const cerrarMenu = useCallback(() => setMenu(false), []);

  const miPanel = `${base}/profesional`;
  /** Leaves every entry of this panel behind, so the arrow of Mi panel never comes back in. */
  const irAMiPanel = useCallback(() => {
    if (proMayLeave(miPanel)) salirDelPanel(miPanel, (ruta) => /^\/dashboard\/pro(?:\/|$)/.test(ruta));
  }, [miPanel]);

  // From the open menu: it stays painted until Mi panel arrives, so the screen changes once (owner 2026-12-31). Leaving takes its
  // history entry with it (salirDelPanel). An editor with unsaved changes keeps the screen: the menu closes and shows its notice.
  const salirConElMenu = useCallback(() => {
    if (proMayLeave(miPanel)) salirDelPanel(miPanel, (ruta) => /^\/dashboard\/pro(?:\/|$)/.test(ruta));
    else cerrarMenu();
  }, [miPanel, cerrarMenu]);
  // A page that comes back from the browser's memory does not come back with its menu open.
  useEffect(() => {
    const alVolver = (e: PageTransitionEvent) => { if (e.persisted) cerrarMenu(); };
    window.addEventListener("pageshow", alVolver);
    return () => window.removeEventListener("pageshow", alVolver);
  }, [cerrarMenu]);

  /** «←»: a step open inside the section → the home (or the screen of a group, when it was opened there) → Mi panel. */
  function volver() {
    if (proyecto) {
      // The open project answers; while it is still loading, the arrow goes back to where it was opened from.
      if (window.dispatchEvent(new Event(PRO_JOB_BACK, { cancelable: true }))) backPro(`${base}/pro?tab=pro_projects`);
      return;
    }
    if (inicio) { irAMiPanel(); return; }
    if (pagina) { irDentro(`${base}/pro?tab=pro_tools`, true); return; }
    if (enInicio) { proUp(null); return; }
    const delGrupo = panelProGroup(en, lugar, tab, params, sencillo) || null;
    // An editor with unsaved changes keeps the screen: it shows its own notice.
    if (!proMayLeave(`${window.location.pathname}?${new URLSearchParams(delGrupo ? { tab: "pro_tools", grupo: delGrupo } : { tab: "pro_tools" })}`)) return;
    const paso = [...params.keys()].some((clave) => !["tab", "mode", "empresa", "pestana"].includes(clave));
    if (paso && backPro()) return;
    proUpFromSection(delGrupo);
  }

  const direccion = (item: ProMenuItem) => item.href ?? `${base}/pro?${new URLSearchParams({ tab: item.team ? "pro_team" : panelProTab(item.tab), ...item.extra })}`;
  const abrir = (item: ProMenuItem | null) => {
    if (pagina || item?.href) {
      const destino = item ? direccion(item) : `${base}/pro?tab=pro_tools`;
      if (destino !== currentProPath()) irDentro(destino);
      return;
    }
    if (!item) { if (!inicio) navigatePro("pro_tools"); return; }
    // The row of the section that is open, with nothing else open inside, stays where it is.
    if (currentProPath() === direccion(item)) return;
    openProMenuItem(item, en);
  };
  const alTocar = (item: ProMenuItem | null) => (e: MouseEvent) => {
    if (!esToqueNormal(e)) return;
    e.preventDefault();
    if (menu) cerrarYAbrir(cerrarMenu, () => abrir(item))();
    else abrir(item);
  };
  const lista = <ListaDelPanel etiqueta={t("menu")} grupos={grupos} inicio={enInicio} rutaInicio={`${base}/pro?tab=pro_tools`} textoInicio={proMenuStartLabel(en)} activo={activo} direccion={direccion} alTocar={alTocar} />;

  // The home paints its steps and its sections with the page; what there is for today comes after (simple-workspace.tsx).
  const accesoAlInicio = useMemo(() => (inicio ? (
    <section data-pro-tools className="flex flex-col gap-6">
      <HomeStepsBar />
      <TilesDelNegocio sencillo={sencillo} />
      <div className="-mx-4 border-t-[10px] border-[#f2f3f5] px-5 pt-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:max-w-3xl lg:border-t-0 lg:px-0">
        <p className="text-xl font-extrabold text-[#162543]">{en ? "For today" : "Para hoy"}</p>
        <EsqueletoDeHoy />
      </div>
    </section>
  ) : null), [inicio, sencillo, en]);

  return (
    <div data-independent-pro data-negocio-panel className="min-h-screen bg-white text-[#162543] lg:flex">
      <aside data-negocio-lateral className={cn(PANEL_LATERAL.columna, "lg:sticky lg:top-0 lg:h-screen lg:shrink-0 lg:self-start")}>
        <div className={PANEL_LATERAL.cabeza}>
          <div className="flex min-w-0 items-center gap-0">
            <Marca />
            <a href={`${base}/pro?tab=pro_tools`} onClick={alTocar(null)} className={cn(CABECERA_TITULO, "text-white")}>{proMenuHomeLabel(en)}</a>
          </div>
        </div>
        {lista}
        <PieDelMenu nombre={inicial.nombre} salir={t("exit")} rutaSalir={miPanel} alSalir={irAMiPanel} />
      </aside>

      <header data-negocio-cabecera className={cn(PANEL_LATERAL.cabecera, "sticky top-0 z-40")}>
        <div className={cn("flex min-h-16 items-center px-1.5", !cabeza.inicio && "gap-1")}>
          <button type="button" data-negocio-menu aria-label={t("openMenu")} aria-haspopup="dialog" aria-expanded={menu} onClick={() => setMenu(true)} className={cn(CABECERA_BOTON, "text-white hover:bg-white/10 lg:hidden")}>
            <Menu aria-hidden className="h-6 w-6" />
          </button>
          {cabeza.inicio ? <Marca className="ml-1.5" /> : (
            <button type="button" data-native-back="dashboard-section" aria-label={cabeza.volverA} onClick={volver} className={cn(CABECERA_BOTON, "text-white hover:bg-white/10")}>
              <ArrowLeft className={CABECERA_GLIFO} />
            </button>
          )}
          <h1 data-panel-section-title className={cn(CABECERA_TITULO, "flex-1 text-white")}>{cabeza.titulo}</h1>
          {/* The section's own «…» is drawn for a white header. */}
          <div className="flex shrink-0 items-center [&_[aria-haspopup]]:!bg-transparent [&_[aria-haspopup]]:!text-white">
            {cabeza.hueco && telefono && <div id={cabeza.hueco} className="h-11 w-11 shrink-0 empty:hidden" />}
            <div data-pro-section-actions-slot className={cn("flex shrink-0", proyecto && "min-h-11 min-w-11")} />
          </div>
          {/* Mensajes and the bell, as on the home screens of the phone web. Also in the app: the bar of this panel has no Mensajes. */}
          {conCuenta && cabeza.inicio && !escritorio && (
            <div data-negocio-avisos className="flex shrink-0 items-center gap-0.5 [&_a]:!text-white [&_button]:!text-white [&_a:hover]:!bg-white/10 [&_button:hover]:!bg-white/10">
              <NavMessagesIcon />
              <span className="grid min-h-10 min-w-10 place-items-center"><NotificationBell scope="all" /></span>
            </div>
          )}
          {conAsistente && (
            <button type="button" data-asistente-cabecera aria-label={tCabecera("assistant")} aria-haspopup="dialog" onClick={() => window.dispatchEvent(new Event("contratacr:open-ai"))} className={cn(CABECERA_BOTON, "text-white hover:bg-white/10")}>
              <Sparkles aria-hidden className="h-5 w-5" />
            </button>
          )}
        </div>
      </header>
      {menu && <MenuDelTelefono titulo={proMenuHomeLabel(en)} cerrar={cerrarMenu} textoCerrar={t("closeMenu")} salir={t("exit")} rutaSalir={miPanel} alSalir={salirConElMenu} nombre={inicial.nombre}>{lista}</MenuDelTelefono>}


      <main id="contenido" className="min-w-0 flex-1 pb-24">
        <div className={cn(PANEL_LATERAL.contenido, "max-lg:pt-4")}>
          <div className={"mb-5 hidden min-h-11 items-center gap-2 lg:flex"}>
            {!cabeza.inicio && (
              <button type="button" data-panel-desktop-back data-ccr-section-back aria-label={cabeza.volverA} onClick={volver} className={cn(CABECERA_BOTON, "-ml-2")}>
                <ArrowLeft className={CABECERA_GLIFO} />
              </button>
            )}
            <h1 data-panel-section-title className={cn(CABECERA_TITULO, "flex-1")}>{cabeza.titulo}</h1>
            {cabeza.hueco && !telefono && <div id={cabeza.hueco} className="h-11 w-11 shrink-0 empty:hidden" />}
            <div data-pro-section-actions-slot className={cn("flex shrink-0 items-center", proyecto && "min-h-11 min-w-11")} />
            {conCuenta && escritorio && (
              <div data-negocio-avisos className="flex shrink-0 items-center gap-0.5">
                <NavMessagesIcon />
                <span className="grid min-h-10 min-w-10 place-items-center"><NotificationBell scope="all" /></span>
              </div>
            )}
          </div>
          <SaveStatusProvider>
            <div data-dashboard-current={pagina ? pagina.split("/")[0] : tab} className="dashboard-section-content relative min-w-0">
              <EnSuObjeto.Provider value={inicial.enSuObjeto}><ProAccessConfirmed.Provider value={cuenta}><NegocioDelMiembro.Provider value={negocio}>
                <FirstSteps.Provider value={inicial.pasos}><PanelBodyReady.Provider value={pagina ? <></> : accesoAlInicio}>
                  {/* Outside the lazy body: its own wait is in the first HTML too, and nothing goes blank when one skeleton relieves the other. */}
                  <EsqueletosSinEspera><NegocioSecciones tab={pagina ? null : tab} urlTab={pagina ? null : params.get("tab")} nombre={inicial.nombre} slug={inicial.slug} profesional={inicial.profesional} /></EsqueletosSinEspera>
                </PanelBodyReady.Provider></FirstSteps.Provider>
                <EnPanelDeNegocio.Provider value={true}>
                  {/* The restaurant's own links are in the menu. */}
                  <div data-negocio-pagina={pagina ?? undefined} onClick={alTocarEnlace} className="min-w-0 [&_[data-place-module-link='pro']]:hidden">{pagina || suelto ? children : null}</div>
                </EnPanelDeNegocio.Provider>
              </NegocioDelMiembro.Provider></ProAccessConfirmed.Provider></EnSuObjeto.Provider>
            </div>
          </SaveStatusProvider>
        </div>
      </main>
    </div>
  );
}

/** The symbol of ContrataCR, in the version for a dark background: it leads to its home, and the title beside it to the home of the panel. */
function Marca({ className }: { className?: string }) {
  return (
    <Link href="/" prefetch={false} data-negocio-marca onClick={(e) => { if (esToqueNormal(e) && !proMayLeave("/")) e.preventDefault(); }} className={cn("flex min-h-11 shrink-0 items-center", className)}>
      <ContrataCRMark tone="dark" />
    </Link>
  );
}

/** The foot of the menu, always in view: whose business it is and the way back to Mi panel. */
function PieDelMenu({ nombre, salir, rutaSalir, alSalir }: { nombre: string; salir: string; rutaSalir: string; alSalir: () => void }) {
  return (
    <div className={cn(PANEL_LATERAL.pie, "shrink-0")}>
      {nombre && <p className="break-words px-3 pb-1 text-sm font-semibold leading-tight">{nombre}</p>}
      <a href={rutaSalir} data-negocio-salir data-volver-directo onClick={(e) => { if (!esToqueNormal(e)) return; e.preventDefault(); alSalir(); }} className={cn(PANEL_LATERAL.fila, "max-lg:min-h-11", PANEL_LATERAL.filaInactiva)}>
        <ArrowLeft aria-hidden className="h-4 w-4 shrink-0" />{salir}
      </a>
    </div>
  );
}

/** The groups of the menu, the same in the column of a computer and in the menu of a phone. */
function ListaDelPanel({ etiqueta, grupos, inicio, rutaInicio, textoInicio, activo, direccion, alTocar }: {
  etiqueta: string; grupos: ProMenuGroup[]; inicio: boolean; rutaInicio: string; textoInicio: string;
  activo: (item: ProMenuItem) => boolean; direccion: (item: ProMenuItem) => string; alTocar: (item: ProMenuItem | null) => (e: MouseEvent) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const actual = inicio ? "home" : grupos.flatMap((g) => g.items).find(activo)?.key ?? "";
  // A section deep in the list shows its row without scrolling by hand.
  useLayoutEffect(() => {
    const caja = nav.current, fila = caja?.querySelector<HTMLElement>("[aria-current='page']");
    if (!caja || !fila) return;
    const alto = fila.getBoundingClientRect().top - caja.getBoundingClientRect().top + caja.scrollTop;
    if (alto < caja.scrollTop || alto + fila.offsetHeight > caja.scrollTop + caja.clientHeight) caja.scrollTop = Math.max(0, alto - caja.clientHeight / 3);
  }, [actual]);
  const fila = (clave: string, texto: string, Icono: ProMenuItem["icon"], href: string, esActual: boolean, item: ProMenuItem | null) => (
    <a key={clave} href={href} data-pro-hub-entry={clave} data-pro-view={item ? proMenuItemModule(item) : undefined} aria-current={esActual ? "page" : undefined} onClick={alTocar(item)} className={cn(PANEL_LATERAL.fila, "max-lg:min-h-11", esActual ? PANEL_LATERAL.filaActiva : PANEL_LATERAL.filaInactiva)}>
      {esActual && <span className={PANEL_LATERAL.marca} aria-hidden />}
      <Icono aria-hidden className={cn("h-4 w-4 shrink-0", esActual && PANEL_LATERAL.iconoActivo)} />
      <span className="min-w-0 break-words">{texto}</span>
    </a>
  );
  return (
    <nav ref={nav} aria-label={etiqueta} data-pro-menu="sidebar" className={PANEL_LATERAL.lista}>
      {fila("home", textoInicio, PRO_MENU_HOME_ICON, rutaInicio, inicio, null)}
      {grupos.map((grupo) => (
        <div key={grupo.key} data-pro-menu-group={grupo.key} className={PANEL_LATERAL.separador}>
          <p className={cn(PANEL_LATERAL.grupo, "text-[12px] font-bold text-white/70")}>{grupo.label}</p>
          <div className="space-y-0.5">{grupo.items.map((item) => fila(item.key, item.label, item.icon, direccion(item), activo(item), item))}</div>
        </div>
      ))}
    </nav>
  );
}

/**
 * A swipe to the left closes the menu, like the site menu (same 55 px and direction test), and the menu follows the finger
 * (owner 2026-12-31). A mostly vertical drag stays the list's scroll.
 */
function useArrastreParaCerrar(caja: React.RefObject<HTMLDivElement | null>, cerrar: () => void) {
  const gesto = useRef<{ x: number; y: number; eje?: "x" | "y" } | null>(null);
  const reloj = useRef(0);
  useEffect(() => () => window.clearTimeout(reloj.current), []);
  const poner = (x: string, conTransicion: boolean) => {
    const el = caja.current;
    if (!el) return;
    // The entrance animation holds the position: it steps aside for the finger.
    el.style.animation = "none";
    el.style.transition = conTransicion ? "transform 240ms var(--ease-ccr)" : "none";
    el.style.transform = `translate3d(${x},0,0)`;
  };
  const mover = (e: React.TouchEvent) => {
    const g = gesto.current;
    if (!g) return null;
    const t = e.changedTouches[0];
    const dx = t.clientX - g.x, dy = Math.abs(t.clientY - g.y);
    if (!g.eje && Math.max(Math.abs(dx), dy) > 8) g.eje = -dx > dy * 1.5 ? "x" : "y";
    return g.eje === "x" ? Math.min(0, dx) : null;
  };
  const soltar = (dx: number | null) => {
    const arrastraba = gesto.current?.eje === "x";
    gesto.current = null;
    if (!arrastraba) return;
    if (dx !== null && -dx > 55) { poner("-100%", true); reloj.current = window.setTimeout(cerrar, 240); }
    else poner("0px", true);
  };
  return {
    onTouchStart: (e: React.TouchEvent) => { gesto.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; },
    onTouchMove: (e: React.TouchEvent) => { const dx = mover(e); if (dx !== null) poner(`${dx}px`, false); },
    onTouchEnd: (e: React.TouchEvent) => soltar(mover(e)),
    onTouchCancel: () => soltar(null),
  };
}

/** The whole menu on a phone: the same column as on a computer, over the section. Back, Escape and the shade close it. */
function MenuDelTelefono({ titulo, cerrar, textoCerrar, salir, rutaSalir, alSalir, nombre, children }: {
  titulo: string; cerrar: () => void; textoCerrar: string; salir: string; rutaSalir: string; alSalir: () => void; nombre: string; children: React.ReactNode;
}) {
  useCerrarConAtras(true, cerrar);
  const boton = useRef<HTMLButtonElement>(null);
  const caja = useRef<HTMLDivElement>(null);
  const arrastre = useArrastreParaCerrar(caja, cerrar);
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    boton.current?.focus({ preventScroll: true });
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") { cerrar(); return; }
      if (e.key !== "Tab") return;
      const enfocables = caja.current?.querySelectorAll<HTMLElement>("a[href], button");
      if (!enfocables?.length) return;
      const primero = enfocables[0], ultimo = enfocables[enfocables.length - 1];
      if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
    };
    // On a computer the column is always there: a window that grows closes this one.
    const ancho = window.matchMedia("(min-width: 1024px)");
    const alCrecer = () => { if (ancho.matches) cerrar(); };
    document.addEventListener("keydown", alTeclear);
    ancho.addEventListener("change", alCrecer);
    return () => { document.removeEventListener("keydown", alTeclear); ancho.removeEventListener("change", alCrecer); antes?.focus?.({ preventScroll: true }); };
  }, [cerrar]);
  return (
    <AlCuerpo>
      <div className="fixed inset-0 z-[120] lg:hidden">
        <button type="button" tabIndex={-1} aria-hidden onClick={cerrar} className="absolute inset-0 bg-black/50" />
        <div ref={caja} role="dialog" aria-modal="true" aria-label={titulo} data-negocio-menu-abierto {...arrastre} className="touch-pan-y ccr-tope-seguro ccr-negocio-cajon absolute inset-y-0 left-0 flex w-full flex-col bg-[#0f172a] pb-[env(safe-area-inset-bottom)] text-white shadow-2xl">
          {/* The same row as the closed header: the ✕ where the ☰ was and the logo without moving. */}
          <div className="shrink-0">
            <div className="flex min-h-16 items-center px-1.5">
              <button ref={boton} type="button" data-native-back="menu" data-negocio-cerrar aria-label={textoCerrar} onClick={cerrar} className={cn(CABECERA_BOTON, "text-white hover:bg-white/10")}><X className="h-6 w-6" /></button>
              <Marca className="ml-1.5" />
              <p className={cn(CABECERA_TITULO, "min-w-0 flex-1 text-white")}>{titulo}</p>
            </div>
          </div>
          {children}
          <PieDelMenu nombre={nombre} salir={salir} rutaSalir={rutaSalir} alSalir={alSalir} />
        </div>
      </div>
    </AlCuerpo>
  );
}

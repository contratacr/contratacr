"use client";

import { AdminMfaSession } from "./admin-mfa-session";
import { useCallback, useEffect, useRef, useState } from "react";
import { IdCard, MessageCircle, ShieldCheck, Flag, Shield, Tag, Headset, Users, LayoutGrid, BarChart3, ClipboardList, ArrowLeft, Star, Briefcase, BadgePercent, MapPinned, Wallet, Megaphone, Store, Menu } from "lucide-react";
import { useLinkStatus } from "next/link";
import { Link, useRouter } from "@/i18n/navigation";
import { useLocale } from "next-intl";
import { PANEL_LATERAL } from "@/components/layout/panel-lateral";
import { CajonDelTelefono } from "@/components/layout/cajon-del-telefono";
import { CABECERA_BOTON, CABECERA_TITULO } from "@/components/layout/cabecera";
import { ContrataCRMark } from "@/components/brand/brand-logo";
import { cerrarYAbrir } from "@/hooks/use-cerrar-con-atras";
import { cn } from "@/lib/utils";
import { formatFullPersonName } from "@/lib/display-name";
import { ContrataCRLogo } from "@/components/landing/landing-navbar";
import { ADMIN_REFRESH_EVENT, ADMIN_COUNTS_REFRESH_EVENT } from "@/hooks/use-admin-auto-refresh";
import { useDarkStatusBar } from "@/lib/native-status-bar";

export type AdminTab =
  | "pro" | "directorio"
  | "resumen" | "identificaciones" | "verificacion" | "usuarios" | "publicaciones" | "reportes" | "aseguradoras"
  | "categorias" | "cuentas" | "soporte" | "analitica" | "actividad" | "resenas" | "empleos" | "promociones" | "cobertura" | "costos" | "campanas" | "contactos" | "conversaciones" | "salud";

// Cada página del panel monta su propio AdminShell, así que el componente se
// desmonta y vuelve a montar en cada cambio de sección. Los contadores viven
// aquí, fuera del componente, para que la barra no los pierda (ni parpadee) al
// navegar y para no volver a pedirlos en cada toque: se piden de nuevo solo si
// tienen más de 30 s, además del minuto, el foco y la vuelta a la pestaña.
let countsCache: Record<string, number> = {};
let countsCacheAt = 0;
const COUNTS_FRESH_MS = 30_000;

// Respuesta inmediata al tocar una sección: sin prefetch (ver
// src/i18n/navigation.ts) la página tarda un viaje al servidor en llegar, y
// en el teléfono parecía que el toque no había hecho nada. Mientras la
// navegación está pendiente, la pestaña tocada se marca y muestra una barra.
function PendingMark() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return <span aria-hidden className="pointer-events-none absolute inset-x-2 bottom-0.5 h-0.5 animate-pulse rounded-full bg-[#38bdf8]" />;
}

// Admin chrome — a navy (#0f172a) LEFT SIDEBAR with a #38bdf8 accent (a side menu
// on small screens). "Resumen" is the home/overview; the other
// sections (Verificación, Usuarios, …) are unchanged.
// LAS SECCIONES DEL ADMIN, AGRUPADAS POR LO QUE SE HACE EN ELLAS (5-oct-2026).
// Antes Proyectos estaba en «Operación» y Empleos y Promociones en
// «Marketplace», y Contactos no estaba en ningún grupo: en computadora no
// aparecía. Lo publicado va junto; lo que espera una respuesta, arriba.
const GRUPOS_ADMIN: { label: string; ids: AdminTab[] }[] = [
  { label: "Principal", ids: ["resumen", "analitica", "salud"] },
  { label: "Por atender", ids: ["verificacion", "soporte", "reportes", "conversaciones", "cuentas", "directorio"] },
  { label: "Publicaciones", ids: ["publicaciones", "empleos", "promociones", "resenas"] },
  { label: "Personas", ids: ["usuarios", "identificaciones", "contactos"] },
  { label: "Catálogo", ids: ["categorias", "cobertura"] },
  { label: "Gestión", ids: ["campanas", "costos", "pro"] },
];

// Server wrapper: admin-shell.tsx (passes the server launch flags PRO_ENABLED / DIR_ENABLED as `features`).
export function AdminShellClient(props: React.ComponentProps<typeof AdminShellContent>) {
  return <AdminMfaSession><AdminShellContent {...props} /></AdminMfaSession>;
}

function AdminShellContent({
  adminName,
  active = "resumen",
  children,
  features = { pro: false, directory: false },
}: {
  adminName: string;
  active?: AdminTab;
  children: React.ReactNode;
  /** Launch flags read on the server: hide «ContrataCR Pro» / «Directorio» while their sections are off (no dead links). */
  features?: { pro: boolean; directory: boolean };
}) {
  // Pending-count badges for EVERY section with an actionable queue (not just
  // Soporte) — verificación, reportes, soporte — from ONE polled
  // endpoint so the counts stay accurate and consistent. Polled + refreshed on
  // window focus so resolving an item updates its badge.
  const en = useLocale() === "en";
  // Dark mobile admin header: light status-bar text in the iPhone app.
  useDarkStatusBar(true, true);
  const [counts, setCounts] = useState<Record<string, number>>(countsCache);
  const countsRef = useRef<Record<string, number>>(countsCache);
  useEffect(() => {
    let alive = true, asking = 0;
    const fetchCounts = () => {
      if (document.visibilityState !== "visible") return;
      countsCacheAt = Date.now(); asking++;
      fetch("/api/admin/pending-counts")
        .then((r) => {if(!r.ok)throw new Error("No se pudieron comprobar los pendientes.");return r.json();})
        .then((d) => {
          if (!alive) return;
          const nextCounts = (d ?? {}) as Record<string, number>;
          countsCache = nextCounts;
          const changed = JSON.stringify(nextCounts) !== JSON.stringify(countsRef.current);
          if (!changed) return;
          const hadPreviousCounts = Object.keys(countsRef.current).length > 0;
          countsRef.current = nextCounts;
          setCounts(nextCounts);
          if (hadPreviousCounts) window.dispatchEvent(new Event(ADMIN_REFRESH_EVENT));
        })
        .catch(() => {})
        .finally(() => { asking--; });
    };
    if (Date.now() - countsCacheAt > COUNTS_FRESH_MS) fetchCounts();
    // Sin correos de aviso, el contador es el aviso: se refresca solo cada
    // minuto mientras la pestaña está a la vista, no solo al volver a ella.
    const cadaMinuto = window.setInterval(fetchCounts, 60_000);
    const onFocus = () => fetchCounts();
    window.addEventListener("focus", onFocus);
    window.addEventListener(ADMIN_COUNTS_REFRESH_EVENT, onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      alive = false;
      // Left before the answer: whoever comes next asks again, and does not wait a minute without numbers.
      if (asking) countsCacheAt = 0;
      window.clearInterval(cadaMinuto);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(ADMIN_COUNTS_REFRESH_EVENT, onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, []);

  const [menu, setMenu] = useState(false);
  const cerrarMenu = useCallback(() => setMenu(false), []);
  const router = useRouter();

  const items: { id: AdminTab; label: string; icon: typeof ShieldCheck; href: string; badge: number }[] = [
    { id: "resumen", label: "Resumen", icon: LayoutGrid, href: "/admin", badge: 0 },
    { id: "verificacion", label: "Verificación", icon: ShieldCheck, href: "/admin/verificacion", badge: counts.verificacion ?? 0 },
    { id: "identificaciones", label: "Consultar identificación", icon: IdCard, href: "/admin/identificaciones", badge: 0 },
    { id: "usuarios", label: "Usuarios", icon: Users, href: "/admin/usuarios", badge: 0 },
    { id: "publicaciones", label: "Proyectos", icon: ClipboardList, href: "/admin/publicaciones", badge: 0 },
    { id: "resenas", label: "Reseñas", icon: Star, href: "/admin/resenas", badge: counts.resenas ?? 0 },
    { id: "empleos", label: "Empleos", icon: Briefcase, href: "/admin/empleos", badge: 0 },
    { id: "promociones", label: "Promociones", icon: BadgePercent, href: "/admin/promociones", badge: 0 },
    { id: "cobertura", label: "Cobertura", icon: MapPinned, href: "/admin/cobertura", badge: 0 },
    ...(features.pro ? [{ id: "pro" as const, label: "ContrataCR", icon: Star, href: "/admin/pro", badge: 0 }] : []),
    { id: "costos", label: "Costos", icon: Wallet, href: "/admin/costos", badge: 0 },
    { id: "contactos", label: "Contactos a profesionales", icon: MessageCircle, href: "/admin/contactos", badge: 0 },
    { id: "conversaciones", label: "Conversaciones por responder", icon: MessageCircle, href: "/admin/conversaciones", badge: 0 },
    { id: "salud", label: "Salud operativa", icon: ShieldCheck, href: "/admin/salud", badge: counts.salud ?? 0 },
    { id: "reportes", label: "Reportes", icon: Flag, href: "/admin/reportes", badge: counts.reportes ?? 0 },
    { id: "categorias", label: "Servicios", icon: Tag, href: "/admin/servicios", badge: counts.categorias ?? 0 },
    { id: "soporte", label: "Soporte", icon: Headset, href: "/admin/soporte", badge: counts.soporte ?? 0 },
    { id: "cuentas", label: "Cuentas", icon: Shield, href: "/admin/cuentas", badge: counts.cuentas ?? 0 },
    { id: "analitica", label: "Analítica", icon: BarChart3, href: "/admin/analitica", badge: 0 },
    { id: "campanas", label: "Campañas", icon: Megaphone, href: "/admin/campanas", badge: 0 },
    // Directory moderation queue (M1): only while the directory launch flag DIR_ENABLED is on.
    ...(features.directory ? [{ id: "directorio" as const, label: en ? "Businesses (directory)" : "Negocios (directorio)", icon: Store, href: "/admin/directorio", badge: counts.directorio ?? 0 }] : []),
  ];

  // The sidebar footer is narrow — show ONLY first name + first surname so the name
  // never truncates with "…". (First surname = the second-to-last word in a CR name.)
  const shortAdminName = (() => {
    const nombre = formatFullPersonName(adminName);
    const w = nombre.split(" ").filter(Boolean);
    return w.length <= 2 ? nombre : `${w[0]} ${w[w.length - 2]}`;
  })();

  // In the side menu of a phone the menu closes first: its history entry goes with it.
  const navLink = (it: (typeof items)[number], enElTelefono: boolean) => (
    <Link
      key={it.id}
      href={it.href}
      onClick={enElTelefono ? (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); cerrarYAbrir(cerrarMenu, () => router.push(it.href))(); } : undefined}
      data-admin-active={active === it.id ? "true" : undefined}
      className={cn(PANEL_LATERAL.fila, enElTelefono && "min-h-11", active === it.id ? PANEL_LATERAL.filaActiva : PANEL_LATERAL.filaInactiva)}
    >
      {active === it.id && <span className={PANEL_LATERAL.marca} aria-hidden />}
      <span className="relative shrink-0">
        <it.icon className={cn("h-4 w-4", active === it.id && PANEL_LATERAL.iconoActivo)} />
      </span>
      <span className="break-words">{it.label}</span>
      {/* After the name: over the icon it covered it, and the first letter too. */}
      {it.badge > 0 && (
        <span className={"ml-auto grid h-[18px] min-w-[18px] shrink-0 place-items-center rounded-full bg-[#38bdf8] px-1.5 text-[10px] font-bold leading-none text-[#0f172a]"}>
          {it.badge.toLocaleString("es-CR")}
        </span>
      )}
      {active !== it.id && <PendingMark />}
    </Link>
  );

  const marca = <Link href="/admin" className="ml-1.5 flex min-h-11 shrink-0 items-center"><ContrataCRMark tone="dark" /></Link>;
  const lista = (enElTelefono: boolean) => (
        <nav aria-label="Panel admin" data-admin-lista className={PANEL_LATERAL.lista}>
          {GRUPOS_ADMIN.map((group, index) => (
            <div key={group.label} className={index === 0 ? "" : PANEL_LATERAL.separador}>
              <p className={PANEL_LATERAL.grupo}>{group.label}</p>
              <div className="space-y-0.5">
                {/* En el orden del GRUPO, no en el de la lista de secciones. */}
                {group.ids.map((id) => items.find((item) => item.id === id)).filter((item): item is (typeof items)[number] => !!item).map((item) => (
                  <div key={item.id} className="relative">{navLink(item, enElTelefono)}</div>
                ))}
              </div>
            </div>
          ))}
        </nav>
  );

  return (
    <div className="min-h-screen bg-white lg:flex">
      {/* ── Desktop sidebar ── */}
      <aside className={cn(PANEL_LATERAL.columna, "lg:fixed lg:inset-y-0")}>
        <div className={PANEL_LATERAL.cabeza}>
          <Link href="/admin" className="flex items-center gap-2">
            <ContrataCRLogo tone="dark" />
          </Link>
          <Link
            href="/"
            className={PANEL_LATERAL.volver}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver a ContrataCR
          </Link>
        </div>
        {lista(false)}
        <div className={PANEL_LATERAL.pie}>
          <p className="break-words text-sm font-semibold leading-tight">{shortAdminName}</p>
          <p className="text-[11px] text-white/50">Administrador</p>
        </div>
      </aside>

      {/* ── Phone: the same header and side menu as «Mi negocio» (owner 2026-12-31) ── */}
      <header data-admin-cabecera className={cn(PANEL_LATERAL.cabecera, "sticky top-0 z-40")}>
        <div className="flex min-h-16 items-center px-1.5">
          <button type="button" data-admin-menu aria-label={en ? "Open menu" : "Abrir menú"} aria-haspopup="dialog" aria-expanded={menu} onClick={() => setMenu(true)} className={cn(CABECERA_BOTON, "text-white hover:bg-white/10")}>
            <Menu aria-hidden className="h-6 w-6" />
          </button>
          {marca}
          <p className={cn(CABECERA_TITULO, "min-w-0 flex-1 text-white")}>Panel admin</p>
        </div>
      </header>
      {menu && (
        <CajonDelTelefono titulo="Panel admin" cerrar={cerrarMenu} textoCerrar={en ? "Close menu" : "Cerrar menú"} marca={marca}
          pie={<div className={cn(PANEL_LATERAL.pie, "shrink-0")}>
            <p className="break-words px-3 pb-1 text-sm font-semibold leading-tight">{shortAdminName}</p>
            <Link href="/" className={cn(PANEL_LATERAL.fila, "min-h-11", PANEL_LATERAL.filaInactiva)}><ArrowLeft aria-hidden className="h-4 w-4 shrink-0" />Volver a ContrataCR</Link>
          </div>}>
          {lista(true)}
        </CajonDelTelefono>
      )}

      {/* ── Content ── ONE shared, centered max-width container so EVERY admin page lines
          up at the same width (the width is defined here, once — never per page). Wide
          tables/queues (Usuarios, Verificación, Reportes) fill it; sparse detail pages
          (e.g. the verification-detail) get balanced side margins. Pages must NOT re-apply
          their own `max-w`/`mx-auto` — they inherit this. */}
      <main className="lg:ml-60 flex-1 min-w-0">
        <div className={PANEL_LATERAL.contenido}>{children}</div>
      </main>
    </div>
  );
}

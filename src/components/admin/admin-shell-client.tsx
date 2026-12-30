"use client";

import { AdminMfaSession } from "./admin-mfa-session";
import { useEffect, useRef, useState } from "react";
import { IdCard, MessageCircle, ShieldCheck, Flag, Shield, Tag, Headset, Users, LayoutGrid, BarChart3, ClipboardList, ArrowLeft, Star, Briefcase, BadgePercent, MapPinned, Wallet, Megaphone, Store } from "lucide-react";
import { useLinkStatus } from "next/link";
import { Link } from "@/i18n/navigation";
import { useLocale } from "next-intl";
import { PANEL_LATERAL, centrarEnElRiel } from "@/components/layout/panel-lateral";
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
function PendingMark({ variant }: { variant: "side" | "top" }) {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-x-2 h-0.5 animate-pulse rounded-full bg-[#38bdf8]",
        variant === "side" ? "bottom-0.5" : "bottom-0"
      )}
    />
  );
}

// Admin chrome — a navy (#0f172a) LEFT SIDEBAR with a #38bdf8 accent (horizontal
// scroll strip on small screens). "Resumen" is the home/overview; the other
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

  // The phone rail scrolls sideways; bring the active section into view so
  // the admin always sees where they are after navigating.
  const railRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    centrarEnElRiel(railRef.current, railRef.current?.querySelector<HTMLElement>("[data-admin-active='true']"));
  }, [active]);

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

  const navLink = (it: (typeof items)[number], variant: "side" | "top") => (
    <Link
      key={it.id}
      href={it.href}
      data-admin-active={active === it.id ? "true" : undefined}
      className={cn(
        variant === "side" ? PANEL_LATERAL.fila : PANEL_LATERAL.pestana,
        active === it.id
          ? variant === "side" ? PANEL_LATERAL.filaActiva : PANEL_LATERAL.pestanaActiva
          : variant === "side" ? PANEL_LATERAL.filaInactiva : PANEL_LATERAL.pestanaInactiva
      )}
    >
      {active === it.id && variant === "side" && <span className={PANEL_LATERAL.marca} aria-hidden />}
      <span className="relative shrink-0">
        <it.icon className={cn("h-4 w-4", active === it.id && PANEL_LATERAL.iconoActivo)} />
      </span>
      <span className="break-words">{it.label}</span>
      {/* After the name: over the icon it covered it, and the first letter too. */}
      {it.badge > 0 && (
        <span className={cn("grid h-[18px] min-w-[18px] shrink-0 place-items-center rounded-full bg-[#38bdf8] px-1.5 text-[10px] font-bold leading-none text-[#0f172a]", variant === "side" && "ml-auto")}>
          {it.badge.toLocaleString("es-CR")}
        </span>
      )}
      {active !== it.id && <PendingMark variant={variant} />}
    </Link>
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
        <nav className={PANEL_LATERAL.lista}>
          {GRUPOS_ADMIN.map((group, index) => (
            <div key={group.label} className={index === 0 ? "" : PANEL_LATERAL.separador}>
              <p className={PANEL_LATERAL.grupo}>{group.label}</p>
              <div className="space-y-0.5">
                {/* En el orden del GRUPO, no en el de la lista de secciones. */}
                {group.ids.map((id) => items.find((item) => item.id === id)).filter((item): item is (typeof items)[number] => !!item).map((item) => (
                  <div key={item.id} className="relative">{navLink(item, "side")}</div>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className={PANEL_LATERAL.pie}>
          <p className="break-words text-sm font-semibold leading-tight">{shortAdminName}</p>
          <p className="text-[11px] text-white/50">Administrador</p>
        </div>
      </aside>

      {/* ── Mobile top bar (horizontal scroll) ── */}
      <header className={PANEL_LATERAL.cabecera}>
        <div className="px-4 py-3 flex items-center justify-between">
          <Link href="/admin" className="flex items-center gap-2">
            <ContrataCRLogo tone="dark" />
          </Link>
          <Link href="/" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-white/10 px-3 text-xs font-semibold text-white/85 transition-colors hover:bg-white/20 hover:text-white">
            <ArrowLeft className="h-4 w-4" /> Volver a ContrataCR
          </Link>
        </div>
        <div ref={railRef} className={PANEL_LATERAL.riel}>
          {/* El teléfono recorre las secciones en el MISMO orden de los grupos. */}
          {GRUPOS_ADMIN.flatMap((g) => g.ids).map((id) => items.find((it) => it.id === id)).filter((it): it is (typeof items)[number] => !!it).map((it) => navLink(it, "top"))}
        </div>
      </header>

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

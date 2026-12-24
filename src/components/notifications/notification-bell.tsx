"use client";

import { withBar } from "@/components/layout/tap-feedback";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Bell, ArrowRight } from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { useNotificationRead } from "@/lib/notifications/use-notification-read";
import { useAuth } from "@/hooks/use-auth";
import { notificationActionHref, notificationInMode } from "@/lib/notification-link";
import { localizedNotificationCopy } from "@/lib/localized-notification";
import { cacheNotifications, readCachedNotifications, uniqueNotifications } from "@/lib/notifications-cache";
import { NotificationBadge } from "@/components/notifications/notification-source-icon";
import { PanelEmptyState } from "@/components/ui/content-loading";
import { notificationActorInitials, useActorPhotos } from "@/lib/notifications/use-actor-photos";
import { NOTIFICATION_BELL_EVENT, frescuraDeAvisos, pedirAvisos, pedirTotalSinLeer, suscribirseAAvisos } from "@/lib/notifications-live";
import { avisosRecordados, avisosRecordadosEn, recordarAvisos } from "@/hooks/use-avisos-por-ver";
import { cn, formatRelativeOrDate } from "@/lib/utils";
import { useNativeApp } from "@/hooks/use-native-app";

/** Avisos de un mensaje: la fila dice quién escribió además del texto. */
const DE_UN_CHAT = new Set(["direct_message", "dir_message_received"]);

type Notification = {
  id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  created_at: string;
  data?: Record<string, unknown> | null;
};

// Cuándo habló cada cuenta con el servidor en ESTA carga de página (memoria:
// al recargar se vuelve a preguntar). Ver el efecto de montaje más abajo.
const listaSincronizadaEn = new Map<string, number>();
const REVISION_MS = 30_000;
// Cualquier cambio avisado por la app (marcar leídas en Notificaciones, donde
// la campana no está montada) deja la lista por confirmar: la próxima campana
// que se monte vuelve a preguntar, en silencio.
if (typeof window !== "undefined") window.addEventListener("notificationsChanged", () => listaSincronizadaEn.clear());
function listaAlDia(userId: string | undefined) {
  return !!userId && Date.now() - (listaSincronizadaEn.get(userId) ?? 0) < frescuraDeAvisos(userId) && readCachedNotifications(userId) !== null;
}

// El total recordado vale si se supo en ESTA carga de página (lo de una carga
// anterior, guardado en la pestaña, puede ser viejo: ahí manda el del servidor).
function avisosDeEstaCarga(userId: string | undefined) {
  return !!userId && typeof performance !== "undefined" && avisosRecordadosEn(userId) > performance.timeOrigin;
}

export function NotificationBell({ scope = "all" }: { scope?: "all" | "use" | "offer" }) {
  const { user, notificationUnread } = useAuth();
  const router = useRouter();
  const t = useTranslations("notifications");
  const locale = useLocale();
  // Starts with the cached list, never with []: when the list is fresh (listaAlDia) hasSyncedNotifications starts true
  // and the cache-write effect below ran with these initial items, overwriting the account's cache with [] on every
  // remount (client navigation) — unread notifications vanished from the cache and the bell (2026-12-17).
  const [notificationState, setNotificationState] = useState(() => ({
    userId: user?.id,
    items: (readCachedNotifications(user?.id) ?? []) as Notification[],
  }));
  const [hasSyncedNotifications, setHasSyncedNotifications] = useState(() => listaAlDia(user?.id));
  // Distinto de lo anterior: esto solo se enciende cuando la campana HABLÓ CON
  // EL SERVIDOR (en esta carga de página). Leer el caché del navegador no cuenta.
  const [sincronizadoConServidor, setSincronizadoConServidor] = useState(() => listaAlDia(user?.id));
  // Conteo real de no leídas en el servidor: la lista local solo trae las 20 más
  // recientes y dejaba fuera las viejas sin leer, así el globo nunca bajaba.
  // Arranca con lo último que se supo (la campana no está montada en la
  // pantalla de Notificaciones; al volver, salía con el número que vino con
  // la página —viejo— medio segundo, hasta hablar con el servidor).
  const [unreadTotal, setUnreadTotal] = useState<number | null>(() => (avisosDeEstaCarga(user?.id) ? avisosRecordados(user?.id) : null));
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    if (!menuOpen) return;
    const avisar = (open: boolean) => { window.dispatchEvent(new CustomEvent(NOTIFICATION_BELL_EVENT, { detail: { open } })); };
    avisar(true);
    return () => avisar(false);
  }, [menuOpen]);
  const portalHost = typeof document === "undefined" ? null : document.body;
  const [posicionPanel, setPosicionPanel] = useState<{ top: number; right: number } | null>(null);
  const nativeApp = useNativeApp();
  // En la app la campana lleva a la pantalla de Notificaciones: se precarga
  // para que tocarla entre al instante (es liviana; se arma en el teléfono).
  useEffect(() => {
    if (nativeApp) router.prefetch(`${prefijoDeIdioma(locale)}/notificaciones`);
  }, [locale, nativeApp, router]);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuPanelRef = useRef<HTMLDivElement | null>(null);

  const notifications = useMemo(
    () => notificationState.userId === user?.id ? notificationState.items : readCachedNotifications(user?.id) ?? [],
    [notificationState, user?.id],
  );

  const updateNotifications = useCallback((updater: (prev: Notification[]) => Notification[]) => {
    setHasSyncedNotifications(true);
    setSincronizadoConServidor(true);
    setNotificationState((prev) => {
      const base = prev.userId === user?.id ? prev.items : readCachedNotifications(user?.id) ?? [];
      return { userId: user?.id, items: updater(base) };
    });
  }, [user?.id]);

  const visible = scope === "all" ? notifications : notifications.filter((n) => notificationInMode(n.type, scope));
  const cachedUnreadCount = visible.filter((n) => !n.read).length;
  const serverUnreadCount = scope === "offer"
    ? notificationUnread.offer + notificationUnread.neutral
    : scope === "use"
      ? notificationUnread.use + notificationUnread.neutral
      : notificationUnread.offer + notificationUnread.use + notificationUnread.neutral;
  // EL NÚMERO DEL GLOBO NO SALE DEL CACHÉ DEL NAVEGADOR.
  //
  // Ese caché guarda las 20 últimas notificaciones de la última visita, así que
  // al entrar está viejo: el globo pintaba el número del servidor, un instante
  // después el del caché y al rato el de verdad. Eso era el parpadeo al
  // loguearse. Manda el conteo que vino con la página hasta que la campana
  // habla de verdad con el servidor; a partir de ahí manda su propia lista,
  // porque si no, marcar leídas dejaba el globo clavado en el número viejo.
  const unreadCount = scope === "all" && unreadTotal !== null
    ? unreadTotal
    : sincronizadoConServidor
      ? cachedUnreadCount
      : serverUnreadCount;
  const previewItems = visible.slice(0, 6);
  const fotoDe = useActorPhotos(previewItems);

  const fetchNotifications = useCallback(() => {
    if (!user) return;
    // La consulta es compartida: la campana se dibuja dos veces —escritorio y
    // teléfono— y antes cada copia pedía su propia página de veinte.
    const userId = user.id;
    void pedirAvisos(userId).then((filas) => {
      // Sin respuesta con la sesión (error o consulta anónima): se conserva lo que ya había.
      if (filas === null) return;
      const next = uniqueNotifications(filas);
      setNotificationState({ userId, items: next });
      cacheNotifications(userId, next);
      listaSincronizadaEn.set(userId, Date.now());
      setHasSyncedNotifications(true);
      setSincronizadoConServidor(true);
      // Si la página de 20 no vino llena, ya tenemos TODOS los avisos de esta
      // persona: contarlos aquí evita una segunda consulta por cada carga.
      // Solo cuando viene llena puede haber más sin leer de los que se ven.
      if (next.length < 20) {
        const total = next.filter((item) => !item.read).length;
        recordarAvisos(userId, total);
        setUnreadTotal(total);
        return;
      }
      void pedirTotalSinLeer(userId).then((total) => {
        if (total === null) return;
        recordarAvisos(userId, total);
        setUnreadTotal(total);
      });
    });
  }, [user]);

  useEffect(() => {
    queueMicrotask(() => {
      const cached = readCachedNotifications(user?.id);
      setNotificationState({ userId: user?.id, items: cached ?? [] });
      setHasSyncedNotifications(cached !== null);
      setSincronizadoConServidor(listaAlDia(user?.id));
    });
  }, [user?.id]);

  // «Carga una vez por sesión, sin parpadeos» (docs/diseno/reglas.md §12): la
  // cabecera se vuelve a montar en cada pantalla, y antes cada montaje (y cada
  // copia de la campana) volvía a pedir los avisos. Ahora se piden una vez por
  // carga de página, y otra vez solo pasados 30 s (al montar, al volver a la
  // pestaña o en el sondeo); el tiempo real y «notificationsChanged» los mantienen al día.
  useEffect(() => {
    if (!listaAlDia(user?.id)) fetchNotifications();
    const alVolver = () => {
      if (document.visibilityState === "visible" && !listaAlDia(user?.id)) fetchNotifications();
    };
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", alVolver);
    // Red de seguridad del tiempo real: cada 30 s con la pestaña a la vista (cada 2 min si el canal está abierto).
    const sondeo = window.setInterval(alVolver, REVISION_MS);
    return () => {
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", alVolver);
      window.clearInterval(sondeo);
    };
  }, [fetchNotifications, user?.id]);

  // Solo se escribe el caché tras una sincronización real y para el usuario
  // correcto. En el montaje este efecto corría con el estado inicial (vacío)
  // ANTES de que la siembra leyera el caché bueno, y lo pisaba con []: la
  // lista entonces creía saber que no había nada y el vacío destellaba medio
  // segundo hasta que llegaba la consulta.
  useEffect(() => {
    if (!hasSyncedNotifications || !user?.id || notificationState.userId !== user.id) return;
    cacheNotifications(user.id, notifications);
  }, [hasSyncedNotifications, notificationState.userId, notifications, user?.id]);

  // Un solo canal de tiempo real para todas las campanas de la pantalla.
  useEffect(() => {
    if (!user) return;
    return suscribirseAAvisos(user.id, (cambio) => {
      if (cambio.tipo === "insert") updateNotifications((prev) => uniqueNotifications([cambio.aviso, ...prev]));
      else if (cambio.tipo === "update") updateNotifications((prev) => prev.map((n) => (n.id === cambio.aviso.id ? cambio.aviso : n)));
      else if (cambio.tipo === "delete") updateNotifications((prev) => prev.filter((n) => n.id !== cambio.id));
      // The channel announces notificationsChanged itself, once per burst; that reads the list again (also on «resync»).
    });
  }, [user, updateNotifications]);

  useEffect(() => {
    function onChanged() { fetchNotifications(); }
    window.addEventListener("notificationsChanged", onChanged);
    return () => window.removeEventListener("notificationsChanged", onChanged);
  }, [fetchNotifications]);

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || menuPanelRef.current?.contains(target)) return;
      setMenuOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
      menuRef.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const openNotifications = () => {
    setMenuOpen(false);
    router.push(withBar(`${prefijoDeIdioma(locale)}/notificaciones`));
  };

  const { markRead, readError, retryRead, retrying } = useNotificationRead(user?.id, (operation) => {
    const ids = operation.ids ?? operation.snapshotIds;
    updateNotifications((prev) => prev.map((item) => (ids.includes(item.id) ? { ...item, read: true } : item)));
    window.dispatchEvent(new CustomEvent("notificationsChanged"));
  });

  function openNotification(item: Notification) {
    setMenuOpen(false);
    if (!item.read) void markRead({ ids: [item.id] });
    router.push(withBar(notificationActionHref(item, undefined, locale) ?? `${prefijoDeIdioma(locale)}/notificaciones`));
  }

  function markAllRead() {
    return markRead(scope === "all"
      ? { ids: null, snapshotIds: notifications.map((item) => item.id) }
      : { ids: visible.filter((item) => !item.read).map((item) => item.id) });
  }

  // The panel is anchored to the bell on the website; inside the app it is
  // portalled to <body> and pinned to the viewport, above the native header.
  useEffect(() => {
    if (!menuOpen || !nativeApp) return;
    const situar = () => {
      const boton = menuRef.current?.querySelector("button");
      if (!boton) return;
      const caja = boton.getBoundingClientRect();
      setPosicionPanel({
        top: Math.round(caja.bottom + 8),
        right: Math.max(12, Math.round(window.innerWidth - caja.right)),
      });
    };
    situar();
    window.addEventListener("resize", situar);
    window.addEventListener("scroll", situar, true);
    return () => {
      window.removeEventListener("resize", situar);
      window.removeEventListener("scroll", situar, true);
    };
  }, [menuOpen, nativeApp]);

  // Filtro y grupos, como en cualquier bandeja moderna: primero lo que no se ha
  // leído, después el resto. Antes era una lista plana de cinco.
  const noLeidas = visible.filter((item) => !item.read);
  const leidas = visible.filter((item) => item.read);
  // Sin filtro «Todas / No leídas»: los dos grupos —«Nuevas» y «Antes»— ya
  // separan lo mismo sin pedir que se elija nada.
  const listaFiltrada = visible;
  const grupos = [
    { clave: "nuevas", rotulo: t("groupNew"), items: noLeidas.slice(0, 6) },
    { clave: "antes", rotulo: t("groupEarlier"), items: leidas.slice(0, Math.max(0, 6 - noLeidas.length)) },
  ].filter((g) => g.items.length > 0);

  const fila = (item: Notification) => {
    const copy = localizedNotificationCopy(item, locale);
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => void openNotification(item)}
        className={cn(
          "flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[#f1f7fb]",
          // Sin fondo tintado: lo no leído lo marca el punto azul, igual que
          // en la página de Notificaciones.
        )}
      >
        {fotoDe(item) ? (
          // eslint-disable-next-line @next/next/no-img-element -- miniatura fija; el optimizador no actúa en Cloudflare
          <img src={fotoDe(item) as string} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
        ) : (
          <NotificationBadge type={item.type} initials={notificationActorInitials(item)} className="h-10 w-10" />
        )}
        <span className="min-w-0 flex-1">
          <span className={cn("block text-[13.5px] leading-snug", item.read ? "font-medium text-[#374151]" : "font-semibold text-[#162543]")}>
            {/* De un mensaje, quién escribió y qué dice: el texto solo no lo dice. */}
            {DE_UN_CHAT.has(item.type) && copy.message ? <><strong className="font-bold">{copy.title}</strong>: {copy.message}</> : copy.message || copy.title}
          </span>
          <span className={cn("mt-0.5 block text-[12px] font-semibold", item.read ? "text-[#94a3b8]" : "text-[#0089bb]")}>
            {formatRelativeOrDate(item.created_at, locale)}
          </span>
        </span>
        {!item.read && <span className="mt-3 h-2.5 w-2.5 shrink-0 rounded-full bg-[#009FD9]" aria-hidden />}
      </button>
    );
  };

  const menuPanel = (
        <div ref={menuPanelRef} style={nativeApp && posicionPanel ? { top: posicionPanel.top, right: posicionPanel.right } : undefined} className={cn(nativeApp ? "ccr-notification-bell-menu fixed right-4 top-16 z-[230]" : "absolute right-0 top-11 z-[90]", "w-[min(24rem,calc(100vw-1rem))] overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white shadow-[0_18px_45px_-18px_rgba(15,23,42,0.45)]")}>
          <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-3.5">
            <p className="text-[17px] font-extrabold text-[#162543]">{t("title")}</p>
            {noLeidas.length > 0 && (
              // Texto y no un «✓✓»: el ícono solo no decía qué hacía, y en un
              // panel que se abre de paso nadie se detiene a descifrarlo.
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="shrink-0 rounded-lg px-2 py-1 text-[13px] font-semibold text-[#0089bb] transition hover:bg-[#eef9fd]"
              >
                {t("markAllRead")}
              </button>
            )}
          </div>


          {readError && <div role="alert" className="px-4 pb-3 text-sm text-red-700">
            <p>{t("markReadError")}</p>
            <button type="button" disabled={retrying} onClick={retryRead} className="mt-1 font-semibold underline disabled:opacity-50">{t("markReadRetry")}</button>
          </div>}

          {listaFiltrada.length > 0 ? (
            <div className="max-h-[22rem] overflow-y-auto px-1.5 pb-1.5">
              {grupos.map((grupo) => (
                <div key={grupo.clave}>
                  <p className="px-2.5 pb-1 pt-2 text-[12px] font-extrabold uppercase tracking-[0.06em] text-[#8fa1b6]">{grupo.rotulo}</p>
                  {grupo.items.map(fila)}
                </div>
              ))}
            </div>
          ) : (
            // Sin nada que mostrar el panel es pequeño: un contenedor enorme y
            // vacío se ve peor que no tener nada.
            <PanelEmptyState
              plano
              tamano="compacto"
              icon={Bell}
              title={locale === "en" ? "No notifications yet" : "Aún no tiene notificaciones"}
              className="min-h-0 px-4 pb-5 pt-2"
            />
          )}

          <button
            type="button"
            onClick={openNotifications}
            className="flex w-full items-center justify-center gap-1.5 border-t border-[#eef2f6] px-4 py-3 text-center text-[13.5px] font-bold text-[#0089bb] transition hover:bg-[#f5fbfe]"
          >
            <span>{locale === "en" ? "View all notifications" : "Ver todas las notificaciones"}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
  );

  if (!user) return null;

  return (
    <div ref={menuRef} className="relative">
      <button
        // La campana ABRE Notificaciones, no una ventanita previa: en la app y en
        // cualquier pantalla de menos de 1024px va directo a la pantalla
        // completa. El panel flotante es cosa de escritorio, donde hay sitio al
        // lado de la campana y no reemplaza a la página. Además se decide con el
        // ancho en el momento del toque, no con la detección de Capacitor, que
        // en el primer cuadro todavía puede decir "no soy la app" y dejaba
        // asomar el panel antes de navegar.
        onClick={() => {
          const pantallaChica = typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches;
          if (nativeApp || pantallaChica) {
            openNotifications();
            return;
          }
          setMenuOpen((next) => !next);
        }}
        className="relative grid h-10 w-10 place-items-center rounded-xl text-[#1A2744] transition-colors hover:bg-[#f3f4f6] hover:text-[#009FD9]"
        aria-label={t("title")}
        aria-expanded={menuOpen}
      >
        <span className="relative inline-flex">
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <span className="absolute -right-2 -top-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#009FD9] px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </span>
      </button>
      {menuOpen && (nativeApp && portalHost ? createPortal(menuPanel, portalHost) : menuPanel)}
    </div>
  );
}

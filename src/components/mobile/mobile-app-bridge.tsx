"use client";
import { APP_RESUME_EVENT } from "@/lib/app-events";
import { installNativeEdgeBackGesture, visibleNativeBackControl } from "@/lib/mobile/edge-back-gesture";
import { syncAnalyticsPlatform } from "@/lib/analytics/platform-client";

import { useEffect, useLayoutEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { estaAbriendoEnSuLugar } from "@/lib/ir-al-inicio";
import { seEstaReponiendo } from "@/lib/volver-por-historial";
import { usePathname } from "next/navigation";
import { esRutaDeBusqueda } from "@/lib/buscar-url";
import { esServicioDelCatalogo } from "@/lib/data/categories";
import { isNativeAppRuntime, useNativeApp } from "@/hooks/use-native-app";
import { NATIVE_ONBOARDING_COMPLETED_KEY } from "@/lib/mobile-onboarding";
import { applyAppStatusBar } from "@/lib/native-status-bar";

// The first history entry of a WebView session is tagged so the hardware back
// button can tell "return to the previous screen" from "leave the app".
const NATIVE_BACK_ROOT_STATE_KEY = "__ccrNativeBackRoot";
const NATIVE_BACK_ROOT_SESSION_KEY = "ccr-native-back-root";

function isSearchPath(pathname: string) {
  return esRutaDeBusqueda(pathname, esServicioDelCatalogo);
}

// Flows that own the whole screen: no app header and no bottom nav, because the
// form needs the full height and the route has its own way back.
function isNativeFullscreenPath(pathname: string) {
  // Task flows own the whole screen: no app header, no bottom nav, no reserved
  // gaps. Each one carries its own title bar and way back.
  return /(^|\/)(?:publicar-solicitud|(?:empleos|promociones)\/publicar)(\/|$)/.test(pathname);
}

// Overlays own the back gesture while they are open, and each one listens for a
// different dismissal, so back replays whichever gesture that overlay expects.
function dismissTopMostNativeOverlay() {
  // Screens that render their own in-app back control keep owning the gesture,
  // so back returns to the list instead of leaving the screen behind.
  // The one on top: the first in the document may be a closed menu's (it stays mounted, invisible) or the arrow of the
  // screen behind an open window, and tapping that one left the window open or left the screen.
  const inAppBack = visibleNativeBackControl("[data-native-back]");
  if (inAppBack) {
    inAppBack.click();
    return true;
  }

  const assistantOpen = document.documentElement.classList.contains("contratacr-ai-open");
  const escapableLayer = document.querySelector(
    '[data-radix-popper-content-wrapper], [role="dialog"][data-state="open"], [role="menu"][data-state="open"]',
  );
  if (assistantOpen || escapableLayer) {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return true;
  }

  // The notification menu closes on a pointer landing outside its panel.
  if (document.querySelector(".ccr-notification-bell-menu")) {
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    return true;
  }

  // The navigation drawer closes through the transparent layer next to it. It
  // stays mounted off-screen, so only an on-screen panel counts as open.
  const drawer = [...document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')].find((panel) => {
    if (panel.dataset.testid?.startsWith("native-first-run")) return false;
    const bounds = panel.getBoundingClientRect();
    return bounds.width > 0 && bounds.left >= 0;
  });
  const drawerDismissLayer = drawer?.previousElementSibling;
  if (drawerDismissLayer instanceof HTMLElement) {
    drawerDismissLayer.click();
    return true;
  }

  return false;
}

function isNativeMarketplaceListPath(pathname: string) {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  const withoutLocale = normalized.replace(/^\/(?:es|en)(?=\/|$)/, "") || "/";
  return withoutLocale === "/promociones" || withoutLocale === "/empleos";
}

function getNativeLocalizedPath(pathname: string) {
  const normalized = pathname.startsWith("/") ? pathname : `/${pathname}`;
  if (/^\/(?:es|en)(?=\/|$)/.test(normalized)) return normalized;

  const currentLocale = window.location.pathname.match(/^\/(es|en)(?=\/|$)/)?.[1] ?? "es";
  return `/${currentLocale}${normalized}`;
}

function mountNativeFirstRunPrepaint() {
  if (document.getElementById("ccr-native-first-run-prepaint")) return;
  const prepaint = document.createElement("div");
  prepaint.id = "ccr-native-first-run-prepaint";
  prepaint.setAttribute("aria-hidden", "true");
  prepaint.innerHTML = `<div class="ccr-native-first-run-prepaint-logo"><span class="ccr-native-first-run-prepaint-marca"></span><span class="ccr-native-first-run-prepaint-wordmark"></span></div>`;
  document.body.appendChild(prepaint);
}

export function MobileAppBridge() {
  const pathname = usePathname();
  const nativeApp = useNativeApp();

  useEffect(() => {
    // Only in the app. A phone browser already goes back with its own edge swipe: with ours on top, one swipe sometimes
    // went back twice (Mi panel -> my profile -> swipe landed on the home page; owner 2026-12-23).
    // `nativeApp` can come from the `ccr_platform` cookie alone (measured 2026-12-24: a browser that kept it ran both
    // gestures on one swipe, the chat closed AND the page went back). Only the app's own bridge proves there is no other.
    const puente = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    if (!nativeApp || !(Capacitor.isNativePlatform() || puente?.isNativePlatform?.())) return;
    return installNativeEdgeBackGesture((control) => control.click());
  }, [nativeApp]);

  useEffect(() => {
    if (!isNativeAppRuntime()) return;
    const root = document.documentElement;
    let frame = 0;

    const syncNativeInsets = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const nav = document.querySelector<HTMLElement>(".ccr-native-bottom-nav");
        const navHeight = nav?.getBoundingClientRect().height ?? 0;
        const vv = window.visualViewport;
        const visualHeight = vv?.height ?? window.innerHeight;
        const visualTop = vv?.offsetTop ?? 0;
        const keyboardInset = Math.max(0, window.innerHeight - visualHeight - visualTop);
        root.style.setProperty("--ccr-native-live-bottom-nav-height", `${Math.ceil(navHeight)}px`);
        root.style.setProperty("--ccr-native-keyboard-inset", `${Math.ceil(keyboardInset)}px`);
        root.toggleAttribute("data-native-keyboard-open", keyboardInset > 80);
      });
    };

    syncNativeInsets();
    window.addEventListener("resize", syncNativeInsets);
    window.addEventListener("orientationchange", syncNativeInsets);
    window.addEventListener(APP_RESUME_EVENT, syncNativeInsets);
    window.visualViewport?.addEventListener("resize", syncNativeInsets);
    window.visualViewport?.addEventListener("scroll", syncNativeInsets);
    const observer = new ResizeObserver(syncNativeInsets);
    const nav = document.querySelector<HTMLElement>(".ccr-native-bottom-nav");
    if (nav) observer.observe(nav);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", syncNativeInsets);
      window.removeEventListener("orientationchange", syncNativeInsets);
      window.removeEventListener(APP_RESUME_EVENT, syncNativeInsets);
      window.visualViewport?.removeEventListener("resize", syncNativeInsets);
      window.visualViewport?.removeEventListener("scroll", syncNativeInsets);
      observer.disconnect();
    };
  }, [pathname]);

  // La decisión se toma UNA vez, al primer pintado, y se guarda. En desarrollo
  // React monta, desmonta y vuelve a montar cada efecto a propósito; el
  // desmontaje quitaba `ccr-native-app`, y al volver a montar la comprobación
  // —que mira justo esa clase— ya daba falso y el modo app no regresaba nunca.
  // Por eso el armazón nativo no se podía ver en localhost y cada revisión
  // visual había que publicarla a test. En producción no se notaba porque ahí
  // los efectos se montan una sola vez.
  const [esAppNativa] = useState(() => isNativeAppRuntime());

  useEffect(() => {
    if (!esAppNativa) return;
    document.documentElement.classList.add("ccr-native-app");
    document.body.classList.add("ccr-native-app");
    // Server-side analytics read this to tell app traffic from web traffic.
    syncAnalyticsPlatform();
    // iPhone: draw the web view under the status bar as early as possible (behind the splash).
    void applyAppStatusBar();

    const firstRunPending = window.localStorage.getItem(NATIVE_ONBOARDING_COMPLETED_KEY) !== "1";

    if (firstRunPending) {
      document.documentElement.classList.add("ccr-native-first-run-pending");
      mountNativeFirstRunPrepaint();
    }

    let cancelled = false;
    let firstFrame = 0;
    let secondFrame = 0;
    let minTimer = 0;
    let maxTimer = 0;
    let splashHidden = false;
    // The native splash IS the brand mark on a light ground. Keep it on screen a
    // beat so the launch clearly shows the loading logo — hiding it the instant
    // the web view paints made it flash by, which reads as "no loading screen".
    // Underneath, the SSR route fallback (the same mark) is already painted, so
    // the hand-off is seamless.
    const MIN_SPLASH_MS = 1100; // guarantee the mark is actually seen
    const MAX_SPLASH_MS = 2600; // never hold longer, even if a paint never arrives
    const t0 = performance.now();
    const hideSplashNow = () => {
      if (cancelled || splashHidden) return;
      // Keep the native cover until the external destination has committed.
      const pendingLink = (window as unknown as { __ccrAppLinkPending?: string }).__ccrAppLinkPending;
      if (pendingLink && performance.now() - t0 < 8000) {
        window.clearTimeout(minTimer);
        minTimer = window.setTimeout(hideSplashNow, 50);
        return;
      }
      splashHidden = true;
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
      // iPhone: the web view goes under the status bar (src/lib/native-status-bar.ts) BEFORE the splash lifts, so the
      // first screen never shifts down by the inset in view.
      void applyAppStatusBar()
        .then(() => import("@capacitor/splash-screen"))
        .then(({ SplashScreen }) => SplashScreen.hide({ fadeOutDuration: 220 }))
        .catch(() => {});
    };
    // Hide once the page has painted AND the mark has shown for the minimum time.
    const hideWhenReady = () => {
      const elapsed = performance.now() - t0;
      if (elapsed >= MIN_SPLASH_MS) hideSplashNow();
      else minTimer = window.setTimeout(hideSplashNow, MIN_SPLASH_MS - elapsed);
    };

    const hideAfterPaint = () => {
      firstFrame = window.requestAnimationFrame(() => {
        secondFrame = window.requestAnimationFrame(hideWhenReady);
      });
      // rAF can be paused while the opaque splash covers the view; an absolute
      // time cap hides the splash even if a paint frame never arrives, so the
      // mark can never get stuck on launch.
      maxTimer = window.setTimeout(hideSplashNow, MAX_SPLASH_MS);
    };

    const w = window as unknown as { __ccrLoadingMarkAt?: number };
    if (w.__ccrLoadingMarkAt == null) w.__ccrLoadingMarkAt = performance.now() - 600;
    document.querySelectorAll<HTMLElement>(".ccr-page-route-loading").forEach((el) => {
      el.style.animation = "none";
      el.style.opacity = "1";
      const mark = el.querySelector<HTMLElement>(".ccr-brand-loading-mark");
      if (mark) mark.style.animationDelay = "0ms";
    });

    if (!firstRunPending) {
      hideAfterPaint();
    } else {
      // En el primer arranque el logo lo quita la bienvenida al estar lista. Si
      // por cualquier camino eso no pasa, que nunca se quede para siempre.
      maxTimer = window.setTimeout(hideSplashNow, 8000);
    }

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
      document.documentElement.classList.remove("ccr-native-app");
      document.body.classList.remove("ccr-native-app");
    };
  }, [esAppNativa]);

  // Sin zoom en la app, como una app nativa: iOS ignora user-scalable=no del viewport, así que se
  // frena también el gesto de pellizcar. El visor de fotos lo vuelve a permitir mientras está abierto
  // (cambia el viewport a user-scalable=yes) y aquí se respeta ese permiso.
  useEffect(() => {
    if (!isNativeAppRuntime()) return;
    const frenar = (e: Event) => {
      const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
      if (meta && /user-scalable=yes/.test(meta.content)) return;
      e.preventDefault();
    };
    const tipos = ["gesturestart", "gesturechange"] as const;
    for (const t of tipos) document.addEventListener(t, frenar, { passive: false });
    return () => { for (const t of tipos) document.removeEventListener(t, frenar); };
  }, []);

  // Every section opens from its top. In the app the scroll container is the
  // fixed <main>, not the window, so the router's own scroll reset never reaches
  // it and a section would otherwise open wherever the previous one was left.
  useEffect(() => {
    if (!isNativeAppRuntime()) return;
    const frame = window.requestAnimationFrame(() => {
      // A screen that is coming back goes to where it was left (RouteScrollReset), and one opened at a part of itself stays
      // there: this showed its top for one frame.
      if (seEstaReponiendo() || estaAbriendoEnSuLugar()) return;
      // So does a link to a part of the page (#…): the router has just taken it there.
      if (window.location.hash && document.getElementById(decodeURIComponent(window.location.hash.slice(1)))) return;
      document.querySelector<HTMLElement>("main:not(.ccr-page-route-loading)")?.scrollTo({ top: 0, left: 0, behavior: "instant" });
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pathname]);

  // De capa (antes de pintar): con useEffect la pantalla nueva se pintaba UN
  // cuadro con lo de la anterior (barra de abajo, cabecera) y luego cambiaba.
  useLayoutEffect(() => {
    if (!isNativeAppRuntime()) return;
    const isSearchRoute = isSearchPath(pathname);
    // Routes that, like the web, mount only the drawer and draw their own title
    // bar: the shell must not reserve space for an app header that is not there.
    // Proyectos entró a esta lista tarde: pasó a ser un tablero público con la
    // misma cabecera propia que Promociones y Empleos, pero el cascarón seguía
    // reservándole los 64 px de una cabecera de app que ahí no existe, y esa
    // reserva se veía como una franja gris encima del título.
    const isMarketplaceRoute = /(^|\/)(?:promociones|empleos|solicitudes|servicios)(\/|$)/.test(pathname);
    const isFullscreenRoute = isNativeFullscreenPath(pathname);
    document.documentElement.classList.toggle("ccr-native-search-route", isSearchRoute);
    document.body.classList.toggle("ccr-native-search-route", isSearchRoute);
    for (const root of [document.documentElement, document.body]) {
      root.classList.toggle("ccr-native-marketplace-route", isMarketplaceRoute);
      root.classList.toggle("ccr-native-fullscreen-route", isFullscreenRoute);
    }
    document.documentElement.classList.remove("ccr-native-web-parity");
    document.body.classList.remove("ccr-native-web-parity");
    return () => {
      for (const root of [document.documentElement, document.body]) {
        root.classList.remove("ccr-native-marketplace-route", "ccr-native-fullscreen-route");
      }
      document.documentElement.classList.remove("ccr-native-search-route");
      document.body.classList.remove("ccr-native-search-route");
      document.documentElement.classList.remove("ccr-native-web-parity");
      document.body.classList.remove("ccr-native-web-parity");
    };
  }, [pathname]);

  useEffect(() => {
    if (!isNativeAppRuntime()) return;

    const onNativeMarketplaceClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target;
      if (!(target instanceof Element)) return;

      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;

      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:")) return;

      let url: URL;
      try {
        url = new URL(rawHref, window.location.href);
      } catch {
        return;
      }

      if (url.origin !== window.location.origin) return;
      if (!isNativeMarketplaceListPath(url.pathname)) return;

      const targetPath = getNativeLocalizedPath(url.pathname);
      const targetHref = `${targetPath}${url.search}${url.hash}`;
      const currentHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (targetHref === currentHref) return;

      event.preventDefault();
      event.stopPropagation();
      // Marketplace list pages are server-rendered. In the native WebView, SPA
      // transitions to these routes can race the RSC payload and land on the
      // global error screen, while a full localized navigation loads cleanly.
      window.location.assign(targetHref);
    };

    // Kept as an explicit opt-in: marketplace links now navigate in-document.
    // Flip the flag only if the RSC failure that motivated full reloads returns.
    const FORCE_DOCUMENT_NAVIGATION = false;
    if (!FORCE_DOCUMENT_NAVIGATION) return;
    document.addEventListener("click", onNativeMarketplaceClick, true);
    return () => document.removeEventListener("click", onNativeMarketplaceClick, true);
  }, []);

  useEffect(() => {
    if (!isNativeAppRuntime()) return;
    let cancelled = false;
    let removeListener: (() => void) | undefined;

    // Android delivers back to the WebView, whose canGoBack() does not track the
    // router's same-document navigations. Without this the activity just closes.
    try {
      if (window.sessionStorage.getItem(NATIVE_BACK_ROOT_SESSION_KEY) !== "1") {
        window.sessionStorage.setItem(NATIVE_BACK_ROOT_SESSION_KEY, "1");
        const state = (window.history.state ?? {}) as Record<string, unknown>;
        window.history.replaceState({ ...state, [NATIVE_BACK_ROOT_STATE_KEY]: true }, "");
      }
    } catch {
      // Private storage can be unavailable; the fallback below still applies.
    }

    void import("@capacitor/app")
      .then(async ({ App }) => {
        if (cancelled) return;

        const handle = await App.addListener("backButton", () => {
          if (dismissTopMostNativeOverlay()) return;
          const sectionBack = visibleNativeBackControl();
          if (sectionBack) { sectionBack.click(); return; }

          const state = window.history.state as Record<string, unknown> | null;
          if (state?.[NATIVE_BACK_ROOT_STATE_KEY] || window.history.length <= 1) {
            void App.exitApp();
            return;
          }

          const from = window.location.href;
          window.history.back();
          // The root tag is lost whenever the router replaces the entry, so a
          // back that goes nowhere must still let the user leave the app.
          window.setTimeout(() => {
            if (window.location.href === from) void App.exitApp();
          }, 600);
        });

        if (cancelled) {
          void handle.remove();
          return;
        }
        removeListener = () => void handle.remove();
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      removeListener?.();
    };
  }, []);

  useEffect(() => {
    if (!isNativeAppRuntime()) return;
    // `main` is position:fixed in the native shell, which makes it a stacking
    // context: a full-screen modal rendered inside it can never paint above the
    // app header or the bottom nav, however high its z-index. While such a
    // modal is open, the shell steps aside and gives the modal the whole height.
    const roots = [document.documentElement, document.body];
    let frame = 0;
    const sync = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        // Las hojas compactas (el «+», los menús «···», reportar…) no ocupan la
        // pantalla: la cabecera se queda debajo, difuminada. Esconderla hacía
        // que el logo desapareciera de golpe al abrir el «+» (6-oct-2026).
        const open = !!document.querySelector(".app-modal-screen:not(.app-centered-modal-screen):not(.app-sheet-compact-screen)");
        for (const root of roots) root.classList.toggle("ccr-native-fullscreen-layer", open);
      });
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true });
    sync();
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
      for (const root of roots) root.classList.remove("ccr-native-fullscreen-layer");
    };
  }, []);

  useEffect(() => {
    if (!isNativeAppRuntime()) return;
    let haptics: typeof import("@capacitor/haptics")["Haptics"] | null = null;

    void import("@capacitor/haptics")
      .then((mod) => {
        haptics = mod.Haptics;
      })
      .catch(() => {});

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse") return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const action = target.closest("button, a, [role='button']");
      if (!action || action.getAttribute("aria-disabled") === "true") return;
      void haptics?.selectionStart().catch(() => {});
    };

    const onPointerUp = () => {
      void haptics?.selectionEnd().catch(() => {});
    };

    document.addEventListener("pointerdown", onPointerDown, { passive: true });
    document.addEventListener("pointerup", onPointerUp, { passive: true });
    document.addEventListener("pointercancel", onPointerUp, { passive: true });

    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("pointercancel", onPointerUp);
    };
  }, []);

  return null;
}

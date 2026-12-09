"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { useRouter } from "@/i18n/navigation";
import { useAuth } from "@/hooks/use-auth";
import { useNativeApp } from "@/hooks/use-native-app";
import { WelcomeAccessScreen, type WelcomeRole } from "@/components/mobile/welcome-access-screen";
import {
  NATIVE_ONBOARDING_AUTH_SESSION_KEY,
  NATIVE_ONBOARDING_EXTERNAL_LINK_EVENT,
  NATIVE_ONBOARDING_COMPLETED_EVENT,
  NATIVE_ONBOARDING_COMPLETED_KEY,
  NATIVE_ONBOARDING_EN_CAMINO_KEY,
  NATIVE_ONBOARDING_PENDING_PATH_KEY,
  type NativeOnboardingPendingPath,
} from "@/lib/mobile-onboarding";
import { applyAppStatusBar } from "@/lib/native-status-bar";

// Bump this key whenever the first-run journey changes materially so an
// existing native installation gets one clean chance to see the new flow.
type Role = WelcomeRole;

function routeWithoutLocale(pathname: string | null) {
  return (pathname ?? "/").replace(/^\/(?:es|en)(?=\/|$)/, "") || "/";
}

function readPendingPath(): NativeOnboardingPendingPath | null {
  const value = window.localStorage.getItem(NATIVE_ONBOARDING_PENDING_PATH_KEY);
  return value === "/login" || value === "/registro/cliente" || value === "/registro/profesional" || value === "/registro/empresa"
    ? value
    : null;
}

function isPendingJourneyPath(path: string): path is NativeOnboardingPendingPath {
  return path === "/login" || path === "/registro/cliente" || path === "/registro/profesional" || path === "/registro/empresa";
}

function hideNativeSplashAfterPaint() {
  let done = false;
  const started = performance.now();
  const hide = () => {
    if (done) return;
    if ((window as unknown as { __ccrAppLinkPending?: string }).__ccrAppLinkPending && performance.now() - started < 8000) {
      window.setTimeout(hide, 50);
      return;
    }
    done = true;
    // iPhone: status-bar overlay first (src/lib/native-status-bar.ts), so nothing shifts once the splash lifts.
    void applyAppStatusBar()
      .then(() => import("@capacitor/splash-screen"))
      .then(({ SplashScreen }) => SplashScreen.hide({ fadeOutDuration: 0 }))
      .catch(() => {});
  };
  window.requestAnimationFrame(() => window.requestAnimationFrame(hide));
  // A WKWebView behind the opaque splash can pause requestAnimationFrame on a
  // real device; a time-based backstop makes sure the splash never gets stuck.
  window.setTimeout(hide, 900);
}

export function NativeFirstRunOnboarding() {
  const nativeApp = useNativeApp();
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  // Keep the server and the first client render identical. The static prepaint
  // in the root layout covers the native splash while this effect-owned state
  // is resolved after hydration.
  const [visible, setVisible] = useState(false);
  const [heroReady, setHeroReady] = useState(false);
  const [exploreDestination, setExploreDestination] = useState<string | null>(null);
  const english = pathname?.startsWith("/en") ?? false;

  useEffect(() => {
    if (!nativeApp) return;
    // La portada es SOLO del primer arranque tras instalar. Después, entrar
    // o registrarse usa las mismas pantallas que la web (/login, /registro):
    // volver a levantarla al caer en una ruta de acceso hacía que "Inicia
    // sesión" parpadeara y dejara a la persona en la misma portada.
    const syncFirstRunState = () => {
      if (exploreDestination) {
        if (routeWithoutLocale(pathname) !== exploreDestination) return;
        setExploreDestination(null);
        window.localStorage.setItem(NATIVE_ONBOARDING_COMPLETED_KEY, "1");
        window.localStorage.removeItem(NATIVE_ONBOARDING_PENDING_PATH_KEY);
        window.sessionStorage.removeItem(NATIVE_ONBOARDING_AUTH_SESSION_KEY);
        window.sessionStorage.removeItem(NATIVE_ONBOARDING_EN_CAMINO_KEY);
        window.dispatchEvent(new Event(NATIVE_ONBOARDING_COMPLETED_EVENT));
      }
      const completed = window.localStorage.getItem(NATIVE_ONBOARDING_COMPLETED_KEY) === "1";
      if (completed || user) {
        if (user && !completed) {
          window.localStorage.setItem(NATIVE_ONBOARDING_COMPLETED_KEY, "1");
          window.dispatchEvent(new Event(NATIVE_ONBOARDING_COMPLETED_EVENT));
        }
        window.localStorage.removeItem(NATIVE_ONBOARDING_PENDING_PATH_KEY);
        document.documentElement.classList.remove("ccr-native-first-run-pending");
        setVisible(false);
        // Al arrancar, el puente vio «primer arranque» y le dejó el logo a la
        // bienvenida. Si la bienvenida se salta porque ya hay sesión (reinstalar,
        // o venir de una versión anterior), el logo hay que quitarlo aquí: si no,
        // la app se quedaba en el logo hasta cerrarla a la fuerza (6-oct-2026).
        hideNativeSplashAfterPaint();
        return;
      }

      if (authLoading) return;
      const pendingPath = readPendingPath();
      const currentRoute = routeWithoutLocale(pathname);
      const authSession = window.sessionStorage.getItem(NATIVE_ONBOARDING_AUTH_SESSION_KEY) === "1";
      if (authSession) {
        // La persona ya salió de la bienvenida en esta sesión. Mientras la
        // pantalla a la que va no haya llegado, la bienvenida sigue tapando
        // (si no, se ve la portada medio segundo). Y una vez fuera, no vuelve
        // a salir en toda la sesión, aunque abra Términos o Privacidad desde
        // el registro (antes volvía a aparecer: esas rutas no eran «del camino»).
        // Solo el inicio («/») la vuelve a levantar.
        const enCamino = window.sessionStorage.getItem(NATIVE_ONBOARDING_EN_CAMINO_KEY);
        if (enCamino && currentRoute !== enCamino) return;
        window.sessionStorage.removeItem(NATIVE_ONBOARDING_EN_CAMINO_KEY);
        if (currentRoute === "/") {
          // Volvió atrás hasta el inicio sin cuenta: la bienvenida otra vez,
          // para que pueda reintentar el registro o el ingreso.
          document.documentElement.classList.add("ccr-native-first-run-pending");
          setVisible(true);
          return;
        }
        document.documentElement.classList.remove("ccr-native-first-run-pending");
        setVisible(false);
        hideNativeSplashAfterPaint();
        return;
      }

      if (pendingPath) {
        if (!authSession) {
          window.localStorage.removeItem(NATIVE_ONBOARDING_PENDING_PATH_KEY);
          document.documentElement.classList.add("ccr-native-first-run-pending");
          setVisible(true);
          return;
        }
        if (isPendingJourneyPath(currentRoute)) {
          window.localStorage.setItem(NATIVE_ONBOARDING_PENDING_PATH_KEY, currentRoute);
          document.documentElement.classList.remove("ccr-native-first-run-pending");
          setVisible(false);
          hideNativeSplashAfterPaint();
          return;
        }
        document.documentElement.classList.remove("ccr-native-first-run-pending");
        setVisible(false);
        if (currentRoute !== pendingPath) router.replace(pendingPath);
        hideNativeSplashAfterPaint();
        return;
      }

      document.documentElement.classList.add("ccr-native-first-run-pending");
      setVisible(true);
    };
    syncFirstRunState();
    window.addEventListener("pageshow", syncFirstRunState);
    window.addEventListener(NATIVE_ONBOARDING_EXTERNAL_LINK_EVENT, syncFirstRunState);
    window.addEventListener("focus", syncFirstRunState);
    document.addEventListener("visibilitychange", syncFirstRunState);
    return () => {
      window.removeEventListener("pageshow", syncFirstRunState);
      window.removeEventListener(NATIVE_ONBOARDING_EXTERNAL_LINK_EVENT, syncFirstRunState);
      window.removeEventListener("focus", syncFirstRunState);
      document.removeEventListener("visibilitychange", syncFirstRunState);
    };
  }, [authLoading, exploreDestination, nativeApp, pathname, router, user]);

  useEffect(() => {
    if (!visible) return;
    const bodyOverflow = document.body.style.overflow;
    const htmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = bodyOverflow;
      document.documentElement.style.overflow = htmlOverflow;
    };
  }, [visible]);

  useEffect(() => {
    if (!visible || !nativeApp || !heroReady) return;

    const firstFrame = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        hideNativeSplashAfterPaint();
      });
    });

    return () => window.cancelAnimationFrame(firstFrame);
  }, [heroReady, nativeApp, visible]);

  const marcarHeroListo = useCallback(() => {
    setHeroReady(true);
  }, []);

  const destinationFor = useCallback((role: Role) => {
    if (role === "client") return "/registro/cliente";
    if (role === "business") return "/registro/empresa";
    return "/registro/profesional";
  }, []);

  // La bienvenida no se quita aquí: se quita cuando la pantalla destino ya
  // está (syncFirstRunState, al cambiar la ruta), para que no asome la portada.
  const continuePendingJourney = useCallback((destination: NativeOnboardingPendingPath) => {
    window.localStorage.removeItem(NATIVE_ONBOARDING_PENDING_PATH_KEY);
    window.sessionStorage.setItem(NATIVE_ONBOARDING_AUTH_SESSION_KEY, "1");
    window.sessionStorage.setItem(NATIVE_ONBOARDING_EN_CAMINO_KEY, destination);
    router.push(destination);
  }, [router]);

  const continueWithRole = useCallback((role: Role) => {
    const destination = destinationFor(role);
    continuePendingJourney(destination);
  }, [continuePendingJourney, destinationFor]);

  const goToLogin = useCallback(() => continuePendingJourney("/login"), [continuePendingJourney]);

  const navigateFromWelcome = useCallback((href: string) => {
    const destination = routeWithoutLocale(href.split(/[?#]/)[0]);
    setExploreDestination(destination);
    router.push(href);
  }, [router]);

  if (!visible || !nativeApp) return null;

  return createPortal(
    <WelcomeAccessScreen
      className="fixed inset-0 z-[220]"
      testId="native-first-run-onboarding"
      titleId="native-onboarding-title"
      english={english}
      onCreateAccount={continueWithRole}
      onLogin={goToLogin}
      onNavigate={navigateFromWelcome}
      onHeroReady={marcarHeroListo}
    />,
    document.body,
  );
}

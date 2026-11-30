// Copy of the house "service unavailable" screen (components/error/service-unavailable-screen.tsx). Shared with the
// static 503 page of the Worker (lib/edge-cache/unavailable-page.ts), which renders outside Next.
export const SERVICE_UNAVAILABLE_COPY = {
  es: {
    code: "Error temporal",
    title: "Servicio temporalmente no disponible",
    message:
      "No pudimos completar esta carga por un problema temporal de conexión o de proveedor. Intente de nuevo en unos minutos.",
    retry: "Reintentar",
    home: "Ir al inicio",
  },
  en: {
    code: "Temporary error",
    title: "Service temporarily unavailable",
    message:
      "We couldn't finish loading this because of a temporary connection or provider issue. Try again in a few minutes.",
    retry: "Try again",
    home: "Go home",
  },
} as const;

// Copy of the house "service unavailable" screen (components/error/service-unavailable-screen.tsx). Shared with the
// static 503 page of the Worker (lib/edge-cache/unavailable-page.ts), which renders outside Next.
export const SERVICE_UNAVAILABLE_COPY = {
  es: {
    code: "Error temporal",
    title: "Tenemos un problema temporal",
    message: "Estamos trabajando para resolverlo. Intente de nuevo en unos minutos; sus datos están a salvo.",
    retry: "Reintentar",
    home: "Ir al inicio",
  },
  en: {
    code: "Temporary error",
    title: "We have a temporary problem",
    message: "We are working to fix it. Try again in a few minutes; your data is safe.",
    retry: "Try again",
    home: "Go home",
  },
} as const;

import type { ReactNode } from "react";
import { Activity, AlertTriangle } from "lucide-react";
import { ErrorScreen } from "@/components/error/error-screen";
import { rutaConIdioma } from "@/lib/prefijo-de-idioma";
import { SERVICE_UNAVAILABLE_COPY } from "@/lib/errors/service-unavailable-copy";

const COPY = {
  es: {
    ...SERVICE_UNAVAILABLE_COPY.es,
    maintenanceCode: "Mantenimiento temporal",
    maintenanceTitle: "Estamos mejorando ContrataCR",
    maintenanceMessage: "Volvemos en unos minutos. Gracias por su paciencia.",
  },
  en: {
    ...SERVICE_UNAVAILABLE_COPY.en,
    maintenanceCode: "Temporary maintenance",
    maintenanceTitle: "We are improving ContrataCR",
    maintenanceMessage: "We will be back in a few minutes. Thank you for your patience.",
  },
} as const;

function copyFor(locale: string) {
  return COPY[locale === "en" ? "en" : "es"];
}

export function ServiceUnavailableScreen({
  locale,
  children,
}: {
  locale: string;
  children?: ReactNode;
}) {
  const t = copyFor(locale);

  return (
    <ErrorScreen
      homeHref={rutaConIdioma(locale, "/")}
      code={t.code}
      icon={<AlertTriangle className="h-7 w-7" />}
      title={t.title}
      message={t.message}
    >
      {children}
    </ErrorScreen>
  );
}
export function MaintenanceScreen({
  locale,
  children,
}: {
  locale: string;
  children?: ReactNode;
}) {
  const t = copyFor(locale);

  return (
    <ErrorScreen
      homeHref={rutaConIdioma(locale, "/")}
      code={t.maintenanceCode}
      icon={<Activity className="h-7 w-7" />}
      title={t.maintenanceTitle}
      message={t.maintenanceMessage}
    >
      {children}
    </ErrorScreen>
  );
}

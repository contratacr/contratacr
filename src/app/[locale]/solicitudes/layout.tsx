import type { Metadata } from "next";
import { metadatosDePantalla } from "@/lib/seo/alternates";
import { MarketplaceSectionLayoutShell } from "@/components/marketplace/marketplace-section-layout-shell";

export default function ProyectosLayout({ children }: { children: React.ReactNode }) {
  return <MarketplaceSectionLayoutShell>{children}</MarketplaceSectionLayoutShell>;
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const en = locale === "en";
  return metadatosDePantalla({
    locale,
    imagen: "/solicitudes",
    ruta: "/solicitudes",
    titulo: en ? "Client requests | ContrataCR" : "Solicitudes de clientes | ContrataCR",
    descripcion: en
      ? "Work posted by clients across Costa Rica. Read what they need and answer from the request."
      : "Trabajos publicados por clientes de todo Costa Rica. Lea lo que necesitan y respóndales desde la solicitud.",
  });
}

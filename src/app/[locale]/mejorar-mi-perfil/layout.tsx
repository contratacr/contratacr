import type { Metadata } from "next";
import { metadatosDePantalla } from "@/lib/seo/alternates";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const en = locale === "en";
  return metadatosDePantalla({
    locale,
    ruta: "/mejorar-mi-perfil",
    titulo: en ? 'Tips for your profile | ContrataCR' : 'Consejos para su perfil | ContrataCR',
    descripcion: en ? 'How to complete your ContrataCR profile: photos, services, areas, identity verification, success stories and reviews.' : 'Cómo completar su perfil en ContrataCR: fotos, servicios, zonas, verificación de identidad, casos de éxito y reseñas.',
  });
}

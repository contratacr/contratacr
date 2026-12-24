import type { Metadata } from "next";
import { metadatosDePantalla } from "@/lib/seo/alternates";

// La página es de cliente, así que sus metadatos viven aquí: sin ellos Google
// mostraba el título genérico del sitio para todas estas pantallas.
export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const en = locale === "en";
  return metadatosDePantalla({
    locale,
    ruta: "/ayuda",
    imagen: "/categorias/ayuda",
    titulo: en ? 'FAQ | ContrataCR' : 'Preguntas frecuentes | ContrataCR',
    descripcion: en ? 'Answers about searching, posting requests, asking for quotes, applying for jobs and promoting your business on ContrataCR.' : 'Respuestas sobre cómo buscar, publicar solicitudes, pedir cotizaciones, postularse a empleos y dar a conocer su negocio en ContrataCR.',
  });
}

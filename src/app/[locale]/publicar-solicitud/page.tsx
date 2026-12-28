import { tarjetaSocial } from "@/lib/seo/imagen-social";
import { rutaInternaSegura } from "@/lib/navigation/ruta-interna";
import { paginaDeOrigen } from "@/lib/navigation/pagina-de-origen";
import { PublicarProyectoSinSesion } from "@/components/projects/publicar-proyecto-sin-sesion";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const en = locale === "en";
  const title = en ? "Post what you need · ContrataCR" : "Publique lo que necesita · ContrataCR";
  const description = en ? "Tell us what you need, get answers from professionals and choose the one that suits you. Free." : "Cuente qué necesita, reciba respuestas de profesionales y elija la que más le convenga. Gratis.";
  return { title, description, ...tarjetaSocial(locale, title, description, "/publicar-solicitud") };
}


// El formulario es la propia ruta, también con sesión: no pasa por el panel.
export default async function PublicarProyectoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { returnTo } = await searchParams;
  const origen = rutaInternaSegura(typeof returnTo === "string" ? returnTo : null) ?? await paginaDeOrigen();
  const volverA = origen && !/^\/(?:en\/)?(?:publicar-solicitud|login|auth|registro)(?:[/?]|$)/.test(origen) ? origen : "/solicitudes";
  return <PublicarProyectoSinSesion volverA={volverA} />;
}

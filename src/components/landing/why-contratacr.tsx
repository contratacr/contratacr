import { getTranslations } from "next-intl/server";
import { GuiaDeLaApp, type PasoDeLaGuia } from "@/components/landing/guia-de-la-app";

/* «Todo ContrataCR en tu teléfono»: la guía de la app con un teléfono que
   muestra la pantalla REAL de cada cosa que se puede hacer (buscar
   profesionales, publicar un proyecto, empleos y promociones). Las pantallas
   viven en /public/guia y muestran contenido real y formularios vacíos,
   sin enviar demostraciones. */
export async function WhyContratacr() {
  const t = await getTranslations("landing.howItWorks");
  const claves = ["profesionales", "proyectos", "promociones", "empleos"] as const;
  const pasos: PasoDeLaGuia[] = claves.map((clave) => ({
    clave,
    titulo: t(`guia.${clave}.titulo`),
    pestana: t(`guia.${clave}.pestana`),
    texto: t(`guia.${clave}.texto`),
    cta: t(`guia.${clave}.cta`),
    href: { profesionales: "/profesionales", proyectos: "/publicar-solicitud", empleos: "/empleos", promociones: "/promociones" }[clave],
    video: `/guia/${clave}.mp4?v=20261129-usted`,
    poster: `/guia/${clave}.jpg?v=20261129-usted`,
    alt: t(`guia.${clave}.alt`),
  }));

  return (
    <section id="asi-se-usa" className="relative scroll-mt-24 bg-white pb-14 pt-5 sm:pb-20 sm:pt-7">
      {/* Sin overflow-hidden: recortaba la sombra del teléfono y quedaba un borde. */}
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div data-b3 className="mb-10 text-center sm:mb-14 lg:mb-8">
          <h2 className="text-3xl font-extrabold text-[#1a2744] sm:text-4xl">{t.rich("guia.titulo", {
            // Owner 2026-12-24: the brand's own lettering (the logo's outlined wordmark, without the symbol), inside the title.
            // eslint-disable-next-line @next/next/no-img-element -- small vector of the brand, the same file as the logo
            marca: () => <img src="/brand/wordmark-light.svg" alt="ContrataCR" width={105} height={24} className="inline-block h-[1.12em] w-auto align-[-0.24em]" />,
          })}</h2>
        </div>
        <GuiaDeLaApp pasos={pasos} />
      </div>
    </section>
  );
}

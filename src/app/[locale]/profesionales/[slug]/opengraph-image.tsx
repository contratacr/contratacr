import { getTranslations } from "next-intl/server";
import { getCategoryLabel } from "@/lib/data/categories";
import { ensureServerCategoryCatalog } from "@/lib/data/server-category-catalog";
import { nombreVisible } from "@/lib/display-name";
import { getProfessionalBySlug } from "@/lib/queries/professionals";
import { dibujarTarjeta } from "@/lib/seo/tarjeta";
import { fotoLiviana } from "@/lib/seo/tarjeta-de-ficha";
import { tarjetaDePantalla } from "@/lib/seo/tarjeta-de-seccion";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "ContrataCR";
// La vista previa de un perfil no cambia de un minuto a otro: sin caché, cada vez que alguien comparte o un rastreador la
// pide, se vuelve a consultar la base y a dibujar la imagen.
export const revalidate = 86400;

// Bajar entera la foto del perfil (hay fotos de 3 MB y 4000 px) y decodificarla agotaba la memoria del Worker, y una
// descarga lenta sin límite lo dejaba colgado (registros de Cloudflare del 5 y 6-oct-2026). Cloudinary la entrega ya
// reducida; de otro origen, solo si es liviana y llega a tiempo. Si no, la tarjeta sale con el símbolo.
function fotoReducida(url: string) {
  const marca = "/image/upload/";
  const en = url.indexOf(marca);
  if (!url.startsWith("https://res.cloudinary.com/") || en < 0) return url;
  const partes = url.slice(en + marca.length).split("/");
  if (partes.length > 1 && /^[a-z]+_[^/]*$/.test(partes[0]) && !/^v\d+$/.test(partes[0])) partes.shift();
  return `${url.slice(0, en + marca.length)}c_fill,g_face,w_512,h_512,f_jpg,q_92/${partes.join("/")}`;
}

async function fotoDelPerfil(url?: string | null) {
  if (!url) return null;
  const direccion = url.startsWith("/") ? `${process.env.NEXT_PUBLIC_APP_URL || "https://contratacr.com"}${url}` : fotoReducida(url);
  return fotoLiviana(direccion, 3.8 * 1024 * 1024);
}

export default async function Image({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const [{ locale, slug }] = await Promise.all([params, ensureServerCategoryCatalog()]);
  const pro = await getProfessionalBySlug(slug).catch(() => null);
  if (!pro) return tarjetaDePantalla(locale, "profesionales");
  const servicio = pro.professions?.[0] ?? pro.categoryId;
  const t = await getTranslations({ locale, namespace: "tarjetaSocial.pantallas" });
  const tc = await getTranslations({ locale, namespace: "tarjetaSocial" });
  const resenas = (v: { rating: string; count: number }) => tc("resenas", v);
  return dibujarTarjeta({
    titulo: nombreVisible(pro.fullName, pro.businessName, "perfil"),
    detalle: [servicio ? getCategoryLabel(servicio, locale) : t("profesionales.titulo"), pro.cantonName ?? pro.provinceName].filter(Boolean).join(" · "),
    foto: await fotoDelPerfil(pro.avatarUrl),
    tipoDeFoto: "retrato",
    datos: [pro.reviewCount > 0 && pro.ratingAvg > 0 ? resenas({ rating: pro.ratingAvg.toFixed(1), count: pro.reviewCount }) : null],
  });
}

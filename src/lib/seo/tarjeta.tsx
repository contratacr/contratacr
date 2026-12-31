import { ImageResponse } from "next/og";
import { LOGO_PALABRA_CLARO } from "../og-logos";
import { escribirJpeg, leerPng } from "./jpeg";
import { acomodar, anchoDeTexto } from "./texto-de-tarjeta";

/**
 * LA IMAGEN AL COMPARTIR UN ENLACE: una sola composición para todo el sitio (24-dic-2026).
 *
 * La misma imagen de 1200x630 se ve entera (WhatsApp grande, una publicación, LinkedIn, X) o recortada al cuadrado
 * central de 630x630 y reducida a 60-90 px (comentario de Facebook, Messenger, WhatsApp pequeño). Por eso:
 *  - Arriba, la foto a todo lo ancho, que se funde en el azul marino; sin foto, el logo grande.
 *  - Abajo, el título en blanco, lo más grande que quepa en el cuadrado central, y debajo sus datos en orden.
 *  - Todo lo que importa cabe en ese cuadrado; a los lados solo siguen la foto y el fondo, así el recorte no corta nada.
 *  - El logo completo va siempre: es el oficial de letras blancas, sobre el azul y sin contenedor (Isaac, 26-dic-2026; AGENTS.md,
 *    "Logo stability"). El nombre nunca se escribe con otra letra.
 */
export const TAMANO = { width: 1200, height: 630 };
/** Ancho útil del cuadrado central: 630 menos 30 px de aire a cada lado. */
const ANCHO_CENTRAL = 570;
const MARINO = "#162543", CELESTE = "#009FD9", CLARO = "#8FD8F5", SUAVE = "#DCE8F4";

// Inter en negrita y seminegrita: sin fuente propia `next/og` dibuja todo con una sola fuente regular. Se trae una vez
// por proceso desde Google Fonts (en TTF, el formato que acepta el dibujante).
let fuentes: Promise<{ name: string; data: ArrayBuffer; weight: 600 | 800; style: "normal" }[]> | null = null;
async function cargarFuentes() {
  const una = async (peso: 600 | 800) => {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Inter:wght@${peso}&display=swap`, { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 6.1)" }, signal: AbortSignal.timeout(4000) })).text();
    const url = css.match(/src: url\((.+?)\) format\('(?:truetype|opentype)'\)/)?.[1];
    if (!url) throw new Error("sin fuente");
    return { name: "Inter", data: await (await fetch(url, { signal: AbortSignal.timeout(4000) })).arrayBuffer(), weight: peso, style: "normal" as const };
  };
  return Promise.all([una(600), una(800)]);
}
function fuentesDeLaTarjeta() {
  fuentes ??= cargarFuentes().catch(() => { fuentes = null; return []; });
  return fuentes;
}

export type Tarjeta = {
  /** El servicio, el puesto, el nombre: lo único que hay que leer en pequeño. */
  titulo: string;
  /** Qué es ("Empleo", "Solicitud"), cuando el título solo no lo dice. */
  etiqueta?: string | null;
  /** Lugar u otro dato de apoyo. */
  detalle?: string | null;
  /** Datos cortos en orden de importancia ("Tiempo completo", "Presencial"): cada uno en su pastilla, y sobran los últimos si no caben. */
  datos?: (string | null | undefined)[];
  precio?: string | null;
  precioAntes?: string | null;
  /** Foto ya bajada, como data URL (fotoLiviana). Sin foto va el símbolo grande. */
  foto?: string | null;
  /** "retrato": la foto de una persona o el logo de un negocio, entera en un recuadro; "escena" (por defecto): a lo ancho. */
  tipoDeFoto?: "escena" | "retrato";
  /** Ancho entre alto del "retrato", para enseñarlo entero; sin ella, un cuadrado. */
  proporcion?: number;
  /** Autor y origen, cuando la licencia de la foto lo pide. */
  credito?: string | null;
};

const TAMANO_DE_DATOS = 26, RELLENO_DE_DATO = 18, ENTRE_DATOS = 10;
/** Los datos que caben enteros, uno al lado del otro, en el cuadrado central; sin repetir. */
export function losQueCaben(datos: Tarjeta["datos"]): string[] {
  const caben: string[] = [];
  let ancho = -ENTRE_DATOS;
  for (const dato of new Set((datos ?? []).map((d) => d?.replace(/\s+/gu, " ").trim() ?? "").filter(Boolean))) {
    const suma = ENTRE_DATOS + 2 * RELLENO_DE_DATO + anchoDeTexto(dato, TAMANO_DE_DATOS);
    if (ancho + suma <= ANCHO_CENTRAL) { caben.push(dato); ancho += suma; }
  }
  return caben;
}

/* eslint-disable @next/next/no-img-element */
export async function dibujarTarjeta({ titulo, etiqueta, detalle, datos, precio, precioAntes, foto, tipoDeFoto = "escena", proporcion = 1, credito }: Tarjeta) {
  const fonts = await fuentesDeLaTarjeta();
  const enUna = detalle ? acomodar(detalle, { ancho: ANCHO_CENTRAL, mayor: 38, menor: 28, lineas: 1 }) : null;
  // "Servicio · Lugar" que no cabe en una línea se parte en el punto, no en cualquier palabra.
  const partes = detalle?.split(" · ") ?? [], enDos = partes.length === 2 ? partes.map((p) => acomodar(p, { ancho: ANCHO_CENTRAL, mayor: 32, menor: 26, lineas: 1 })) : null;
  const apoyo = !enUna?.lineas[0].endsWith("…") ? enUna
    : enDos ? { tamano: Math.min(...enDos.map((d) => d.tamano)), lineas: enDos.map((d) => d.lineas[0]) } : acomodar(detalle!, { ancho: ANCHO_CENTRAL, mayor: 32, menor: 26, lineas: 2 });
  const altoApoyo = apoyo ? Math.ceil(apoyo.lineas.length * apoyo.tamano * 1.2) + 14 : 0;
  const pastillas = losQueCaben(datos), altoPastillas = pastillas.length ? 46 + 20 : 0;
  const interlinea = 1.08, AL_PIE = 112;
  const escena = !!foto && tipoDeFoto === "escena", retrato = !!foto && tipoDeFoto === "retrato";
  // "₡450.000 - ₡600.000 por quincena" también cabe entero en el cuadrado central.
  let tamanoDelPrecio = 50;
  while (precio && tamanoDelPrecio > 28 && anchoDeTexto(precio, tamanoDelPrecio) + (precioAntes ? 16 + anchoDeTexto(precioAntes, 30) : 0) > ANCHO_CENTRAL - 20) tamanoDelPrecio -= 2;
  // El título cede hasta dejarle a la foto, al retrato o al símbolo un lugar en el que se reconozcan.
  const alto = (t: { tamano: number; lineas: string[] }) => AL_PIE + Math.ceil(t.lineas.length * t.tamano * interlinea) + (precio ? tamanoDelPrecio + 14 : 0) + altoApoyo + altoPastillas;
  const tope = retrato ? 340 : escena ? 385 : 410;
  let texto = acomodar(titulo, { ancho: ANCHO_CENTRAL, mayor: 92, menor: 42, lineas: 4 });
  for (const mayor of [82, 72, 64, 56, 50, 46, 44]) { if (alto(texto) <= tope) break; texto = acomodar(titulo, { ancho: ANCHO_CENTRAL, mayor, menor: 42, lineas: 4 }); }
  // El precio acompaña al título, nunca lo supera.
  tamanoDelPrecio = Math.min(tamanoDelPrecio, texto.tamano);
  const bloque = alto(texto), libre = TAMANO.height - bloque;
  // La foto ocupa lo que el texto deja a la vista, así lo importante de ella nunca queda detrás de las letras.
  const altoDeFoto = libre + 80;
  const lado = Math.min(320, libre - 54), anchoDelRetrato = Math.round(Math.min(ANCHO_CENTRAL, lado * proporcion));
  // Sin foto y con poco texto, la marca grande es la imagen; si no, va al pie.
  const marcaArriba = !foto && libre > 250;
  const queEs = etiqueta ? <div style={{ display: "flex", alignItems: "center", height: 48, padding: "0 22px", borderRadius: 24, background: CELESTE, color: "#ffffff", fontSize: 28, fontWeight: 800 }}>{etiqueta}</div> : null;
  const inicioDelTexto = libre - (etiqueta ? 66 : 0), porciento = (y: number) => `${Math.round((Math.max(0, Math.min(altoDeFoto, y)) / altoDeFoto) * 100)}%`;
  const imagen = new ImageResponse(
    (
      <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", background: escena ? MARINO : `linear-gradient(180deg, #22416f 0%, ${MARINO} 78%)`, fontFamily: "Inter, Arial, sans-serif" }}>
        {escena ? <img src={foto!} width={1200} height={altoDeFoto} alt="" style={{ position: "absolute", left: 0, top: 0, width: 1200, height: altoDeFoto, objectFit: "cover" }} /> : null}
        {escena ? <div style={{ position: "absolute", left: 0, top: 0, width: 1200, height: altoDeFoto + 1, display: "flex", backgroundImage: `linear-gradient(180deg, rgba(22,37,67,0) 0%, rgba(22,37,67,0.12) ${porciento(inicioDelTexto - 40)}, rgba(22,37,67,0.86) ${porciento(libre + 10)}, rgba(22,37,67,1) 100%)` }} /> : null}
        <div style={{ position: "absolute", left: 0, top: 0, width: 1200, height: 630, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: marcaArriba ? "center" : "flex-end", paddingBottom: marcaArriba ? 0 : AL_PIE, color: "#ffffff" }}>
          {retrato ? (
            <div style={{ position: "relative", display: "flex", width: anchoDelRetrato, height: lado, marginBottom: 24 }}>
              <img src={foto!} width={anchoDelRetrato} height={lado} alt="" style={{ width: anchoDelRetrato, height: lado, objectFit: "cover", borderRadius: proporcion === 1 ? 44 : 28, border: "8px solid #ffffff", background: "#ffffff" }} />
            </div>
          ) : null}
          {marcaArriba ? <img src={LOGO_PALABRA_CLARO} width={556} height={130} alt="" style={{ width: 556, height: 130, marginBottom: 34 }} /> : null}
          {queEs && !retrato ? <div style={{ display: "flex", marginBottom: 16 }}>{queEs}</div> : null}
          {texto.lineas.map((renglon, i) => <div key={i} style={{ display: "flex", fontSize: texto.tamano, fontWeight: 800, lineHeight: interlinea, letterSpacing: -texto.tamano * 0.025 }}>{renglon}</div>)}
          {precio ? (
            <div style={{ display: "flex", alignItems: "baseline", gap: 16, marginTop: 14 }}>
              <div style={{ display: "flex", fontSize: tamanoDelPrecio, lineHeight: 1, fontWeight: 800, color: CLARO }}>{precio}</div>
              {precioAntes ? <div style={{ display: "flex", fontSize: 30, lineHeight: 1, fontWeight: 600, color: "#9fb0c8", textDecoration: "line-through" }}>{precioAntes}</div> : null}
            </div>
          ) : null}
          {apoyo ? apoyo.lineas.map((renglon, i) => <div key={`d${i}`} style={{ display: "flex", marginTop: i ? 0 : 14, fontSize: apoyo.tamano, lineHeight: 1.2, fontWeight: 600, color: SUAVE }}>{renglon}</div>) : null}
          {pastillas.length ? (
            <div style={{ display: "flex", gap: ENTRE_DATOS, marginTop: 20 }}>
              {pastillas.map((dato) => <div key={dato} style={{ display: "flex", alignItems: "center", height: 46, padding: `0 ${RELLENO_DE_DATO}px`, borderRadius: 23, background: "#2B4168", color: "#ffffff", fontSize: TAMANO_DE_DATOS, fontWeight: 600 }}>{dato}</div>)}
            </div>
          ) : null}
        </div>
        {marcaArriba ? null : <img src={LOGO_PALABRA_CLARO} width={308} height={72} alt="" style={{ position: "absolute", left: 446, bottom: 20, width: 308, height: 72 }} />}
        {credito ? <div style={{ position: "absolute", right: 0, top: 0, display: "flex", padding: "6px 14px", background: "rgba(16,39,70,0.82)", color: "#ffffff", fontSize: 18, fontWeight: 600 }}>{credito}</div> : null}
      </div>
    ),
    { ...TAMANO, ...(fonts.length ? { fonts } : {}) },
  );
  if (!foto) return imagen;
  // Con foto, en JPEG: el PNG pasaría de 600 KB y WhatsApp no la mostraría.
  const jpeg = escribirJpeg(leerPng(new Uint8Array(await imagen.arrayBuffer())), 84);
  return new Response(jpeg, { headers: { "Content-Type": "image/jpeg", "Content-Length": String(jpeg.length), "Cache-Control": imagen.headers.get("Cache-Control") ?? "public, max-age=86400" } });
}

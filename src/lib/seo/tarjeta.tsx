import { ImageResponse } from "next/og";
import { LOGO_SIMBOLO } from "../og-logos";
import { escribirJpeg, leerPng } from "./jpeg";
import { acomodar, anchoDeTexto } from "./texto-de-tarjeta";

/**
 * LA IMAGEN AL COMPARTIR UN ENLACE: una sola composición para todo el sitio (24-dic-2026).
 *
 * La misma imagen de 1200x630 se ve entera (WhatsApp grande, una publicación, LinkedIn, X) o recortada al cuadrado
 * central de 630x630 y reducida a 60-90 px (comentario de Facebook, Messenger, WhatsApp pequeño). Por eso:
 *  - Arriba, algo que se reconoce sin leer: la foto, o el símbolo de la marca muy grande sobre blanco.
 *  - Abajo, una franja azul marino con el título en blanco, lo más grande que quepa en el cuadrado central.
 *  - Todo lo que importa cabe en ese cuadrado; a los lados solo siguen la foto y la franja, así el recorte no corta nada.
 *  - El detalle (lugar, precio) acompaña en grande y en pequeño no estorba.
 * El símbolo es siempre el oficial y siempre sobre blanco (AGENTS.md, "Logo stability"); el nombre nunca se escribe.
 */
export const TAMANO = { width: 1200, height: 630 };
/** Ancho útil del cuadrado central: 630 menos 30 px de aire a cada lado. */
const ANCHO_CENTRAL = 570;
const MARINO = "#162543", CELESTE = "#009FD9", CLARO = "#A9DFF4";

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
  /** Datos cortos en orden de importancia ("Tiempo completo", "Presencial"): van en una línea y sobran los últimos si no caben. */
  datos?: (string | null | undefined)[];
  precio?: string | null;
  precioAntes?: string | null;
  /** Foto ya bajada, como data URL (fotoLiviana). Sin foto va el símbolo grande. */
  foto?: string | null;
  /** "retrato": la foto de una persona o el logo de un negocio, entera en un recuadro; "escena" (por defecto): a lo ancho. */
  tipoDeFoto?: "escena" | "retrato";
  /** Autor y origen, cuando la licencia de la foto lo pide. */
  credito?: string | null;
};

const TAMANO_DE_DATOS = 28;
/** Los datos que caben enteros en una línea del cuadrado central, sin repetir. */
export function enUnaLinea(datos: Tarjeta["datos"]): string | null {
  let linea = "";
  for (const dato of new Set((datos ?? []).map((d) => d?.replace(/\s+/gu, " ").trim()).filter(Boolean))) {
    const con = linea ? `${linea} · ${dato}` : dato!;
    if (anchoDeTexto(con, TAMANO_DE_DATOS) <= ANCHO_CENTRAL) linea = con;
  }
  return linea || null;
}

/* eslint-disable @next/next/no-img-element */
export async function dibujarTarjeta({ titulo, etiqueta, detalle, datos, precio, precioAntes, foto, tipoDeFoto = "escena", credito }: Tarjeta) {
  const fonts = await fuentesDeLaTarjeta();
  const enUna = detalle ? acomodar(detalle, { ancho: ANCHO_CENTRAL, mayor: 38, menor: 28, lineas: 1 }) : null;
  // "Servicio · Lugar" que no cabe en una línea se parte en el punto, no en cualquier palabra.
  const partes = detalle?.split(" · ") ?? [], enDos = partes.length === 2 ? partes.map((p) => acomodar(p, { ancho: ANCHO_CENTRAL, mayor: 32, menor: 26, lineas: 1 })) : null;
  const apoyo = !enUna?.lineas[0].endsWith("…") ? enUna
    : enDos ? { tamano: Math.min(...enDos.map((d) => d.tamano)), lineas: enDos.map((d) => d.lineas[0]) } : acomodar(detalle!, { ancho: ANCHO_CENTRAL, mayor: 32, menor: 26, lineas: 2 });
  const altoApoyo = apoyo ? Math.ceil(apoyo.lineas.length * apoyo.tamano * 1.15) + 18 : 0;
  const linea = enUnaLinea(datos), altoLinea = linea ? TAMANO_DE_DATOS + 22 : 0;
  const interlinea = 1.08;
  const escena = foto && tipoDeFoto === "escena", retrato = foto && tipoDeFoto === "retrato";
  // Con más datos el título cede un poco, para que la foto o el símbolo nunca queden apretados.
  const alto = (t: { tamano: number; lineas: string[] }) => Math.ceil(t.lineas.length * t.tamano * interlinea) + (escena ? 104 : 72) + (precio ? 62 : 0) + altoApoyo + altoLinea;
  let texto = acomodar(titulo, { ancho: ANCHO_CENTRAL, mayor: 104, menor: 42, lineas: 4 });
  for (const mayor of linea ? [82, 72, 64, 56] : []) { if (alto(texto) + (etiqueta ? 50 : 0) <= 440) break; texto = acomodar(titulo, { ancho: ANCHO_CENTRAL, mayor, menor: 42, lineas: 4 }); }
  const base = alto(texto);
  // "₡450.000 - ₡600.000 por quincena" también cabe entero en el cuadrado central.
  let tamanoDelPrecio = 46;
  while (precio && tamanoDelPrecio > 28 && anchoDeTexto(precio, tamanoDelPrecio) + (precioAntes ? 16 + anchoDeTexto(precioAntes, 30) : 0) > ANCHO_CENTRAL - 20) tamanoDelPrecio -= 2;
  // Con mucho texto, la etiqueta cede su lugar a la foto o al símbolo: qué es ya lo dicen el precio y el título del enlace.
  const conEtiqueta = etiqueta && base + 50 <= (escena ? 380 : 490);
  const franja = Math.max(232, base + (conEtiqueta ? 50 : 0));
  const arriba = TAMANO.height - franja;
  const simbolo = escena ? 132 : Math.min(330, arriba - 48);
  const imagen = new ImageResponse(
    (
      <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", flexDirection: "column", background: MARINO, fontFamily: "Inter, Arial, sans-serif" }}>
        <div style={{ position: "relative", display: "flex", width: 1200, height: arriba, alignItems: "center", justifyContent: "center", background: "#ffffff" }}>
          {escena ? <img src={foto} width={1200} height={arriba} alt="" style={{ width: 1200, height: arriba, objectFit: "cover", objectPosition: "50% 15%" }} /> : null}
          {retrato ? <img src={foto} width={arriba - 32} height={arriba - 32} alt="" style={{ width: arriba - 32, height: arriba - 32, objectFit: "cover", borderRadius: 40 }} /> : null}
          {!foto ? <img src={LOGO_SIMBOLO} width={simbolo} height={simbolo} alt="" style={{ width: simbolo, height: simbolo }} /> : null}
          {credito ? <div style={{ position: "absolute", right: 0, bottom: 8, display: "flex", padding: "6px 14px", background: "rgba(16,39,70,0.82)", color: "#ffffff", fontSize: 18, fontWeight: 600 }}>{credito}</div> : null}
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: 1200, height: franja, borderTop: `8px solid ${CELESTE}`, color: "#ffffff", paddingTop: escena ? 34 : 0 }}>
          {conEtiqueta ? <div style={{ display: "flex", fontSize: 36, fontWeight: 800, color: CLARO, lineHeight: 1, marginBottom: 14 }}>{etiqueta}</div> : null}
          {texto.lineas.map((renglon, i) => <div key={i} style={{ display: "flex", fontSize: texto.tamano, fontWeight: 800, lineHeight: interlinea, letterSpacing: -texto.tamano * 0.025 }}>{renglon}</div>)}
          {precio ? (
            <div style={{ display: "flex", alignItems: "baseline", gap: 16, marginTop: 14 }}>
              <div style={{ display: "flex", fontSize: tamanoDelPrecio, lineHeight: 1, fontWeight: 800, color: CLARO }}>{precio}</div>
              {precioAntes ? <div style={{ display: "flex", fontSize: 30, lineHeight: 1, fontWeight: 600, color: "#9fb0c8", textDecoration: "line-through" }}>{precioAntes}</div> : null}
            </div>
          ) : null}
          {apoyo ? apoyo.lineas.map((renglon, i) => <div key={`d${i}`} style={{ display: "flex", marginTop: i ? 0 : 16, fontSize: apoyo.tamano, lineHeight: 1.15, fontWeight: 600, color: CLARO }}>{renglon}</div>) : null}
          {linea ? <div style={{ display: "flex", marginTop: 16, fontSize: TAMANO_DE_DATOS, lineHeight: 1, fontWeight: 600, color: "#ffffff" }}>{linea}</div> : null}
        </div>
        {escena || retrato ? (
          <div style={{ position: "absolute", left: escena ? 516 : 600 + (arriba - 32) / 2 - 70, top: escena ? arriba - 128 : arriba - 100, display: "flex", alignItems: "center", justifyContent: "center", width: escena ? 168 : 116, height: escena ? 168 : 116, borderRadius: escena ? 42 : 30, background: "#ffffff" }}>
            <img src={LOGO_SIMBOLO} width={escena ? simbolo : 90} height={escena ? simbolo : 90} alt="" style={{ width: escena ? simbolo : 90, height: escena ? simbolo : 90 }} />
          </div>
        ) : null}
      </div>
    ),
    { ...TAMANO, ...(fonts.length ? { fonts } : {}) },
  );
  if (!foto) return imagen;
  // Con foto, en JPEG: el PNG pasaría de 600 KB y WhatsApp no la mostraría.
  const jpeg = escribirJpeg(leerPng(new Uint8Array(await imagen.arrayBuffer())), 84);
  return new Response(jpeg, { headers: { "Content-Type": "image/jpeg", "Content-Length": String(jpeg.length), "Cache-Control": imagen.headers.get("Cache-Control") ?? "public, max-age=86400" } });
}

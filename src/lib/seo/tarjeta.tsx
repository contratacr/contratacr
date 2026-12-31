import { ImageResponse } from "next/og";
import { LOGO_PALABRA, LOGO_PALABRA_CLARO } from "../og-logos";
import { escribirJpeg, leerPng } from "./jpeg";
import { acomodar, anchoDeTexto } from "./texto-de-tarjeta";

/**
 * LA IMAGEN AL COMPARTIR UN ENLACE: una sola composición para todo el sitio (30-dic-2026, el estilo de las redes).
 *
 * La misma imagen de 1200x630 se ve entera (WhatsApp grande, una publicación, LinkedIn, X) o recortada al cuadrado
 * central de 630x630 y reducida a 60-90 px (comentario de Facebook, Messenger, WhatsApp pequeño). Por eso:
 *  - Arriba, el logo; debajo, la etiqueta del tema y el titular centrado y grueso, con pocos datos.
 *  - La foto real va abajo a todo lo ancho, fundida con el fondo; la de una persona o un negocio, entera en un recuadro.
 *  - Todo lo que importa cabe en ese cuadrado; a los lados solo siguen la foto y el fondo. Nada se corta ni se abrevia.
 *  - Dos fondos: azul marino con letras blancas, o celeste muy claro con letras oscuras. El logo es siempre el oficial completo
 *    (AGENTS.md, "Logo stability"). El nombre nunca se escribe con otra letra.
 */
export const TAMANO = { width: 1200, height: 630 };
/** Ancho útil del cuadrado central: 630 menos 30 px de aire a cada lado. */
const ANCHO_CENTRAL = 570;
const CELESTE = "#009FD9", CELESTE_HONDO = "#0b7fb8";
const TEMAS = {
  marino: { fondo: "#162543", rgb: "22,37,67", letra: "#ffffff", suave: "#DCE8F4", precio: "#8FD8F5", tachado: "#9fb0c8", pastilla: "#2B4168", logo: LOGO_PALABRA_CLARO },
  claro: { fondo: "#eef8fd", rgb: "238,248,253", letra: "#162543", suave: "#40526e", precio: CELESTE_HONDO, tachado: "#7a8aa3", pastilla: "#d6edf9", logo: LOGO_PALABRA },
};
const LOGO = { width: 343, height: 80 };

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
  /** Sin decirlo: azul marino, salvo los retratos y las publicaciones con etiqueta y sin foto, que van en claro. */
  tema?: keyof typeof TEMAS;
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

/** El titular entero: si no cabe grande, baja de tamaño y suma líneas antes que abreviar. */
export function titular(texto: string, mayor: number) {
  let t = acomodar(texto, { ancho: ANCHO_CENTRAL, mayor, menor: 42, lineas: 4 });
  for (const [menor, lineas] of [[32, 5], [24, 6]]) { if (!t.lineas.at(-1)!.endsWith("…")) break; t = acomodar(texto, { ancho: ANCHO_CENTRAL, mayor, menor, lineas }); }
  return t;
}

/** Un dato de apoyo en una o dos líneas enteras; lo que ni así cabe no se pone. "Servicio · Lugar" se parte en el punto. */
function deApoyo(detalle: string) {
  const enUna = acomodar(detalle, { ancho: ANCHO_CENTRAL, mayor: 34, menor: 28, lineas: 1 });
  if (!enUna.lineas[0].endsWith("…")) return enUna;
  const partes = detalle.split(" · ");
  if (partes.length === 2) {
    const dos = partes.map((p) => acomodar(p, { ancho: ANCHO_CENTRAL, mayor: 30, menor: 26, lineas: 1 }));
    if (dos.every((d) => !d.lineas[0].endsWith("…"))) return { tamano: Math.min(...dos.map((d) => d.tamano)), lineas: dos.map((d) => d.lineas[0]) };
  }
  const envuelto = acomodar(detalle, { ancho: ANCHO_CENTRAL, mayor: 30, menor: 24, lineas: 2 });
  return envuelto.lineas.at(-1)!.endsWith("…") ? null : envuelto;
}

/* eslint-disable @next/next/no-img-element */
export async function dibujarTarjeta({ titulo, etiqueta, detalle, datos, precio, precioAntes, foto, tipoDeFoto = "escena", proporcion = 1, credito, tema }: Tarjeta) {
  const fonts = await fuentesDeLaTarjeta();
  const escena = !!foto && tipoDeFoto === "escena", retrato = !!foto && tipoDeFoto === "retrato";
  const color = TEMAS[tema ?? (retrato || (!foto && etiqueta) ? "claro" : "marino")];
  // Una etiqueta que no cabe entera pasa al dato de apoyo.
  const cabeLaEtiqueta = !!etiqueta && anchoDeTexto(etiqueta, 24) + 48 <= ANCHO_CENTRAL;
  const apoyo = [cabeLaEtiqueta ? null : etiqueta, detalle].filter(Boolean).join(" · ");
  const renglonesDeApoyo = apoyo ? deApoyo(apoyo) : null;
  const pastillas = losQueCaben(datos);
  // "₡450.000 - ₡600.000 por quincena" también cabe entero en el cuadrado central.
  let tamanoDelPrecio = 50;
  while (precio && tamanoDelPrecio > 28 && anchoDeTexto(precio, tamanoDelPrecio) + (precioAntes ? 16 + anchoDeTexto(precioAntes, 30) : 0) > ANCHO_CENTRAL - 20) tamanoDelPrecio -= 2;

  const interlinea = 1.08, arriba = 22 + LOGO.height + (cabeLaEtiqueta ? 14 + 44 : 0) + 18;
  const alto = (t: { tamano: number; lineas: string[] }) => Math.ceil(t.lineas.length * t.tamano * interlinea)
    + (precio ? tamanoDelPrecio + 12 : 0)
    + (renglonesDeApoyo ? Math.ceil(renglonesDeApoyo.lineas.length * renglonesDeApoyo.tamano * 1.2) + 12 : 0)
    + (pastillas.length ? 46 + 14 : 0);
  // El titular cede hasta dejarle a la foto un lugar en el que se reconozca.
  const tope = TAMANO.height - arriba - (escena ? 190 : retrato ? 210 : 40);
  let texto = titular(titulo, escena || retrato ? 76 : 96);
  for (const mayor of [68, 60, 52, 46, 42, 36, 30]) { if (alto(texto) <= tope) break; texto = titular(titulo, mayor); }
  // El precio acompaña al título, nunca lo supera.
  tamanoDelPrecio = Math.min(tamanoDelPrecio, texto.tamano);
  const bloque = alto(texto), inicioDeFoto = arriba + bloque + 4, altoDeFoto = TAMANO.height - inicioDeFoto;
  const lado = Math.max(130, Math.min(270, TAMANO.height - arriba - bloque - 20 - 24)), anchoDelRetrato = Math.round(Math.min(ANCHO_CENTRAL, lado * proporcion));
  const imagen = new ImageResponse(
    (
      <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", background: color.fondo, fontFamily: "Inter, Arial, sans-serif" }}>
        {escena ? <img src={foto!} width={1200} height={altoDeFoto} alt="" style={{ position: "absolute", left: 0, top: inicioDeFoto, width: 1200, height: altoDeFoto, objectFit: "cover" }} /> : null}
        {escena ? <div style={{ position: "absolute", left: 0, top: inicioDeFoto - 1, width: 1200, height: 110, display: "flex", backgroundImage: `linear-gradient(180deg, rgba(${color.rgb},1) 0%, rgba(${color.rgb},0.55) 45%, rgba(${color.rgb},0) 100%)` }} /> : null}
        <div style={{ position: "absolute", left: 0, top: 0, width: 1200, height: 630, display: "flex", flexDirection: "column", alignItems: "center", paddingTop: 22, color: color.letra }}>
          <img src={color.logo} width={LOGO.width} height={LOGO.height} alt="" style={{ width: LOGO.width, height: LOGO.height }} />
          {cabeLaEtiqueta ? <div style={{ display: "flex", alignItems: "center", height: 44, marginTop: 14, padding: "0 24px", borderRadius: 22, background: CELESTE_HONDO, color: "#ffffff", fontSize: 24, fontWeight: 800 }}>{etiqueta}</div> : null}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: 1200, marginTop: 18, ...(foto ? {} : { flexGrow: 1, paddingBottom: 40 }) }}>
            {retrato ? <img src={foto!} width={anchoDelRetrato} height={lado} alt="" style={{ width: anchoDelRetrato, height: lado, marginBottom: 20, objectFit: "cover", borderRadius: proporcion === 1 ? 40 : 24, border: `6px solid ${CELESTE}`, background: "#ffffff" }} /> : null}
            {texto.lineas.map((renglon, i) => <div key={i} style={{ display: "flex", fontSize: texto.tamano, fontWeight: 800, lineHeight: interlinea, letterSpacing: -texto.tamano * 0.025 }}>{renglon}</div>)}
            {precio ? (
              <div style={{ display: "flex", alignItems: "baseline", gap: 16, marginTop: 12 }}>
                <div style={{ display: "flex", fontSize: tamanoDelPrecio, lineHeight: 1, fontWeight: 800, color: color.precio }}>{precio}</div>
                {precioAntes ? <div style={{ display: "flex", fontSize: 30, lineHeight: 1, fontWeight: 600, color: color.tachado, textDecoration: "line-through" }}>{precioAntes}</div> : null}
              </div>
            ) : null}
            {renglonesDeApoyo ? renglonesDeApoyo.lineas.map((renglon, i) => <div key={`d${i}`} style={{ display: "flex", marginTop: i ? 0 : 12, fontSize: renglonesDeApoyo.tamano, lineHeight: 1.2, fontWeight: 600, color: color.suave }}>{renglon}</div>) : null}
            {pastillas.length ? (
              <div style={{ display: "flex", gap: ENTRE_DATOS, marginTop: 14 }}>
                {pastillas.map((dato) => <div key={dato} style={{ display: "flex", alignItems: "center", height: 46, padding: `0 ${RELLENO_DE_DATO}px`, borderRadius: 23, background: color.pastilla, color: color.letra, fontSize: TAMANO_DE_DATOS, fontWeight: 600 }}>{dato}</div>)}
              </div>
            ) : null}
          </div>
        </div>
        {credito ? <div style={{ position: "absolute", right: 0, top: 0, display: "flex", padding: "6px 14px", background: "rgba(22,37,67,0.82)", color: "#ffffff", fontSize: 18, fontWeight: 600 }}>{credito}</div> : null}
      </div>
    ),
    { ...TAMANO, ...(fonts.length ? { fonts } : {}) },
  );
  if (!foto) return imagen;
  // Con foto, en JPEG: el PNG pasaría de 600 KB y WhatsApp no la mostraría.
  const jpeg = escribirJpeg(leerPng(new Uint8Array(await imagen.arrayBuffer())), 84);
  return new Response(jpeg, { headers: { "Content-Type": "image/jpeg", "Content-Length": String(jpeg.length), "Cache-Control": imagen.headers.get("Cache-Control") ?? "public, max-age=86400" } });
}

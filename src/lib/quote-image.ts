"use client";

import { drawCanvasBrand } from "@/lib/canvas-brand";
import { cantidadDeRenglon, desgloseQuote, dineroDeQuote, montoDeRenglon, type Quote } from "@/lib/quotes";
import { formatFullPersonName } from "@/lib/display-name";

/**
 * La cotización como imagen (1080 px de ancho, alto según los renglones): encabezado
 * blanco con la marca, quién cotiza y a quién, los renglones, el total, las
 * notas y el enlace con su QR. Es lo que se manda por WhatsApp: se ve dentro
 * del chat sin abrir nada.
 */
const W = 1080;
const M = 72;

type Textos = {
  titulo: string; emitida?: string; cliente: string; vigente: string; subtotal: string; iva: string; total: string;
  totalNota: string; sinCosto: string; pie: string; deQuien: string; nota: string; cedula: string;
};

/** Datos del cliente que van bajo su nombre, si el profesional los puso. */
function datosCliente(quote: Quote, cedula: string): string[] {
  const filas: string[] = [];
  if (quote.client_cedula) filas.push(`${cedula} ${quote.client_cedula}`);
  if (quote.client_phone) filas.push(quote.client_phone.replace(/^506/, "").replace(/(\d{4})(\d{4})/, "$1-$2"));
  if (quote.client_email) filas.push(quote.client_email);
  return filas;
}

/** Dónde quedó el enlace dentro del lienzo, para volverlo clicable en el PDF. */
type Dibujo = { canvas: HTMLCanvasElement; enlace: { x: number; y: number; w: number; h: number; url: string } };

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function partirLineas(ctx: CanvasRenderingContext2D, texto: string, maxW: number): string[] {
  // Una palabra más ancha que el renglón (un enlace, un código) se parte: si no, se salía de la hoja.
  const palabras = texto.split(/\s+/).flatMap((p) => (ctx.measureText(p).width > maxW ? partirSeguido(ctx, p, maxW) : [p]));
  const lineas: string[] = []; let actual = "";
  for (const p of palabras) {
    const prueba = actual ? `${actual} ${p}` : p;
    if (ctx.measureText(prueba).width <= maxW || !actual) actual = prueba;
    else { lineas.push(actual); actual = p; }
  }
  if (actual) lineas.push(actual);
  return lineas;
}

/** Corta por caracteres: una dirección web no tiene espacios donde partir. */
function partirSeguido(ctx: CanvasRenderingContext2D, texto: string, maxW: number): string[] {
  const lineas: string[] = []; let actual = "";
  for (const caracter of texto) {
    const prueba = actual + caracter;
    if (ctx.measureText(prueba).width <= maxW || !actual) actual = prueba;
    else { lineas.push(actual); actual = caracter; }
  }
  if (actual) lineas.push(actual);
  return lineas;
}

const FUENTE = "Inter, -apple-system, \"Segoe UI\", Roboto, sans-serif";
const LOGO = 84;

/**
 * La foto o logo de quien cotiza (14-dic-2026). Pasa por /api/media/canvas, del
 * mismo origen: assets.contratacr.com no manda CORS y una imagen ajena
 * bloquearía la exportación. Si no carga en 4 s, la cotización sale sin logo.
 */
function cargarLogo(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const src = /^https:\/\//.test(url) ? `/api/media/canvas?url=${encodeURIComponent(url)}` : url.startsWith("/") ? url : "";
    if (!src) { resolve(null); return; }
    const img = new Image();
    const t = window.setTimeout(() => resolve(null), 4000);
    img.crossOrigin = "anonymous";
    img.onload = () => { window.clearTimeout(t); resolve(img.naturalWidth ? img : null); };
    img.onerror = () => { window.clearTimeout(t); resolve(null); };
    img.src = src;
  });
}

async function dibujar(quote: Quote, proName: string, textos: Textos, fechaVigencia: string | null, perfilUrl: string, altoMinimo = 0): Promise<Dibujo | null> {
  const url = perfilUrl;
  const ancho = W - M * 2;
  const logo = quote.professional_photo ? await cargarLogo(quote.professional_photo) : null;
  const sangria = logo ? LOGO + 22 : 0;
  // Todo se mide primero con un canvas de trabajo; el alto sale de ahí.
  const medidor = document.createElement("canvas").getContext("2d");
  if (!medidor) return null;
  medidor.font = `800 36px ${FUENTE}`;
  const lineasTitulo = quote.title ? partirLineas(medidor, quote.title, ancho) : [];
  medidor.font = `500 30px ${FUENTE}`;
  const filas = quote.items.map((it) => {
    const lineas = partirLineas(medidor, it.description, ancho - 260), ultima = medidor.measureText(lineas.at(-1) ?? "").width;
    // La cantidad y el precio de cada una van después de la última palabra; si no caben ahí, en su propio renglón, para no pisar el monto.
    let cola = `  ${cantidadDeRenglon(quote, it)}`;
    medidor.font = `500 24px ${FUENTE}`;
    if (ultima + medidor.measureText(cola).width > ancho - 230) { lineas.push(""); cola = cola.trim(); }
    medidor.font = `500 30px ${FUENTE}`;
    return { lineas, cola, it, alto: lineas.length * 38 + 28 };
  });
  medidor.font = `400 28px ${FUENTE}`;
  const lineasNotas = quote.notes ? quote.notes.split(/\n/).flatMap((l) => (l.trim() ? partirLineas(medidor, l.trim(), ancho) : [""])) : [];

  // Alturas de cada bloque, de arriba abajo.
  const altoBanda = 144;
  const anchoNombreEmisor = (quote.client_name ? ancho / 2 - 24 : ancho) - sangria;
  const nombreVisible = quote.professional_name || proName;
  medidor.font = `800 38px ${FUENTE}`;
  const lineasEmisor = partirLineas(medidor, nombreVisible, anchoNombreEmisor);
  medidor.font = `400 22px ${FUENTE}`;
  const lineasIdentidad: string[] = [];
  const altoEmisor = Math.max(Math.max(1, lineasEmisor.length) * 44 + lineasIdentidad.length * 28, logo ? LOGO + 14 : 0);
  // Los dos nombres comparten renglón, cada uno en su mitad: el del cliente que
  // no cabe baja a otro renglón, completo (antes se cortaba con puntos).
  medidor.font = `700 30px ${FUENTE}`;
  const lineasCliente = quote.client_name ? partirLineas(medidor, formatFullPersonName(quote.client_name), ancho / 2 - 24) : [];
  const masCliente = Math.max(0, lineasCliente.length - 1) * 36;
  const altoQuien = 60 + Math.max(altoEmisor, 44 + masCliente + Math.max(0, datosCliente(quote, textos.cedula).length * 32 - 10)) + 30;
  const altoTitulo = (lineasTitulo.length ? lineasTitulo.length * 44 + 12 : 0) + (fechaVigencia ? 40 : 0) + (lineasTitulo.length || fechaVigencia ? 30 : 0);
  const altoRenglones = filas.reduce((acc, f) => acc + f.alto, 0) + 20;
  const altoNotaTotal = textos.totalNota ? 34 : 0;
  const altoTotales = (quote.tax_mode === "mas_iva" ? 156 : 96) + altoNotaTotal + 40;
  const altoNotas = lineasNotas.length ? lineasNotas.length * 36 + 70 : 0;
  const altoPie = 200;
  // El pie se ancla al fondo, así que un alto mínimo (la hoja carta del PDF)
  // deja el blanco entre las notas y el pie, no debajo de todo.
  const H = Math.max(altoMinimo, altoBanda + altoQuien + altoTitulo + altoRenglones + altoTotales + altoNotas + altoPie);

  const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d"); if (!ctx) return null;
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);

  await drawCanvasBrand(ctx, M, 72, 330);
  ctx.textBaseline = "middle"; ctx.textAlign = "right";
  ctx.font = `700 26px ${FUENTE}`; ctx.fillStyle = "#52627a";
  ctx.fillText(textos.titulo, W - M, textos.emitida ? 56 : 72);
  if (textos.emitida) { ctx.font = `500 22px ${FUENTE}`; ctx.fillText(textos.emitida, W - M, 92); }
  ctx.strokeStyle = "#e5eaf0"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(M, altoBanda); ctx.lineTo(W - M, altoBanda); ctx.stroke();
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";

  // Quién cotiza a la izquierda y el cliente a la derecha, como en cualquier
  // factura: bajo el nombre del cliente van sus datos, si los hay.
  const datos = datosCliente(quote, textos.cedula);
  let y = altoBanda + 60;
  ctx.font = `700 22px ${FUENTE}`; ctx.fillStyle = "#68778d"; ctx.fillText(textos.deQuien.toUpperCase(), M, y);
  if (logo) {
    // Recorte cuadrado al centro, con las esquinas redondeadas, como el logo del perfil.
    const lado = Math.min(logo.naturalWidth, logo.naturalHeight);
    ctx.save(); roundRect(ctx, M, y + 16, LOGO, LOGO, 18); ctx.clip();
    ctx.drawImage(logo, (logo.naturalWidth - lado) / 2, (logo.naturalHeight - lado) / 2, lado, lado, M, y + 16, LOGO, LOGO);
    ctx.restore();
    ctx.strokeStyle = "#e5eaf0"; ctx.lineWidth = 2; roundRect(ctx, M, y + 16, LOGO, LOGO, 18); ctx.stroke();
  }
  ctx.font = `800 38px ${FUENTE}`; ctx.fillStyle = "#162543"; lineasEmisor.forEach((linea, i) => ctx.fillText(linea, M + sangria, y + 44 + i * 44 + (logo && lineasEmisor.length === 1 ? 22 : 0)));
  ctx.font = `400 22px ${FUENTE}`; ctx.fillStyle = "#68778d";
  lineasIdentidad.forEach((linea, i) => ctx.fillText(linea, M, y + altoEmisor - lineasIdentidad.length * 28 + 28 + i * 28));
  if (quote.client_name) {
    ctx.textAlign = "right";
    ctx.font = `700 22px ${FUENTE}`; ctx.fillStyle = "#68778d"; ctx.fillText(textos.cliente.toUpperCase(), W - M, y);
    ctx.font = `700 30px ${FUENTE}`; ctx.fillStyle = "#162543"; lineasCliente.forEach((linea, i) => ctx.fillText(linea, W - M, y + 42 + i * 36));
    ctx.font = `500 24px ${FUENTE}`; ctx.fillStyle = "#68778d";
    datos.forEach((linea, i) => ctx.fillText(linea, W - M, y + 78 + masCliente + i * 32));
    ctx.textAlign = "left";
  }
  y += Math.max(altoEmisor, 44 + masCliente + Math.max(0, datos.length * 32 - 10)) + 30;

  // Título y vigencia, en su propio bloque.
  if (lineasTitulo.length) {
    ctx.font = `800 36px ${FUENTE}`; ctx.fillStyle = "#162543";
    lineasTitulo.forEach((l) => { y += 44; ctx.fillText(l, M, y); });
    y += 12;
  }
  if (fechaVigencia) { y += 30; ctx.font = `500 26px ${FUENTE}`; ctx.fillStyle = "#68778d"; ctx.fillText(textos.vigente, M, y); y += 10; }
  if (lineasTitulo.length || fechaVigencia) y += 30;

  // Renglones: descripción (con la cantidad al final) y precio a la derecha.
  ctx.strokeStyle = "#e5eaf0"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(M, y); ctx.lineTo(W - M, y); ctx.stroke();
  for (const f of filas) {
    const yy = y + 42;
    ctx.font = `500 30px ${FUENTE}`; ctx.fillStyle = "#162543";
    f.lineas.forEach((l, i) => {
      ctx.fillText(l, M, yy + i * 38);
      if (i === f.lineas.length - 1) {
        const w = ctx.measureText(l).width;
        ctx.font = `500 24px ${FUENTE}`; ctx.fillStyle = "#68778d"; ctx.fillText(f.cola, M + w, yy + i * 38);
        ctx.font = `500 30px ${FUENTE}`; ctx.fillStyle = "#162543";
      }
    });
    ctx.textAlign = "right"; ctx.font = `700 30px ${FUENTE}`; ctx.fillStyle = "#162543";
    ctx.fillText(montoDeRenglon(quote, f.it) ?? textos.sinCosto, W - M, yy);
    ctx.textAlign = "left";
    y += f.alto;
    ctx.beginPath(); ctx.moveTo(M, y); ctx.lineTo(W - M, y); ctx.stroke();
  }
  y += 20;

  // Totales: los renglones suman el subtotal, y subtotal + IVA = total. Con el IVA dentro
  // del precio los renglones ya suman el total: va solo el total, y su nota dice el IVA.
  const montos = desgloseQuote(quote);
  const conIva = quote.tax_mode === "mas_iva";
  const altoCuadro = (conIva ? 156 : 96) + altoNotaTotal;
  ctx.fillStyle = "#f4f7fa"; roundRect(ctx, M - 24, y, ancho + 48, altoCuadro, 24); ctx.fill();
  const fila = (etq: string, val: string, yy: number, fuerte = false) => {
    ctx.font = `${fuerte ? 800 : 500} ${fuerte ? 36 : 28}px ${FUENTE}`; ctx.fillStyle = fuerte ? "#162543" : "#52627a";
    ctx.textAlign = "left"; ctx.fillText(etq, M, yy);
    ctx.textAlign = "right"; ctx.fillText(val, W - M, yy); ctx.textAlign = "left";
  };
  // Sin IVA el subtotal es el mismo total, y las dos filas quedaban una encima de la otra.
  if (conIva) fila(textos.subtotal, dineroDeQuote(quote, montos.base), y + 48);
  if (conIva) fila(textos.iva, dineroDeQuote(quote, montos.iva), y + 88);
  fila(textos.total, dineroDeQuote(quote, montos.total), y + altoCuadro - 24 - altoNotaTotal, true);
  if (textos.totalNota) {
    ctx.textAlign = "right"; ctx.font = `600 24px ${FUENTE}`; ctx.fillStyle = "#68778d";
    ctx.fillText(textos.totalNota, W - M, y + altoCuadro - 24); ctx.textAlign = "left";
  }
  y += altoCuadro + 40;

  if (lineasNotas.length) {
    ctx.font = `700 22px ${FUENTE}`; ctx.fillStyle = "#68778d"; ctx.fillText(textos.nota.toUpperCase(), M, y + 4);
    ctx.font = `400 28px ${FUENTE}`; ctx.fillStyle = "#52627a";
    lineasNotas.forEach((l, i) => ctx.fillText(l, M, y + 44 + i * 36));
    y += altoNotas;
  }

  // Pie: el perfil de quien cotiza. El enlace de la cotización no va: quien
  // tiene el PDF ya la tiene delante, y una dirección larga solo estorbaba.
  const pieY = H - altoPie + 40;
  ctx.fillStyle = "#e5eaf0"; ctx.fillRect(M, pieY - 30, ancho, 2);
  ctx.font = `600 26px ${FUENTE}`; ctx.fillStyle = "#68778d";
  partirLineas(ctx, textos.pie, ancho).forEach((l, i) => ctx.fillText(l, M, pieY + 34 + i * 34));
  const visible = url ? url.replace(/^https?:\/\//, "") : "";
  ctx.font = `700 24px ${FUENTE}`; ctx.fillStyle = "#009FD9";
  const enlaceY = pieY + 90;
  const lineasEnlace = visible ? partirSeguido(ctx, visible, ancho) : [];
  lineasEnlace.forEach((l, i) => ctx.fillText(l, M, enlaceY + i * 32));
  const anchoEnlace = lineasEnlace.length ? Math.max(...lineasEnlace.map((l) => ctx.measureText(l).width)) : 0;

  return { canvas, enlace: { x: M, y: enlaceY - 26, w: anchoEnlace, h: 32 * lineasEnlace.length + 8, url } };
}

/**
 * La cotización como PDF de una página. Es el formato que la gente espera de
 * una cotización y el que se puede adjuntar en WhatsApp o en un correo. La
 * hoja es tamaño carta, con el pie anclado al fondo. jsPDF se carga solo aquí (import dinámico),
 * para que no pese en el resto del app.
 */
export async function renderQuotePdf(quote: Quote, proName: string, textos: Textos, fechaVigencia: string | null, perfilUrl = ""): Promise<Blob | null> {
  // Hoja carta (215,9 × 279,4 mm), que es la que se usa e imprime en Costa
  // Rica. Antes la hoja medía lo que el contenido: una cotización de un renglón
  // salía como una tira apaisada que se veía diminuta al abrirla o imprimirla.
  // Si el contenido pide más que una carta, la hoja crece hacia abajo.
  const anchoMm = 215.9;
  const dibujo = await dibujar(quote, proName, textos, fechaVigencia, perfilUrl, Math.ceil(W * (279.4 / anchoMm)));
  if (!dibujo) return null;
  const { canvas, enlace } = dibujo;
  const { jsPDF } = await import("jspdf");
  const escala = anchoMm / canvas.width;
  const altoMm = Math.max(279.4, canvas.height * escala);
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: [anchoMm, altoMm] });
  // Con compresión: sin ella el archivo pesaba de 4 a 8 MB y tardaba en mandarse por WhatsApp.
  doc.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, anchoMm, altoMm, undefined, "FAST");
  // El enlace y el QR, clicables: en el PDF el texto es parte de la imagen, así
  // que se pone encima una zona que abre la dirección.
  if (enlace.url && enlace.w > 0) doc.link(enlace.x * escala, enlace.y * escala, enlace.w * escala, enlace.h * escala, { url: enlace.url });
  return doc.output("blob");
}

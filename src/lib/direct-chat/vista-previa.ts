import { proposalPriceLabel, START_WHEN, startWhenLabel } from "@/lib/projects/guided-questions";
import { vistaPreviaVoz } from "@/lib/direct-chat/voz";

const monto = (texto: string) => Number(texto.replace(/\D/g, ""));

function precioEnIngles(texto: string): string | null {
  if (texto === proposalPriceLabel({ needs_visit: true }, "es")) return proposalPriceLabel({ needs_visit: true }, "en");
  const m = /^₡([\d\s.,]+?)(?: a ₡([\d\s.,]+))?$/u.exec(texto);
  return m ? proposalPriceLabel({ price: monto(m[1]), price_max: m[2] ? monto(m[2]) : null }, "en") : null;
}

/**
 * El último mensaje, como se lee en la lista de conversaciones. Las tarjetas (propuesta, solicitud de cotización) y las
 * notas de voz se guardan con su texto en español; en inglés se rearma SOLO esa parte fija. Lo que escribió la persona,
 * y todo texto que no calce exacto con lo que guarda la app, queda igual.
 */
export function vistaPreviaDeMensaje(texto: string, en: boolean): string {
  if (!en) return texto;
  const propuesta = /^(Propuesta actualizada|Propuesta): (.+?) · Puede empezar: ([^\n]+)([\s\S]*)$/u.exec(texto);
  if (propuesta) {
    const precio = precioEnIngles(propuesta[2]);
    const cuando = START_WHEN.find((w) => startWhenLabel(w, "es") === propuesta[3].trim());
    if (precio && cuando) return `${propuesta[1] === "Propuesta" ? "Proposal" : "Updated proposal"}: ${precio} · Can start: ${startWhenLabel(cuando, "en")}${propuesta[4]}`;
  }
  const solicitud = /^Solicitud de cotización: ([\s\S]*)$/u.exec(texto);
  if (solicitud) return `Quote request: ${solicitud[1]}`;
  const voz = /^Nota de voz \((\d+):(\d{2})\)$/u.exec(texto);
  if (voz) return vistaPreviaVoz((Number(voz[1]) * 60 + Number(voz[2])) * 1000, true);
  // Sin texto, solo archivos (migración 806).
  const archivos = /^(?:(\d) )?(Foto|fotos|Archivo|archivos)$/u.exec(texto);
  if (archivos) return `${archivos[1] ? `${archivos[1]} ` : ""}${{ Foto: "Photo", fotos: "photos", Archivo: "File", archivos: "files" }[archivos[2]]}`;
  if (texto === "Archivo adjunto") return "Attached file";
  if (texto === "Se eliminó este mensaje") return "This message was deleted";
  return texto;
}

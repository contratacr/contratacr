"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { cerrarYAbrir } from "@/hooks/use-cerrar-con-atras";
import { BOTON_DECISION_PRINCIPAL, BOTON_DECISION_SECUNDARIO, BOTON_DECISION_TERCERO, VentanaDeDecision } from "@/components/ui/ventana-de-decision";

// BACK FROM A CONTACT (2026-12-16; a window since 2026-12-24, like the other questions). It does not claim the contact failed,
// because nobody knows. After WhatsApp it asks and lets the person open it again. When it appears: src/hooks/use-volver-de-contacto.ts.
export function AvisoNoLogroContactar({ href, whatsapp, onCerrar }: { href: string; whatsapp?: string; onCerrar: () => void }) {
  const t = useTranslations("profile");
  const router = useRouter();
  const titulo = whatsapp ? t("masOpciones.whatsapp") : t("masOpciones.texto");
  return (
    <VentanaDeDecision etiqueta={titulo} cerrar={t("cerrar")} onCerrar={onCerrar} atributos={{ "data-aviso": "mas-opciones" }}>
      {(salir) => {
        const publicar = <button type="button" onClick={() => salir(cerrarYAbrir(onCerrar, () => router.push(href)))} className={whatsapp ? BOTON_DECISION_SECUNDARIO : BOTON_DECISION_PRINCIPAL}>{t("masOpciones.boton")}</button>;
        return (
          <>
            <p className="px-7 text-center text-[20px] font-extrabold leading-snug text-[#162543]">{titulo}</p>
            <p className="mt-2 text-center text-[14.5px] leading-relaxed text-[#5b6b82]">{whatsapp ? t("masOpciones.whatsappCuerpo") : t("masOpciones.cuerpo")}</p>
            <div className="mt-5 grid gap-2">
              {whatsapp && <button type="button" onClick={onCerrar} className={BOTON_DECISION_PRINCIPAL}>{t("masOpciones.si")}</button>}
              {whatsapp && <a href={whatsapp} target="_blank" rel="noopener noreferrer" data-whatsapp-de-nuevo onClick={onCerrar} className={BOTON_DECISION_SECUNDARIO}>{t("masOpciones.deNuevo")}</a>}
              {publicar}
              {!whatsapp && <button type="button" onClick={onCerrar} className={BOTON_DECISION_TERCERO}>{t("masOpciones.no")}</button>}
            </div>
          </>
        );
      }}
    </VentanaDeDecision>
  );
}

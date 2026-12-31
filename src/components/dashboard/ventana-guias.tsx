"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowRight, Award, Bell, Check, CheckCheck, ChevronRight, FileSignature, FileUser, Handshake, Headset, BriefcaseBusiness, MessageSquareMore, Search, Send, Star, Store, TrendingUp, UserCog, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { cerrarYAbrir, usePasosConAtras } from "@/hooks/use-cerrar-con-atras";
import { enEspacioPro } from "@/lib/espacio-pro";
import { computeCompletion } from "@/lib/professional-completion";
import { ROW_ICON, ROW_ICON_SM } from "@/lib/visuals/row-icon";
import { GUIAS, guiaCoincide, IMAGEN_DE_GUIA, imagenDeGuia, palabrasDeBusqueda, seccionesDeGuias, type DestinoDeGuia, type Guia } from "@/lib/guias";

const ICONOS: Record<string, React.ReactNode> = {
  moreClients: <TrendingUp className="h-4 w-4" />,
  sendProposal: <Handshake className="h-4 w-4" />,
  services: <Wrench className="h-4 w-4" />,
  showWork: <Award className="h-4 w-4" />,
  askReviews: <Star className="h-4 w-4" />,
  makeQuote: <FileSignature className="h-4 w-4" />,
  findPro: <Search className="h-4 w-4" />,
  publishRequest: <Send className="h-4 w-4" />,
  chooseProposal: <CheckCheck className="h-4 w-4" />,
  leaveReview: <Star className="h-4 w-4" />,
  cv: <FileUser className="h-4 w-4" />,
  applyJob: <BriefcaseBusiness className="h-4 w-4" />,
  messages: <MessageSquareMore className="h-4 w-4" />,
  alerts: <Bell className="h-4 w-4" />,
  accountData: <UserCog className="h-4 w-4" />,
};

/**
 * La ventana Guías de Mi panel. Primero la lista de cosas que se pueden lograr; al tocar una, sus pasos con la pantalla real de
 * cada uno y un botón fijo que la abre. La flecha (y atrás en el teléfono) vuelve a la lista y después cierra.
 * `pro` es el perfil que el panel ya tiene cargado: de ahí sale lo que ya está hecho, sin otra consulta.
 */
export function VentanaGuias({ pro, title, subtitle, backLabel, inicial = null, onClose, onSalir, onGo, onCompletar, onCrearPerfil }: {
  pro: Record<string, unknown> | null;
  title: string;
  subtitle: string;
  backLabel: string;
  /** La guía que se abre de entrada (al volver de donde llevó). */
  inicial?: string | null;
  onClose: () => void;
  /** Cierra sin navegar y anota la guía: después se abre el destino. */
  onSalir: (guia: string) => void;
  onGo: (destino: DestinoDeGuia) => void;
  /** Abre el dato exacto que falta en el perfil. */
  onCompletar: (tab: string, field: string) => void;
  onCrearPerfil: () => void;
}) {
  const t = useTranslations("proPanel.guides");
  const tPerfil = useTranslations("proPanel.completion");
  const idioma = useLocale() === "en" ? "en" : "es";
  const [busqueda, setBusqueda] = useState("");
  const [abierta, setAbierta] = useState<string | null>(inicial);
  const contenido = useRef<HTMLDivElement>(null);
  const alturaDeLaLista = useRef(0);
  const ultima = useRef<string | null>(inicial);
  const ofrece = Boolean(pro);
  const guia = GUIAS.find((g) => g.id === abierta) ?? null;

  const { hechos, faltan } = useMemo(() => {
    const items = pro ? computeCompletion(pro).items : [];
    return { hechos: new Set(items.filter((i) => i.done).map((i) => i.key)), faltan: items.filter((i) => !i.done && !i.optional) };
  }, [pro]);
  const hecha = (g: Guia) => Boolean(g.hecha?.length && g.hecha.every((clave) => hechos.has(clave)));

  function abrir(id: string | null) {
    if (id) { alturaDeLaLista.current = contenido.current?.parentElement?.scrollTop ?? 0; ultima.current = id; }
    setAbierta(id);
  }
  const soltar = usePasosConAtras({
    camino: guia ? [0, 1] : [0],
    activo: !enEspacioPro(),
    sigueDireccion: true,
    alVolver: (paso) => { if (paso === null) onClose(); else setAbierta(paso === 1 ? ultima.current : null); },
  });
  // Los pasos empiezan arriba; al volver, la lista queda donde estaba.
  useLayoutEffect(() => {
    const cuerpo = contenido.current?.parentElement;
    if (cuerpo) cuerpo.scrollTop = abierta ? 0 : alturaDeLaLista.current;
  }, [abierta]);

  // Sale con la ventana ya fuera del historial: atrás desde la pantalla nueva vuelve al panel, con esta guía abierta.
  const salirA = (luego: () => void) => soltar(cerrarYAbrir(() => onSalir(abierta ?? ""), luego));
  const ir = (destino: DestinoDeGuia) => salirA(() => onGo(destino));
  const palabras = palabrasDeBusqueda(busqueda);
  const textoDe = (g: Guia) => [t(`items.${g.id}.title`), t(`items.${g.id}.short`), t(`items.${g.id}.words`), ...Array.from({ length: g.stepCount }, (_, i) => t(`items.${g.id}.steps.${i}`))].join(" ");
  const secciones = seccionesDeGuias(ofrece)
    .map((id) => ({ id, guias: GUIAS.filter((g) => g.section === id && guiaCoincide(palabras, textoDe(g))) }))
    .filter((seccion) => seccion.guias.length > 0);

  return (
    <Modal
      open
      onClose={onClose}
      onBack={guia ? () => abrir(null) : undefined}
      backLabel={backLabel}
      title={title}
      subtitle={subtitle}
      size="lg"
      historial={false}
      bodyClassName="px-5 py-5 sm:px-6"
      footer={guia ? (
        <Button type="button" size="lg" className="h-11 w-full rounded-full px-5 sm:w-auto" data-guia-ir onClick={() => ir(guia)}>
          {t(`items.${guia.id}.cta`)}
          <ArrowRight className="h-4 w-4" />
        </Button>
      ) : undefined}
    >
      <div ref={contenido} data-guides-section="" className="mx-auto w-full max-w-[620px]">
        {guia ? (
          <article data-guia={guia.id}>
            <h3 className="text-xl font-extrabold leading-snug text-[#162543]">{t(`items.${guia.id}.title`)}</h3>
            <p className="mt-1 text-[15px] leading-relaxed text-[#526277]">{t(`items.${guia.id}.body`)}</p>

            {guia.id === "moreClients" && (
              <div className="mt-4 rounded-2xl border border-[#cfe9f5] bg-[#f1fafe] p-4" data-guia-faltan={faltan.length}>
                <p className="text-sm font-bold text-[#162543]">{faltan.length ? t("missingTitle") : t("missingNone")}</p>
                {faltan.length > 0 && (
                  <ul className="mt-1 divide-y divide-[#dcedf6]">
                    {faltan.map((item) => (
                      <li key={item.key}>
                        <button
                          type="button"
                          className="flex min-h-11 w-full items-center gap-2 text-left text-[15px] font-semibold text-[#007fae]"
                          onClick={() => {
                            if (item.key === "reviews") abrir("askReviews");
                            else salirA(() => onCompletar(item.tab, item.field ?? item.key));
                          }}
                        >
                          <span className="min-w-0 flex-1 break-words">{tPerfil(item.key)}</span>
                          <ChevronRight className="h-4 w-4 shrink-0" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <p className="mt-4 text-sm leading-relaxed text-[#526277]">{t("example")}</p>
            <ol className="mt-4 space-y-6">
              {Array.from({ length: guia.stepCount }, (_, i) => (
                <li key={i} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_300px] sm:gap-5">
                  <div className="flex gap-3">
                    <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#162543] text-sm font-extrabold text-white">{i + 1}</span>
                    <p className="min-w-0 break-words pt-0.5 text-[15px] leading-relaxed text-[#26354d]">{t(`items.${guia.id}.steps.${i}`)}</p>
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imagenDeGuia(guia.id, i + 1, idioma)}
                    alt={t("imageAlt", { step: i + 1 })}
                    width={IMAGEN_DE_GUIA.ancho}
                    height={IMAGEN_DE_GUIA.alto}
                    loading={i < 2 ? "eager" : "lazy"}
                    decoding="async"
                    className="aspect-[3/2] h-auto w-full rounded-2xl border border-[#dfe7ee] bg-[#eef3f7] object-cover"
                  />
                </li>
              ))}
            </ol>
          </article>
        ) : (
          <>
            <p className="text-[15px] leading-relaxed text-[#526277]">{t("noteBody")}</p>
            <div className="mt-4 flex min-h-11 items-center gap-2 rounded-xl border border-[#e5e7eb] bg-white px-3">
              <Search className="h-4 w-4 shrink-0 text-[#68778d]" />
              <input
                value={busqueda}
                onChange={(event) => setBusqueda(event.target.value)}
                placeholder={t("searchPlaceholder")}
                aria-label={t("searchPlaceholder")}
                className="min-w-0 flex-1 bg-transparent text-base text-[#162543] outline-none placeholder:text-[#68778d]"
              />
            </div>

            {secciones.length === 0 && <p className="mt-8 text-center text-sm text-[#526277]">{t("searchEmpty")}</p>}

            {secciones.map((seccion) => (
              <section key={seccion.id} className="mt-6">
                <h3 className="px-1 text-base font-extrabold text-[#162543]">{t(`sections.${seccion.id}`)}</h3>
                <ul className="mt-2 flex flex-col gap-2">
                  {seccion.guias.map((g) => (
                    <li key={g.id}>
                      <button
                        type="button"
                        data-guia-fila={g.id}
                        onClick={() => abrir(g.id)}
                        className="flex w-full items-center gap-3 rounded-2xl border border-[#e5e7eb] bg-white px-4 py-3.5 text-left shadow-sm transition-colors hover:bg-[#f9fbfd]"
                      >
                        <span className={ROW_ICON_SM}>{ICONOS[g.id]}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-[15px] font-bold leading-snug text-[#162543]">{t(`items.${g.id}.title`)}</span>
                          <span className="mt-0.5 block break-words text-[13px] leading-snug text-[#526277]">{t(`items.${g.id}.short`)}</span>
                        </span>
                        {hecha(g) && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#e7f6ee] px-2 py-1 text-xs font-bold text-[#0f7a4a]"><Check aria-hidden className="h-3 w-3" strokeWidth={3} />{t("done")}</span>
                        )}
                        <ChevronRight className="h-4 w-4 shrink-0 text-[#8aa0b4]" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}

            {!ofrece && <Tarjeta icono={<Store className="h-5 w-5" />} titulo={t("offerTitle")} texto={t("offerBody")} boton={t("activateProfessionalCta")} alTocar={() => salirA(onCrearPerfil)} />}
            <Tarjeta icono={<Headset className="h-5 w-5" />} titulo={t("supportTitle")} texto={t("supportBody")} boton={t("supportCta")} alTocar={() => ir({ tab: "soporte" })} />
          </>
        )}
      </div>
    </Modal>
  );
}

function Tarjeta({ icono, titulo, texto, boton, alTocar }: { icono: React.ReactNode; titulo: string; texto: string; boton: string; alTocar: () => void }) {
  return (
    <div className="mt-6 flex flex-col gap-4 rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <span className={ROW_ICON}>{icono}</span>
        <div className="min-w-0">
          <p className="text-[15px] font-bold leading-snug text-[#162543]">{titulo}</p>
          <p className="mt-1 text-sm leading-relaxed text-[#526277]">{texto}</p>
        </div>
      </div>
      <Button type="button" size="lg" variant="outline" className="h-11 w-full rounded-full" onClick={alTocar}>
        {boton}
        <ArrowRight className="h-4 w-4" />
      </Button>
    </div>
  );
}

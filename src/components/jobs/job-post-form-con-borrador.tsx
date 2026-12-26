"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { JobPostForm } from "@/components/jobs/job-post-form";
import { AvisoDeBorrador } from "@/components/ui/aviso-de-borrador";
import { leerBorrador } from "@/lib/borrador-sin-sesion";
import MarcoDeCarga from "@/app/[locale]/empleos/publicar/loading";

type Inicial = NonNullable<Parameters<typeof JobPostForm>[0]["initialJob"]>;

/** El formulario de empleo, lleno con lo que se escribió antes de entrar. */
export function JobPostFormConBorrador({ professionalId, clientEmployer = null, backHref, conBorrador }: { professionalId: string | null; clientEmployer?: { displayName: string; whatsapp: string } | null; backHref: string; conBorrador: boolean }) {
  const tBorrador = useTranslations("borradorGuardado");
  const [listo, setListo] = useState(!conBorrador);
  const [inicial, setInicial] = useState<Inicial | null>(null);
  useEffect(() => {
    if (!conBorrador) return;
    let vivo = true;
    void leerBorrador<Inicial>("empleo").then((b) => {
      if (!vivo) return;
      setInicial(b?.datos ?? null);
      setListo(true);
    });
    return () => { vivo = false; };
  }, [conBorrador]);
  // While the draft is read: the form's own frame (header, card, bottom bar), the same one the route shows, not a blank screen.
  if (!listo) return <MarcoDeCarga />;
  return (
    <>
      {inicial && (professionalId || clientEmployer) && <AvisoDeBorrador texto={tBorrador("empleo")} />}
      <JobPostForm professionalId={professionalId} clientEmployer={clientEmployer} backHref={backHref} initialJob={inicial} />
    </>
  );
}

"use client";

import { useState } from "react";
import { BriefcaseBusiness, Loader2 } from "lucide-react";

type Preview = {
  alreadyConverted?: boolean;
  existingJob?: { id: string; url: string } | null;
  wouldCreate?: { title: string; location_label: string | null; contact_whatsapp: string | null } | null;
  employerKind?: "professional" | "client";
  wouldCreateEmployerProfile?: { display_name: string; whatsapp: string | null } | null;
  jobStatus?: string | null;
  error?: string;
};

/**
 * «Pasar a empleo»: una solicitud que en realidad es una vacante. Primero pide
 * la vista previa (dryRun) y solo si el administrador confirma crea el empleo.
 * Con un dueño cliente se crea su perfil de empleador y el empleo queda en
 * revisión, salvo que el administrador escriba «publicar».
 */
export function ProjectToJobButton({ projectId, onDone }: { projectId: string; onDone?: () => void }) {
  const [busy, setBusy] = useState(false);

  async function call(extra: Record<string, unknown>) {
    const res = await fetch("/api/admin/projects/convert-to-job", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId, ...extra }) });
    return { res, data: (await res.json().catch(() => ({}))) as Preview & Record<string, unknown> };
  }

  async function run() {
    setBusy(true);
    try {
      const preview = await call({ dryRun: true });
      if (!preview.res.ok) {
        window.alert(preview.data.error || "No se pudo preparar el empleo.");
        return;
      }
      if (preview.data.alreadyConverted) {
        window.alert(`Esta solicitud ya se pasó a empleo: ${preview.data.existingJob?.url ?? ""}`);
        onDone?.();
        return;
      }
      const job = preview.data.wouldCreate;
      const esCliente = preview.data.employerKind === "client";
      const lineas = [
        `Se creará el empleo «${job?.title ?? ""}»${job?.location_label ? ` en ${job.location_label}` : ""}.`,
        job?.contact_whatsapp ? `WhatsApp de contacto: ${job.contact_whatsapp}.` : "No hay WhatsApp de contacto en la solicitud.",
        esCliente
          ? (preview.data.wouldCreateEmployerProfile ? `El dueño es un cliente: se creará su perfil de empleador «${preview.data.wouldCreateEmployerProfile.display_name}».` : "El dueño es un cliente con perfil de empleador.")
          : "El dueño es un profesional: el empleo saldrá publicado.",
        "La solicitud quedará cancelada y archivada. No se avisa al dueño.",
      ];
      let jobStatus: string | undefined;
      if (esCliente) {
        const eleccion = window.prompt(`${lineas.join("\n")}\n\nEl empleo quedará EN REVISIÓN (lo aprueba desde Empleos). Escriba «publicar» para publicarlo de inmediato; deje vacío para dejarlo en revisión. Cancele para no hacer nada.`);
        if (eleccion === null) return;
        jobStatus = eleccion.trim().toLowerCase() === "publicar" ? "published" : "pending_review";
      } else if (!window.confirm(`${lineas.join("\n")}\n\n¿Continuar?`)) {
        return;
      }
      const result = await call(jobStatus ? { jobStatus } : {});
      if (!result.res.ok) {
        window.alert(result.data.error || "No se pudo pasar a empleo.");
        return;
      }
      window.alert(`Listo. El empleo quedó ${result.data.jobStatus === "pending_review" ? "en revisión" : "publicado"}.`);
      onDone?.();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" disabled={busy} onClick={() => void run()} className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-[#007fae] hover:bg-[#eaf6fc] disabled:opacity-60">
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BriefcaseBusiness className="h-3.5 w-3.5" />} Pasar a empleo
    </button>
  );
}

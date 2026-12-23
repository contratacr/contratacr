"use client";

import { useRef } from "react";
import { useRouter } from "@/i18n/navigation";
import { cerrarPaginaDeFormulario } from "@/lib/volver-por-historial";
import { PublishProjectModal } from "@/components/projects/publish-project-modal";

/**
 * Formulario directo para todos. Sin sesión conserva el borrador al pedir
 * entrar; con sesión publica aquí y permite volver a Mis proyectos.
 */
export function PublicarProyectoSinSesion({ volverA }: { volverA: string }) {
  const router = useRouter();
  const published = useRef(false);
  return (
    <div className="min-h-dvh bg-white">
      <PublishProjectModal
        pagina
        onSuccess={() => { published.current = true; }}
        onClose={() => {
          if (published.current) router.replace("/dashboard/profesional?tab=sent_projects");
          else cerrarPaginaDeFormulario(() => router.replace(volverA));
        }}
      />
    </div>
  );
}

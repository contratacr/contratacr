import { JobPostFormConBorrador } from "@/components/jobs/job-post-form-con-borrador";
import { knownPerson } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function PublishJobPage({ searchParams }: { searchParams: Promise<{ from?: string; borrador?: string }> }) {
  const params = await searchParams;
  const fromPanel = params.from === "panel";
  const conBorrador = params.borrador === "1";
  const backHrefDe = (cliente: boolean) => (fromPanel ? (cliente ? "/empleos/mis-empleos" : "/dashboard/profesional?mode=offer&tab=jobs") : "/empleos");
  const backHref = backHrefDe(false);
  const supabase = await createClient();
  const user = await knownPerson(supabase);
  // Sin sesión se puede llenar todo: al publicar se guarda y se pide entrar.
  if (!user) return <JobPostFormConBorrador professionalId={null} backHref={backHref} conBorrador={false} />;
  // Con la llave del servidor y el id ya verificado de la sesión: recién
  // convertida en profesional, la sesión de la cookie todavía es la vieja y
  // las reglas de acceso no le dejaban ver su propio perfil. El registro (que
  // sí lo ve) la devolvía aquí y esta página al registro, en bucle.
  const { data: professional } = await createAdminClient().from("professionals").select("id").eq("profile_id", user.id).maybeSingle();
  if (!professional) {
    // Una cuenta de cliente también publica empleos (migración 775): sin hacerse
    // profesional. El empleo queda en revisión hasta que un administrador lo apruebe.
    const [{ data: perfil }, { data: cuenta }] = await Promise.all([
      supabase.rpc("my_employer_profile").maybeSingle<{ display_name: string; whatsapp: string | null }>(),
      createAdminClient().from("profiles").select("full_name, phone").eq("id", user.id).maybeSingle(),
    ]);
    const clientEmployer = { displayName: perfil?.display_name ?? String(cuenta?.full_name ?? ""), whatsapp: perfil?.whatsapp ?? String(cuenta?.phone ?? "") };
    return <JobPostFormConBorrador professionalId={null} clientEmployer={clientEmployer} backHref={backHrefDe(true)} conBorrador={conBorrador} />;
  }
  return <JobPostFormConBorrador professionalId={professional.id} backHref={backHref} conBorrador={conBorrador} />;
}

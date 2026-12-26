export type PostulacionSinRevisar = { id: string; jobId: string; title: string; owner: string; pro: boolean; conversationId: string | null };
export type RecordatorioDePostulaciones = { jobId: string; title: string; owner: string; pro: boolean; ids: string[] };

/** One reminder per job, with the applications nobody has opened a conversation about: who already wrote to the applicant has seen it. */
export function agruparPorEmpleo(filas: PostulacionSinRevisar[], contestadas: ReadonlySet<string>): RecordatorioDePostulaciones[] {
  const porEmpleo = new Map<string, RecordatorioDePostulaciones>();
  for (const f of filas) {
    if (f.conversationId && contestadas.has(`${f.conversationId}:${f.owner}`)) continue;
    const uno = porEmpleo.get(f.jobId) ?? { jobId: f.jobId, title: f.title, owner: f.owner, pro: f.pro, ids: [] };
    uno.ids.push(f.id);
    porEmpleo.set(f.jobId, uno);
  }
  return [...porEmpleo.values()];
}

export function textoDelRecordatorio({ title, ids, pro, jobId }: RecordatorioDePostulaciones) {
  const una = ids.length === 1;
  return {
    asunto: una ? `Tiene una postulación sin revisar en "${title}"` : `Tiene ${ids.length} postulaciones sin revisar en "${title}"`,
    titular: una ? `Hace dos días una persona se postuló a "${title}".` : `Hace dos días ${ids.length} personas se postularon a "${title}".`,
    parrafo: una ? "Ábrala para ver su currículum y decidir si le interesa." : "Ábralas para ver sus currículums y decidir quién le interesa.",
    ruta: `${pro ? "/dashboard/profesional?mode=offer&tab=jobs&job=" : "/empleos/mis-empleos?job="}${jobId}${una ? `&postulante=${ids[0]}` : ""}`,
  };
}

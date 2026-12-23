import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { safeGetUser } from "@/lib/supabase/get-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { enforceRateLimit } from "@/lib/rate-limit";
import { mensajeDeError } from "@/lib/api-errors";
import { resolveReportTarget,type ReportKind } from "@/lib/moderation/report-target";
import { REPORT_DETAIL_MAX_LENGTH, REPORT_DETAIL_MIN_LENGTH } from "@/lib/text-limits";
// El detalle es obligatorio: un "Estafa" sin contexto no le deja nada que revisar
// al equipo, y si hay sanción el motivo tiene que poder explicarse.
const schema=z.object({professionalSlug:z.string().min(1).max(200),professionalName:z.string().max(200).optional(),reason:z.string().trim().min(5).max(2000),detail:z.string().trim().min(REPORT_DETAIL_MIN_LENGTH).max(REPORT_DETAIL_MAX_LENGTH),reporterEmail:z.unknown().optional(),targetType:z.enum(["professional","project","job","offer","review"]).optional(),targetId:z.string().uuid().optional()});
export async function POST(req: Request) {
 const limited=await enforceRateLimit(req,"report-public",10,600000);if(limited)return limited;
 const parsed=schema.safeParse(await req.json().catch(()=>null));
 if(!parsed.success){
  const sinDetalle=parsed.error.issues.some(i=>i.path[0]==="detail");
  return NextResponse.json({error:mensajeDeError(req,sinDetalle?{es:`Cuéntenos qué pasó en al menos ${REPORT_DETAIL_MIN_LENGTH} caracteres.`,en:`Tell us what happened in at least ${REPORT_DETAIL_MIN_LENGTH} characters.`}:{es:"Indique el contenido y un motivo de 5–2000 caracteres.",en:"Enter the content and a reason of 5–2000 characters."})},{status:400});
 }
 const p=parsed.data,db=createAdminClient();
 const user = await safeGetUser(await createClient());
 let kind:ReportKind=p.targetType??"professional",id=p.targetId;
 if(!id){
  const project=p.professionalSlug.match(/^proyecto-([0-9a-f-]{36})$/i);
  const context=p.reason.match(/^(Empleo|Promoción|Proyecto)[\s\S]*?\(([0-9a-f-]{36})\)/i);
  if(project){kind="project";id=project[1];}
  else if(context){kind=context[1].toLowerCase()==="empleo"?"job":context[1].toLowerCase()==="proyecto"?"project":"offer";id=context[2];}
  else {const {data}=await db.from("professionals").select("id").eq("slug",p.professionalSlug).maybeSingle();id=data?.id;}
 }
 if(!id)return NextResponse.json({error: mensajeDeError(req, { es: "Contenido no encontrado.", en: "Content not found." })},{status:404});
 const target=await resolveReportTarget(db,kind,id);if(!target)return NextResponse.json({error: mensajeDeError(req, { es: "Contenido no encontrado.", en: "Content not found." })},{status:404});
 const priority=/suplantaci[oó]n|estafa|fraude/i.test(p.reason)?"high":"normal";
 const {error}=await db.from("reports").insert({...target,reason:p.reason,reporter_id:user?.id??null,reporter_email:user?.email??null,priority,status:"open"});
 if(error)return NextResponse.json({error: mensajeDeError(req, { es: "No se pudo guardar el reporte. Intente de nuevo o contacte soporte.", en: "The report could not be saved. Try again or contact support." })},{status:503});
 return NextResponse.json({ok:true});
}

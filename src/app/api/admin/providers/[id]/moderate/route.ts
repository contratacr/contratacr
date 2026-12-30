import { writeArea } from "@/lib/data-d1";
import { marcarSancion } from "@/lib/moderation/sanciones-copia";
import { createAdminClient } from "@/lib/supabase/admin";
import { moderationAccess } from "@/lib/moderation/admin";
import { fotoYaRetirada, moverFotoEnCasos } from "@/lib/moderation/foto-de-caso";
import type { Resultado } from "@/lib/moderation/decision-d1";
import { NextResponse } from "next/server";
import { invalidateProfessionalCache } from "@/lib/cache/professional-revision";

// POST /api/admin/providers/[id]/moderate — moderation actions. Admin-only.
//  action: "ban" | "unban" | "remove_photo"
//   - ban/unban: revoke/restore the professional from search (is_banned).
//   - remove_photo: drop one fake/inappropriate caso de éxito (portfolio_urls and portfolio_items).
// Every action is recorded in provider_verification_log (audit trail).
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){
 const access=await moderationAccess();if(!access)return NextResponse.json({error:"No autorizado"},{status:403});
 if(req.headers.get("origin")!==new URL(req.url).origin)return NextResponse.json({error:"Origen inválido"},{status:403});
 const {id}=await params,p=await req.json().catch(()=>({}));
 if(typeof p.reason!=="string"||p.reason.trim().length<5)return NextResponse.json({error:"Indique un motivo de al menos cinco caracteres."},{status:400});
 if(["ban","unban"].includes(p.action)&&!await marcarSancion(createAdminClient(),"professional",id))return NextResponse.json({error:"No se guardó la decisión. Intente de nuevo."},{status:503});
 const guarda=()=>access.db.rpc("moderate_content",{p_kind:"professional",p_id:id,p_action:p.action==="ban"?"hide":"restore",p_reason:p.reason,p_report:null,p_days:7});
 const result:{error:Resultado["error"]|true}=["remove_photo","restore_photo"].includes(p.action)
 ?await access.db.rpc("admin_portfolio_action",{p_id:id,p_url:p.url,p_restore:p.action==="restore_photo",p_reason:p.reason})
 :["ban","unban"].includes(p.action)?await writeArea<Resultado>(["tableros", "sanciones"], process.env.DATA_DOOR_D1==="1"?async()=>(await import("@/lib/moderation/decision-d1")).decidir(access.db,{kind:"professional",id,action:p.action==="ban"?"hide":"restore",reason:p.reason},guarda):guarda)
 :{error:true};
 const foto=["remove_photo","restore_photo"].includes(p.action);
 if(result.error&&result.error!==true&&result.error.status)return NextResponse.json({error:result.error.message,aMedias:!!result.error.aMedias},{status:result.error.status});
 if(result.error&&!(p.action==="remove_photo"&&await fotoYaRetirada(createAdminClient(),id,p.url)))return NextResponse.json({error:"No se guardó la acción y su auditoría."},{status:409});
 // The success stories of the public profile hold the photo as well; repeating the same request finishes it if this part failed.
 if(foto&&!await moverFotoEnCasos(createAdminClient(),id,p.url,p.action==="restore_photo")){
  await invalidateProfessionalCache();
  return NextResponse.json({error:"La foto todavía aparece en el caso de éxito. Intente de nuevo."},{status:503});
 }
 await invalidateProfessionalCache();
 return NextResponse.json({ok:true});
}

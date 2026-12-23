import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { moderationAccess,privateHeaders as headers } from "@/lib/moderation/admin";
import { formatFullPersonName } from "@/lib/display-name";
import type { ReportedReview } from "@/lib/moderation/report-cases";
// The reported review itself (text, stars and whose profile it is on), so the case can be decided from the queue. A failed
// read never breaks the queue: null, and the detail says it could not be loaded.
async function reportedReviews(db:ReturnType<typeof createAdminClient>,ids:string[]):Promise<Map<string,ReportedReview>|null>{
 if(!ids.length)return new Map();
 const {data,error}=await db.from("reviews").select("id,rating,comment,moderation_status,professional_id").in("id",ids);
 if(error){console.error("[admin/reports] reviews:",error.message);return null;}
 const proIds=[...new Set((data??[]).map(r=>r.professional_id).filter(Boolean))];
 const {data:pros,error:prosError}=proIds.length?await db.from("professionals").select("id,slug,business_name,profile_id").in("id",proIds):{data:[],error:null};
 if(prosError)console.error("[admin/reports] professionals:",prosError.message);
 const {data:people}=pros?.length?await db.from("profiles").select("id,full_name").in("id",pros.map(p=>p.profile_id).filter(Boolean)):{data:[]};
 const names=new Map((people??[]).map(p=>[p.id,formatFullPersonName(p.full_name)||null]));
 const byId=new Map((pros??[]).map(p=>[p.id,p]));
 return new Map((data??[]).map(r=>{const pro=byId.get(r.professional_id);return [r.id as string,{rating:Number(r.rating)||0,comment:r.comment??null,hidden:r.moderation_status==="hidden",professional_name:pro?(pro.business_name||names.get(pro.profile_id)||null):null,professional_slug:pro?.slug??null}];}));
}
export async function GET(req: Request) {
 if(!(await moderationAccess()))return NextResponse.json({error:"No autorizado"},{status:403,headers});
 const params=new URL(req.url).searchParams,offset=Math.max(0,Math.min(100000,Number(params.get("offset"))||0));
 const db=createAdminClient();
 let q=db.from("reports").select("*",{count:"exact"}).order("created_at",{ascending:true}).order("id").range(offset,offset+49);
 const status=params.get("status")??"open",priority=params.get("priority");
 if(status==="open"||status==="resolved")q=q.eq("status",status);
 if(priority&&["normal","high","urgent"].includes(priority))q=q.eq("priority",priority);
 const {data,error,count}=await q;if(error)return NextResponse.json({error:"No se pudo cargar la cola de moderación."},{status:503,headers});
 const ids=[...new Set((data??[]).flatMap(r=>[r.subject_user_id,r.reported_client_id,r.blocked_profile_id,r.reporter_id,r.assigned_to]).filter(Boolean))];
 const {data:people,error:peopleError}=ids.length?await db.from("profiles").select("id,full_name").in("id",ids):{data:[],error:null};
 if(peopleError)return NextResponse.json({error:"No se pudieron identificar los participantes."},{status:503,headers});
 const reviews=await reportedReviews(db,[...new Set((data??[]).filter(r=>r.target_type==="review"&&r.target_id).map(r=>r.target_id as string))]);
 const names=new Map((people??[]).map(p=>[p.id,formatFullPersonName(p.full_name)||null]));
 return NextResponse.json({reports:(data??[]).map(r=>({...r,...(r.target_type==="review"&&r.target_id&&reviews?{review:reviews.get(r.target_id)??null}:{}),subject_user_id:r.subject_user_id??r.reported_client_id??r.blocked_profile_id??null,subject_name:names.get(r.subject_user_id??r.reported_client_id??r.blocked_profile_id)??r.professional_name??"Cuenta o contenido",reporter_name:names.get(r.reporter_id)??null,assigned_name:names.get(r.assigned_to)??null})),total:count},{headers});
}
const update=z.object({id:z.string().uuid(),status:z.enum(["open","resolved"]),priority:z.enum(["normal","high","urgent"]),reason:z.string().trim().min(5).max(1000),assign:z.boolean().default(false)}).strict();
export async function PATCH(req: Request) {
 const access=await moderationAccess();if(!access)return NextResponse.json({error:"No autorizado"},{status:403,headers});
 if(req.headers.get("origin")!==new URL(req.url).origin)return NextResponse.json({error:"Origen inválido"},{status:403,headers});
 const parsed=update.safeParse(await req.json().catch(()=>null));if(!parsed.success)return NextResponse.json({error:"Indique estado, prioridad y motivo."},{status:400,headers});
 const p=parsed.data;
 const {error}=await access.db.rpc("admin_case_update",{p_id:p.id,p_status:p.status,p_priority:p.priority,p_reason:p.reason,p_assign:p.assign});
 if(error)return NextResponse.json({error:"No se guardó la decisión y su auditoría."},{status:409,headers});
 return NextResponse.json({ok:true},{headers});
}
export async function DELETE(){if(!(await moderationAccess()))return NextResponse.json({error:"No autorizado"},{status:403,headers});return NextResponse.json({error:"Conserve el expediente: resuelva el caso con un motivo."},{status:405,headers});}

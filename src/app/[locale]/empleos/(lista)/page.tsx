import { marketplacePage } from "@/lib/marketplace/feed-server";
import type { FeedPage } from "@/lib/marketplace/feed";
import { getLocale } from "next-intl/server";
import { JobsBoard } from "@/components/jobs/jobs-board";
import { type JobPost } from "@/lib/jobs";
import { safeGetUser } from "@/lib/supabase/get-user";
import { createClient, hasSupabaseServerConfig } from "@/lib/supabase/server";
import { cargarCandidato } from "@/lib/jobs/candidato-server";
import { sitemapSections } from "@/lib/directory/sitemap-sections";
import type { Candidato } from "@/components/jobs/candidato-context";
import { conReintentoTransitorio } from "@/lib/supabase/reintento-transitorio";

export const dynamic = "force-dynamic";

export default async function JobsPage({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}) {
  if (!hasSupabaseServerConfig()) {
    return (
      <JobsBoard
        jobs={[]}
        canPost={false}
        initialSelectedJobId={null}
        returnTo={null}
        currentProfessionalId={null}
        currentUserId={null}
        detailOnly={false}
      />
    );
  }

  let props:{jobs:JobPost[];initialFeed?:FeedPage<JobPost>;canPost:boolean;currentProfessionalId:string|null;currentUserId:string|null;candidato?:Candidato|null;loadFailed?:boolean}={jobs:[],canPost:false,currentProfessionalId:null,currentUserId:null};
  try {
    const params=await searchParams;const locale=await getLocale();const db=await createClient();const user=await safeGetUser(db);
    const [feed,{data:professional},candidato]=await Promise.all([
      // A transient failure (timeout, database briefly unavailable) is retried once before «No pudimos cargar» (QA prod 2026-12-21).
      conReintentoTransitorio(()=>marketplacePage("empleos",{q:params.q,location:params.location,published:params.published,workplace:params.workplace,experience:params.experience,employment:params.employment,categoria:sitemapSections().length?params.categoria:undefined},user?.id,locale,{selectedId:params.job??params.apply})),
      user?db.from("professionals").select("id").eq("profile_id",user.id).maybeSingle():Promise.resolve({data:null}),
      cargarCandidato(db,user?.id).catch(()=>null),
    ]);
    props={jobs:feed.items as JobPost[],initialFeed:feed as FeedPage<JobPost>,canPost:!!professional,currentProfessionalId:professional?.id??null,currentUserId:user?.id??null,candidato};
  } catch(error){console.error("Could not initialize jobs page",error);props.loadFailed=true;}
  return <JobsBoard {...props}/>;
}

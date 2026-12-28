import { marketplacePage } from "@/lib/marketplace/feed-server";
import type { FeedPage } from "@/lib/marketplace/feed";
import { getLocale } from "next-intl/server";
import { JobsBoard } from "@/components/jobs/jobs-board";
import { ownEmployerProfile, type ClientEmployer } from "@/lib/marketplace/own-publications-server";
import { type JobPost } from "@/lib/jobs";
import { readingPerson } from "@/lib/session/gateway";
import { createClient, hasSupabaseServerConfig } from "@/lib/supabase/server";
import { cargarCandidato } from "@/lib/jobs/candidato-server";
import { sitemapSections } from "@/lib/directory/sitemap-sections";
import type { Candidato } from "@/components/jobs/candidato-context";
import { conReintentoTransitorio } from "@/lib/supabase/reintento-transitorio";

import { MarketplaceListLoading } from "@/components/marketplace/marketplace-loading";
import { pintarConNombres } from "@/lib/ui/primera-pintura";

export const dynamic = "force-dynamic";

async function Tablero({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}) {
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

  let props:{jobs:JobPost[];initialFeed?:FeedPage<JobPost>;canPost:boolean;currentProfessionalId:string|null;currentUserId:string|null;currentClientEmployer?:ClientEmployer|null;candidato?:Candidato|null;loadFailed?:boolean}={jobs:[],canPost:false,currentProfessionalId:null,currentUserId:null};
  try {
    const params=await searchParams;const locale=await getLocale();const db=await createClient();const user=await readingPerson(db);
    const [feed,{data:professional},currentClientEmployer,candidato]=await Promise.all([
      // A transient failure (timeout, database briefly unavailable) is retried once before «No pudimos cargar» (QA prod 2026-12-21).
      conReintentoTransitorio(()=>marketplacePage("empleos",{q:params.q,location:params.location,published:params.published,workplace:params.workplace,experience:params.experience,employment:params.employment,categoria:sitemapSections().length?params.categoria:undefined},user?.id,locale,{selectedId:params.job??params.apply})),
      user?db.from("professionals").select("id").eq("profile_id",user.id).maybeSingle():Promise.resolve({data:null}),
      user?ownEmployerProfile(db).catch(()=>null):null,
      cargarCandidato(db,user?.id).catch(()=>null),
    ]);
    props={jobs:feed.items as JobPost[],initialFeed:feed as FeedPage<JobPost>,canPost:!!professional,currentProfessionalId:professional?.id??null,currentUserId:user?.id??null,currentClientEmployer,candidato};
  } catch(error){console.error("Could not initialize jobs page",error);props.loadFailed=true;}
  return <JobsBoard {...props}/>;
}

// The rows come with the first HTML; the frame only when they take long, or while arriving from another screen (primera-pintura.tsx).
export default function JobsPage(props:{searchParams:Promise<Record<string,string|undefined>>}) {
  return pintarConNombres(Tablero(props),<MarketplaceListLoading section="empleos" />,{alNavegar:"marco",mismaPantalla:(ruta)=>ruta==="/empleos"});
}

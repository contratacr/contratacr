import { ProjectsBoard } from "@/components/projects/projects-board";
import { marketplacePage } from "@/lib/marketplace/feed-server";
import type { FeedPage } from "@/lib/marketplace/feed";
import type { ProyectoPublico } from "@/lib/proyectos";
import { getLocale } from "next-intl/server";
import { readingPerson } from "@/lib/session/gateway";
import { idsDeMisProyectos } from "@/lib/queries/proyectos-publicos";
import { createClient, hasSupabaseServerConfig } from "@/lib/supabase/server";
import { sitemapSections } from "@/lib/directory/sitemap-sections";

import { MarketplaceListLoading } from "@/components/marketplace/marketplace-loading";
import { pintarConNombres } from "@/lib/ui/primera-pintura";

export const dynamic = "force-dynamic";

// 2026-12-10 (decisión del dueño): en el teléfono /solicitudes abre la LISTA, como Empleos, también con el directorio
// encendido. El hub de antes (oficios, carruseles, plan y la pastilla del Asistente) era para buscar profesionales, y eso
// ya vive en Servicios, Profesionales y la barra de abajo; lo útil de solicitudes (publicar, las suyas, las recientes)
// quedó dentro del tablero. «?vista=comunidad» se sigue aceptando y abre lo mismo.
async function Tablero({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}) {
  const params=await searchParams;const locale=await getLocale();
  if (!hasSupabaseServerConfig()) return <ProjectsBoard proyectos={[]} currentUserId={null} />;
  let props:{proyectos:ProyectoPublico[];initialFeed?:FeedPage<ProyectoPublico>;currentUserId:string|null;misProyectos:string[];loadFailed?:boolean}={proyectos:[],currentUserId:null,misProyectos:[]};
  try {
    const supabase = await createClient();
    const user = await readingPerson(supabase);
    const [feed,mios]=await Promise.all([marketplacePage("proyectos",{q:params.q,location:params.location,...(sitemapSections().length?{categoria:params.categoria,published:params.published}:{})},user?.id,locale),idsDeMisProyectos(supabase,user?.id)]);
    props={proyectos:feed.items as ProyectoPublico[],initialFeed:feed as FeedPage<ProyectoPublico>,currentUserId:user?.id??null,misProyectos:mios};
  } catch (error) {
    console.error("Could not initialize projects board", error);
    props.loadFailed=true;
  }
  return <ProjectsBoard {...props}/>;
}

// The rows come with the first HTML; the frame only when they take long, or while arriving from another screen (primera-pintura.tsx).
export default function ProyectosPage(props:{searchParams:Promise<Record<string,string|undefined>>}) {
  return pintarConNombres(Tablero(props),<MarketplaceListLoading section="solicitudes" />,{alNavegar:"marco",mismaPantalla:(ruta)=>ruta==="/solicitudes"});
}

import { OffersBoard } from "@/components/offers/offers-board";
import { readingPerson } from "@/lib/session/gateway";
import { createClient, hasSupabaseServerConfig } from "@/lib/supabase/server";
import { getLocale } from "next-intl/server";
import { getAllCategories, getCategoryLabel } from "@/lib/data/categories";
import { marketplacePage } from "@/lib/marketplace/feed-server";
import type { FeedPage } from "@/lib/marketplace/feed";
import type { ProfessionalOffer } from "@/lib/offers";
import { sitemapSections } from "@/lib/directory/sitemap-sections";
import { MarketplaceListLoading } from "@/components/marketplace/marketplace-loading";
import { pintarConNombres } from "@/lib/ui/primera-pintura";

export const dynamic="force-dynamic";
async function Tablero({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}) {
  const locale=await getLocale();const params=await searchParams;
  const serviceOptions=getAllCategories().map(category=>({value:category.id,label:getCategoryLabel(category.id,locale)}));
  let props:{offers:ProfessionalOffer[];initialFeed?:FeedPage<ProfessionalOffer>;canPost:boolean;currentProfessionalId:string|null;currentUserId:string|null;loadFailed?:boolean}={offers:[],canPost:false,currentProfessionalId:null,currentUserId:null};
  if(hasSupabaseServerConfig())try{
    const db=await createClient();const user=await readingPerson(db);
    const [feed,{data:professional}]=await Promise.all([
      marketplacePage("promociones",{q:params.q,location:params.location,categoria:params.categoria,descuento:params.descuento,orden:params.orden,...(sitemapSections().length?{tipo:params.tipo,published:params.published}:{})},user?.id,locale,{selectedId:params.offer}),
      user?db.from("professionals").select("id").eq("profile_id",user.id).maybeSingle():Promise.resolve({data:null}),
    ]);
    props={offers:feed.items as ProfessionalOffer[],initialFeed:feed as FeedPage<ProfessionalOffer>,canPost:!!professional,currentProfessionalId:professional?.id??null,currentUserId:user?.id??null};
  }catch(error){console.error("Could not initialize offers page",error);props.loadFailed=true;}
  return <OffersBoard {...props} serviceOptions={serviceOptions}/>;
}

// The rows come with the first HTML; the frame only when they take long, or while arriving from another screen (primera-pintura.tsx).
export default function OffersPage(props:{searchParams:Promise<Record<string,string|undefined>>}) {
  return pintarConNombres(Tablero(props),<MarketplaceListLoading section="promociones" />,{alNavegar:"marco",mismaPantalla:(ruta)=>ruta==="/promociones"});
}

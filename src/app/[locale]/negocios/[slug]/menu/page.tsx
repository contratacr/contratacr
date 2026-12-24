import type {Metadata} from 'next';
import {tarjetaSocial} from '@/lib/seo/imagen-social';
import {alternativasDeIdioma} from '@/lib/seo/alternates';
import {notFound} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {createAdminClient} from '@/lib/supabase/admin';
import {readPlace} from '@/lib/directory/d1/place';
import {PlaceMenu} from '@/components/directory/place-menu';
import {DirectoryShell} from '@/components/directory/directory-shell';
import {SectionHeaderTitle} from '@/components/mobile/section-header-title';
import {placeSlugSchema} from '@/lib/directory/schemas';
import type {PublicMenu} from '@/lib/directory/menu-schemas';
import {notePlaceGone} from '@/lib/edge-cache/gone-marks';
import {DIR_ENABLED} from '@/lib/directory/feature-flags';

// LOCAL PRO ONLY (P2, development only, like /negocios/[slug]).
// Public menu of a published, claimed restaurant (dir_place_menu_public decides visibility; null → 404).
async function load(slug:string){
 if(!placeSlugSchema.safeParse(slug).success)return null;
 const result=await readPlace(createAdminClient()).rpc('dir_place_menu_public',{p_slug:slug});
 // A failed read is not «Menú no disponible»: it throws to the error page, like the place page (no 404, no noindex).
 if(result.error)throw new Error('dir_place_menu_public failed');
 // The page cache drops this menu's copies (an RSC navigation to a missing page is a 200, gone-marks.ts).
 if(!result.data)await notePlaceGone(slug,'/menu');
 return result.data?result.data as PublicMenu:null;
}
export const dynamic='force-dynamic';
export async function generateMetadata({params}:{params:Promise<{locale:string;slug:string}>}):Promise<Metadata>{
 if(!DIR_ENABLED)return {};
 const {locale,slug}=await params,menu=await load(slug),en=locale==='en';
 if(!menu)return {title:en?'Menu not available':'Menú no disponible',robots:{index:false,follow:false}};
 const path=`/negocios/${slug}/menu`,title=`${en?'Menu':'Menú'} · ${menu.name}`;
 const description=en?`Menu and final prices (VAT and service included) of ${menu.name}.`:`Menú y precios finales (con IVA y servicio) de ${menu.name}.`;
 const empty=menu.sections.length===0;
 return {title:`${title} | ContrataCR`,description,alternates:alternativasDeIdioma(locale,path),
  ...tarjetaSocial(locale,title,description,`/negocios/${slug}`),robots:{index:!empty,follow:!empty}};
}
export default async function PlaceMenuRoute({params}:{params:Promise<{locale:string;slug:string}>}){
 if(!DIR_ENABLED)notFound();
 const {locale,slug}=await params,menu=await load(slug);if(!menu)notFound();
 // Phones (owner 2026-11-27): «← Menú» bar like the place page, painted by the server; the arrow goes back to the listing.
 const barTitle=(await getTranslations({locale,namespace:'placeMenuPage'}))('barTitle');
 return <DirectoryShell section={{title:barTitle}}><SectionHeaderTitle title={barTitle} fallbackHref={`/negocios/${slug}`} tambienEnLaWeb/><PlaceMenu menu={menu} locale={locale}/></DirectoryShell>;
}

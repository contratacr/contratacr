import {DIRECTORY_LISTINGS_ENABLED} from '@/lib/directory/feature-flags';
import {notFound,redirect} from 'next/navigation';
import {createClient} from '@/lib/supabase/server';
import {safeGetUser} from '@/lib/supabase/get-user';
import {ListingInventory} from '@/components/pro/listing-inventory';
import {PaginaDeNegocio} from '@/components/pro/en-panel-de-negocio';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';

// LOCAL PRO ONLY (V2/R2, development only): Pro inventory of property listings. Access and module
// (edition bienes raíces → property_inventory) are checked by /api/pro/dir-listings.
export const dynamic='force-dynamic';
export default async function InventoryRoute({params}:{params:Promise<{locale:string}>}){
 // Classified listings are OFF by owner decision (feature-flags.ts): 404 while the flag is off.
 if(!DIRECTORY_LISTINGS_ENABLED)notFound();
 const {locale}=await params,prefix=prefijoDeIdioma(locale),user=await safeGetUser(await createClient());
 if(!user)redirect(prefix+'/login?redirect='+encodeURIComponent(prefix+'/dashboard/pro/inventario/inmuebles'));
 return <PaginaDeNegocio volver={{href:prefix+'/dashboard/pro?tab=pro_tools',texto:prefix?'Back to My business':'Volver a Mi negocio'}}><ListingInventory vertical="inmuebles"/></PaginaDeNegocio>;
}

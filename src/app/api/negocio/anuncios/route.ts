import {readInventory,writeInventory} from '@/lib/directory/inventory-route';
import {dirEnabledOnly} from '@/lib/directory/public-route';
import {proName} from '@/lib/pro/moved';

// The listings of a seller, in the main Worker (docs/infra/anuncios-d1.md, section 1). It is a route of "Mi negocio" with another address: the middleware
// judges it as /api/pro/dir-listings (src/lib/pro/moved.ts). Written in another way (%61nuncios), the middleware did not recognize it: it does not exist.
const here=(req:Request)=>{const path=new URL(req.url).pathname;return proName(path)!==path;};
const closed=(req:Request)=>here(req)?dirEnabledOnly():new Response(null,{status:404,headers:{'Cache-Control':'no-store, private'}});
export const GET=(req:Request)=>closed(req)??readInventory(req);
export const POST=(req:Request)=>closed(req)??writeInventory(req);

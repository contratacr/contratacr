/**
 * Hotlink guard (owner 2026-11-27, «que nadie pueda robar fotos de nuestra app»): another website may not embed our
 * photos. A request WITH a Referer from a foreign site gets 403 (never cached). Allowed: no Referer at all (direct
 * loads, link-preview crawlers of WhatsApp/Facebook fetching og:image, e-mail clients, the native app), our own host
 * (whatever origin serves the page: localhost, test, production) and the native shells' origins.
 */
const APP_ORIGINS=new Set(['capacitor://localhost','https://localhost','http://localhost','ionic://localhost']);
export function hotlinked(req:Request):boolean{
 const ref=req.headers.get('referer');if(!ref)return false;
 let r:URL;try{r=new URL(ref);}catch{return true;}
 if(APP_ORIGINS.has(r.origin))return false;
 const self=new URL(req.url).host,fwd=req.headers.get('x-forwarded-host')??req.headers.get('host');
 const own=(h:string)=>h===self||h===fwd||h==='contratacr.com'||h.endsWith('.contratacr.com');
 return !own(r.host);
}

import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {rutaInternaSegura} from '@/lib/navigation/ruta-interna';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';

// /registro/empresa (owner 2026-12-16, one registration): the separate «Agregar o reclamar mi negocio» sign-up is gone.
// Old links (and the native first run's stored "business" choice) land on «Ofrezco servicios», the professional form,
// with its «Nombre comercial o de su negocio» field focused (?negocio=1): it finds the business in the directory and
// sends it to the existing claim page after the account is created. ?redirect= is kept. Never indexed.
export const dynamic='force-dynamic';
export const metadata:Metadata={robots:{index:false,follow:false}};
export default async function BusinessSignupRedirect({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{redirect?:string}>}){
 const [{locale},sp]=await Promise.all([params,searchParams]);
 const back=rutaInternaSegura(typeof sp.redirect==='string'?sp.redirect:null);
 redirect(`${prefijoDeIdioma(locale)}/registro/profesional?negocio=1${back?`&redirect=${encodeURIComponent(back)}`:''}`);
}

import {notFound,redirect} from 'next/navigation';
import {DIR_ENABLED} from '@/lib/directory/feature-flags';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';

// One inbox (owner 2026-12-11): the conversations with businesses (migration 581) live in /mensajes with the chats with
// professionals. Old links and the in-app notices (/mis-mensajes?conversacion=<id>) land there, on the same conversation.
// Directory off: 404 as before.
export const dynamic='force-dynamic';
export default async function MyBusinessMessagesRoute({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{conversacion?:string}>}){
 if(!DIR_ENABLED)notFound();
 const {locale}=await params,{conversacion}=await searchParams;
 const id=conversacion&&/^[0-9a-f-]{36}$/i.test(conversacion)?conversacion:null;
 redirect(prefijoDeIdioma(locale)+'/mensajes'+(id?`?conversacion=${id}`:''));
}

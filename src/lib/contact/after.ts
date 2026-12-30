import 'server-only';
import type {SupabaseClient} from '@supabase/supabase-js';
import {drainSealed,type After,type Team} from './first';
import type {Part} from './parts';

// What waited in the encrypted base, every minute, with what each part does once it arrives or is refused (docs/infra/reservas-primero-d1.md). Apart from first.ts: only the job of every minute
// loads it, and no page or route carries the notices and e-mails of the others.
const AFTER:Partial<Record<Part,()=>Promise<After>>>={
 reservations:()=>import('@/lib/directory/reserva-primero').then(m=>({arrived:m.reservationArrived,tell:m.tellVisitor,stays:m.staysUntil})),
 guests:()=>import('@/lib/directory/resena-sin-cuenta').then(m=>({arrived:m.guestArrived,stays:m.guestStays})),
 // Its page and its copies are already renewed by then; a photo that was refused leaves its files.
 listings:async()=>({arrived:async()=>true,refused:async(admin,w)=>(await import('@/lib/directory/anuncio-primero')).listingRefused(admin,w)}),
 // A place that is closed or hidden leaves the site at once, as when Supabase answers at once.
 team:async()=>({arrived:async(_admin,_w,data)=>{await(await import('@/lib/directory/d1')).hideFromDirectoryCopy(data);return true;}}),
 support:()=>import('@/lib/support/soporte-primero').then(m=>({arrived:m.caseArrived,tell:m.tellGuest})),
 // Registered: it goes out now, and if not, with its queue (email-drain). Whoever gives it to one only is still the database.
 mail:async()=>({arrived:async(_admin,_w,id)=>{if(id)await(await import('@/lib/email/outbox')).processEmailDelivery(String(id));return true;}}),
};
/** The team hears of it by e-mail, once a day whatever there is, and its number stays in the panel (pending-counts). Nothing of what it says goes in the e-mail. Never throws. */
const tellTeam:Team=async()=>{
 try{
  const {sendBrevoEmail}=await import('@/lib/email/send'),day=new Date(Date.now()-6*3_600_000).toISOString().slice(0,10),url=`${process.env.NEXT_PUBLIC_APP_URL||'https://contratacr.com'}/admin/salud`;
  await sendBrevoEmail({to:'soporte@contratacr.com',purpose:'support',eventKey:`sealed-aside:${day}`,subject:'[Salud operativa] Hay algo guardado que no se pudo registrar',html:`<p>Después de muchos intentos, la base de datos no recibió algo que una persona guardó. Quedó apartado y espera una decisión del equipo.</p><p><a href="${url}">Abrir Salud operativa</a></p>`});
 }catch{console.error('[sealed] team');}
};
export const drainAll=(admin:Pick<SupabaseClient,'rpc'|'from'>):Promise<number>=>drainSealed(admin,async part=>await AFTER[part]?.()??null,tellTeam);

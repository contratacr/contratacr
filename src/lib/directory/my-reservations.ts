import 'server-only';
import {createAdminClient} from '@/lib/supabase/admin';
import {readContacts} from '@/lib/directory/d1/contacts';
import {sealedFirst} from '@/lib/contact/parts';
import type {CustomerReservation} from '@/lib/directory/place-features';
import {reservationAccessToken,reservationLink} from '@/lib/directory/reservation-access';

// «Mis reservas» of a signed-in customer (dir_reservation_mine, latest 50), for the /mis-reservas page and the «Mi panel»
// section (GET /api/mis-reservas). Each row carries only the private link /reserva/<token>, derived here on the server:
// the reservation id never leaves this function.
export type MyReservationRow=Omit<CustomerReservation,'timeline'|'revision'|'name'|'createdAt'>&{href:string|null};
export async function loadMyReservations(userId:string,locale:string):Promise<MyReservationRow[]|null>{
 // First what they booked and Supabase does not have yet (docs/infra/reservas-primero-d1.md): one that arrives now is already in the others.
 const waits=sealedFirst('reservations')?await (await import('./reserva-primero')).reservationsWaiting(userId,locale).catch(()=>[]):[],rest=await reservationsHere(userId,locale);
 return waits.length&&rest?[...waits.filter(w=>!rest.some(x=>x.href===w.href)),...rest].sort((a,b)=>b.day.localeCompare(a.day)):rest;
}
async function reservationsHere(userId:string,locale:string):Promise<MyReservationRow[]|null>{
 const r=await readContacts(createAdminClient()).rpc('dir_reservation_mine',{p_actor:userId});
 if(r.error)return null;
 return Promise.all(((r.data??[]) as (CustomerReservation&{id:string})[]).map(async({id,reference,kind,status,day,time,partySize,placeName,placeSlug,position,canCancel})=>{
  const tok=await reservationAccessToken(id);
  return {reference,kind,status,day,time,partySize,placeName,placeSlug,position,canCancel,href:tok?reservationLink(tok,locale):null};
 }));
}

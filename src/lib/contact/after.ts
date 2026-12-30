import 'server-only';
import type {SupabaseClient} from '@supabase/supabase-js';
import {drainSealed,type After} from './first';
import type {Part} from './parts';

// What waited in the encrypted base, every minute, with what each part does once it arrives or is refused (docs/infra/reservas-primero-d1.md). Apart from first.ts: only the job of every minute
// loads it, and no page or route carries the notices and e-mails of the others.
const AFTER:Partial<Record<Part,()=>Promise<After>>>={
 reservations:()=>import('@/lib/directory/reserva-primero').then(m=>({arrived:m.reservationArrived,tell:m.tellVisitor,stays:m.staysUntil})),
 support:()=>import('@/lib/support/soporte-primero').then(m=>({arrived:m.caseArrived,tell:m.tellGuest})),
};
export const drainAll=(admin:Pick<SupabaseClient,'rpc'|'from'>):Promise<number>=>drainSealed(admin,async part=>await AFTER[part]?.()??null);

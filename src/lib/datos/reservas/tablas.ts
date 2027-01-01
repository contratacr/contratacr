import {nunca,pone,recibosDe} from '../directorio';
import {Falla} from '../errores';
import {columnas,type Fila,type Tabla} from '../tipos';
import {canonica} from '../valores';

// Table reservations and the waitlist (migration 585 of Supabase and 815). RLS without a policy: only the site. The places are of `negocios` or its copy: no key to them is checked here, the function that
// writes has already looked for its place.
const leeYMete={service_role:{select:true,insert:true}} as const,conCambios={service_role:{select:true,insert:true,update:true}} as const;
const inmutable=(vieja:Fila|null,nueva:Fila|null)=>{if(!vieja)return nueva;throw nunca();};
export const ajustes:Tabla={permisos:conCambios,
 nombre:'dir_reservation_settings',en:'datos_dir_reservation_settings',clave:['place_id'],
 columnas:columnas('place_id:uuid enabled:si waitlist_enabled:si party_max:corto horizon_days:corto min_notice_minutes:corto slots:json revision:entero updated_by:uuid member_id:uuid? updated_at:hora'),
 pone:{enabled:()=>false,waitlist_enabled:()=>false,party_max:()=>8,horizon_days:()=>30,min_notice_minutes:()=>60,slots:()=>[],revision:()=>1,...pone('updated_at')},
};
export const historial:Tabla={permisos:leeYMete,
 nombre:'dir_reservation_settings_history',en:'datos_dir_reservation_settings_history',clave:['id'],auto:'id',
 columnas:columnas('id:grande place_id:uuid revision:entero snapshot:json actor_id:uuid member_id:uuid? action_id:uuid at:hora'),
 unicas:{dir_reservation_settings_history_place_id_revision_key:['place_id','revision']},pone:pone('at'),antes:inmutable,
};
const FIJAS=['status','revision','updated_at'];
/** What identifies a person goes encrypted; the private link is found by the mark of its hash, that comes from a random code. */
export const reservas:Tabla={permisos:conCambios,
 nombre:'dir_reservations',en:'datos_dir_reservations',clave:['id'],
 columnas:columnas('id:uuid place_id:uuid kind:texto reference:texto day:dia slot_time:reloj? party_size:corto name:texto phone:texto? email:texto? note:texto? customer_id:uuid? visitor_hash:texto? status:texto revision:entero created_at:hora updated_at:hora access_hash:texto?'),
 selladas:['name','phone','email','note','access_hash'],huellas:['access_hash'],
 unicas:{dir_reservations_access_hash_key:['access_hash'],dir_reservations_reference_key:['reference']},
 pone:{revision:()=>1,...pone('created_at','updated_at')},
 // dir_reservations_guard: never deleted, and only its status moves. The one exception is the account behind it being deleted (815).
 antes:(v,n,c)=>{
  if(!n)throw new Falla('23514','Reservations are never deleted');
  if(!v)return n;
  const sin=(f:Fila,extra:readonly string[]=[])=>canonica(Object.fromEntries(Object.entries(f).filter(([k])=>!FIJAS.includes(k)&&!extra.includes(k))));
  const borrada=c.marcas.has('olvida')&&n.name==='Cuenta eliminada'&&n.phone===null&&n.email===null&&n.note===null&&n.access_hash===null&&v.customer_id!==null&&sin(v,['name','phone','email','note','access_hash'])===sin(n,['name','phone','email','note','access_hash']);
  if(sin(v)!==sin(n)&&!borrada)throw new Falla('23514','Reservation details are immutable');
  return {...n,updated_at:c.ahora};
 },
};
export const pasos:Tabla={permisos:leeYMete,
 nombre:'dir_reservation_events',en:'datos_dir_reservation_events',clave:['id'],auto:'id',
 columnas:columnas('id:grande reservation_id:uuid actor_id:uuid? member_id:uuid? action_id:uuid action:texto from_status:texto? to_status:texto at:hora'),pone:pone('at'),antes:inmutable,
};
export const avisos:Tabla={permisos:leeYMete,
 nombre:'dir_reservation_notices',en:'datos_dir_reservation_notices',clave:['id'],auto:'id',
 columnas:columnas('id:grande reservation_id:uuid kind:texto channel:texto sender:texto action_id:uuid at:hora'),
 unicas:{dir_reservation_notices_reservation_id_action_id_key:['reservation_id','action_id']},pone:pone('at'),antes:inmutable,
};
/** The receipts of these functions say their contact details: encrypted, whole. */
export const recibos:Tabla={...recibosDe('reservas','or=(input->>partySize.not.is.null,input->>reservationId.not.is.null,input->>accessHash.not.is.null,input->>waitlistEnabled.not.is.null)'),selladas:['input','result']};

import {columnas,type Tabla} from '../tipos';

// The opening hours of each professional (migrations 294 and 740): the only source of «Horario de atención» and of what the appointment calendar books from. Both tables are of the site alone: RLS and nothing
// granted to a session. professionals.work_hours is still written by sync_professional_work_hours in Supabase, when the mirror brings the row.
const lista=(v:unknown)=>Array.isArray(v)&&v.length<=90;

export const horarios:Tabla={
 nombre:'pro_appointment_schedules',en:'datos_pro_appointment_schedules',clave:['owner_id'],
 columnas:columnas('owner_id:uuid revision:entero duration_minutes:entero weekly:json closed_dates:json special_hours:json'),
 pone:{special_hours:()=>[]},
 revisa:f=>!(Number(f.duration_minutes)>=15&&Number(f.duration_minutes)<=480&&Number(f.duration_minutes)%15===0)?'pro_appointment_schedules_duration_minutes_check'
  :!(Number(f.revision)>0)?'pro_appointment_schedules_revision_check':!lista(f.special_hours)?'pro_appointment_schedules_special_hours_check':null,
};
export const recibos:Tabla={
 nombre:'pro_appointment_schedule_actions',en:'datos_pro_appointment_schedule_actions',clave:['owner_id','action_id'],
 columnas:columnas('owner_id:uuid action_id:uuid input:json result:json'),
};

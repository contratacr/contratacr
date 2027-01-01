import {columnas,type Tabla} from '../tipos';

// What ContrataCR costs (migration 178): the amounts of each service and the ledger of what was paid. Both are of the site alone: RLS without a policy and nothing granted to a session. Nothing here says who
// somebody is, so nothing is encrypted.
const nuevo=()=>crypto.randomUUID(),ahora=(x:{ahora:string})=>x.ahora;

export const servicios:Tabla={
 nombre:'admin_cost_services',en:'datos_admin_cost_services',clave:['service_id'],
 columnas:columnas('service_id:texto monthly_usd:numero(12,2)? annual_usd:numero(12,2)? since:dia? usage_note:texto? usage_updated_at:hora? notes:texto? updated_at:hora'),
 pone:{updated_at:ahora},
};
export const gastos:Tabla={
 nombre:'admin_cost_entries',en:'datos_admin_cost_entries',clave:['id'],
 columnas:columnas('id:uuid kind:texto service_id:texto? vendor:texto description:texto amount:numero(12,2) currency:texto spent_on:dia quantity:entero? notes:texto? created_by:uuid? created_at:hora'),
 pone:{id:nuevo,created_at:ahora},
 revisa:f=>!(Number(f.amount)>=0)?'admin_cost_entries_amount_check':!['USD','CRC'].includes(String(f.currency))?'admin_cost_entries_currency_check'
  :!['recurrente','unico','publicidad','contenido'].includes(String(f.kind))?'admin_cost_entries_kind_check':f.quantity!==null&&!(Number(f.quantity)>0)?'admin_cost_entries_quantity_check':null,
};

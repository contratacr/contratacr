import type {Cambio} from '../decidir';
import {Falla} from '../errores';
import {misFichas,retirados,todasMisFichas} from '../fuera';
import {sinSancion} from '../moderacion';
import {columnas,type Area,type Fila,type Tabla} from '../tipos';

// The promotions of the professionals (migrations 151, 155, 209 and 261 of Supabase). The number of WhatsApp of each one is encrypted, and only the site reads it (802, which has to be applied before this area is turned on).
const largo=(s:unknown)=>[...String(s).replace(/^ +| +$/g,'')].length,entre=(s:unknown,a:number,b:number)=>{const n=largo(s);return n>=a&&n<=b;},menos=(n:unknown)=>n!==null&&Number(n)<0;
const ahora=(x:{ahora:string})=>x.ahora,COLUMNAS='id:uuid professional_id:uuid title:texto description:texto offer_type:texto service_label:texto? image_urls:lista price_now:entero? price_before:entero? currency:texto price_unit:texto location_label:texto? valid_until:dia? quantity_available:entero? status:texto created_at:hora updated_at:hora service_category_id:texto?';
const ven=COLUMNAS.split(' ').map(c=>c.split(':')[0]!),todo={insert:true,update:true,delete:true} as const,sesion={select:ven,...todo} as const;
/** The account of a professional profile, also of one that moderation took down: enforce_moderation_write is `security definer`. Null: there is no such profile. */
export const cuentaDe=async(c:Cambio,ficha:unknown):Promise<string|null>=>ficha===null?null:String((await c.fuera.lee(`professionals?select=profile_id&id=eq.${ficha}`))[0]?.profile_id??'')||null;
export const promos:Tabla={permisos:{anon:sesion,authenticated:sesion,service_role:{select:true,...todo}},
 nombre:'professional_offers',en:'datos_professional_offers',clave:['id'],columnas:columnas(`${COLUMNAS} contact_whatsapp:texto?`),selladas:['contact_whatsapp'],
 pone:{id:()=>crypto.randomUUID(),offer_type:()=>'service_offer',image_urls:()=>[],currency:()=>'CRC',price_unit:()=>'total',status:()=>'published',created_at:ahora,updated_at:ahora},
 relaciones:[{tabla:'professionals',aqui:'professional_id',alla:'id',uno:true,llave:'professional_offers_professional_id_fkey'}],
 sabe:async(x,q)=>{const [mias,fuera]=await Promise.all([misFichas(x,q),retirados(x,'offer')]);return {mias,fuera};},
 // "Published offers are public" and moderation_visibility, which hides what was taken down also from its owner.
 lee:(_,s)=>({$y:[{$o:[{status:'published'},{$es:['professional_id','en',s.mias]}]},{$no:{$es:['id','en',s.fuera]}}]}),
 escribe:(q,_,s)=>q.persona?{$es:['professional_id','en',s.mias]}:false,
 revisa:f=>f.price_before!==null&&f.price_now!==null&&Number(f.price_before)<Number(f.price_now)?'professional_offers_check':!['CRC','USD'].includes(String(f.currency))?'professional_offers_currency_check':!entre(f.description,20,3000)?'professional_offers_description_check'
  :(f.image_urls as unknown[]).length>5?'professional_offers_image_urls_check':!['service_offer','product','package'].includes(String(f.offer_type))?'professional_offers_offer_type_check':menos(f.price_before)?'professional_offers_price_before_check':menos(f.price_now)?'professional_offers_price_now_check'
  :!['total','hour','session','project','month'].includes(String(f.price_unit))?'professional_offers_price_unit_check':menos(f.quantity_available)?'professional_offers_quantity_available_check':!['draft','published','paused','expired','sold_out'].includes(String(f.status))?'professional_offers_status_check'
  :!entre(f.title,3,120)?'professional_offers_title_check':null,
 antes:async(vieja,nueva,c)=>{
  if(!nueva)return vieja;await sinSancion(c,{persona:await cuentaDe(c,nueva.professional_id),...vieja?{kind:'offer',id:String(nueva.id)}:{}});
  return vieja?{...nueva,updated_at:c.ahora}:nueva;
 },
 despues:async(vieja,nueva,c)=>{
  if(nueva&&nueva.professional_id!==vieja?.professional_id&&!await cuentaDe(c,nueva.professional_id))throw new Falla('23503','insert or update on table "professional_offers" violates foreign key constraint "professional_offers_professional_id_fkey"',{details:`Key (professional_id)=(${String(nueva.professional_id)}) is not present in table "professionals".`});
 },
};
export const promociones:Area={
 nombre:'promociones',tablas:[promos],funciones:{},
 // With its profiles, as the cascade; also with one that was taken down.
 antesDeOlvidar:(x,persona)=>todasMisFichas(x,{rol:'authenticated',persona}),
 olvida:async(c,_,fichas)=>{for(const f of await c.filas(promos,{sql:'t.professional_id in(select value from json_each(?1))',valores:[JSON.stringify(fichas as Fila[])]}))await c.borra(promos,f);},
};

import {entre,nunca,pone} from '../directorio';
import {columnas,type Fila,type Tabla} from '../tipos';

// Vehicles and properties (migrations 310 and 819 of Supabase). RLS without a policy: only the site. Nothing here says a foreign key: the function that writes has already looked for what it names.
// Encrypted: plate, VIN, cadastral plan, folio, exact coordinates, who asks about a listing, and the history and receipts, that repeat them.
const conCambios={service_role:{select:true,insert:true,update:true}} as const,leeYMete={service_role:{select:true,insert:true}} as const;
const largo=(v:unknown,a:number,b:number)=>v===null||entre(v,a,b),cumple=(v:unknown,r:RegExp)=>v===null||r.test(String(v)),unoDe=(l:readonly string[],v:unknown)=>v===null||l.includes(String(v)),entreN=(v:unknown,a:number,b:number)=>v===null||(Number(v)>=a&&Number(v)<=b);
const recortado=(v:unknown,a:number,b:number)=>v===null||entre(String(v).replace(/^ +| +$/g,''),a,b);
/** The first that fails, in the order of the names of the constraints, as Postgres checks them. */
const primera=(tabla:string,pares:readonly (readonly [string,boolean])[])=>{const m=pares.find(([,ok])=>!ok);return m?`${tabla}_${m[0]}`:null;};

export const anuncios:Tabla={permisos:conCambios,
 nombre:'dir_listings',en:'datos_dir_listings',clave:['id'],
 columnas:columnas('id:uuid public_code:texto vertical:texto seller_kind:texto seller_profile_id:uuid place_id:uuid? status:texto moderation_status:texto title:texto description:texto? price_minor:grande currency:texto price_crc_norm:grande? fx_rate_date:dia? fx_usd_crc:numero(12,4)? country_code:texto admin_area_1:texto? admin_area_2:texto? admin_area_3:texto? locality:texto? lat:json? lng:json? published_at:hora? expires_at:hora? status_changed_at:hora revision:entero agent_profile_id:uuid? created_at:hora updated_at:hora'),
 selladas:['lat','lng'],unicas:{dir_listings_public_code_key:['public_code']},
 pone:{status:()=>'draft',moderation_status:()=>'clear',country_code:()=>'CR',revision:()=>1,...pone('status_changed_at','created_at','updated_at')},
 revisa:f=>primera('dir_listings',[['admin_area_1_check',largo(f.admin_area_1,1,80)],['admin_area_2_check',largo(f.admin_area_2,1,80)],['admin_area_3_check',largo(f.admin_area_3,1,80)],
  ['check',(f.lat===null)===(f.lng===null)],['check1',f.seller_kind==='business'||f.place_id===null],['check2',f.agent_profile_id===null||(f.vertical==='inmuebles'&&f.place_id!==null)],
  ['check3',f.currency==='CRC'?f.price_crc_norm===f.price_minor&&f.fx_rate_date===null:f.currency==='USD'&&(f.price_crc_norm===null)===(f.fx_rate_date===null)&&(f.fx_rate_date===null)===(f.fx_usd_crc===null)],
  ['check4',!['published','reserved','expired'].includes(String(f.status))||(f.published_at!==null&&f.expires_at!==null)],['country_code_check',cumple(f.country_code,/^[A-Z]{2}$/)],['currency_check',unoDe(['CRC','USD'],f.currency)],
  ['description_check',largo(f.description,1,5000)],['lat_check',entreN(f.lat,-90,90)],['lng_check',entreN(f.lng,-180,180)],['locality_check',largo(f.locality,1,80)],['moderation_status_check',unoDe(['clear','review','approved','rejected'],f.moderation_status)],
  ['price_crc_norm_check',f.price_crc_norm===null||Number(f.price_crc_norm)>0],['price_minor_check',Number(f.price_minor)>0&&Number(f.price_minor)<=100_000_000_000_000],['public_code_check',cumple(f.public_code,/^[2-9a-hjkmnp-z]{6}$/)],['revision_check',Number(f.revision)>0],
  ['seller_kind_check',unoDe(['business','private'],f.seller_kind)],['status_check',unoDe(['draft','published','reserved','sold','rented','archived','suspended','expired'],f.status)],['title_check',recortado(f.title,5,120)],['vertical_check',unoDe(['vehiculos','inmuebles'],f.vertical)]]),
};
export const vehiculos:Tabla={permisos:conCambios,
 nombre:'dir_listing_vehicle',en:'datos_dir_listing_vehicle',clave:['listing_id'],
 columnas:columnas('listing_id:uuid make_id:grande model_id:grande vehicle_type:texto version:texto? year:corto condition:texto mileage_km:entero? transmission:texto? fuel:texto? drivetrain:texto? engine_cc:entero? doors:corto? seats:corto? color:texto? accepts_trade_in:si seller_financing:si marchamo_current_declared:si? rtv_current_declared:si? taxes_paid_declared:si? plate_private:texto? vin_private:texto?'),
 selladas:['plate_private','vin_private'],pone:{accepts_trade_in:()=>false,seller_financing:()=>false},
 revisa:f=>primera('dir_listing_vehicle',[['color_check',recortado(f.color,1,40)],['condition_check',unoDe(['new','used'],f.condition)],['doors_check',entreN(f.doors,0,6)],['drivetrain_check',unoDe(['4x2','4x4','awd'],f.drivetrain)],['engine_cc_check',entreN(f.engine_cc,49,20000)],
  ['fuel_check',unoDe(['gasoline','diesel','hybrid','plugin_hybrid','electric','lpg','other'],f.fuel)],['mileage_km_check',entreN(f.mileage_km,0,2_000_000)],['plate_private_check',cumple(f.plate_private,/^[A-Z0-9][A-Z0-9 -]{0,10}[A-Z0-9]$/)],['seats_check',entreN(f.seats,1,60)],
  ['transmission_check',unoDe(['manual','automatic','cvt','other'],f.transmission)],['vehicle_type_check',unoDe(['car','suv','pickup','van','truck','motorcycle','atv'],f.vehicle_type)],['version_check',recortado(f.version,1,80)],['vin_private_check',cumple(f.vin_private,/^[A-HJ-NPR-Z0-9]{11,17}$/)],['year_check',entreN(f.year,1950,2100)]]),
};
export const AMENIDADES=['pool','gym','security','elevator','garden','terrace','bbq','playground','laundry','storage','air_conditioning','water_tank','solar','generator','ocean_view','mountain_view','gated','accessible'];
const REGISTRO_CR=/^[0-9A-Z][0-9A-Z-]{4,23}[0-9A-Z]$/;
export const propiedades:Tabla={permisos:conCambios,
 nombre:'dir_listing_property',en:'datos_dir_listing_property',clave:['listing_id'],
 columnas:columnas('listing_id:uuid operation:texto property_type:texto bedrooms:corto? bathrooms:numero(3,1)? parking_spaces:corto? built_m2:numero(10,2)? lot_m2:numero(14,2)? floors:corto? year_built:corto? furnished:si? pets_allowed:si? in_condominium:si? hoa_fee_minor:grande? min_lease_months:corto? amenities:lista cadastral_plan_private:texto? folio_real_private:texto?'),
 selladas:['cadastral_plan_private','folio_real_private'],pone:{amenities:()=>[]},
 revisa:f=>primera('dir_listing_property',[['amenities_check',(f.amenities as unknown[]).length<=20&&(f.amenities as string[]).every(a=>AMENIDADES.includes(a))],['bathrooms_check',entreN(f.bathrooms,0,50)],['bedrooms_check',entreN(f.bedrooms,0,50)],['built_m2_check',f.built_m2===null||(Number(f.built_m2)>0&&Number(f.built_m2)<=1_000_000)],
  ['cadastral_plan_private_check',cumple(f.cadastral_plan_private,REGISTRO_CR)],['check',f.operation==='rent'||f.min_lease_months===null],['floors_check',entreN(f.floors,1,200)],['folio_real_private_check',cumple(f.folio_real_private,REGISTRO_CR)],['hoa_fee_minor_check',entreN(f.hoa_fee_minor,0,100_000_000_000)],
  ['lot_m2_check',f.lot_m2===null||(Number(f.lot_m2)>0&&Number(f.lot_m2)<=100_000_000_000)],['min_lease_months_check',entreN(f.min_lease_months,1,120)],['operation_check',unoDe(['sale','rent'],f.operation)],['parking_spaces_check',entreN(f.parking_spaces,0,50)],
  ['property_type_check',unoDe(['house','apartment','condo','lot','office','commercial','warehouse','farm','room'],f.property_type)],['year_built_check',entreN(f.year_built,1800,2100)]]),
};
const ruta=(f:Fila,n:string)=>new RegExp(`^dir-listings/${String(f.id)}/${n}\\.(webp|jpg|avif)$`);
/** `(listing_id, sort)` is unique in Postgres, deferred to the end: here a removal moves them one by one, and the function keeps them in order. */
export const fotos:Tabla={permisos:conCambios,
 nombre:'dir_listing_media',en:'datos_dir_listing_media',clave:['id'],
 columnas:columnas('id:uuid listing_id:uuid sort:corto? sha256:texto width:entero height:entero path_1600:texto path_800:texto path_320:texto exif_stripped:si alt_es:texto? alt_en:texto? uploaded_by:uuid status:texto removed_by:uuid? removed_at:hora? created_at:hora'),
 pone:{status:()=>'active',...pone('created_at')},
 revisa:f=>primera('dir_listing_media',[['alt_en_check',largo(f.alt_en,1,200)],['alt_es_check',largo(f.alt_es,1,200)],['check',Math.max(Number(f.width),Number(f.height))>=640],['check1',(f.status==='active')===(f.sort!==null)&&(f.status==='active')===(f.removed_at===null)],
  ['check2',ruta(f,'1600').test(String(f.path_1600))&&ruta(f,'800').test(String(f.path_800))&&ruta(f,'320').test(String(f.path_320))],['exif_stripped_check',f.exif_stripped===true],['height_check',entreN(f.height,200,1600)],['sha256_check',cumple(f.sha256,/^[a-f0-9]{64}$/)],
  ['sort_check',entreN(f.sort,0,29)],['status_check',unoDe(['active','removed'],f.status)],['width_check',entreN(f.width,200,1600)]]),
};
/** dir_erasure_guard: history and receipts only lose who it was, when an account is deleted. */
const soloAlOlvidar=(vieja:Fila|null,nueva:Fila|null,c:{marcas:Set<string>})=>{if(!vieja||(nueva&&c.marcas.has('olvida')))return nueva;throw nunca();};
export const historia:Tabla={permisos:leeYMete,
 nombre:'dir_listing_history',en:'datos_dir_listing_history',clave:['id'],auto:'id',
 columnas:columnas('id:grande listing_id:uuid action_id:uuid actor_id:uuid action:texto revision:entero before:json? after:json at:hora'),selladas:['before','after'],pone:pone('at'),antes:soloAlOlvidar,
};
export const recibos:Tabla={permisos:leeYMete,
 nombre:'dir_listing_actions',en:'datos_dir_listing_actions',clave:['actor_id','action_id'],
 columnas:columnas('actor_id:uuid action_id:uuid input:json result:json created_at:hora'),selladas:['input','result'],pone:pone('created_at'),antes:soloAlOlvidar,
};
export const avisos:Tabla={permisos:leeYMete,
 nombre:'dir_listing_flags',en:'datos_dir_listing_flags',clave:['id'],auto:'id',
 columnas:columnas('id:grande listing_id:uuid kind:texto key:texto detail:json created_at:hora'),
 unicas:{dir_listing_flags_listing_id_kind_key_key:['listing_id','kind','key']},pone:{detail:()=>({}),...pone('created_at')},antes:(v,n)=>{if(!v)return n;throw nunca();},
};
export const pedidos:Tabla={permisos:conCambios,
 nombre:'dir_listing_requests',en:'datos_dir_listing_requests',clave:['id'],
 columnas:columnas('id:uuid listing_id:uuid requester_id:uuid kind:texto name:texto phone:texto? email:texto message:texto? preferred_date:dia? preferred_slot:texto? status:texto created_at:hora updated_at:hora'),
 selladas:['name','phone','email','message'],pone:{status:()=>'new',...pone('created_at','updated_at')},
 revisa:f=>primera('dir_listing_requests',[['check',f.kind!=='interest'||(f.preferred_date===null&&f.preferred_slot===null)],['email_check',/^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(String(f.email))&&entre(f.email,0,254)],['kind_check',unoDe(['interest','test_drive','visit'],f.kind)],
  ['message_check',f.message===null||(entre(f.message,1,1000)&&!/(https?:\/\/|www\.)/i.test(String(f.message)))],['name_check',recortado(f.name,2,80)],['phone_check',cumple(f.phone,/^\+?[0-9][0-9 ()-]{6,22}$/)],['preferred_slot_check',unoDe(['morning','afternoon','evening'],f.preferred_slot)],['status_check',unoDe(['new','seen','closed'],f.status)]]),
};
export const guardados:Tabla={permisos:{service_role:{select:true,insert:true,delete:true}},
 nombre:'dir_listing_saves',en:'datos_dir_listing_saves',clave:['listing_id','profile_id'],columnas:columnas('listing_id:uuid profile_id:uuid created_at:hora'),pone:pone('created_at'),
};
export const vendedores:Tabla={permisos:conCambios,
 nombre:'dir_listing_sellers',en:'datos_dir_listing_sellers',clave:['profile_id'],
 columnas:columnas('profile_id:uuid business_verified:si verified_by:uuid? verified_at:hora? note:texto? created_at:hora updated_at:hora'),
 pone:{business_verified:()=>false,...pone('created_at','updated_at')},
 revisa:f=>primera('dir_listing_sellers',[['check',!f.business_verified||(f.verified_by!==null&&f.verified_at!==null)],['note_check',largo(f.note,0,500)]]),
};
export const topes:Tabla={permisos:conCambios,
 nombre:'dir_listing_limits',en:'datos_dir_listing_limits',clave:['key'],columnas:columnas('key:texto value:entero updated_at:hora'),pone:pone('updated_at'),
};
export const financiamientos:Tabla={permisos:conCambios,
 nombre:'dir_listing_financing',en:'datos_dir_listing_financing',clave:['place_id'],
 columnas:columnas('place_id:uuid annual_rate_pct:numero(5,2) max_term_months:corto min_down_payment_pct:numero(5,2) status:texto declared_by:uuid declared_at:hora revision:entero updated_at:hora provider_kind:texto provider_name:texto?'),
 pone:{status:()=>'active',revision:()=>1,provider_kind:()=>'own',...pone('declared_at','updated_at')},
};
export const vistasDia:Tabla={permisos:{service_role:{select:true,insert:true,update:true,delete:true}},
 nombre:'dir_listing_activity_daily',en:'datos_dir_listing_activity_daily',clave:['listing_id','day','metric'],columnas:columnas('listing_id:uuid day:dia metric:texto count:entero'),pone:{count:()=>0},
};
export const vistasVistas:Tabla={permisos:{service_role:{select:true,insert:true,delete:true}},
 nombre:'dir_listing_activity_seen',en:'datos_dir_listing_activity_seen',clave:['listing_id','day','metric','visitor_hash'],columnas:columnas('listing_id:uuid day:dia metric:texto visitor_hash:texto'),
};
/** dir_reports, the ones of a listing: the other part of the table that `negocios` keeps for the places. */
export const reportesAnuncio:Tabla={permisos:conCambios,
 nombre:'dir_reports_anuncios',alla:'dir_reports',en:'datos_dir_reports_anuncios',pk:'dir_reports_pkey',clave:['id'],parte:'listing_id=not.is.null',
 columnas:columnas('id:uuid place_id:uuid? listing_id:uuid kind:texto message:texto contact_email:texto? reporter_id:uuid? input_hash:texto status:texto resolution_note:texto? resolved_by:uuid? resolved_at:hora? created_at:hora'),
 selladas:['message','contact_email','resolution_note'],pone:{status:()=>'open',...pone('created_at')},
};

import {z} from 'zod';

// Multivertical V5 (2026-11-28): requests on vehicle/property listings (migration 590_dir_listing_requests.sql).
// "Me interesa" (both), "Agendar prueba de manejo" (vehicles) and "Agendar visita" (properties). Signed-in people only;
// the seller sees them in the Pro inventory. The URL action names (accion=interes|prueba|visita) map to the SQL kinds.
export const LISTING_REQUEST_KINDS=['interest','test_drive','visit'] as const;
export type ListingRequestKind=typeof LISTING_REQUEST_KINDS[number];
export const LISTING_REQUEST_SLOTS=['morning','afternoon','evening'] as const;
export type ListingRequestSlot=typeof LISTING_REQUEST_SLOTS[number];
export const ACTION_TO_KIND:Record<string,ListingRequestKind>={interes:'interest',prueba:'test_drive',visita:'visit'};
export const kindAllowed=(kind:ListingRequestKind,vertical:'vehiculos'|'inmuebles')=>kind==='interest'||(kind==='test_drive'&&vertical==='vehiculos')||(kind==='visit'&&vertical==='inmuebles');

const noLinks=(v:string)=>!/(https?:\/\/|www\.)/i.test(v);
const isoDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** Body of POST /api/anuncios/<code>/solicitud (the route adds the session e-mail). */
export const listingRequestBodySchema=z.object({
 requestId:z.string().uuid(),kind:z.enum(LISTING_REQUEST_KINDS),
 name:z.string().trim().min(2).max(80),
 phone:z.string().trim().regex(/^\+?[0-9][0-9 ()-]{6,22}$/).optional().or(z.literal('').transform(()=>undefined)),
 message:z.string().trim().max(1000).refine(noLinks,{message:'links'}).optional().or(z.literal('').transform(()=>undefined)),
 preferredDate:isoDate.optional().or(z.literal('').transform(()=>undefined)),
 preferredSlot:z.enum(LISTING_REQUEST_SLOTS).optional().or(z.literal('').transform(()=>undefined)),
}).strict().refine(v=>v.kind!=='interest'||(!v.preferredDate&&!v.preferredSlot),{message:'interest has no date',path:['preferredDate']});
export type ListingRequestBody=z.infer<typeof listingRequestBodySchema>;

export const listingRequestSchema=z.object({
 requestId:z.string().uuid(),kind:z.enum(LISTING_REQUEST_KINDS),status:z.enum(['new','seen','closed']),
 name:z.string(),phone:z.string().nullable(),email:z.string(),message:z.string().nullable(),
 preferredDate:z.string().nullable(),preferredSlot:z.enum(LISTING_REQUEST_SLOTS).nullable(),createdAt:z.string(),
 duplicate:z.boolean().optional(),
 listing:z.object({id:z.string().uuid(),code:z.string(),title:z.string(),status:z.string()}).optional(),
});
export type ListingRequest=z.infer<typeof listingRequestSchema>;
export const listingRequestPageSchema=z.object({items:z.array(listingRequestSchema),open:z.number().int()});
export type ListingRequestPage=z.infer<typeof listingRequestPageSchema>;
export const listingRequestStatusSchema=z.object({requestId:z.string().uuid(),status:z.enum(['seen','closed'])}).strict();

export const LISTING_REQUEST_HINTS:Record<string,{status:number;code:string}>={
 dir_listing_request_signin:{status:401,code:'signin'},
 dir_listing_request_own:{status:409,code:'own_listing'},
 dir_listing_request_kind:{status:400,code:'kind'},
 dir_listing_request_date:{status:400,code:'date'},
 dir_listing_request_cap:{status:429,code:'cap'},
};

export function listingRequestKindLabel(kind:ListingRequestKind,locale:string){
 const en=locale==='en';
 return kind==='interest'?(en?'Interested':'Me interesa'):kind==='test_drive'?(en?'Test drive':'Prueba de manejo'):(en?'Visit':'Visita');
}
export function listingRequestSlotLabel(slot:ListingRequestSlot,locale:string){
 const en=locale==='en';
 return slot==='morning'?(en?'Morning':'Mañana'):slot==='afternoon'?(en?'Afternoon':'Tarde'):(en?'Evening':'Noche');
}
export function listingRequestErrorText(reason:string|undefined,locale:string){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 switch(reason){
  case 'signin':return t('Inicie sesión para enviar la solicitud.','Sign in to send the request.');
  case 'own_listing':return t('Este anuncio es suyo: no puede enviarse una solicitud.','This is your own listing: you cannot send yourself a request.');
  case 'kind':return t('Este tipo de solicitud no aplica a este anuncio.','This kind of request does not apply to this listing.');
  case 'date':return t('Elija una fecha entre hoy y los próximos 60 días.','Choose a date between today and the next 60 days.');
  case 'cap':return t('Alcanzó el máximo de solicitudes de hoy. Intente mañana.','You reached the maximum number of requests for today. Try again tomorrow.');
  case 'links':return t('Por seguridad, el mensaje no puede llevar enlaces.','For safety, the message cannot contain links.');
  case 'not_found':return t('El anuncio ya no recibe solicitudes.','This listing no longer takes requests.');
  case 'invalid':return t('Revise los datos de la solicitud.','Check the request details.');
  default:return t('No se pudo enviar la solicitud. Intente de nuevo.','The request could not be sent. Please try again.');
 }
}

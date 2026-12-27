import type {RefusedPart} from '@/lib/data-d1/tables';

const WHAT:Record<RefusedPart,readonly [es:string,en:string]>={
 menu:['en el menú','to the menu'],offers:['en las promociones','to the promotions'],events:['en los eventos','to the events'],about:['en la descripción','to the description'],replies:['en las respuestas a las reseñas','to the review replies'],
 hours:['en el horario','to the opening hours'],attributes:['en los servicios y facilidades','to the services and amenities'],answers:['en las respuestas a las preguntas','to the answers to questions'],
};
/** What whoever made the change reads (unsaved-changes.ts). */
export function unsavedChangeText(c:{part:RefusedPart;place:string|null;at:number},en:boolean):string{
 const when=new Intl.DateTimeFormat(en?'en-US':'es-CR',{day:'numeric',month:'long',hour:'numeric',minute:'2-digit',timeZone:'America/Costa_Rica'}).format(new Date(c.at)),what=WHAT[c.part][en?1:0];
 return en?`A change you made ${what} of ${c.place?`"${c.place}"`:'your business'} (${when}) was not saved. Check how it looks now and, if you still need it, make the change again.`
  :`Un cambio que hizo ${what} de ${c.place?`"${c.place}"`:'su negocio'} (${when}) no se guardó. Revise cómo quedó y, si todavía lo necesita, hágalo de nuevo.`;
}

import {unaVezPorTexto} from '@/lib/asistente/una-vez';
/** Language of a message (pure, no model). A short text that says nothing («Heredia», «pizza») keeps the page's language. */
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const EN=new Set(('the a an i im my me we you your is are was do does did how where what who when why which can could would should want need looking find search show give get help please thanks thank hello hi hey '
 +'in on any other others cheaper closer first second third last please more phone number call open they their near around at of with someone anybody somebody for to and or not open now today tomorrow cheap best good make write create post publish sign log house repair fix cleaning shop store job jobs work remote deals request requests quote resume cover letter there this that from have has').split(' '));
const ES=new Set(('el la los las un una unos unas de del en y o que quien cual como donde cuando cuanto por para con sin mi mis me se le lo al es son esta estan hay soy tengo quiero necesito ocupo busco buscar ver hacer haga hagame publicar '
 +'ayuda ayudeme gracias hola buenas alguien algun alguna cerca abierto abierta abiertas hoy ahora ahorita manana barato barata bueno buena casa trabajo empleo empleos solicitud promociones cotizacion curriculum carta favor diay mae porfa mucho muy').split(' '));
/** «no», «a» and «me» exist in both and weigh nothing on their own. */
const AMBAS=new Set(['a','me','no','is','son','y']);
/** `anterior`: what the person wrote before; with several, all of it counts («cheaper» after a chat in English). */
/** «Santa Bárbara de Heredia», «Puerto Viejo de Talamanca»: the name of a place or a person, with its «de», is not Spanish. */
const NOMBRE_CON_DE=/(?<!\p{L})\p{Lu}\p{L}+(?:\s+\p{Lu}\p{L}+)*\s+(?:de|del|de la|de los)\s+\p{Lu}\p{L}+(?:\s+\p{Lu}\p{L}+)*/gu;
/** «Restaurant in La Fortuna»: the article of a name. */
const NOMBRE_CON_ARTICULO=/(?<=\p{Ll}\s)(?:La|El|Los|Las)\s+\p{Lu}\p{L}+/gu;
const puntos=unaVezPorTexto(t=>{
 let n=/[¿¡ñ]|[áéíóú]/i.test(t.replace(/\p{Lu}[\p{L}]*/gu,''))?-1.5:0;
 for(const w of fold(t).split(/[^a-z]+/)){if(AMBAS.has(w))continue;if(EN.has(w))n++;if(ES.has(w))n--;}
 return n;
});
const sinNombres=unaVezPorTexto(t=>t.trim().replace(NOMBRE_CON_ARTICULO,' ').replace(NOMBRE_CON_DE,' ').trim());
export function idiomaDelMensaje(text:string,pagina:'es'|'en'='es',anterior?:string|readonly string[]|null):'es'|'en'{
 // «Actually it's Playas del Coco»: only the words around the name count.
 const limpio=sinNombres(text),ahora=puntos(limpio);
 if(Math.abs(ahora)>=1)return ahora>0?'en':'es';
 const antes=(typeof anterior==='string'?[anterior]:anterior??[]).reduce((n,m)=>n+puntos(m),0);
 if(Math.abs(antes)>=2)return antes>0?'en':'es';
 return pagina;
}

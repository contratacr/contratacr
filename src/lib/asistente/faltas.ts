/** «Curriculun», «curiculum», «curricullum»: the common slips of one word, written right before any reader sees them (round 108). «Currículo» and «curricular» stay. */
const CURRICULUM=/(?<![\p{L}@./_-])(?:c[uúi]rr?[ií]c(?:(?:[uú]l{1,2}(?:[uúaoi]?(?:mn|nm|m|n))?)|[uú]m)n?|curiculo|currilum)(s?)(?![\p{L}@_-]|[./]\p{L})/giu;
export const sinFaltas=(texto:string):string=>texto.replace(CURRICULUM,(palabra:string,s:string)=>/^curr[ií]culum$/i.test(s?palabra.slice(0,-1):palabra)?palabra:`${/^C/.test(palabra)?'C':'c'}urrículum${s}`);
type Turno={role?:unknown;content?:unknown};
const delUsuario=(xs:unknown):unknown=>Array.isArray(xs)?xs.map((t:Turno)=>t?.role==='user'&&typeof t.content==='string'?{...t,content:sinFaltas(t.content)}:t):xs;
/** The message and what they had written before. */
export const conLoBienEscrito=(raw:Record<string,unknown>):Record<string,unknown>=>({...raw,...(typeof raw.text==='string'?{text:sinFaltas(raw.text)}:{}),...(raw.history?{history:delUsuario(raw.history)}:{}),...(raw.charla?{charla:delUsuario(raw.charla)}:{})});

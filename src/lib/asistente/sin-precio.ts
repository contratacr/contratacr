/**
 * A price was asked and there is no guide for that service (round 88): one short sentence that says so, never an amount.
 * `lleva`: a free request brings proposals; otherwise they are called. The second time in a chat it is said another way.
 */
type L='es'|'en';
const FRASES:Record<L,{hay:(q:string)=>string;pida:string;llame:string}[]>={
 es:[
  {hay:q=>`No tengo un precio publicado de ${q}.`,pida:'Pida una cotización gratis o pregúntele a quien lo hace.',llame:'Llame y pregunte antes de ir.'},
  {hay:q=>`Para ${q} no hay precio publicado.`,pida:'Con una solicitud le llegan propuestas con precio para comparar.',llame:'El precio se lo dicen por teléfono.'},
  {hay:q=>`Sin precio publicado de ${q}.`,pida:'Cuente qué necesita en una solicitud y le responden cuánto cobran.',llame:'Pregunte en dos o tres lugares y compare.'}],
 en:[
  {hay:q=>`I do not have a published price for ${q}.`,pida:'Ask for a free quote or ask those who do it.',llame:'Call and ask before you go.'},
  {hay:q=>`For ${q} there is no published price.`,pida:'With a request you get proposals with prices to compare.',llame:'They tell you the price by phone.'},
  {hay:q=>`No published price for ${q}.`,pida:'Say what you need in a request and they answer what they charge.',llame:'Ask two or three places and compare.'}]};
export const sinPrecioDe=(que:string,l:L,lleva:boolean,vez=0):string=>{const f=FRASES[l][vez%3]!;return `${f.hay(que)} ${lleva?f.pida:f.llame}`;};
const LEE:Record<L,RegExp>={es:/^(?:No tengo un precio publicado de|Para|Sin precio publicado de) (.{2,60}?)(?: no hay precio publicado)?\. /,en:/^(?:I do not have a published price for|For|No published price for) (.{2,60}?)(?: there is no published price)?\. /};
const dicha=(x:string,l:L)=>FRASES[l].findIndex(f=>{const q=LEE[l].exec(`${x} `)?.[1];return !!q&&x.startsWith(f.hay(q));});
/** The same answer, said in the way that was not used last in this chat. */
export function otraFrase(texto:string,dichos:readonly string[],l:L):string{
 /* «Son veterinarias: llame antes…» already says to call. */if(/^(?:Son veterinarias: llame|These are vets: call)/.test(texto))return texto.replace(/(\. (?:No tengo un precio publicado de|I do not have a published price for) [^.]+\.) (?:Llame y pregunte antes de ir|Call and ask before you go)\./,'$1');
 if(dicha(texto,l)!==0)return texto;const veces=dichos.filter(d=>dicha(d,l)>=0).length;if(!veces)return texto;
 const q=LEE[l].exec(texto)![1]!;for(const lleva of [true,false]){const de=sinPrecioDe(q,l,lleva);if(texto.startsWith(de))return sinPrecioDe(q,l,lleva,veces)+texto.slice(de.length);}
 return texto;
}

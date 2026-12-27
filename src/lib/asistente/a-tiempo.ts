import type {AiRunner} from '@/lib/asistente/router';

/**
 * NOBODY WAITS EIGHT SECONDS (27-Dec-2026, round 71). A question to the model is answered in one or two seconds, but now and then one never comes: the
 * reader waited its six seconds, the next reader started from zero, and the person got «I cannot help with that» after 8.4 s. Now all the questions of one
 * message share the same time (PLAZO_MS), and one that is late is asked again without dropping the first: whichever comes first counts. Pure.
 */
export const PLAZO_MS=4700;
/** When a second one goes out: a short answer (a category) is late sooner than a written text. */
const TARDA=(tokens:number)=>tokens<=200?1500:2300;
export function aTiempo(run:AiRunner,hasta:number,ahora:()=>number=Date.now):AiRunner{
 return (model,inputs)=>new Promise((bien,mal)=>{
  const queda=hasta-ahora();if(queda<400){mal(new Error('sin tiempo'));return;}
  let vivas=0,cerrada=false;const relojes:ReturnType<typeof setTimeout>[]=[],cerrar=()=>{cerrada=true;relojes.forEach(clearTimeout);};
  const pide=()=>{vivas++;Promise.resolve().then(()=>run(model,inputs)).then(x=>{if(!cerrada){cerrar();bien(x);}},e=>{vivas--;/* One that failed waits for the other. */if(!cerrada&&!vivas){cerrar();mal(e);}});};
  relojes.push(setTimeout(()=>{if(!cerrada){cerrar();mal(new Error('sin tiempo'));}},queda));
  const segunda=TARDA(Number(inputs.max_tokens)||0);if(queda>segunda+500)relojes.push(setTimeout(pide,segunda));
  pide();
 });
}

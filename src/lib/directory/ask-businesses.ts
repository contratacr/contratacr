import {z} from 'zod';
import {PROVINCES} from '@/lib/data/cr-geography';

// "Preguntar a los negocios" (2026-12-28): a person asks the businesses of one canton whether they have something today.
// No product lists, stock or prices. Only kinds of business that already exist; pure, safe for the browser.
export const ASK_RUBROS={
 ferreterias:{es:'Ferreterías',en:'Hardware stores',path:'/ferreterias',vertical:'hardware',kinds:['hardware','building_materials','diy','trade'],
  /** A hardware store without a type is still a hardware store. */ untyped:true},
 repuestos:{es:'Tiendas de repuestos',en:'Car parts stores',path:'/talleres',vertical:'auto_services',kinds:['parts'],untyped:false},
} as const;
export type AskRubro=keyof typeof ASK_RUBROS;
export const isAskRubro=(v:unknown):v is AskRubro=>typeof v==='string'&&Object.hasOwn(ASK_RUBROS,v);

/** Businesses that one question reaches at most (the daily limit of a person is 20 new conversations). */
export const ASK_MAX_RECIPIENTS=10;
export const ASK_QUESTION_MIN=3,ASK_QUESTION_MAX=160;

export const askSchema=z.object({actionId:z.string().uuid(),rubro:z.enum(['ferreterias','repuestos']),canton:z.string().min(2).max(12),
 question:z.string().transform(v=>v.replace(/\s+/g,' ').trim()).pipe(z.string().min(ASK_QUESTION_MIN).max(ASK_QUESTION_MAX))}).strict();

export function askCanton(id:string){
 for(const province of PROVINCES){const canton=province.cantons.find(c=>c.id===id);if(canton)return {province,canton};}
 return null;
}
export type AskPlace={slug:string;name:string};
/** A business for the person to contact: its page (a place, or a professional profile). */
export type AskListed=AskPlace&{path:string};
/** `reach`: how many get the question. With none, `places` lists the businesses of the kind for the person to contact. */
export type AskReach={total:number;reach:number;places:AskListed[]};

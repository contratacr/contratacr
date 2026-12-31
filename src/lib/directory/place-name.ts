/** The name of a business, to compare it with another (owner-create.ts, negocio-primero.ts). */
const STOP=new Set(['el','la','los','las','de','del','y','en','the','and','of','soda','bar','tienda','restaurante','servicio','servicios','sa','srl']);
export const normName=(v:string)=>v.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
/** Significant words of a name (for the likely-duplicate lookup in the same canton). */
export const nameWords=(v:string)=>[...new Set(normName(v).split(' ').filter(w=>w.length>=3&&!STOP.has(w)))].slice(0,4);

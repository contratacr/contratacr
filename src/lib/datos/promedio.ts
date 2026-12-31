import type {D1Database} from '../directory/d1/read';

// The stars of a place (dir_reviews_aggregate of 274) with `negocios` here: how many published reviews it has and their average, summed from the reviews of D1. Only places that have reviews are touched.
// `resenas` is always here when `negocios` is (0088), and Supabase does not sum while its places are closed (999).
const DE=(donde:string)=>`select r.place_id id,sum(r.moderation_status='published') n,cast(total(case when r.moderation_status='published' then r.rating*2 end) as integer) s from datos_dir_reviews r ${donde} group by r.place_id`;
/** round(avg(rating),2) of Postgres, in whole numbers: a half goes up. */
const PROMEDIO='case when x.n=0 then null else ((x.s*100+x.n)/(2*x.n))/100.0 end';
const otro=(p:string)=>`(${p}.rating_count is not x.n or ${p}.rating_avg is not ${PROMEDIO})`;
const suma=(donde:string)=>`update datos_dir_places set rating_count=x.n,rating_avg=${PROMEDIO} from(${DE(donde)}) x where datos_dir_places.id=x.id and ${otro('datos_dir_places')}`;

/** Of the places whose reviews changed: the end of the same step. */
export const sumaDe=(lugares:readonly unknown[])=>({sql:suma('where r.place_id in(select value from json_each(?1))'),valores:[JSON.stringify(lugares)]});
/** Of all of them, when the places arrive: what was written while they were on their way did not reach their sum. The ones that change go back to Supabase. */
export const sumaAlLlegar=(db:D1Database,now:number)=>[
 db.prepare("insert into datos_numeros(tabla,n) values('espejo',1) on conflict(tabla) do update set n=n+1"),
 db.prepare(`insert into datos_espejo(tabla,clave,v,at) select 'dir_places',json_object('id',p.id),(select n from datos_numeros where tabla='espejo'),?1 from datos_dir_places p join(${DE('')}) x on x.id=p.id where ${otro('p')} on conflict(tabla,clave) do update set v=excluded.v,at=excluded.at,intentos=0,motivo=null`).bind(now),
 db.prepare(suma('')),
];

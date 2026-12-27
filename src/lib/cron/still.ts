import type {D1Database} from '../directory/d1/read';
import {put} from './ask';

// When nothing happens, the minute asks the database every other time (docs/infra/tareas-con-una-pregunta.md, section 10). Off unless `quiet` is `on` in D1 (0069).
// It rests only if the two last questions found nothing at all, the last one a minute ago, about the same things as now, and nobody has sent anything to the site for three minutes.
// So what the site writes is always asked about in its minute; what is born in the database by itself (GitHub, the console, something that becomes due) may wait one more.
// Any doubt is a question. Never two rests in a row: the copies would stop being recent.
const LAST_MS=90_000,CHAIN_MS=150_000,WRITTEN_MS=180_000,TWICE=2;
type Still={at:number;of:string;n:number};
const last=(st:Map<string,string>):Still|null=>{try{const s=JSON.parse(st.get('still')??'null') as Still|null;return s&&Number.isFinite(s.at)&&Number.isInteger(s.n)?s:null;}catch{return null;}};
const looks=(st:Map<string,string>)=>st.get('quiet')==='on'||st.get('quiet')==='compare';

export function canRest(st:Map<string,string>,about:string,now:number):boolean{
 const s=looks(st)?last(st):null;
 return !!s&&s.n>=TWICE&&s.of===about&&s.at<=now&&now-s.at<LAST_MS&&Number(st.get('written')??NaN)<=now-WRITTEN_MS;
}
/** What a question leaves written down. `rest`: this minute could have done without it; comparing counts whether that was right. */
export function after(db:D1Database,st:Map<string,string>,about:string,at:number,nothing:boolean,rest:boolean){
 if(!looks(st))return [];
 const s=last(st),n=!nothing?0:s&&s.of===about&&s.at<=at&&at-s.at<CHAIN_MS?s.n+1:1;
 return [put(db,'still',JSON.stringify({at,of:about,n})).run(),
  ...rest?[db.prepare("insert into cron_state(k,v) values(?1,'1') on conflict(k) do update set v=cast(cast(v as integer)+1 as text)").bind(nothing?'rest:right':'rest:late').run()]:[]];
}

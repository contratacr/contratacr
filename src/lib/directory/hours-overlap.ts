/**
 * Opening hours typed by a business. Pure (editor and /api/negocio/perfil): a range whose closing time is not after its
 * opening one closes the next day (18:00–02:00), the same rule as open-status.ts. Ranges that only touch do not overlap.
 */
export type HourRange={opens:string;closes:string};
const minutes=(hhmm:string)=>{const [h,m]=hhmm.split(':').map(Number);return (h??0)*60+(m??0);};
const clock=(total:number)=>`${String(Math.floor(total/60)).padStart(2,'0')}:${String(total%60).padStart(2,'0')}`;
const span=(r:HourRange)=>{const from=minutes(r.opens),to=minutes(r.closes);return {from,to:to<=from?to+1440:to};};

export function rangesOverlap(ranges:readonly HourRange[]):boolean{
 const sorted=ranges.map(span).sort((a,b)=>a.from-b.from);
 return sorted.some((r,i)=>i>0&&r.from<sorted[i-1]!.to);
}

/** First weekday whose own ranges overlap, or null. */
export function overlappingWeekday(hours:readonly (HourRange&{weekday:number})[]):number|null{
 for(const weekday of new Set(hours.map(h=>h.weekday)))if(rangesOverlap(hours.filter(h=>h.weekday===weekday)))return weekday;
 return null;
}

/** The range proposed by «Agregar franja»: the afternoon, or later when the day already covers it; empty if nothing fits. */
export function nextRange(ranges:readonly HourRange[]):HourRange{
 const last=Math.max(0,...ranges.filter(r=>r.opens&&r.closes).map(r=>span(r).to)),from=Math.max(13*60,last+60);
 return from>=23*60?{opens:'',closes:''}:{opens:clock(from),closes:clock(Math.min(from+240,23*60+30))};
}

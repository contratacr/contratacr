// The rules of the «Negocios» block (businesses-block.tsx), without the database: tests load this file.
// «Nothing» is only what every read that comes before said cleanly. A read that failed or is late is never «nothing».
export type BlockRead<T>={status:'found';value:T}|{status:'empty'}|{status:'failed'};

/** The first read, in the given order, that found something; the reads are already running side by side. One that failed
 * before it decides: a later one is not shown in its place. */
export async function firstFound<T>(reads:readonly Promise<BlockRead<T>>[]):Promise<BlockRead<T>>{
 const safe=reads.map(r=>r.catch((e):BlockRead<T>=>{console.error('[businesses-block] read failed',e instanceof Error?e.message:e);return {status:'failed'};}));
 for(const read of safe){const r=await read;if(r.status!=='empty')return r;}
 return {status:'empty'};
}

/** `work`, or `late` after `ms`. The work goes on behind (`keep`), so its answer is in the cache for «Reintentar». */
export async function orLate<T>(work:Promise<T>,late:()=>T|Promise<T>,ms:number,keep:(work:Promise<unknown>)=>void):Promise<T>{
 let timer:ReturnType<typeof setTimeout>|undefined;
 const LATE=Symbol('late');
 const r=await Promise.race([work,new Promise<typeof LATE>(resolve=>{timer=setTimeout(()=>resolve(LATE),ms);})]).finally(()=>clearTimeout(timer));
 if(r!==LATE)return r as T;
 keep(work.catch(()=>undefined));
 return late();
}

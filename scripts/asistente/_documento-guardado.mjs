// What is wrong with a saved document of the local conversations, in words (rondas 20 y 22).
const lib=f=>import(new URL(`../../src/${f}`,import.meta.url).href);
const {desgloseQuote,quoteTotals}=await lib('lib/quotes.ts');
const re=(x,t)=>new RegExp(x).test(t);
/** What is wrong with the saved document, in words. */
export function malEn(f,g){
 if(!g)return ['no document'];
 const mal=[],ver=(que,x,v)=>{if(x!==undefined&&!re(x,String(v??'')))mal.push(`${que}: ${v} (${x})`);},todo=JSON.stringify({...g,cv:g.tipo==='carta'?{nombre:g.cv.nombre}:g.cv});
 for(const x of f.no??[])if(re(x,todo))mal.push(`says ${x}`);
 if(g.tipo==='cotizacion'){
  const l=g.items.map(i=>[i.description,i.quantity,i.unit_price]);
  if(l.length!==f.lineas.length||f.lineas.some(([d,n,p],i)=>!re(d,l[i][0])||l[i][1]!==n||l[i][2]!==p))mal.push(`lines ${JSON.stringify(l)}`);
  const moneda=g.items[0]?.currency??'CRC';if(g.items.some(i=>(i.currency??'CRC')!==moneda)||f.moneda&&moneda!==f.moneda)mal.push(`currency ${moneda}`);
  if(f.iva&&g.taxMode!==f.iva)mal.push(`tax ${g.taxMode}`);
  const t=desgloseQuote({...quoteTotals(g.items,g.taxMode),tax_mode:g.taxMode,items:g.items}).total;if(Math.abs(t-f.total)>0.005)mal.push(`total ${t}`);
  ver('client',f.cliente,g.clientName);ver('phone',f.tel,g.clientPhone);ver('email',f.correo,g.clientEmail);ver('notes',f.notas,g.notes);if(f.dias&&g.validDays!==f.dias)mal.push(`days ${g.validDays}`);
 }else{
  ver('name',f.nombre,g.cv.nombre);ver('phone',f.tel,g.cv.telefono);ver('email',f.correo,g.cv.correo);
  if(g.tipo==='cv'){
   ver('position',f.puesto,g.cv.titular);const l=g.cv.experiencia.map(x=>[`${x.title}|${x.organization}`,x.period]);
   if(l.length!==f.trabajos.length||f.trabajos.some(([d,p],i)=>!re(d,l[i][0])||!re(p,l[i][1])))mal.push(`jobs ${JSON.stringify(l)}`);
   ver('studies',f.estudios,JSON.stringify(g.cv.educacion));ver('skills',f.habilidades,g.cv.habilidades.join(', '));ver('languages',f.idiomas,g.cv.idiomas.join(', '));
  }else{const c=g.carta,t=[c.asunto,c.puesto,c.empresa,c.apertura,c.porQueEncajo,c.porQueLaEmpresa,c.cierre].join('\n');for(const x of f.dice??[])if(!re(x,t))mal.push(`does not say ${x}: ${t}`);}
 }
 return mal;
}

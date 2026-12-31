import type {Cambio} from '../decidir';
import {corta,derivado,entre,enTexto,recibo,texto,uuidDe} from '../directorio';
import {Falla,NoSabe} from '../errores';
import type {Fila,Tabla} from '../tipos';
import {dirNormalize} from '../../directory/d1/encode';
import {md5} from '../../pro/core/md5';
import {hora,valorDe} from '../valores';
import {retrato} from './encargados';
import {otroPaso,type Estado} from './lugar';
import {encargados,filasDeLote,filasExtra,historial,horas,lotes,lotesExtra,lugares,origen,recibos} from './tablas';

// The bulk loads of the importer (771 of Supabase): stage and commit of places and of their extras, and the move from one section to another (scripts/directory). The source and the sections are still asked of
// Supabase. Stage and commit are only answered lean and to the system importer, as the scripts call them: without receipt nor history, and the commit takes out its rows and gives them back for the file of the audit.
// The old businesses (dir_legacy_business_*) are not here: they write `professionals`, that is in Supabase; with the area in D1 the closed tables refuse them.
const IMPORTADOR='c0a7f0e5-0000-4000-8000-000000000536';
/** One step of D1 has its limits: more than this is sent in several calls (the scripts do). Postgres takes 5000. */
export const FILAS_POR_PEDIDO=100;
const objeto=(v:unknown):v is Fila=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const invalido=(m:string)=>new Falla('22023',m);
const DE=(columna:string)=>`t.${columna} in(select value from json_each(?1))`;

export async function reclasifica(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const mal=()=>invalido('Invalid reclassification');
 if(typeof p_actor!=='string'||!objeto(p_input)||!Array.isArray(p_input.rows)||p_input.rows.length<1||p_input.rows.length>5000||Object.keys(p_input).some(k=>!['actionId','sourceId','from','to','rows','lean'].includes(k)))throw mal();
 const i=p_input,aid=uuidDe(i,'actionId'),pedidas=i.rows as unknown[];
 if(!aid)throw mal();
 const previo=await recibo(c,recibos,p_actor,aid,i);if(previo)return previo;
 if(pedidas.length>FILAS_POR_PEDIDO)throw new NoSabe(`more than ${FILAS_POR_PEDIDO} places in one reclassification`);
 const una=async(tabla:string,q:Record<string,string>)=>(await c.fuera.lee(`${tabla}?${new URLSearchParams(q)}`))[0];
 const src=texto(i,'sourceId'),ds=await una('dir_data_sources',{select:'id,kind',id:`eq.${src??''}`,active:'is.true'});
 if(!ds||!['osm','official','partner'].includes(String(ds.kind)))throw invalido('Unknown import source');
 const vertical=(id:string|null,mas:Record<string,string>={})=>una('dir_verticals',{select:'id,attribute_keys',id:`eq.${id??''}`,...mas});
 const vf=await vertical(texto(i,'from')),vt=await vertical(texto(i,'to'),{active:'is.true'});
 if(!vf||!vt||vf.id===vt.id)throw invalido('Invalid vertical');
 const llaves=(vt.attribute_keys??[]) as string[];
 const filas=pedidas.map((r,k)=>{
  const ref=objeto(r)?texto(r,'ref')??'':'';
  if(!objeto(r)||!/^[A-Za-z0-9:/._-]{1,120}$/.test(ref))throw invalido(`Invalid reclassification row ${k+1}`);
  const dados=objeto(r.attributes)?r.attributes:{};
  if(new TextEncoder().encode(enTexto(dados)).length>16_384||Object.keys(dados).some(x=>!llaves.includes(x)))throw invalido(`Invalid attributes in row ${k+1}`);
  return {ref,dados};
 });
 // Everything is read before anything is written: who each reference is (dir_import_ref_place), its place, its hours and whether somebody manages it.
 const nombres=await c.filas(origen,{sql:`t.source_id=?1 and t.field='name' and t.source_ref in(select value from json_each(?2))`,valores:[ds.id,JSON.stringify(filas.map(f=>f.ref))]},{orden:'t.id'});
 const ids=JSON.stringify([...new Set(nombres.map(x=>String(x.place_id)))]);
 const sitios=new Map((await c.filas(lugares,{sql:DE('id'),valores:[ids]})).map(p=>[String(p.id),p]));
 const semana=await c.filas(horas,{sql:DE('place_id'),valores:[ids]},{orden:'t.weekday,t.seq'});
 const conDuenno=new Set((await c.filas(encargados,{sql:`t.status='active' and ${DE('place_id')}`,valores:[ids]})).map(m=>String(m.place_id)));
 const omitidas:Record<string,number>={},llamadas:Fila[]=[],lean=texto(i,'lean')==='true'&&p_actor===IMPORTADOR;let movidas=0;
 for(const {ref,dados} of filas){
  // The removed one goes first, then the oldest name.
  const suyas=nombres.filter(x=>x.source_ref===ref).map(x=>sitios.get(String(x.place_id))).filter((p):p is Fila=>!!p);
  const p=suyas.find(x=>x.status==='removed')??suyas[0];
  const porque=!p?'not_found':p.status==='removed'?'removed':p.vertical_id===vt.id?'already_moved':p.vertical_id!==vf.id?'other_vertical':p.claim_status!=='unclaimed'||conDuenno.has(String(p.id))?'claimed_kept':null;
  if(porque||!p){omitidas[porque!]=(omitidas[porque!]??0)+1;continue;}
  const id=String(p.id),h=semana.filter(x=>x.place_id===p.id),antes=retrato(p,h);
  const attributes={...Object.fromEntries(Object.entries((p.attributes??{}) as Fila).filter(([k])=>llaves.includes(k))),...dados};
  const n=await c.cambia(lugares,p,{vertical_id:vt.id,attributes,revision:Number(p.revision)+1,updated_at:c.ahora});
  sitios.set(id,n);movidas++;
  for(const field of ['vertical',...Object.keys(dados).length?['attributes']:[]])await c.inserta(origen,{place_id:id,field,source_id:ds.id,source_ref:ref,action_id:aid});
  const despues=retrato(n,h);
  if(lean)llamadas.push({placeId:id,ref,revision:n.revision,before:antes,after:despues});
  else await c.inserta(historial,{place_id:id,action_id:aid,actor_id:p_actor,action:'update',revision:n.revision,before:antes,after:despues});
 }
 const result={from:vf.id,to:vt.id,moved:movidas,skipped:omitidas};
 if(lean)return {...result,lean:true,audit:{calls:llamadas}};
 await c.inserta(recibos,{actor_id:p_actor,action_id:aid,input:i,result});
 return result;
}

/** A batch of the loads is committed in one step: it takes this many. Postgres takes 5000 (the scripts cut theirs). */
export const FILAS_POR_LOTE=50;
const REF=/^[A-Za-z0-9:/._-]{1,120}$/,WEB=/^https?:\/\/[^\s"<>]{3,}$/,CORREO=/^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const izquierda=(s:string,n:number)=>[...s].slice(0,n).join('');
/** left(nullif(btrim(x->>k),''),n) */
const recorte=(o:Fila,k:string,n:number):string|null=>{const s=corta(texto(o,k)??'');return s?izquierda(s,n):null;};
const lista=(x:unknown)=>JSON.stringify(x);
const EN=(columna:string)=>`t.${columna} in(select value from json_each(?1))`;
function km(a1:number,o1:number,a2:number,o2:number){const r=(x:number)=>x*Math.PI/180,h=Math.sin(r(a2-a1)/2)**2+Math.cos(r(a1))*Math.cos(r(a2))*Math.sin(r(o2-o1)/2)**2;return 2*6371.0088*Math.asin(Math.min(1,Math.sqrt(h)));}

/** What a stage asks: the same checks and words as Postgres, then what is answered only here. */
function lotePedido(p_actor:unknown,p_input:unknown){
 const mal=()=>invalido('Invalid import batch');
 if(typeof p_actor!=='string'||!objeto(p_input)||!Array.isArray(p_input.rows)||p_input.rows.length<1||p_input.rows.length>5000)throw mal();
 const aid=uuidDe(p_input,'actionId'),bid=uuidDe(p_input,'batchId');if(!aid||!bid)throw mal();
 return {actor:p_actor,i:p_input,aid,bid,pedidas:p_input.rows as unknown[]};
}
/** Only the lean call of the importer: the other one keeps every row and a receipt, and this area does not bring that. */
function soloImportador(actor:string,i:Fila){if(actor!==IMPORTADOR||texto(i,'lean')!=='true')throw new NoSabe('a load that is not the lean one of the importer');}
function deAPoco(n:number){if(n>FILAS_POR_LOTE)throw new NoSabe(`more than ${FILAS_POR_LOTE} rows in one batch of a load`);}
const fuenteDeCarga=async(c:Cambio,id:string,clases:readonly string[])=>{
 const ds=(await c.fuera.lee(`dir_data_sources?${new URLSearchParams({select:'id,kind,allows_phone',id:`eq.${id}`,active:'is.true'})}`))[0];
 if(!ds||!clases.includes(String(ds.kind)))throw invalido('Unknown import source');
 return ds;
};
async function abre(c:Cambio,t:Tabla,{actor,i,aid,bid,pedidas}:ReturnType<typeof lotePedido>,fuente:unknown){
 await c.inserta(t,{id:bid,source_id:fuente,file_name:texto(i,'fileName'),file_sha256:texto(i,'fileSha256'),...i.part===undefined||i.part===null?{}:{part:texto(i,'part')},status:'staged',row_count:pedidas.length,created_by:actor,action_id:aid,committed_by:null,committed_at:null});
}

/** dir_import_ref_place for many references at once: the removed one first, then the oldest name. */
async function porReferencia(c:Cambio,fuente:unknown,refs:readonly string[]){
 const nombres=await c.filas(origen,{sql:`t.source_id=?1 and t.field='name' and t.source_ref in(select value from json_each(?2))`,valores:[fuente,lista(refs)]},{orden:'t.id'});
 const sitios=await c.filas(lugares,{sql:EN('id'),valores:[lista([...new Set(nombres.map(x=>String(x.place_id)))])]});
 const porId=new Map(sitios.map(p=>[String(p.id),p]));
 return (ref:string,hay:(id:string)=>Fila|undefined=(id)=>porId.get(id))=>{const suyas=nombres.filter(x=>x.source_ref===ref).map(x=>hay(String(x.place_id))).filter((p):p is Fila=>!!p);return suyas.find(p=>p.status==='removed')??suyas[0];};
}
/** dir_import_near_place over the places with one of these names: the removed one first, then the nearest. */
function cercano(sitios:readonly Fila[],nombre:unknown,lat:unknown,lng:unknown):Fila|undefined{
 if(typeof lat!=='number'||typeof lng!=='number')return;
 return sitios.filter(p=>p.name_normalized===nombre&&p.lat!==null&&Math.abs(Number(p.lat)-lat)<=0.001+1e-9&&Math.abs(Number(p.lng)-lng)<=0.0012+1e-9)
  .map(p=>({p,d:km(Number(p.lat),Number(p.lng),lat,lng)})).filter(x=>x.d<0.075)
  .sort((a,b)=>Number(b.p.status==='removed')-Number(a.p.status==='removed')||a.d-b.d||(String(a.p.id)<String(b.p.id)?-1:1))[0]?.p;
}
const conNombre=(c:Cambio,nombres:readonly string[])=>c.filas(lugares,{sql:EN('name_normalized'),valores:[lista([...new Set(nombres)])]});
const cuenta=(filas:readonly Fila[],k:string)=>{const o:Record<string,number>={};for(const f of filas)if(f[k]!==null){const v=String(f[k]);o[v]=(o[v]??0)+1;}return o;};
/** dir_import_summary */
const resumen=(b:Fila,filas:readonly Fila[])=>({batchId:b.id,sourceId:b.source_id,status:b.status,rows:b.row_count,counts:{staged:0,accepted:0,rejected:0,duplicate:0,...cuenta(filas,'status')},reasons:cuenta(filas,'reason')});
/** dir_import_extras_summary */
const resumenExtra=(b:Fila,filas:readonly Fila[])=>({batchId:b.id,sourceId:b.source_id,status:b.status,rows:b.row_count,hours:cuenta(filas,'hours_status'),website:cuenta(filas,'website_status'),email:cuenta(filas,'email_status')});

/** dir_import_stage */
export async function prepara(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const q=lotePedido(p_actor,p_input),previo=await recibo(c,recibos,q.actor,q.aid,q.i);if(previo)return previo;
 const ds=await fuenteDeCarga(c,texto(q.i,'sourceId')??'',['osm','official','partner']);
 soloImportador(q.actor,q.i);deAPoco(q.pedidas.length);
 const dadas=q.pedidas.map((r,k)=>{
  if(!objeto(r))throw invalido(`Invalid import row ${k+1}`);
  const ref=texto(r,'ref'),prec=texto(r,'locationPrecision')??'exact';
  if(ref===null||!REF.test(ref))throw invalido(`Invalid source reference in row ${k+1}`);
  if(!['exact','street','locality','area'].includes(prec))throw invalido(`Invalid location precision in row ${k+1}`);
  return {r,ref,prec,nm:corta(texto(r,'name')??'')};
 });
 const verticales=new Map((await c.fuera.lee(`dir_verticals?${new URLSearchParams({select:'id,attribute_keys,active',id:`in.(${[...new Set(dadas.map(d=>texto(d.r,'vertical')??''))].filter(v=>/^[a-z0-9_]+$/.test(v)).join(',')})`})}`)).map(v=>[String(v.id),v]));
 const busca=await porReferencia(c,ds.id,dadas.map(d=>d.ref)),sitios=await conNombre(c,dadas.map(d=>dirNormalize(d.nm)));
 const hechas:Fila[]=[];
 for(const [k,{r,ref,prec,nm}] of dadas.entries()){
  const n=k+1,nn=dirNormalize(nm),vertical=texto(r,'vertical'),v=verticales.get(vertical??'');
  let st='staged',why:string|null=null,dplace:unknown=null,drow:unknown=null,lat:number|null=null,lng:number|null=null;
  const tel=corta(texto(r,'phone')??''),phone=ds.allows_phone===true&&/^\+?[0-9][0-9 ()-]{6,22}$/.test(tel)?tel:null;
  const a=r.attributes,attributes=objeto(a)&&Object.keys(a).length&&new TextEncoder().encode(enTexto(a)).length<=2048&&Object.keys(a).every(x=>((v?.attribute_keys??[]) as string[]).includes(x))?a:null;
  // As the SQL: a coordinate that is not said at all is not refused here.
  const mala=(x:unknown,tope:number)=>x!==undefined&&(typeof x!=='number'||Math.abs(x)>tope);
  if(!entre(nm,2,160)||nn===''){st='rejected';why='invalid_name';}
  else if(!v||v.active!==true){st='rejected';why='unknown_vertical';}
  else if(mala(r.lat,90)||mala(r.lng,180)){st='rejected';why='invalid_location';}
  else{
   lat=r.lat===undefined?null:valorDe(filasDeLote.columnas.lat!,r.lat) as number;lng=r.lng===undefined?null:valorDe(filasDeLote.columnas.lng!,r.lng) as number;
   if((lat!==null&&!(lat>=5&&lat<=11.5))||(lng!==null&&!(lng>=-87.5&&lng<=-82.5))){st='rejected';why='outside_country';}
  }
  if(st==='staged'){
   const ya=busca(ref),misma=hechas.find(x=>x.source_ref===ref);
   if(ya){st=ya.status==='removed'?'rejected':'duplicate';why=ya.status==='removed'?'removed_by_request':'already_imported';if(ya.status!=='removed')dplace=ya.id;}
   else if(misma){st='duplicate';why='same_ref_in_batch';drow=misma.row_no;}
   else{
    const junto=cercano(sitios,nn,lat,lng);
    if(junto){st=junto.status==='removed'?'rejected':'duplicate';why=junto.status==='removed'?'removed_by_request':'near_same_name';if(junto.status!=='removed')dplace=junto.id;}
    else{
     const antes=lat===null||lng===null?undefined:hechas.find(x=>x.status==='staged'&&x.name_normalized===nn&&x.lat!==null&&x.lng!==null&&km(Number(x.lat),Number(x.lng),lat!,lng!)<0.075);
     if(antes){st='duplicate';why='near_same_name';drow=antes.row_no;}
    }
   }
  }
  hechas.push({batch_id:q.bid,row_no:n,source_ref:ref,vertical_id:vertical===null?null:izquierda(vertical,40),name:nm?izquierda(nm,300):null,name_normalized:nn,admin_area_1:recorte(r,'adminArea1',80),admin_area_2:recorte(r,'adminArea2',80),admin_area_3:recorte(r,'adminArea3',80),
   locality:recorte(r,'locality',80),address_line:recorte(r,'addressLine',300),lat,lng,location_precision:prec,phone,attributes,status:st,reason:why,duplicate_of_place:dplace,duplicate_of_row:drow,place_id:null,decided_at:st==='staged'?null:c.ahora});
 }
 await abre(c,lotes,q,ds.id);
 for(const {name_normalized:_,...f} of hechas){void _;await c.inserta(filasDeLote,f);}
 return {...resumen({id:q.bid,source_id:ds.id,status:'staged',row_count:q.pedidas.length},hechas),lean:true};
}

function cierrePedido(p_actor:unknown,p_input:unknown){
 const mal=()=>invalido('Invalid commit');
 if(typeof p_actor!=='string'||!objeto(p_input))throw mal();
 const aid=uuidDe(p_input,'actionId'),bid=uuidDe(p_input,'batchId');if(!aid||!bid)throw mal();
 return {actor:p_actor,i:p_input,aid,bid};
}
async function abierto(c:Cambio,t:Tabla,bid:string){
 const b=await c.una(t,{id:bid});if(!b)throw new Falla('P0002','Batch not found');
 if(b.status!=='staged')throw new Falla('PT409','Batch already decided');
 return b;
}
const sinNulos=(v:unknown):unknown=>Array.isArray(v)?v.map(sinNulos):objeto(v)?Object.fromEntries(Object.entries(v).filter(([,x])=>x!==null).map(([k,x])=>[k,sinNulos(x)])):v;
/** One action of dir_place_mutate inside of a commit, with what the file of the audit keeps of it. */
async function paso(c:Cambio,actor:string,input:Fila,estado:Estado,llamadas:Fila[]){
 const s=await otroPaso(c,actor,{...input,lean:'true'},estado),{audit,...result}=s.result as Fila&{audit:{before:unknown;after:unknown}};
 llamadas.push({input:{...input,lean:true},result,before:audit.before,after:audit.after});
 return s;
}
const slugDe=(nombre:unknown,fuente:unknown,ref:unknown,k:number)=>`${izquierda(dirNormalize(nombre as string).replace(/ +/g,'-').replace(/^-+|-+$/g,''),60)||'lugar'}-${md5(`${String(fuente)}:${String(ref)}:${k}`).slice(0,6+k)}`;

/** dir_import_commit */
export async function carga(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const q=cierrePedido(p_actor,p_input),publica=texto(q.i,'publish');
 if(publica!==null&&!/^(true|false|t|f|yes|no|on|off|1|0)$/i.test(publica))throw invalido('Invalid commit');
 const previo=await recibo(c,recibos,q.actor,q.aid,q.i);if(previo)return previo;
 const b=await abierto(c,lotes,q.bid);
 soloImportador(q.actor,q.i);
 const todas=await c.filas(filasDeLote,{batch_id:q.bid},{orden:'t.row_no'}),listas=todas.filter(f=>f.status==='staged');
 const busca=await porReferencia(c,b.source_id,listas.map(f=>String(f.source_ref))),sitios=await conNombre(c,listas.map(f=>String(f.name_normalized)));
 const posibles=listas.flatMap(f=>[0,1,2,3,4,5,6].map(k=>slugDe(f.name,b.source_id,f.source_ref,k)));
 const usados=new Set((await c.lee([lugares.en],['slug'],`select t.slug c0 from ${lugares.en} t where t.slug in(select value from json_each(?1))`,lista(posibles))).map(x=>String(x.slug)));
 // What this same commit creates counts for the rows that follow.
 const nuevas=new Map<string,Fila>(),llamadas:Fila[]=[],hechas=new Map<unknown,Fila>();
 const pone=/^(true|t|yes|on|1)$/i.test(publica??'');
 for(const x of listas){
  const ref=String(x.source_ref),ya=busca(ref)??nuevas.get(ref),junto=ya?undefined:cercano(sitios,x.name_normalized,x.lat,x.lng),otra=ya??junto;
  if(otra){const fuera=otra.status==='removed';hechas.set(x.row_no,{...x,status:fuera?'rejected':'duplicate',reason:fuera?'removed_by_request':ya?'already_imported':'near_same_name',duplicate_of_place:fuera?null:otra.id,decided_at:c.ahora});continue;}
  const pid=derivado(q.bid,`row:${x.row_no}`);let k=0,slug=slugDe(x.name,b.source_id,ref,0);
  while(usados.has(slug)&&k<6)slug=slugDe(x.name,b.source_id,ref,++k);
  let s=await paso(c,q.actor,sinNulos({action:'create',actionId:derivado(q.bid,`create:${x.row_no}`),placeId:pid,revision:0,verificationLevel:'imported',source:{id:b.source_id,ref,observedAt:b.created_at},
   place:{slug,vertical:x.vertical_id,name:x.name,adminArea1:x.admin_area_1,adminArea2:x.admin_area_2,adminArea3:x.admin_area_3,locality:x.locality,addressLine:x.address_line,lat:x.lat,lng:x.lng,locationPrecision:x.location_precision,phone:x.phone,attributes:x.attributes}}) as Fila,{p:null,h:[]},llamadas);
  if(pone)s=await paso(c,q.actor,{action:'status',status:'published',placeId:pid,revision:s.p.revision,actionId:derivado(q.bid,`publish:${x.row_no}`),source:{id:b.source_id,ref}},s,llamadas);
  usados.add(slug);nuevas.set(ref,s.p);sitios.push(s.p);
  hechas.set(x.row_no,{...x,status:'accepted',reason:null,place_id:pid,decided_at:c.ahora});
 }
 const cerrado=await c.cambia(lotes,b,{status:'committed',committed_by:q.actor,committed_at:c.ahora}),quedan=todas.map(f=>hechas.get(f.row_no)??f);
 for(const f of todas)await c.borra(filasDeLote,f);
 return {...resumen(cerrado,quedan),lean:true,audit:{calls:llamadas,rows:quedan}};
}

const HORA=/^([01][0-9]|2[0-3]):[0-5][0-9]$/,CIERRE=/^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$/;
/** dir_import_hours_ok */
function horasBien(p:unknown):p is Fila[]{
 if(!Array.isArray(p)||p.length<1||p.length>28)return false;
 const dias=new Map<string,number>();
 for(const x of p){
  if(!objeto(x)||Object.keys(x).length!==3||typeof x.weekday!=='number'||!/^[0-6]$/.test(String(x.weekday))||!HORA.test(texto(x,'opens')??'')||!CIERRE.test(texto(x,'closes')??'')||texto(x,'opens')===texto(x,'closes'))return false;
  const d=String(x.weekday);dias.set(d,(dias.get(d)??0)+1);
 }
 return [...dias.values()].every(n=>n<=4);
}
/** dir_import_hours_key */
const llaveHoras=(p:readonly Fila[])=>[...p].map(x=>[Number(x.weekday),String(x.opens),String(x.closes)] as const).sort((a,b)=>a[0]-b[0]||(a[1]<b[1]?-1:a[1]>b[1]?1:0)||(a[2]<b[2]?-1:a[2]>b[2]?1:0)).map(([d,o,z])=>`${d}@${o}-${z}`).join(',');

/** dir_import_extras_stage */
export async function preparaExtras(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const q=lotePedido(p_actor,p_input),previo=await recibo(c,recibos,q.actor,q.aid,q.i);if(previo)return previo;
 const ds=await fuenteDeCarga(c,texto(q.i,'sourceId')??'',['osm']);
 soloImportador(q.actor,q.i);deAPoco(q.pedidas.length);
 const vistas=new Set<string>(),hechas:Fila[]=q.pedidas.map((r,k)=>{
  const n=k+1;if(!objeto(r))throw invalido(`Invalid import row ${n}`);
  const ref=texto(r,'ref');if(ref===null||!REF.test(ref))throw invalido(`Invalid source reference in row ${n}`);
  if(vistas.has(ref))throw invalido(`Repeated source reference in row ${n}`);vistas.add(ref);
  const hraw=recorte(r,'hoursRaw',255),wraw=recorte(r,'websiteRaw',500),eraw=recorte(r,'emailRaw',254);
  const h=hraw!==null&&horasBien(r.hours)?r.hours:null;
  const w=wraw!==null&&typeof r.website==='string'&&WEB.test(r.website)&&[...r.website].length<=500?r.website:null;
  const e=eraw!==null&&typeof r.email==='string'&&CORREO.test(r.email)&&r.email.length<=254?r.email:null;
  let eat:string|null=null;if(typeof r.emailEditedAt==='string')try{eat=hora(r.emailEditedAt);}catch{throw invalido(`Invalid emailEditedAt in row ${n}`);}
  const hst=hraw===null?'none':h===null?'unparseable':'staged',wst=wraw===null?'none':w===null?'rejected':'staged',est=eraw===null?'none':e===null?'rejected':'staged';
  if(hraw===null&&wraw===null&&eraw===null)throw invalido(`Empty import row ${n}`);
  return {batch_id:q.bid,row_no:n,source_ref:ref,hours_raw:hraw,hours:h,website_raw:wraw,website:w,place_id:null,email_raw:eraw,email:e,email_edited_at:e!==null?eat:null,hours_status:hst,website_status:wst,email_status:est,decided_at:hst!=='staged'&&wst!=='staged'&&est!=='staged'?c.ahora:null};
 });
 await abre(c,lotesExtra,q,ds.id);
 for(const f of hechas)await c.inserta(filasExtra,f);
 return {...resumenExtra({id:q.bid,source_id:ds.id,status:'staged',row_count:q.pedidas.length},hechas),lean:true};
}

/** dir_import_extras_commit */
export async function cargaExtras(c:Cambio,{p_actor,p_input}:Fila):Promise<unknown>{
 const q=cierrePedido(p_actor,p_input),previo=await recibo(c,recibos,q.actor,q.aid,q.i);if(previo)return previo;
 const b=await abierto(c,lotesExtra,q.bid);
 soloImportador(q.actor,q.i);
 const todas=await c.filas(filasExtra,{batch_id:q.bid},{orden:'t.row_no'}),listas=todas.filter(f=>['hours_status','website_status','email_status'].some(k=>f[k]==='staged'));
 const busca=await porReferencia(c,b.source_id,listas.map(f=>String(f.source_ref)));
 const ids=lista([...new Set(listas.map(f=>busca(String(f.source_ref))?.id).filter((x):x is string=>typeof x==='string'))]);
 const semana=await c.filas(horas,{sql:EN('place_id'),valores:[ids]},{orden:'t.weekday,t.seq'});
 const conDuenno=new Set((await c.filas(encargados,{sql:`t.status='active' and ${EN('place_id')}`,valores:[ids]})).map(m=>String(m.place_id)));
 // dir_import_field_is_ours: who said each datum last.
 const dicho=new Map<string,unknown>();
 for(const o of await c.filas(origen,{sql:`t.place_id in(select value from json_each(?1)) and t.field in('hours','website','email')`,valores:[ids]},{orden:'t.id'}))dicho.set(`${String(o.place_id)} ${String(o.field)}`,o.source_id);
 const estados=new Map<string,Estado>(),llamadas:Fila[]=[],hechas=new Map<unknown,Fila>();
 for(const x of listas){
  const prior=busca(String(x.source_ref)),pid=prior?String(prior.id):null,sts={hours_status:String(x.hours_status),website_status:String(x.website_status),email_status:String(x.email_status)};
  const bloqueo=!prior?'no_place':prior.status==='removed'?'removed':prior.claim_status!=='unclaimed'||conDuenno.has(pid!)?'claimed':null;
  if(bloqueo){for(const k of Object.keys(sts) as (keyof typeof sts)[])if(sts[k]==='staged')sts[k]=bloqueo;}
  else{
   let s=estados.get(pid!)??{p:prior!,h:semana.filter(h=>h.place_id===pid)};
   const nuestro=(campo:string,tiene:boolean)=>dicho.has(`${pid} ${campo}`)?dicho.get(`${pid} ${campo}`)===b.source_id:!tiene;
   const src={id:b.source_id,ref:x.source_ref,observedAt:b.created_at};
   const hace=async(campo:string,que:Fila)=>{s=await paso(c,q.actor,{actionId:derivado(q.bid,`${campo}:${x.row_no}`),placeId:pid,revision:s.p!.revision,...que},s,llamadas);dicho.set(`${pid} ${campo}`,b.source_id);};
   if(sts.hours_status==='staged'){
    const ahora=s.h.map(h=>({weekday:h.weekday,opens:String(h.opens).slice(0,5),closes:String(h.closes).slice(0,5)}));
    if(!nuestro('hours',ahora.length>0))sts.hours_status='owner_data';
    else if(llaveHoras(ahora)===llaveHoras(x.hours as Fila[]))sts.hours_status='unchanged';
    else{await hace('hours',{action:'hours',hours:x.hours,source:src});sts.hours_status='applied';}
   }
   if(sts.website_status==='staged'){
    if(!nuestro('website',s.p!.website!==null))sts.website_status='owner_data';
    else if(s.p!.website===x.website)sts.website_status='unchanged';
    else{await hace('website',{action:'update',place:{website:x.website},source:src});sts.website_status='applied';}
   }
   if(sts.email_status==='staged'){
    if(!nuestro('email',s.p!.email!==null))sts.email_status='owner_data';
    else if(s.p!.email===x.email)sts.email_status='unchanged';
    // observed_at is the day of the change in the source, when it is known, never the one of the batch.
    else{await hace('email',{action:'update',place:{email:x.email},source:sinNulos({id:b.source_id,ref:x.source_ref,observedAt:x.email_edited_at})});sts.email_status='applied';}
   }
   estados.set(pid!,s);
  }
  hechas.set(x.row_no,{...x,...sts,place_id:pid,decided_at:c.ahora});
 }
 const cerrado=await c.cambia(lotesExtra,b,{status:'committed',committed_by:q.actor,committed_at:c.ahora}),quedan=todas.map(f=>hechas.get(f.row_no)??f);
 for(const f of todas)await c.borra(filasExtra,f);
 return {...resumenExtra(cerrado,quedan),lean:true,audit:{calls:llamadas,rows:quedan}};
}

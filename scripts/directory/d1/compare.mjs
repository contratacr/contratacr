// Equality test of the directory copy in D1 (docs/infra/directorio-d1.md): the same synthetic places in the local Postgres
// database d1_bench (bench-seed.sql) and in a local D1 filled by the real sync; every answer must be the same JSON: items,
// order, cursors, totals and counts. Usage: node scripts/directory/d1/compare.mjs [folder that keeps the local D1] [--quick]
import {SOURCE,benchDb,benchRpc,lit,loadCode,localD1} from './load.mjs';

const args=process.argv.slice(2),quick=args.includes('--quick'),folder=args.find(a=>!a.startsWith('--'));
const code=await loadCode(),{db,close}=await localD1(folder),pg=benchDb();
const stable=v=>Array.isArray(v)?'['+v.map(stable).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}':JSON.stringify(Object.is(v,-0)?0:v);
const firstDifference=(a,b,path='')=>{
 if(stable(a)===stable(b))return null;
 if(a&&b&&typeof a==='object'&&typeof b==='object')for(const k of new Set([...Object.keys(a),...Object.keys(b)])){const d=firstDifference(a[k],b[k],path+'.'+k);if(d)return d;}
 return `${path}: postgres ${JSON.stringify(a)?.slice(0,160)} | d1 ${JSON.stringify(b)?.slice(0,160)}`;
};

if(await db.prepare("select v from state where k='complete'").first('v')!=='1'){
 let clock=Date.now();const t=clock;
 for(let i=0;i<200;i++){const r=await code.syncDirectoryCopy(db,benchRpc(pg),SOURCE,()=>clock+(Date.now()-t));clock+=60_000;if(r.reason)throw new Error(r.reason);if(r.complete)break;}
}
const total=await db.prepare('select count(*) n from place').first('n');
if(Number((await pg.text("select count(*) from dir_places where status='published'"))[0])!==total)throw new Error('the copy is not complete');

const counts={search:0,facets:0,stats:0},bad=[],unanswered=new Set(),timings=new Map();
const options=now=>({now,source:SOURCE,maxAgeMs:Number.MAX_SAFE_INTEGER});
const note=(group,rows,ms,pgMs)=>{const x=timings.get(group)??{n:0,rows:0,most:0,ms:0,pg:0};x.n++;x.rows+=rows;x.most=Math.max(x.most,rows);x.ms+=ms;x.pg+=pgMs;timings.set(group,x);};
let now=0;
const setClock=async iso=>{now=Date.parse(iso);await pg.text(`update bench_clock set t=${lit(iso)};select 1`);};
const call=a=>[lit(a.p_vertical),lit(a.p_q??null),lit(a.p_filters??{})+'::jsonb',lit(a.p_lat??null),lit(a.p_lng??null),lit(a.p_radius_km??null)].join(',');
async function both(kind,sql,read,label,group){
 let t=performance.now();const want=await pg.json(sql),pgMs=performance.now()-t;
 let rows=0;t=performance.now();const got=await read({...options(now),onRead:n=>{rows=n;}}),ms=performance.now()-t;
 counts[kind]++;note(kind+' | '+group,rows,ms,pgMs);
 if(got==null)unanswered.add(label);
 else{
  // Counts that only the copy gives (OptionCounts): the database has nothing to compare them with.
  if(kind==='facets')delete got.facets.options;
  const d=firstDifference(want,got);if(d)bad.push(label+' '+d);}
 return want;
}
const facets=(a,group)=>both('facets',`select dir_facets(${call(a)})`,o=>code.facetsFromCopy(db,a,o),'facets '+JSON.stringify(a),group);
async function pages(a,sort,max,group){
 let cursor=null,seen=0;
 for(let i=0;i<max;i++){
  const x={...a,p_sort:sort,p_cursor:cursor,p_limit:20};
  const r=await both('search',`select dir_search(${call(a)},${lit(sort)},${lit(cursor)}::jsonb,20)`,o=>code.searchFromCopy(db,x,o),`${sort} page ${i+1} ${JSON.stringify(a)}`,group+' '+sort);
  seen+=r.items.length;cursor=r.nextCursor;if(!cursor)break;
 }
 return seen;
}

const kinds={cafes:['bar','pub'],pulperias:['pulperia'],ferreterias:['paint'],hospedaje:['hotel','cabins'],salud:['optician'],veterinarias:['pet_shop'],talleres:['car_wash'],belleza:['barber'],gimnasios:['yoga'],
 tours:['museum'],bancos:['atm'],parqueos:['public'],lavacar:['detailing'],atracciones:['beach'],tiendas:['shoes','clothes'],'centros-comerciales':['plaza'],'mercados-y-carnicerias':['butcher'],tramites:['court'],educacion:['school'],transporte:['airport']};
const extra={restaurantes:[{cuisine:['pizza','sushi']},{soda:true},{reservations:true},{priceMin:4000},{priceMin:3000,priceMax:7000}],cafes:[{priceMax:6000}],gasolineras:[{brand:['delta','uno']}],supermercados:[{brand:['mas-x-menos','am-pm']}],
 bancos:[{brand:['bac','b-a-c']},{atm:true}],salud:[{public:true}],educacion:[{public:true}],lugares:[{vertical:['restaurant']},{vertical:['banking','lodging']},{vertical:['vehicle_dealer']}],agencias:[{vertical:['real_estate']}]};
const at={p_lat:9.9333,p_lng:-84.0833},box={p_lat:10.01532,p_lng:-84.21271,p_radius_km:7.4};
const sections=['lugares',...Object.keys(code.SECTION_VERTICALS)].filter(s=>!quick||['restaurantes','bancos','agencias'].includes(s));
const priced=s=>code.MENU_SECTIONS.has(s)?['price_asc','price_desc']:[];
await setClock('2026-12-22T12:10:30-06:00');
for(const s of sections){
 const base={p_vertical:s,p_q:null,p_filters:{}},sorts=['relevance','best_rated','newest',...priced(s)];
 const f=x=>({...base,p_filters:x});
 for(const [group,a] of [['section',base],['province',f({province:'San José'})],['canton',f({canton:'Escazú'})],['province+canton',f({province:'San José',canton:'Santa Ana'})]]){
  for(const sort of sorts)await pages(a,sort,s==='lugares'?5:7,group);
  await facets(a,group);
 }
 const filters=[{district:'Merced'},{province:'san jose',district:'San Rafael'},{canton:'SAN JOSÉ',openNow:true},{openNow:true},{openNow:false},{open24h:true},{open24h:false},{ratingMin:4.5},{ratingMin:3},{priceLevel:[1,3]},{offers:true},
  {province:'Heredia',openNow:true,ratingMin:4},...(kinds[s]?[{kind:kinds[s]},{kind:kinds[s],province:'Alajuela',openNow:true}]:[]),...(extra[s]??[])];
 for(const x of filters){for(const sort of sorts)await pages(f(x),sort,sort==='relevance'?5:1,'filter');await facets(f(x),'filter');}
 for(const x of [{...base,...at},{...base,...at,p_radius_km:1},{...base,...at,p_radius_km:10},{...base,...box},{...base,...at,p_radius_km:25,p_filters:{openNow:true}},{...base,...at,p_filters:{canton:'Escazú'}}]){
  const group=x.p_radius_km?'near, radius':'near, no radius';
  for(const sort of ['distance','relevance','best_rated'])await pages(x,sort,sort==='best_rated'?1:5,group);
  await facets(x,group);
 }
 await both('stats',`select dir_section_filter_stats(${lit(s)})`,o=>code.statsFromCopy(db,s,o),'stats '+s,'section');
}
// Text: names, words inside, prefixes, section names, addresses, several words, accents, numbers, nothing found.
const texts=['pizza','PALI','la unión','soda','Café Müller','escazu','avenida 12','sabor buen','esquina abuela','mc','a','7eleven','f9','m','restaurante pizza','banco nacional','d lucia','más x menos','san','zzzz','100 natural','luján','comida tipica','optica','%_','don beto 2'];
for(const s of quick?['restaurantes']:['restaurantes','lugares','bancos','supermercados','agencias','salud'])for(const p_q of texts){
 const a={p_vertical:s,p_q,p_filters:{}};
 await pages(a,'relevance',s==='lugares'?3:5,'text');await pages(a,'best_rated',1,'text');await facets(a,'text');
 await pages({...a,...at},'relevance',2,'text, near');await pages({...a,...at,p_radius_km:20},'distance',2,'text, near');
}
// Clock: midnight, the last second, Saturday to Sunday, past midnight, offers of another day.
for(const iso of ['2026-12-22T00:00:00-06:00','2026-12-20T00:59:59-06:00','2026-12-19T23:59:30-06:00','2026-12-21T02:29:59-06:00','2026-12-21T02:30:00-06:00','2026-12-24T17:30:00-06:00','2026-12-18T08:00:00-06:00']){
 await setClock(iso);
 for(const s of quick?['restaurantes']:['restaurantes','gasolineras','hospedaje'])for(const x of [{},{openNow:true},{offers:true}]){const a={p_vertical:s,p_q:null,p_filters:x};await pages(a,'relevance',2,'clock');await facets(a,'clock');}
}

console.log(`${total} places. Compared: ${counts.search} pages, ${counts.facets} counts, ${counts.stats} chip data. Different: ${bad.length}. Not answered by the copy: ${unanswered.size}.`);
for(const b of bad.slice(0,15))console.log(' DIFFERENT',b.slice(0,700));
for(const u of [...unanswered].slice(0,10))console.log(' NOT ANSWERED',u);
console.table(Object.fromEntries([...timings].sort().map(([k,x])=>[k,{calls:x.n,'rows avg':Math.round(x.rows/x.n),'rows max':x.most,'d1 ms':+(x.ms/x.n).toFixed(1),'postgres ms':+(x.pg/x.n).toFixed(1)}])));
pg.end();await close();
process.exitCode=bad.length||unanswered.size?1:0;

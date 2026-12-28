// node --test scripts/asistente/precio_oficial.test.mjs
// An estimated price that starts below the official minimum of the job is not shown anywhere: only the official figure and its link.
import test from 'node:test';
import assert from 'node:assert/strict';
const {rutaLocal}=await import('./_ruta-local.mjs');
await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model in this test');}});
const {PRICE_GUIDES,estimate,officialInstead}=await import('../../src/lib/price-guides/guides.ts');
const {guideQuestions}=await import('../../src/lib/price-guides/questions.ts');
const {default:ver}=await import('../../src/lib/asistente/tools/general/ver_precios.ts');
const {officialMinimumOver}=await import('../../src/lib/price-guides/official-minimum.mjs');
const {lightList}=await import('../directory/service-prices/guide-rules.mjs');

test('the rule: below the lowest minimum of the same unit, or of the same work',()=>{
 const m=(low,unitEs,es='Hora',kind='minimo')=>({kind,es,low,unitEs}),job={id:'x',unit:'sesion',currency:'CRC'};
 assert.equal(officialMinimumOver([m(200,'por sesión'),m(100,'por consulta, más IVA')],job,90)?.low,100);
 assert.equal(officialMinimumOver([m(200,'por sesión'),m(100,'por sesión')],job,150),undefined);
 assert.equal(officialMinimumOver([m(100,'por hora'),m(100,'por sesión','Tasa','tarifa')],job,1),undefined);
 assert.equal(officialMinimumOver([m(100,'por sesión')],{...job,currency:'USD'},1),undefined);
 assert.equal(officialMinimumOver([m(60,'por trámite','Firma'),m(181,'por trámite','Constituir una sociedad')],{id:'sociedad',unit:'tramite',currency:'CRC'},100)?.low,181);
 const g={service:'s',official:[m(100,'por sesión')],jobs:[{...job,level:'range',low:90,typical:95,es:'a'}]};
 assert.deepEqual(lightList({guides:[g]}),{s:[]});
});
test('today only the consultation with a lawyer is below its minimum, and no published guide shows an estimate below one',()=>{
 assert.deepEqual(PRICE_GUIDES.flatMap(g=>g.jobs.filter(officialInstead).map(j=>`${g.service}/${j.id}`)),['legal/consulta-legal']);
 for(const g of PRICE_GUIDES)for(const j of g.jobs)if(!officialInstead(j))assert.equal(officialMinimumOver(g.official,j,estimate(j).low),undefined,j.id);
});
test('common questions: the official figure and its link, nothing of the estimate',()=>{
 for(const en of [false,true]){
  const q=guideQuestions(PRICE_GUIDES.find(g=>g.service==='legal'),en),all=JSON.stringify(q);
  assert.match(all,en?/Official minimum: ₡90,750 per hour/:/Mínimo oficial: ₡90\.750 por hora/);assert.match(q[0].link.url,/sinalevi/);
  assert.doesNotMatch(all,/50[.,]000|[Ee]stimad|IVA\?|VAT\?/);
 }
});
test('the assistant: the official figure and its link',async()=>{
 for(const [locale,trabajo] of [['es',''],['es','consulta con un abogado'],['en',''],['es','trámite de divorcio']]){
  const r=await ver.propose({servicio:'legal',lugar:'',trabajo},{locale});
  assert.doesNotMatch(r.text,/50[.,]000|[Ee]stimad|estimated/,trabajo);assert.match(r.text,/₡90[.,]750/,trabajo);
  if(!trabajo)assert.match(r.href,/sinalevi/);
 }
});

// node --test scripts/asistente/ronda_40.test.mjs
// The price guides of round 40, asked without the model, and the phrases that round 39 left open. Any call to the model fails the test.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
let llamadas=0;
const ruta=await rutaLocal({guiada:true,ia:async()=>{llamadas++;throw new Error('no model in this test');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const N=await import('./_negocios.mjs'),src=new URL('../../src/lib/',import.meta.url).href,{money}=await import(src+'price-guides/format.ts');
const {guides}=JSON.parse(readFileSync(new URL('price-guides/data.json',src),'utf8'));
const trabajo=(s,id)=>guides.find(g=>g.service===s).jobs.find(j=>j.id===id);
const dice=(t,l='es')=>N.conNegocio('visita',()=>N.preguntar(ruta,{t,l,c:'publico'}));
const texto=async(t,l)=>{llamadas=0;const r=await dice(t,l);assert.equal(llamadas,0,`${t}: asked the model`);return r.replies[0];};
const PRECIOS=[
 ['medico_especialista','consulta-dermatologo','cuánto cobra un dermatólogo','how much is a dermatologist'],
 ['medico_especialista','consulta-ginecologo','cuánto cobra un ginecólogo','how much is a gynecologist'],
 ['medico_especialista','consulta-oftalmologo','cuánto cobra un oftalmólogo','how much is an ophthalmologist'],
 ['medico_especialista','consulta-cardiologo','cuánto cuesta un cardiólogo','how much is a cardiologist'],
 ['psiquiatria','consulta-psiquiatra','cuánto cuesta un psiquiatra','how much is a psychiatrist'],
 ['pediatria','consulta-pediatra','cuánto cobra un pediatra','how much is a pediatrician'],
 ['medicina_domicilio','consulta-medico-general','cuánto cuesta una consulta médica'],
 ['odontologia','blanqueamiento-dental','cuánto cuesta un blanqueamiento dental','how much is teeth whitening'],
 ['odontologia','cordal-cirugia','cuánto cuesta sacarse una cordal','how much does a wisdom tooth removal cost'],
 ['odontologia','corona-zirconio','cuánto cuesta una corona dental'],
 ['odontologia','nervio-muela','cuánto cuesta un tratamiento de nervio','how much is a root canal?'],
 ['ortodoncia','frenillos-metalicos','cuánto cuestan los frenillos'],
 ['unhas','pedicure-sin-gel','cuánto cuesta un pedicure','how much is a pedicure'],
 ['unhas','manicure-sin-gel','cuánto cuesta un manicure','how much is a manicure'],
 ['depilacion','cejas','cuánto cuesta sacarse las cejas'],
 ['pestanas','laminado-cejas','cuánto cuesta el laminado de cejas','how much is brow lamination'],
 ['peluqueria','corte-mujer','cuánto cuesta un corte de pelo de mujer',"how much is a women's haircut"],
 ['masajes','drenaje-linfatico','cuánto cuesta un drenaje linfático','how much is a lymphatic drainage massage'],
 ['musica','musica-mes','cuánto cobran por clases de música','how much are piano lessons?'],
];
test('each new price is said without the model: the typical one, or how many there are and no amount',async()=>{
 for(const [s,id,es,en] of PRECIOS)for(const [l,q] of [['es',es],['en',en]])if(q){
  const j=trabajo(s,id),{text,href}=await texto(q,l);assert.ok(text.includes(j[l]),`${q}: ${text}`);assert.match(href,/guias-de-precios/,q);
  if(j.level==='range')assert.ok(text.includes(money(j.typical,j.currency,l==='en'))&&text.includes(`(${j.count} `),`${q}: ${text}`);
  else{assert.ok(text.includes(String(j.count)),`${q}: ${text}`);assert.doesNotMatch(text,/[₡$]\d/,q);}
 }
});
test('what has no price is never answered with a neighbour',async()=>{
 const {sinPrecio}=await import(src+'asistente/tools/general/ver_precios.ts'),{default:resumen}=await import(src+'price-guides/summary.json',{with:{type:'json'}}),de=s=>[...resumen[s].ranges,...resumen[s].others];
 assert.equal(sinPrecio('cuánto cobra un neurólogo',de('medico_especialista'),'medico_especialista'),'neurologo');
 assert.equal(sinPrecio('cuánto cobra un dermatólogo',de('medico_especialista'),'medico_especialista'),'');
 assert.match((await texto('cuánto cuesta sacarse una muela')).text,/sin contar cordales/);assert.doesNotMatch((await texto('cuánto cuesta sacarse una muela')).text,/con cirugía/);
 assert.doesNotMatch((await texto('cuánto cuesta sacarse una cordal')).text,/sin contar cordales/);
});
test('one profile or business counts once in each job, and every source keeps its page and its day',()=>{
 for(const [s,id] of PRECIOS){const j=trabajo(s,id);assert.equal(new Set(j.sources.map(x=>x.name)).size,j.sources.length,id);for(const x of j.sources){assert.match(x.url,/^https:/);assert.ok(x.published||x.readOn,x.name);}}
});

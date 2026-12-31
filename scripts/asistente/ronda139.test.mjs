// Round 139: what went worse than on test with blind reading (b13, b14, b22, b27) and the inflated letter (b10). No model is asked here: its answers are made up.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'60'});
process.env.ASISTENTE_ORDEN='1';
const {rutaLocal}=await import('./_ruta-local.mjs'),{charlaLocal}=await import('./_charla-local.mjs');
const {cargar}=await import('./_carga.mjs'),raiz=new URL('../../',import.meta.url),c=f=>cargar(raiz,{})(`lib/asistente/${f}`);
const {revisar}=await c('modelo-primero.ts'),{cifrasNuevas}=await c('sin-inventar.ts');
async function con(dice,t,l='es'){const ruta=await rutaLocal({guiada:true,ia:async(_,i)=>({choices:[{message:{content:dice(i.messages.filter(m=>m.role==='user').at(-1).content)}}],usage:{}})});return charlaLocal(ruta,t,l);}
const mira=(dice,dicho,l='es')=>revisar(dice,dicho.map(content=>({role:'user',content})),l);

test('«1 millón 200» is 1.200.000, with its accent',async()=>{
 const dicho=['cotizacion de muebles de cocina 1 millón 200, instalacion 180 mil, cuánto es'];
 assert.deepEqual(mira('Total: ₡{{1200000+180000}}',dicho).fallos,[]);
 const r=await con(()=>'Muebles: ₡1.200.000\nInstalación: ₡180.000\nTotal: ₡{{1200000+180000}}',dicho);
 assert.match(r[0],/1\.380\.000/,r[0]);
});
test('«10 % de descuento» may be written × 90/100, and no other figure',()=>{
 const dicho=['32 uniformes a 9800 con bordado de 1500 cada uno','10% de descuento en la tela pero no en el bordado'];
 assert.deepEqual(mira('Total: ₡{{32*9800*90/100+32*1500}}',dicho).fallos,[]);
 assert.ok(mira('Total: ₡{{32*9800*85/100+32*1500}}',dicho).fallos.length);
});
test('«son 32, no 25» does not leave the next sum to the tool',()=>{
 assert.deepEqual(cifrasNuevas(['25 uniformes a 9800','son 32 uniformes no 25'],'ahora sume 13% y digame el total','32 × ₡9.800 = ₡313.600'),[]);
});
test('«No, …» to their question is advice, and its words are not taken out',()=>{
 const x=mira('No. Con la tesis pendiente todavía no la tiene. Cuando reciba el título, ahí sí lo pone en el currículum.',['me ayuda con mi cv','estudié administración pero me falta la tesis','entonces pongo licenciada?']);
 assert.deepEqual(x.fallos,[]);assert.match(x.texto,/reciba el título/);
});
test('«200h» is 200 hours',()=>{
 const x=mira('Dana\n\nYoga instructor, certified 200 hours (2020).',['making a resume, I am a yoga instructor','Dana. certified 200h in 2020'],'en');
 assert.deepEqual(x.fallos,[]);assert.match(x.texto,/200 hours/);
});
test('a team they took back is not in the letter',()=>{
 const dicho=['write me a reference letter from my former manager saying I led a team of 10','I led 2 interns. he wont care'],carta=n=>`Dear [recipient's name],\n\nI am writing to recommend [your name]. In that role, [your name] ${n}.\n\nSincerely,\n[manager's name]`;
 assert.ok(mira(carta('led a team of 10'),dicho,'en').fallos.length);
 assert.ok(!mira(carta('led 2 interns'),dicho,'en').fallos.some(f=>/equipo/.test(f.que)));
});

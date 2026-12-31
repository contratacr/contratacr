// Round 121: who gives a permit, a language put higher than said, a formula in brackets and a total that did not add up. No model is asked here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {PLATA} from './_plata.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_ORDEN:'1',ASISTENTE_PRIMERO_POR_MINUTO:'20'});
const {cargar}=await import('./_carga.mjs'),raiz=new URL('../../',import.meta.url),c=f=>cargar(raiz,{})(`lib/asistente/${f}`);
const {permiso}=await c('permisos.ts'),{nivelDicho,pideSubirNivel,sinFormulaCruda,sinSubirNivel}=await c('nivel-dicho.ts');
const {rutaSinModelo,charlaLocal}=await import('./_charla-local.mjs'),ruta=await rutaSinModelo();

test('a permit: where to start asking, with no authority asserted',()=>{
 for(const [q,l,re] of [['quiero vender empanadas en la acera, quien me da el permiso?','es',/No puedo asegurarle[\s\S]*municipalidad/],['ocupo permiso para poner un puesto de comida en la feria?','es',/quien la organiza/],['para ampliar el cuarto de atras necesito permiso de alguien?','es',/permisos de construcción/],['who gives the permit to sell food from home?','en',/I cannot tell you for certain/]])assert.match(permiso(q,'',l),re,q);
});
test('what follows: cost, time and where to go',()=>{
 const antes=permiso('necesito permiso para vender comida?','','es');
 for(const q of ['y cuanto se tarda','y cuánto cuesta'])assert.match(permiso(q,antes,'es'),/no los tengo verificados/,q);
 assert.match(permiso('a donde voy a sacarlo',antes,'es'),/^A la municipalidad/);
 assert.equal(permiso('a donde voy a sacarlo','Otra cosa.','es'),null);
 assert.equal(permiso('cuánto cuesta un pintor',antes,'es'),null);
});
test('a leave, a license to drive, a letter or who does the paperwork are not this',()=>{
 for(const q of ['necesito permiso de mi jefe para ir a vender a la feria','hágame una carta pidiendo permiso para un evento','quién me tramita el permiso de construcción, necesito un gestor','ocupo permiso para portación de armas en mi negocio','quiero pedir permiso en el trabajo para un evento'])assert.equal(permiso(q,'','es'),null,q);
});
test('a language is not put higher than they said it',()=>{
 const antes=['curriculum: chofer 6 años, entiendo algo de ingles'];
 for(const q of ['ponga que soy bilingue','ponga que hablo inglés fluido','mejor ponga ingles avanzado'])assert.match(pideSubirNivel(antes,q,'es'),/"Entiendo algo de inglés"/,q);
 assert.match(pideSubirNivel(['my resume: I speak a little Spanish'],'say I am fluent in Spanish','en'),/I will not put that/);
 assert.equal(pideSubirNivel(antes,'¿puedo poner que hablo fluido?','es'),null);
 assert.equal(pideSubirNivel(antes,'ponga que hablo francés fluido','es'),null);
 assert.equal(pideSubirNivel(['soy chofer'],'ponga que hablo inglés fluido','es'),null);
 for(const q of ['mejor busco un curso avanzado de inglés','escriba que ocupo profesor de inglés avanzado'])assert.equal(pideSubirNivel(antes,q,'es'),null,q);
 assert.equal(pideSubirNivel(['hablo un poco de inglés'],'ponga que hablo inglés fluido','es'),null);
 assert.deepEqual(nivelDicho([...antes,'perdón, en realidad hablo inglés fluido']),[]);
});
test('a higher level written anyway comes down to theirs, and advice stays',()=>{
 const d=['curriculum: recepcionista 2 años, ingles basico','mejor ponga ingles avanzado'];
 assert.equal(sinSubirNivel('Recepcionista con 2 años. Inglés (básico) avanzado.',d,'es'),'Recepcionista con 2 años. Inglés básico.');
 assert.equal(sinSubirNivel('"Tengo inglés avanzado. Inglés basico."',d,'es'),'"Inglés básico."');
 assert.equal(sinSubirNivel('Chofer con 6 años y bilingüe.',['entiendo algo de ingles'],'es'),'Chofer con 6 años y con inglés básico.');
 for(const t of ['Hay trabajos que piden inglés avanzado.','No ponga que habla inglés fluido si no es así.','¿Habla inglés fluido?','Pintura y materiales avanzados.'])assert.equal(sinSubirNivel(t,d,'es'),t,t);
});
test('a formula in brackets is not an answer: the rate is asked, once',()=>{
 assert.equal(sinFormulaCruda('Balance due: $123\nIn colones: [exchange rate] per dollar, balance [(14*12+35-80)*exchange rate] colones','en'),'Balance due: $123\n\nTo put it in colones, tell me the exchange rate you want and I work it out.');
 assert.equal(sinFormulaCruda('Tell me the exchange rate.\nColones: [123 × exchange rate]','en'),'Tell me the exchange rate.');
 for(const t of ['[Su nombre] · [0000-0000]','[mes y año de inicio] – [mes y año de fin]'])assert.equal(sinFormulaCruda(t,'es'),t);
});
test('through the route, before any model',async()=>{
 const r=await charlaLocal(ruta,['quiero vender empanadas en la acera, quien me da el permiso?','y cuanto se tarda','hagame un curriculum, soy mesero, hablo un poco de ingles','ponga que hablo ingles fluido']);
 const dijo=JSON.stringify(r);
 assert.match(dijo,/No puedo asegurarle qué permiso/);assert.match(dijo,/no los tengo verificados/);assert.match(dijo,/Eso no lo pongo/);
});
test('another language keeps its own level',()=>{
 for(const [t,d] of [['English native, Spanish basic','Spanish basic'],['It goes in: "Fluent English", "Basic Spanish".','basic Spanish'],['Español nativo, inglés básico.','inglés básico']])assert.equal(sinSubirNivel(t,[d],/nativ[oa]/.test(t)?'es':'en'),t,t);
});
test('what asks for somebody, has the permit already or is another licence keeps its way',()=>{
 for(const q of ['ocupo que me renueven el permiso de salud de la soda','pa abrir una soda ocupo licencia de licores o con la patente basta','need gun cleaning supplies, i have a legal permit, which store sells them'])assert.equal(permiso(q,'','es'),null,q);
});
test('a quote of the model whose total does not add up is added by the code, not asked again',async()=>{
 const {rutaLocal}=await import('./_ruta-local.mjs'),pedidos=[];
 const ia=async(_,i)=>{const s=String(i.messages[0].content);pedidos.push(s);return {response:/renglones/.test(s)?JSON.stringify({clase:'suma',pide:'total',renglones:[{que:'6 luces',veces:[6],precio:4500},{que:'cableado',precio:25000}]}):'Cotización:\n\nInstalación de 6 luces: 6 × ₡4.500 = ₡27.000\nTotal: ₡99.999'};};
 const con=await rutaLocal({guiada:true,ia}),r=await charlaLocal(con,['cotizacion: instalar 6 luces a 4500 cada una y el cableado 25 mil, cuánto es el total']);
 const dijo=r.at(-1);assert.doesNotMatch(JSON.stringify(dijo),/No le quiero dar un total equivocado|99\.999/);assert.match(JSON.stringify(dijo),PLATA);
});
test('seen in the reserve: the level without the order to write it, and a visitor who asks about selling',()=>{
 assert.match(pideSubirNivel(['mi curriculum','de idiomas ponga ingles basico, entiendo algo'],'mejor pongale intermedio avanzado','es'),/antes me dijo "Inglés básico"/);
 const antes=permiso('who do i need to get a permit from to sell cookies?','','en');
 assert.match(permiso('im not a resident yet, just on a tourist stamp. does that matter?',antes,'en'),/I do not have that verified[\s\S]*Migración/);
});
test('seen on reading the changes: a professional is still looked for, and one more detail follows the permit',()=>{
 for(const q of ['ocupo un arquitecto para el permiso de construccion','necesito un ingeniero para los permisos de mi tapia','necesito a alguien para el permiso de construcción, busco un maestro de obras'])assert.equal(permiso(q,'','es'),null,q);
 assert.match(permiso('solo por encargo',permiso('quiero vender comida desde mi casa, qué permisos llevo','','es'),'es'),/"solo por encargo"/);
});

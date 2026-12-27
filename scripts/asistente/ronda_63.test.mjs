// node --test scripts/asistente/ronda_63.test.mjs
// Round 63, the price guides: the jobs that are new or now have a typical price are found by the words people use, and the facts that no page confirmed are gone.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');const ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model in this test');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs');
const van=async casos=>{for(const [l,t,re,no] of casos){const x=(await charla(ruta,t,l)).at(-1).texto;assert.match(x,re,t.join(' | '));if(no)assert.doesNotMatch(x,no,t.join(' | '));}};

test('each question gets its own job of the guide',()=>van([
 ['es',['cuanto cuesta una terapia de pareja'],/terapia de pareja: .*típico.*fuentes/,/individual/],
 ['en',['how much is couples therapy'],/Couples therapy session: .*typical/,/Individual/],
 ['es',['cuanto cuestan las pestañas pelo a pelo'],/clásicas, pelo a pelo: .*típico/],
 ['en',['how much are lash extensions'],/Lash extensions, classic .*typical/],
 ['es',['cuanto cuestan las uñas gel x'],/Gel X, juego nuevo: .*típico/,/sin esmaltado/],
 ['en',['how much are gel x nails'],/Gel X nail extensions.*typical/,/without gel/],
 ['es',['cuanto cuestan unas uñas acrilicas'],/* Six sources since round 72. */ /Uñas acrílicas, juego nuevo: .*típico.*6 fuentes/],
 ['es',['cuanto cuesta un drenaje linfatico'],/drenaje linfático, 1 hora: .*típico/],
 ['es',['cuanto cuesta hacer una sociedad'],/Constituir una sociedad, costo total: .*típico/],
 ['es',['cuanto cuesta una tutoria'],/* Three sources since round 84. */ /Tutoría académica por hora: .*3 precios publicados/],
 ['es',['cuanto cobran por hora de tutoria'],/3 precios publicados de "Tutoría académica por hora"/],
]));
test('a low and a high that are the same amount have nothing between them',()=>van([
 ['es',['cuanto cuesta un tratamiento de nervio de una muela'],/₡150\.000 por trabajo \(5 fuentes\)\nLa mayoría publica ese monto/,/entre esos montos/],
]));
test('what was not confirmed is not said',()=>van([
 ['es',['mi vecino pone musica a todo volumen'],/Ministerio de Salud/,/Área Rectora/],
 ['es',['mi hija quiere estudiar enfermeria','no podemos pagar'],/Universidad de Costa Rica.*CONAPE/,/Las universidades públicas/],
 ['es',['ayudeme con el curriculum','no me acuerdo de las fechas'],/No invente una fecha/,/Caja/],
]));

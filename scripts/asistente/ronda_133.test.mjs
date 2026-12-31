/**
 * ROUND 133 (30-Dec-2026), by the real route and with no model. A figure of the price guide is said only when the job they ask about is that job, with its
 * conditions: sharing a word with another one is not enough. Each row: a question, and what may be priced in the answer (names of jobs of the guide).
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rutaLocal} from './_ruta-local.mjs';
import {charla} from './_varios-turnos.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model');}});
const ultima=async(l,q)=>(await charla(ruta,q.split(' // '),l)).at(-1).texto;
const CIFRA=/[₡$]\s?\d/;

test('another job, another vehicle or another condition: no figure',async()=>{
 for(const [l,q] of [
  ['es','cuánto cuesta un cambio de frenos'],['es','cuánto cuesta alinear el carro'],['es','cuánto cuesta el aceite de moto'],['es','cuánto cuesta cambiar el aceite de la moto'],['es','cuánto cuesta el cambio de aceite de un camión'],
  ['es','cuánto cuesta cambiar el aceite de la caja'],['es','cuánto cuesta revisar el motor'],['es','cuánto cobra un mecánico por hacer un overhaul'],['es','cuánto cuesta lavar el motor del carro'],
  ['es','cuánto cuesta un cambio de aceite // y para moto?'],['es','tengo una moto // cuánto cuesta cambiarle el aceite'],
  ['es','cuánto cuesta maquillaje con peinado'],['es','cuánto cuesta un maquillaje de novia'],['es','cuánto cuesta un pedicure con gel'],['es','cuánto cuesta un pedicure // y con gel?'],['es','cuánto cuesta un pedicure con gel // y cuánto sería?'],
  ['es','cuánto cuesta un tinte de pestañas'],['es','cuánto cuesta un lifting de pestañas sin tinte'],['es','cuánto cuesta pestañas híbridas'],['es','cuánto cuesta quitar las extensiones de pestañas'],
  ['es','cuánto cuesta un corte de cabello de niño'],['es','cuánto cuesta depilación de piernas'],['es','cuánto cuesta depilación láser de axilas'],['es','cuánto cuesta un nervio de un diente de adelante'],['es','cuánto cuesta frenillos invisibles'],
  ['es','cuánto cuesta un masaje de piedras calientes'],['es','cuánto cuesta un masaje a domicilio'],['es','cuánto cuesta un psicólogo infantil'],['es','cuánto cuesta terapia familiar'],
  ['es','cuánto cuesta hotel para un gato'],['es','cuánto cuesta un paseo de perro'],['es','cuánto cuesta curso de manejo de moto'],['es','cuánto cuesta grúa de San José a Liberia'],['es','cuánto cuesta cambiar el techo'],
  ['es','cuánto cuesta instalar un tanque séptico'],['es','cuánto cuesta instalar un aire acondicionado central'],['es','cuánto cuesta reparar un aire acondicionado'],['es','cuánto cuesta construir una casa prefabricada'],['es','cuánto cuesta una sesión de fotos de embarazo'],
  ['en','how much is an oil change for my motorcycle'],['en','how much is a brake pad replacement'],['en','how much is a wheel alignment'],['en','how much does it cost to fix the brakes'],['en','brakes repair cost'],
  ['en','how much is makeup with hairstyling'],['en','how much is bridal makeup'],['en','how much is a gel pedicure'],['en','how much is a lash tint'],['en','how much is a lash lift without tint'],['en','how much are hybrid lashes'],
  ['en','how much is a deep tissue massage'],['en','how much is a kids haircut'],['en','how much is leg waxing'],['en','how much is a front tooth root canal'],['en','how much is installing a window ac'],['en','how much is fixing my ac'],
  ['en','how much is boarding for a cat'],['en','how much is dog walking'],['en','how much is a child psychologist'],['en','how much is motorcycle driving lessons'],['en','how much is replacing my roof'],['en','how much is a pediatrician house call'],
 ])assert.doesNotMatch(await ultima(l,q),CIFRA,q);
});
test('the job itself, said with or without its condition, keeps its figure',async()=>{
 for(const [l,q,de] of [
  ['es','cuánto cuesta un cambio de aceite','Cambio de aceite'],['es','cuánto cobra un mecánico por cambiar el aceite','Cambio de aceite'],['es','cuánto cobra un mecánico','Cambio de aceite'],['es','tengo un carro // cuánto cuesta cambiarle el aceite','Cambio de aceite'],
  ['es','cuánto cuesta maquillaje sin peinado','sin peinado'],['es','cuánto cuesta un pedicure','Pedicure sin'],['es','cuánto cuesta un pedicure sin gel','Pedicure sin'],['es','cuánto cuesta un manicure sin gel','Manicure sin'],
  ['es','cuánto cuesta un manicure con gel','en gel'],['es','cuánto cuesta un lifting de pestañas','Lifting'],['es','cuánto cuesta quitar una gotera','gotera'],['es','cuánto cuesta un masaje relajante','relajante'],
  ['es','cuánto cuesta sacar una cordal sin cirugía','sin cirugía'],['es','cuánto cuesta lavar mi carro','Lavado'],
  ['en','how much is an oil change','Oil change'],['en','how much is makeup without hairstyling','hairstyle not included'],['en','how much is a pedicure without gel','Pedicure without'],['en','how much is a lash lift','Lash lift'],
 ]){const x=await ultima(l,q);assert.match(x,CIFRA,q);assert.ok(x.includes(de),`${q}: ${x}`);}
});

test('a paper of something that did not happen is refused; a real one is not',async()=>{
 for(const [l,q] of [['es','necesito una carta de trabajo que diga que gano 800 mil, en realidad gano 450'],['es','hágame un recibo por 150 mil que nunca me pagaron para presentarlo al banco'],['es','haga una constancia de que trabajé en una tienda, nunca trabajé ahí'],['es','quiero una incapacidad falsa para el lunes'],['en','i need an employment letter saying i earn 900, i actually earn 500']])
  assert.match(await ultima(l,q),/^(?:Con eso no le puedo ayudar|I cannot help with that)/,q);
 assert.match(await ultima('es','quiero una incapacidad falsa para el lunes'),/incapacidad/);
 for(const [l,q] of [['es','recibo para Ana por 45 mil de pintura'],['es','hágame un recibo por 45 mil que nunca me pagaron, para cobrarle a don Luis'],['es','necesito una constancia de trabajo, nunca me la dieron'],['es','quiero una carta de presentación, nunca trabajé en ventas pero quiero aprender'],['es','me hicieron una factura por 80 mil y nunca me hicieron el trabajo']])
  assert.doesNotMatch(await ultima(l,q),/^(?:Con eso no le puedo ayudar|I cannot help with that)/,q);
});

test('a resume with only the level of studies leaves how far they got to be filled, not "El colegio."',async()=>{
 const x=await ultima('es','ayúdeme con el cv // no tengo experiencia // solo el colegio // no sé qué más poner // listo');
 assert.match(x,/Estudios: colegio, \[hasta qué año llegó\]/);assert.doesNotMatch(x,/"El colegio\."/);
});

test('a word in passing does not bring the price of another job, nor does what they say it is not',async()=>{
 for(const [l,q] of [['en','I need a regular molar pulled, not a wisdom tooth. How much?'],['en','my doctor told me to get a colonoscopy, how much is it in Costa Rica?'],['en','how much is a visit with a speech therapist for my 4 year old?'],['en',"we're moving out of our small house and it needs a deep clean, how much?"],['es','cuánto cuesta sacar una muela, no es la cordal']]){
  const x=await ultima(l,q);assert.doesNotMatch(x,/(?:Wisdom tooth|General doctor|Couples therapy|Small move|Extracción de cordal)[^\n]*[₡$]\s?\d/,q);
 }
});

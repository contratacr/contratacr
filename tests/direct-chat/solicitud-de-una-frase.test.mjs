import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

// «server-only» only guards the client bundle: here it is empty.
const soloServidor = { name: 'solo-servidor', setup: (b) => { b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'x', namespace: 'vacio' })); b.onLoad({ filter: /.*/, namespace: 'vacio' }, () => ({ contents: '' })); } };
const cargar = async (entrada) => {
  const { outputFiles } = await build({ entryPoints: [entrada], bundle: true, write: false, format: 'esm', platform: 'node', alias: { '@': `${process.cwd()}/src` }, logLevel: 'error', plugins: [soloServidor], banner: { js: "import{createRequire}from'node:module';const require=createRequire(process.cwd()+'/x.js');" } });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
};
const { leerFrase } = await cargar('src/lib/solicitudes/de-una-frase.ts');
const t = await cargar('src/lib/solicitudes/texto-del-pedido.ts');
const nada = { categoryId: '', provinciaId: '', cantonId: '' };

test('frases en español: servicio y cantón', () => {
  assert.deepEqual(leerFrase('Busco quien repare lavadora a domicilio en Grecia', 'es'), { categoryId: 'reparacion_electrodomesticos', provinciaId: 'al', cantonId: 'al-gr' });
  assert.deepEqual(leerFrase('necesito un electricista en San Pedro', 'es'), { categoryId: 'electricidad', provinciaId: 'sj', cantonId: 'sj-mu' });
  assert.deepEqual(leerFrase('quien pinta casas en Barva de Heredia', 'es'), { categoryId: 'pintura', provinciaId: 'he', cantonId: 'he-ba' });
});

test('frases en inglés', () => {
  assert.deepEqual(leerFrase('I need someone to fix my washing machine in Grecia', 'en'), { categoryId: 'reparacion_electrodomesticos', provinciaId: 'al', cantonId: 'al-gr' });
  assert.deepEqual(leerFrase('I need a plumber in Escazu', 'en'), { categoryId: 'plomeria', provinciaId: 'sj', cantonId: 'sj-es' });
  assert.equal(leerFrase('Any seamstress near the hospital?', 'en').categoryId, 'costura_y_arreglos_de_ropa');
});

test('lo que no se sabe no se inventa', () => {
  // «El hospital» no es un cantón, y «San Rafael» está en varios.
  assert.deepEqual(leerFrase('¿Alguna costurera cerca del hospital?', 'es'), { categoryId: 'costura_y_arreglos_de_ropa', provinciaId: '', cantonId: '' });
  assert.deepEqual(leerFrase('un plomero en San Rafael', 'es'), { categoryId: 'plomeria', provinciaId: '', cantonId: '' });
  for (const frase of ['hola', 'necesito ayuda', 'busco trabajo', '']) assert.deepEqual(leerFrase(frase, 'es'), nada, frase);
});

test('lo opcional va en renglones aparte y la frase queda tal cual', () => {
  assert.equal(t.unirPedido('  Arreglar un ruedo ', { aDomicilio: true, referencia: ' cerca del  hospital ' }, 'es'), 'Arreglar un ruedo\nA domicilio\nReferencia: cerca del hospital');
  assert.equal(t.unirPedido('Lavadora a domicilio', { aDomicilio: true }, 'es'), 'Lavadora a domicilio');
  assert.equal(t.unirPedido('', { referencia: 'by the park' }, 'en'), 'Landmark: by the park');
  assert.equal(t.unirPedido('Hola', {}, 'es'), 'Hola');
});

test('nada se corta: la frase y lo opcional caben juntos', () => {
  const opcionales = { aDomicilio: true, referencia: 'x'.repeat(t.REFERENCIA_MAX) };
  const frase = 'a'.repeat(t.espacioParaFrase('', opcionales, 'es'));
  assert.equal(t.unirPedido(frase, opcionales, 'es').length, t.PEDIDO_MAX);
  const larga = 'b'.repeat(250);
  const cabe = t.espacioParaReferencia(larga, false, 'es');
  assert.equal(t.unirPedido(larga, { referencia: 'x'.repeat(cabe) }, 'es').length, t.PEDIDO_MAX);
  assert.equal(t.espacioParaReferencia('c'.repeat(t.PEDIDO_MAX), false, 'es'), 0);
});

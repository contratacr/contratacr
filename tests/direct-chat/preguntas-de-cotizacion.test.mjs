import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const { outputFiles } = await build({ entryPoints: ['src/lib/projects/guided-questions.ts'], bundle: true, write: false, format: 'esm', alias: { '@': `${process.cwd()}/src` }, footer: { js: 'export { SETS as todos, SET_BY_CATEGORY as porServicio };' } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
const pregunta = (servicio, id) => m.guidedSetFor(servicio).questions.find((q) => q.id === id);

test('se marcan y desmarcan varias, en el orden de la lista', () => {
  const q = pregunta('plomeria', 'issue');
  let v = m.toggleOption(q, undefined, 'heater');
  v = m.toggleOption(q, v, 'leak');
  assert.equal(v, 'leak,heater');
  assert.equal(m.toggleOption(q, v, 'leak'), 'heater');
  assert.equal(m.toggleOption(q, 'heater', 'heater'), '');
  assert.deepEqual(m.missingGuidedAnswers('plomeria', { issue: '', area: 'kitchen', when: 'today' }), ['issue']);
});

test('una sola respuesta donde dos no tienen sentido', () => {
  assert.equal(m.toggleOption(pregunta('plomeria', 'when'), 'today', 'this_week'), 'this_week');
  assert.deepEqual(m.cleanGuidedAnswers('plomeria', { when: 'today,this_week' }), {});
  for (const set of Object.values(m.todos)) for (const q of set.questions)
    if (['when', 'budget', 'size', 'guests', 'quantity', 'units', 'place'].includes(q.id)) assert.ok(!q.multi, `${set.id}.${q.id}`);
});

test('las opciones que van solas quitan a las demás', () => {
  const ayuda = pregunta('mudanzas', 'help');
  assert.equal(m.toggleOption(ayuda, 'load,pack', 'transport'), 'transport');
  assert.equal(m.toggleOption(ayuda, 'transport', 'load'), 'load');
  assert.deepEqual(m.cleanGuidedAnswers('mudanzas', { help: 'transport,load' }), { help: 'transport' });
});

test('el servidor descarta lo desconocido y lo repetido, y acepta las respuestas de antes', () => {
  assert.deepEqual(m.cleanGuidedAnswers('plomeria', { issue: 'leak,nada,leak,heater' }), { issue: 'leak,heater' });
  assert.deepEqual(m.cleanGuidedAnswers('plomeria', { issue: 'leak' }), { issue: 'leak' });
});

test('se leen todas y el título queda corto', () => {
  const r = { issue: 'leak,heater', area: 'bathroom', when: 'today' };
  assert.equal(m.describeGuidedAnswers('plomeria', r)[0].value, 'Una fuga o goteo; Calentador o ducha eléctrica');
  assert.equal(m.titleFromAnswers('Plomería', 'plomeria', r), 'Plomería: una fuga o goteo y 1 más');
  assert.equal(m.titleFromAnswers('Plomería', 'plomeria', { ...r, issue: 'leak' }), 'Plomería: una fuga o goteo');
});

test('en toda categoría, con todo marcado, el mensaje de WhatsApp sale completo', () => {
  const vistos = new Set();
  for (const servicio of [...Object.keys(m.porServicio), '']) {
    const set = m.guidedSetFor(servicio);
    if (vistos.has(set.id)) continue;
    vistos.add(set.id);
    const todo = Object.fromEntries(set.questions.map((q) => [q.id, q.multi ? q.options.filter((o) => !q.alone.includes(o.id)).map((o) => o.id).join(',') : q.options[0].id]));
    assert.deepEqual(m.missingGuidedAnswers(servicio, m.cleanGuidedAnswers(servicio, todo)), [], set.id);
    for (const locale of ['es', 'en']) {
      const texto = m.quoteWhatsAppText({ recipientName: 'María Fernanda', serviceLabel: 'Servicio de prueba con nombre largo', categoryId: servicio, answers: todo, locale });
      assert.match(texto, locale === 'es' ? /empezar\?$/ : /start\?$/, `${set.id} ${locale}`);
    }
  }
  assert.equal(vistos.size, Object.keys(m.todos).length);
});

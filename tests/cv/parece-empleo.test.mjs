import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const code = ts.transpileModule(readFileSync('src/lib/solicitudes/parece-empleo.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const { pareceEmpleo } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

test('hiring language is detected', () => {
  for (const t of [
    'Estamos buscando Técnicos de Moldeo, nos gustaría que pueda unirse a nuestro equipo',
    'Se solicita personal para bodega en Heredia',
    'Vacante de electromecánico integral, enviar currículum al correo',
    'Se requiere electromecánico integral',
    'Se requiere electromecánico integral, salario según experiencia',
    'Tiempo completo, planilla de ley y aguinaldo',
    'Experiencia mínima de 2 años como encargado de estructuras',
  ]) assert.equal(pareceEmpleo(t), true, t);
});

test('real service requests are not flagged', () => {
  for (const t of [
    'Necesito que alguien repare una fuga de agua en mi casa en Alajuela',
    'Se requiere un electricista para cambiar el tablero de mi casa',
    'Busco quien pinte dos cuartos y la sala este fin de semana',
    'Necesito un técnico para reparar mi aire acondicionado',
    '',
    null,
    'vacío',
  ]) assert.equal(pareceEmpleo(t), false, String(t));
});

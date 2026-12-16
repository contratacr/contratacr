import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const code = ts.transpileModule(readFileSync('src/lib/jobs/empleador.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const { duenoDeEmpleo, estadoDeGuardado, estadoNuevoDeCliente, limpiarNombreEmpleador, limpiarWhatsapp, primero } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

test('a client job is owned by the employer profile account, a professional job by the professional account', () => {
  assert.deepEqual(duenoDeEmpleo({ professionals: { profile_id: 'u1' } }), { profileId: 'u1', tipo: 'profesional' });
  assert.deepEqual(duenoDeEmpleo({ professionals: null, employer_profiles: [{ profile_id: 'u2' }] }), { profileId: 'u2', tipo: 'cliente' });
  assert.deepEqual(duenoDeEmpleo({ professionals: [{ profile_id: 'u1' }], employer_profiles: null }), { profileId: 'u1', tipo: 'profesional' });
  assert.deepEqual(duenoDeEmpleo(null), { profileId: null, tipo: null });
  assert.equal(primero([]), null);
});
test('a client can never save a job as published unless a previous approval exists', () => {
  assert.equal(estadoNuevoDeCliente('published'), 'pending_review');
  assert.equal(estadoNuevoDeCliente('draft'), 'draft');
  assert.equal(estadoDeGuardado({ esCliente: true, pedido: 'published', anterior: null }), 'pending_review');
  assert.equal(estadoDeGuardado({ esCliente: true, pedido: 'published', anterior: { status: 'pending_review', approved_at: null } }), 'pending_review');
  assert.equal(estadoDeGuardado({ esCliente: true, pedido: 'published', anterior: { status: 'closed', approved_at: null } }), 'pending_review');
  assert.equal(estadoDeGuardado({ esCliente: true, pedido: 'published', anterior: { status: 'pending_review', approved_at: '2026-12-16T00:00:00Z' } }), 'pending_review');
  assert.equal(estadoDeGuardado({ esCliente: true, pedido: 'published', anterior: { status: 'paused', approved_at: '2026-12-16T00:00:00Z' } }), 'published');
  assert.equal(estadoDeGuardado({ esCliente: true, pedido: 'closed', anterior: { status: 'published', approved_at: '2026-12-16T00:00:00Z' } }), 'closed');
});
test('a verified or any professional is not affected: the requested status is kept', () => {
  for (const pedido of ['published', 'paused', 'closed', 'draft']) assert.equal(estadoDeGuardado({ esCliente: false, pedido }), pedido);
  assert.equal(estadoDeGuardado({ esCliente: false, pedido: 'nope' }), 'closed');
});
test('employer name and whatsapp are cleaned like the rest of the job form', () => {
  assert.equal(limpiarNombreEmpleador('  Taller   La Ceiba '), 'Taller La Ceiba');
  assert.equal(limpiarNombreEmpleador('A'), null);
  assert.equal(limpiarNombreEmpleador('x'.repeat(121)), null);
  assert.equal(limpiarNombreEmpleador(5), null);
  assert.equal(limpiarWhatsapp('(506) 8888-1234'), '50688881234');
  assert.equal(limpiarWhatsapp(''), null);
});
test('migration 775 keeps the safety rails in the database', () => {
  const sql = readFileSync('supabase/migrations/775_empleos_de_clientes.sql', 'utf8');
  assert.match(sql, /check \(\(employer_id is null\) <> \(employer_profile_id is null\)\)/);
  assert.match(sql, /status in \('draft','published','paused','closed','pending_review'\)/);
  assert.match(sql, /with check \(status in \('draft','pending_review'\) and public\.is_my_employer_profile\(employer_profile_id\)\)/);
  assert.match(sql, /create trigger enforce_client_job_review before insert or update on public\.job_posts/);
  assert.match(sql, /revoke all on public\.employer_profiles from public, anon, authenticated;/);
  assert.doesNotMatch(sql, /grant select \([^)]*whatsapp/);
});

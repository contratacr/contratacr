import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const code = ts.transpileModule(readFileSync('src/lib/admin/project-to-job.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const { planProjectToJob, mapJobCategory, findConvertedJob, cleanContactWhatsapp } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

const project = (over = {}) => ({ id: 'p1', title: 'Encargado de Estructuras', description: 'Buscamos encargado de estructuras con experiencia en obra gris y acabados, tiempo completo.', status: 'open', category_id: 'construccion', client_phone_snapshot: '+506 8888-1234', accepted_professional_id: null, ...over });
const plan = (over = {}, extra = {}) => planProjectToJob({ project: project(over), employerId: 'e1', projectLocationLabel: 'Atenas, Alajuela', ...extra });

test('maps the text, owner, category, location and safe defaults', () => {
  const r = plan();
  assert.equal(r.ok, true);
  assert.equal(r.job.employer_id, 'e1');
  assert.equal(r.job.title, 'Encargado de Estructuras');
  assert.equal(r.job.description, project().description);
  assert.equal(r.job.service_category_id, 'construccion');
  assert.equal(r.job.location_label, 'Atenas, Alajuela');
  assert.equal(r.job.status, 'published');
  assert.equal(r.job.show_salary, false);
  assert.equal(r.job.salary_min, null);
  assert.equal(r.job.contact_whatsapp, '+50688881234');
  assert.deepEqual([r.job.employment_type, r.job.experience_level, r.job.workplace_type, r.job.openings], ['full_time', 'any', 'onsite', 1]);
});
test('refuses solicitudes that are not open or already have a professional', () => {
  assert.equal(plan({ status: 'cancelled' }).code, 'project_not_open');
  assert.equal(plan({ accepted_professional_id: 'x' }).code, 'project_has_professional');
});
test('applies the same limits as POST /api/jobs/posts', () => {
  assert.equal(plan({ description: 'Muy corta' }).code, 'bad_description');
  assert.equal(plan({ title: 'ab' }).code, 'bad_title');
  assert.equal(plan({ title: 'x'.repeat(121) }).code, 'bad_title');
  assert.equal(plan({ description: 'Muy corta' }, { overrides: { description: 'Descripción completa del puesto con más de treinta caracteres.' } }).ok, true);
});
test('category mapping: same ids pass, otro/none become null, override wins, junk is rejected', () => {
  assert.deepEqual(mapJobCategory('electricidad', undefined).id, 'electricidad');
  assert.equal(mapJobCategory('otro', undefined).id, null);
  assert.equal(mapJobCategory(null, undefined).id, null);
  assert.equal(mapJobCategory('electricidad', 'mecanica').id, 'mecanica');
  assert.equal(mapJobCategory('electricidad', null).id, null);
  assert.equal(mapJobCategory('x', 'Bad Id!').ok, false);
  assert.equal(plan({}, { overrides: { serviceCategoryId: '../x' } }).code, 'bad_category');
});
test('location is required unless remote; override wins; invalid options are rejected', () => {
  assert.equal(plan({}, { projectLocationLabel: null }).code, 'missing_location');
  const remote = plan({}, { projectLocationLabel: null, overrides: { workplaceType: 'remote' } });
  assert.equal(remote.ok, true); assert.equal(remote.job.location_label, null);
  assert.equal(plan({}, { projectLocationLabel: null, overrides: { locationLabel: 'Grecia, Alajuela' } }).job.location_label, 'Grecia, Alajuela');
  assert.equal(plan({}, { overrides: { employmentType: 'x' } }).code, 'bad_employment_type');
  assert.equal(plan({}, { overrides: { openings: 0 } }).code, 'bad_openings');
});
test('whatsapp is sanitised like the job form', () => {
  assert.equal(cleanContactWhatsapp(null), null);
  assert.equal(cleanContactWhatsapp('(506) 8888 1234'), '50688881234');
});
test('an already converted job is recognised by owner, text and creation date', () => {
  const job = plan().job;
  const row = (over) => ({ id: 'j1', employer_id: 'e1', title: job.title, description: job.description, created_at: '2026-12-16T10:00:00Z', ...over });
  assert.equal(findConvertedJob(job, '2026-12-15T10:00:00Z', [row({})]).id, 'j1');
  assert.equal(findConvertedJob(job, '2026-12-15T10:00:00Z', [row({ employer_id: 'e2' })]), null);
  assert.equal(findConvertedJob(job, '2026-12-15T10:00:00Z', [row({ title: 'Otro' })]), null);
  assert.equal(findConvertedJob(job, '2026-12-17T10:00:00Z', [row({})]), null);
  assert.equal(findConvertedJob(job, '2026-12-15T10:00:00Z', [row({ id: 'j2', created_at: '2026-12-16T12:00:00Z' }), row({})]).id, 'j1');
});

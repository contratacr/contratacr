// «Mi negocio» › Citas: a conflict says what happened, in both languages, and the clock reads AM/PM in English.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const read=file=>fs.readFileSync(file,'utf8');

test('an overlapping appointment has its own message, translated',()=>{
 const route=read('src/app/api/pro/agenda/route.ts'),english=JSON.parse(read('src/lib/pro/api-error-en.json'));
 for(const text of ['Ya tiene una cita en ese horario. Elija otra hora.','Ese horario ya está agregado. Elija otra hora.','Revise el horario, el cliente y la cotización.']){
  assert.ok(route.includes(text),text);assert.ok(english[text],'English for: '+text);
 }
 assert.match(route,/'Overlapping appointment'/);
});
test('hours are written in one helper: «p. m.» only beside its English',()=>{
 for(const name of fs.readdirSync('src/components/pro').filter(file=>file.endsWith('.tsx'))){
  const code=read(path.join('src/components/pro',name)).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm,'');
  for(const line of code.split('\n'))if(/label:'[ap]\. m\.'|\?'p\. m\.':'a\. m\.'/.test(line))assert.fail(name+': '+line.trim().slice(0,120));
 }
});

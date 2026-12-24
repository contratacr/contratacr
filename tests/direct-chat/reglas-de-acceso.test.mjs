// Small server rules with no database: who reaches a request, where the e-mail links point, exact matches in a pattern
// and which rate limit buckets stop when their counter is not available.
import test from 'node:test';
import assert from 'node:assert/strict';
import {professionalReachesProject} from '../../src/lib/projects/project-access.ts';
import {linkOrigin} from '../../src/lib/auth/link-origin.ts';
import {escapeLike,hasPatternStar} from '../../src/lib/text/escape-like.ts';

const PRO='pro-1',OTHER='pro-2';
const project=(p={})=>({status:'open',targetProfessionalId:null,acceptedProfessionalId:null,onBoard:true,...p});

test('a professional reaches an open request of the board, one sent to them and one where they were chosen',()=>{
 assert.equal(professionalReachesProject(project(),PRO,false),true);
 assert.equal(professionalReachesProject(project({onBoard:false,targetProfessionalId:PRO}),PRO,false),true);
 assert.equal(professionalReachesProject(project({status:'in_progress',onBoard:false,acceptedProfessionalId:PRO}),PRO,false),true);
 assert.equal(professionalReachesProject(project({status:'completed',acceptedProfessionalId:PRO,targetProfessionalId:OTHER}),PRO,false),true);
});
test('the id alone is not enough: private, closed or sent to somebody else',()=>{
 assert.equal(professionalReachesProject(project({onBoard:false}),PRO,false),false,'open but not on the board');
 assert.equal(professionalReachesProject(project({status:'cancelled'}),PRO,false),false,'closed');
 assert.equal(professionalReachesProject(project({status:'in_progress',acceptedProfessionalId:OTHER}),PRO,false),false,'somebody else was chosen');
 assert.equal(professionalReachesProject(project({targetProfessionalId:OTHER}),PRO,false),false);
 assert.equal(professionalReachesProject(project({targetProfessionalId:OTHER}),PRO,true),false,'sent to another professional, even with a conversation');
 assert.equal(professionalReachesProject(project({status:'cancelled',targetProfessionalId:PRO}),PRO,false),false,'sent to them, closed and nothing in common');
 assert.equal(professionalReachesProject(project(),'',true),false);
});
test('what the two already share keeps working after the request closes',()=>{
 assert.equal(professionalReachesProject(project({status:'cancelled',onBoard:false}),PRO,true),true);
 assert.equal(professionalReachesProject(project({status:'in_progress',acceptedProfessionalId:OTHER}),PRO,true),true);
 assert.equal(professionalReachesProject(project({status:'cancelled',targetProfessionalId:PRO}),PRO,true),true);
});

test('links in e-mails use the configured address, whatever the request says',()=>{
 assert.equal(linkOrigin({configured:'https://contratacr.com/',seen:'https://otro.example'}),'https://contratacr.com');
 assert.equal(linkOrigin({configured:'https://prueba.contratacr.com',seen:'https://contratacr.com'}),'https://prueba.contratacr.com');
 assert.equal(linkOrigin({configured:'https://contratacr.com',seen:'http://localhost:3000'}),'https://contratacr.com','a local host is only believed in development');
 assert.equal(linkOrigin({configured:'https://contratacr.com',seen:'http://localhost:3000',development:true}),'http://localhost:3000');
 assert.equal(linkOrigin({configured:'https://contratacr.com',seen:'https://otro.example',development:true}),'https://contratacr.com');
});
test('without configuration only the own hosts are accepted',()=>{
 assert.equal(linkOrigin({seen:'https://prueba.contratacr.com'}),'https://prueba.contratacr.com');
 assert.equal(linkOrigin({seen:'http://prueba.contratacr.com'}),'https://contratacr.com');
 assert.equal(linkOrigin({seen:'https://contratacr.com.otro.example'}),'https://contratacr.com');
 assert.equal(linkOrigin({seen:'https://otro.example'}),'https://contratacr.com');
 assert.equal(linkOrigin({configured:'javascript:alert(1)',seen:'nada'}),'https://contratacr.com');
 assert.equal(linkOrigin({seen:'http://127.0.0.1:3185'}),'http://127.0.0.1:3185');
});

test('a value in a pattern matches only itself',()=>{
 assert.equal(escapeLike('ana_mora%@correo.com'),'ana\\_mora\\%@correo.com');
 assert.equal(escapeLike('a\\b'),'a\\\\b');
 assert.equal(escapeLike('ana@correo.com'),'ana@correo.com');
 assert.equal(hasPatternStar('a*@correo.com'),true);
 assert.equal(hasPatternStar('ana@correo.com'),false);
});

// Migration 802: the browser roles read named columns of these two tables, so a `select("*")` with a session fails for
// everybody. No file asks for every column, with any client: the lists live in src/lib/marketplace/publication-columns.ts.
test('jobs and promotions are always read with named columns',async()=>{
 const {readdirSync,readFileSync}=await import('node:fs');
 const {OFFER_COLUMNS,JOB_COLUMNS,JOB_CLIENT_EMPLOYER_COLUMNS}=await import('../../src/lib/marketplace/publication-columns.ts');
 const files=readdirSync('src',{recursive:true,withFileTypes:true}).filter(f=>f.isFile()&&/\.tsx?$/.test(f.name)).map(f=>`${f.parentPath}/${f.name}`);
 const found=[];
 for(const file of files){
  const text=readFileSync(file,'utf8');
  for(const m of text.matchAll(/\.from\((?:"|')(job_posts|professional_offers)(?:"|')\)/g)){
   const next=text.slice(m.index+m[0].length,m.index+m[0].length+400),select=/^\s*\.select\(\s*(?:\(?[^"'`]*)?(["'`])(\s*\*)/.exec(next);
   if(select)found.push(`${file}: ${m[1]}`);
  }
 }
 assert.deepEqual(found,[]);
 for(const list of [OFFER_COLUMNS,JOB_COLUMNS,JOB_CLIENT_EMPLOYER_COLUMNS]){
  assert.ok(!/contact_whatsapp|\*/.test(list));
 }
 const migration=readFileSync('docs/infra/por-aplicar/802_publication_contact_column.sql','utf8');
 assert.match(migration,/revoke select on table public\.%I from public, anon, authenticated/);
 assert.doesNotMatch(migration,/revoke (insert|update|all)/i,'writing the number stays as it was');
});

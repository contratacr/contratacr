// The guards and the hands of the rehearsal of "Administrar mi negocio" (ensayo-negocio-local.mjs): only the database of this computer, one conversation with it, and the
// client that the transfer asks. Nothing here reads a key.
import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';

export const CONTAINER='supabase_db_contratacr-local', GATE='supabase_kong_contratacr-local';
/** The address of the local Supabase, or it says no: `localhost`, another port, a tunnel or a hosted one are not it. */
export function onlyHere(address) {
 let url; try { url=new URL(address); } catch { throw new Error('Se niega: la dirección no es válida.'); }
 if (url.protocol!=='http:'||url.hostname!=='127.0.0.1'||url.port!=='54321'||url.username||url.password) throw new Error('Se niega: solo con http://127.0.0.1:54321, la base de esta computadora.');
 return url.origin;
}
/** Docker is the one of this computer, and that container is the one behind the address. */
export function onlyThisDocker(run=(...args)=>execFileSync('docker',args,{encoding:'utf8'}).trim(), env=process.env) {
 if (env.DOCKER_HOST&&!env.DOCKER_HOST.startsWith('unix://')) throw new Error('Se niega: Docker está en otra computadora.');
 if (!run('context','inspect','--format','{{.Endpoints.docker.Host}}').startsWith('unix://')) throw new Error('Se niega: Docker está en otra computadora.');
 if (!run('port',GATE,'8000/tcp').split('\n').some(l=>/:54321$/.test(l.trim()))) throw new Error('Se niega: esa dirección no es la de la base local.');
 if (run('inspect','--format','{{.State.Running}}',CONTAINER)!=='true') throw new Error('La base local no está encendida.');
}

const quote=v=>`'${v.replace(/'/g,"''")}'`, UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A value inside the text. A list of ids is a list of the database; any other list or object is JSON. */
export function literal(v) {
 if (v===null||v===undefined) return 'null'; if (typeof v==='number'||typeof v==='boolean') return typeof v==='number'?quote(String(v)):String(v);
 if (typeof v==='string') return quote(v);
 return Array.isArray(v)&&v.every(x=>typeof x==='string'&&UUID.test(x))?quote(`{${v.join(',')}}`):quote(JSON.stringify(v));
}
/** One conversation with that database: `q` gives rows, `run` runs a whole text. */
export function conversation() {
 const child=spawn('docker',['exec','-i',CONTAINER,'sh','-c','psql -X -qAt -U postgres -d postgres -v VERBOSITY=verbose 2>&1'],{stdio:['pipe','pipe','inherit']});
 let heard='', waiting=null, last=Promise.resolve(); child.stdout.setEncoding('utf8');
 child.stdout.on('data',t=>{heard+=t; if (waiting&&heard.includes(waiting.mark)) { const [said]=heard.split(waiting.mark),{done}=waiting; heard=''; waiting=null; done(said.trim()); }});
 child.on('exit',()=>waiting?.lost(new Error('La base local se cortó.')));
 const run=text=>{ const next=last.then(()=>new Promise((done,lost)=>{ const mark=`FIN_${randomUUID()}`; waiting={mark,done,lost}; child.stdin.write(`${text}\n;\n\\echo ${mark}\n`); })).then(said=>{
  const e=/^ERROR:\s+([0-9A-Z]{5}): (.*)$/m.exec(said); if (!e) return said;
  throw Object.assign(new Error(e[2]),{code:e[1],hint:/^HINT:\s+(.*)$/m.exec(said)?.[1],detail:/^DETAIL:\s+(.*)$/m.exec(said)?.[1]}); }); last=next.catch(()=>{}); return next; };
 const q=async(text,values=[])=>JSON.parse(await run(`with t as (${text.replace(/\$(\d+)/g,(_,n)=>literal(values[n-1]))}) select coalesce(json_agg(to_json(t)),'[]') from t`));
 return {run,q,first:run('set client_min_messages=error'),stop:()=>{child.stdin.end(); child.kill();}};
}
/** What the transfer asks of the client of the database: rows by equality, in order and by pages. It only reads. */
export const reader=q=>({from(table) {
 assert.match(table,/^[a-z_0-9]+$/); let columns='*', where=[], order=[], end=''; const values=[], put=v=>`$${values.push(v)}`;
 const go=async()=>{ try { return {data:(await q(`select ${columns} from public.${table}${where.length?` where ${where.join(' and ')}`:''}${order.length?` order by ${order.join(',')}`:''}${end}`,values)),error:null}; } catch(e) { return {data:null,error:{code:e.code,message:e.message}}; } };
 const b={select(c){columns=c;return b;},eq(k,v){where.push(`"${k}"=${put(v)}`);return b;},neq(k,v){where.push(`"${k}"<>${put(v)}`);return b;},in(k,all){where.push(`"${k}"::text=any(array(select jsonb_array_elements_text(${put(JSON.stringify(all))}::jsonb)))`);return b;},order(k){order.push(`"${k}"`);return b;},limit(n){end=` limit ${Number(n)}`;return go();},range(a,z){end=` limit ${z-a+1} offset ${a}`;return go();}};
 return b;
}});

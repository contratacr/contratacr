// Adds the D1 copy of the public directory (docs/infra/directorio-d1.md) and of the professionals (profesionales-d1.md) to the runner's copy of a wrangler file, just before
// its deploy. Test and production have different databases, so the binding is not in the repository. Without
// DIRECTORY_D1_DATABASE_ID (a variable of each GitHub Environment) it changes nothing and the site works as always.
//   node scripts/cloudflare/directory-d1-binding.mjs wrangler.jsonc
import {readFileSync,writeFileSync} from 'node:fs';

const file=process.argv[2],{DIRECTORY_D1_DATABASE_ID:id,DIRECTORY_D1_DATABASE_NAME:name,DIRECTORY_D1_SYNC:sync,DIRECTORY_D1_READ:read,PROFESSIONALS_D1_SYNC:proSync,PROFESSIONALS_D1_READ:proRead}=process.env;
if(!id){console.log('directory D1 copy: not configured');process.exit(0);}
if(!file||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)||id.startsWith('00000000-')||!/^[a-z0-9-]{3,60}$/.test(name??'')){console.error('directory D1 copy: invalid file, id or name');process.exit(1);}
const text=readFileSync(file,'utf8');
if(text.includes('DIRECTORIO_D1'))throw new Error('directory D1 copy: already bound in '+file);
const next=text.replace(/"d1_databases":\s*\[/,m=>`${m}\n    ${JSON.stringify({binding:'DIRECTORIO_D1',database_name:name,database_id:id})},`)
 .replace(/"vars":\s*\{/,m=>`${m}\n    "DIRECTORY_D1_SYNC": "${sync==='1'?1:0}",\n    "DIRECTORY_D1_READ": "${read==='1'?1:0}",\n    "PROFESSIONALS_D1_SYNC": "${proSync==='1'?1:0}",\n    "PROFESSIONALS_D1_READ": "${proRead==='1'?1:0}",`);
if(!next.includes('"DIRECTORIO_D1"')||!next.includes('"DIRECTORY_D1_READ"')){console.error('directory D1 copy: blocks not found in '+file);process.exit(1);}
writeFileSync(file,next);
console.log(`directory D1 copy: ${name} bound in ${file} (sync ${sync==='1'?'on':'off'}, read ${read==='1'?'on':'off'}; professionals: sync ${proSync==='1'?'on':'off'}, read ${proRead==='1'?'on':'off'})`);

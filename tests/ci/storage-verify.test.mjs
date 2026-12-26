import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {verifyStoredObject} from '../../src/lib/pro/storage-verify.ts';

const text='same photo',file=new Blob([text]),hash=createHash('sha256').update(text).digest('hex'),gone={data:null,error:{message:'ENOENT'}},there={data:file,error:null};
const bucket=answers=>{let reads=0;return{download:async()=>answers[Math.min(reads++,answers.length-1)],get reads(){return reads;}};};

test('an object that is there is read once',async()=>{const b=bucket([there]);assert.equal(await verifyStoredObject(b,'a',file.size,hash),'ok');assert.equal(b.reads,1);});
test('waits while a twin upload replaces the version',async()=>{const b=bucket([gone,there]);assert.equal(await verifyStoredObject(b,'a',file.size,hash),'ok');assert.equal(b.reads,2);});
test('a route whose own upload failed can wait longer for the winner',async()=>{const late=()=>bucket([gone,gone,gone,gone,there]);assert.equal(await verifyStoredObject(late(),'a',file.size,hash),'missing');assert.equal(await verifyStoredObject(late(),'a',file.size,hash,9),'ok');});
test('other bytes of the same size are refused at once',async()=>{const b=bucket([{data:new Blob(['other foto']),error:null}]);assert.equal(await verifyStoredObject(b,'a',file.size,hash),'mismatch');assert.equal(b.reads,1);});
test('the task files route checks the stored object whatever the upload answered',()=>{
 const route=readFileSync(new URL('../../src/app/api/pro/team-task-discussion/route.ts',import.meta.url),'utf8');
 assert.match(route,/verifyStoredObject\(bucket,reservation\.objectPath,canonical\.bytes\.length,sha256,uploaded\.error\?9:4\)/);
});

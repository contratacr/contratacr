import {test,expect} from 'playwright/test';
import {gotoOK} from './helpers';
import {local,login,origin} from './pro-round2-fixture';
import {createDisposableAccount,cleanupDisposableAccount,type DisposableAccount} from './disposable-account';
import {regressionAdminClient} from './seed';

// IO budget (2026-11-30, migration 606, docs/infra/supabase-io-budget.md 2.7): the chat inbox listens to
// direct_messages only for the OPEN conversation (filter conversation_id) and to direct_conversations of the person.
// Reduced live case of direct-chat.spec.ts (which no workflow runs) on the Pro Local stack, which has Realtime:
// a message sent to the open conversation shows up without reloading, and a message in ANOTHER conversation moves
// its inbox row (its conversation row changes through the delivery RPC) — no reload in between. Messages are sent
// with send_direct_message_atomic, the same writer the API uses. No push or e-mail leaves the local stack.
const db=regressionAdminClient();
async function send(conversationId:string,senderId:string,body:string){
 const r=await db.rpc('send_direct_message_atomic',{p_conversation_id:conversationId,p_sender_id:senderId,p_body:body,p_attachment_urls:[]});
 if(r.error)throw r.error;
}

test('chat realtime: the open thread gets a new message live and another conversation row updates live',async({page,context,browser},info)=>{
 test.setTimeout(240000);local(info.project.use.baseURL);
 const desktop=(page.viewportSize()?.width??1280)>=1024;
 let pro:DisposableAccount|undefined,a:DisposableAccount|undefined,b:DisposableAccount|undefined;
 const conversations:string[]=[];
 try{
  pro=await createDisposableAccount({prefix:'chat-rt-pro',professional:true,publicDiscoverable:true});
  a=await createDisposableAccount({prefix:'chat-rt-a'});b=await createDisposableAccount({prefix:'chat-rt-b'});
  // Each client opens a conversation with the professional through the real API.
  for(const client of [a,b]){
   const c=await browser.newContext({baseURL:origin});await login(c,client);
   const r=await c.request.post(`${origin}/api/direct-chat`,{headers:{Origin:origin,'content-type':'application/json'},data:{professionalId:pro.professionalId,message:`Hola desde ${client===a?'A':'B'}`}});
   expect(r.status(),await r.text()).toBe(200);conversations.push((await r.json()).conversationId as string);await c.close();
  }
  const [convA,convB]=conversations as [string,string];
  await login(context,pro);
  await gotoOK(page,`/mensajes?conversation=${convA}`);
  await expect(page.getByText('Hola desde A').last()).toBeVisible({timeout:30000});
  // 1) Live message in the open conversation, without reloading.
  const live=`Mensaje en vivo ${Date.now()}`;
  // Wait until the filtered channel of this conversation joined (status SUBSCRIBED on the shell), then send once.
  await expect(page.locator('.direct-chat-shell[data-realtime="subscribed"]')).toBeVisible({timeout:30000});
  await send(convA,a.id,live);
  await expect(page.getByText(live).last()).toBeVisible({timeout:20000});
  // 2) A message in the OTHER conversation updates its inbox row live (desktop shows the list next to the thread).
  if(desktop){
   const other=`Otra conversación ${Date.now()}`;
   await send(convB,b.id,other);
   await expect(page.locator('.ccr-direct-chat-list')).toContainText(other,{timeout:20000});
   // ...and it did not appear inside the open thread.
   await expect(page.locator('[data-chat-day]').getByText(other)).toHaveCount(0);
  }
 }finally{
  if(conversations.length){await db.from('direct_messages').delete().in('conversation_id',conversations);await db.from('direct_conversations').delete().in('id',conversations);}
  for(const x of [a,b,pro])await cleanupDisposableAccount(x);
 }
});

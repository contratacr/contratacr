import {expect,test} from 'playwright/test';
import {ownerFixture,origin} from './pro-round2-fixture';

/**
 * «Mi negocio» while it loads (AGENTS.md «Carga inmediata y sin parpadeos», owner 2026-12-29): the skeleton is in the first frame,
 * stays with no blank until there is content, does not come back, and has the place of the section's own controls.
 * The answers of the server are held back, so what a slow connection shows is what is measured. Disposable account, loopback only.
 */
type Frame={at:number;skeleton:boolean;text:number};
const SECTIONS=['pro_tools','pro_leads','pro_clients','pro_hours','pro_billing','pro_reports','pro_company&empresa=categorias'];

test('Mi negocio: one skeleton from the first frame to the content, with no blank',async({page})=>{
 test.setTimeout(600000);const f=await ownerFixture(page.context(),'carga');
 await page.addInitScript(()=>{
  const frames:Frame[]=[];(window as unknown as {__frames:Frame[]}).__frames=frames;
  const visible=(node:Element)=>{const box=node.getBoundingClientRect();if(box.width<2||box.height<2)return false;for(let e:Element|null=node;e;e=e.parentElement){const style=getComputedStyle(e);if(style.display==='none'||style.visibility==='hidden'||Number(style.opacity)<.05)return false;}return true;};
  const look=()=>{const body=document.querySelector('main .dashboard-section-content');if(body){
    const skeleton=[...body.querySelectorAll('.ccr-skeleton-shimmer')].some(visible);let text=0;const walk=document.createTreeWalker(body,NodeFilter.SHOW_TEXT);
    while(walk.nextNode()){const parent=walk.currentNode.parentElement!;if(walk.currentNode.textContent?.trim()&&!parent.closest('.sr-only,script,style')&&visible(parent))text+=walk.currentNode.textContent.trim().length;}
    const last=frames.at(-1);if(!last||last.skeleton!==skeleton||last.text!==text)frames.push({at:Math.round(performance.now()),skeleton,text});}
   requestAnimationFrame(look);};
  requestAnimationFrame(look);
 });
 let hold=false;await page.route('**/api/**',async route=>{if(hold&&route.request().method()==='GET')await new Promise(done=>setTimeout(done,1200));await route.continue().catch(()=>{});});
 try{
  for(const section of SECTIONS){
   const address=`${origin}/es/dashboard/pro?tab=${section}`;
   // Once without measuring: the development server compiles the section the first time.
   hold=false;await page.goto(address,{timeout:180000});await page.waitForTimeout(1500);
   hold=true;await page.goto(address,{timeout:180000,waitUntil:'domcontentloaded'});
   await expect.poll(async()=>(await page.evaluate(()=>(window as unknown as {__frames:Frame[]}).__frames.at(-1)))?.skeleton,{timeout:60000,message:section}).toBe(false);
   await page.waitForTimeout(1500);
   const frames=await page.evaluate(()=>(window as unknown as {__frames:Frame[]}).__frames),told=section+' '+JSON.stringify(frames);
   expect(frames[0].skeleton,'from the first frame: '+told).toBe(true);
   expect(frames.filter(frame=>!frame.skeleton&&!frame.text),'no blank: '+told).toEqual([]);
   const gone=frames.findIndex(frame=>!frame.skeleton);
   expect(frames.slice(gone).some(frame=>frame.skeleton),'it does not come back: '+told).toBe(false);
  }
 }finally{await f.cleanup();}
});

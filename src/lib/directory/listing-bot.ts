import {COOKIE_ADMIN_EXCLUDED,COOKIE_SIN_ANALITICA,esPeticionAutomatizada} from '@/lib/analytics/trafico-automatizado';

// Multivertical V7: requests that must never count as a listing view (crawlers, link previews, monitors, headless and
// automation agents, prefetches, browsers that carry the "no analytics" cookies of tests or staff).
const cookieValue=(req:Request,name:string)=>new RegExp(`(?:^|;\\s*)${name}=([^;]*)`).exec(req.headers.get('cookie')??'')?.[1];
export function isBotView(req:Request){
 if(cookieValue(req,COOKIE_ADMIN_EXCLUDED)==='1')return true;
 const ua=req.headers.get('user-agent');
 if(!ua||ua.length<20)return true;
 if(/prefetch|prerender/i.test(req.headers.get('purpose')??req.headers.get('sec-purpose')??''))return true;
 return esPeticionAutomatizada(cookieValue(req,COOKIE_SIN_ANALITICA),ua)||/bot|crawl|spider|preview|lighthouse|pingdom|uptime|monitor/i.test(ua);
}

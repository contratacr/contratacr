// Business LOGOS for the directory (owner 2026-12-10, confirmed with his lawyer: a logo may identify the business).
// This script uses two sources: (1) chain/brand logos from Wikidata P154 on Wikimedia Commons (or the chain's own website),
// (2) the business's OWN website (its stored website, the OSM contact:website/url tag or the domain of its non-free
// e-mail): apple-touch-icon / declared logo / large icon. Never aggregators, never photos.
// Since 2026-12-12 (owner, with his lawyer) Google Maps, Facebook and Instagram are ALSO allowed sources with credit;
// the old «never Google or social networks» rule is replaced. Those logos are not fetched here: a person reviews what the
// collector gathered and scripts/directory/import-collected.mjs loads it (attribution.importer 'import-collected', so the
// --remove below never touches them). When in doubt nothing is stored and the app shows the monogram.
// See docs/directory-photos.md, «Logos» and «Datos recolectados».
//
// A logo is a dir_place_media row kind='logo', origin='seed', status='active', attribution.source='logo-import'
// (method, sourceUrl, imageUrl, key, sha256) pointing at a 256 px PNG in the public bucket dir-logos.
//
//   node scripts/directory/logos.mjs [--env-file .env.test] --remote-ok --cache <dir>   # dry run: fetch, report, sheets
//   … --only chains|websites     restrict what is fetched / applied
//   … --apply                    upload and insert (idempotent: a place with any logo row, even removed, is skipped)
//   … --remove --slug <slug> | --domain <host> | --qid <Q…> | --chain <id> | --sha <sha256> | --all     (takedown)
import {readFileSync,writeFileSync,appendFileSync,mkdirSync,existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {request} from 'node:https';
import {lookup as dnsLookup} from 'node:dns';
import {BlockList,isIP} from 'node:net';
import {createHash} from 'node:crypto';
import {gunzipSync,inflateSync,brotliDecompressSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {homedir,tmpdir} from 'node:os';
import {join} from 'node:path';
import {CHAINS,QID_DENY,PREFIX} from './logo-chains.mjs';

export const USER_AGENT='ContrataCR-directory/1.0 (generic contact)';
const BUCKET='dir-logos',SOURCE='logo-import',SIZE=256,MIN_PX=96;
const MAX_HTML=2_000_000,MAX_IMAGE=3_000_000,TIMEOUT=15_000;

// ── Pure helpers ───────────────────────────────────────────────────────────────────────────────────────────
export const fold=t=>String(t??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
/** Hosts that are never «the business's own website»: social networks, aggregators, marketplaces, link pages, free builders. */
const BLOCKED=/(^|\.)(facebook\.com|fb\.com|fb\.me|instagram\.com|tiktok\.com|twitter\.com|x\.com|youtube\.com|youtu\.be|linkedin\.com|pinterest\.com|wa\.me|whatsapp\.com|t\.me|google\.[a-z.]+|goo\.gl|g\.page|business\.site|negocio\.site|tripadvisor\.[a-z.]+|booking\.com|airbnb\.[a-z.]+|expedia\.[a-z.]+|hotels\.com|agoda\.com|despegar\.com|hostelworld\.com|vrbo\.com|yelp\.[a-z.]+|foursquare\.com|waze\.com|ubereats\.com|rappi\.[a-z.]+|didi-food\.com|pedidosya\.com|foood\.app|menu\.app|restaurantguru\.com|paginasamarillas\.[a-z.]+|amarillascr\.com|encuentra24\.com|crautos\.com|mercadolibre\.[a-z.]+|amazon\.com|linktr\.ee|linktree\.com|beacons\.ai|bit\.ly|tinyurl\.com|wixsite\.com|wix\.com|weebly\.com|wordpress\.com|blogspot\.[a-z.]+|blogger\.com|webnode\.[a-z.]+|jimdo\.com|jimdofree\.com|jimdosite\.com|es\.tl|godaddysites\.com|square\.site|myshopify\.com|ueniweb\.com|ola\.click|olaclick\.com|canva\.site|my\.canva\.site|github\.io|web\.app|firebaseapp\.com|wikipedia\.org|wikidata\.org|openstreetmap\.org|apple\.com\/maps)$/i;
const FREEMAIL=/^(gmail|hotmail|yahoo|outlook|live|icloud|me|msn|aol|protonmail|proton|ymail|racsa|ice|costarricense|correo|mail|gmx|zoho|yandex)\.(com|co\.cr|cr|es|net|org|me)(\.cr|\.mx)?$/i;
/** Expired domains are often bought by gambling sites: their «logo» must never reach a business. */
export const SPAM_TITLE=/\b(slot|togel|toto|judi|gacor|bandar|situs|poker|sbobet|jackpot|maxwin|rtp|casino online|viagra|porn)\b|\b(raja|asia|bet|win|slot)\d{2,}\b/i;
/** https URL of the home page of a website value, or null (blocked host, IP, no dot, other scheme). */
export function ownSite(v){
 if(typeof v!=='string')return null;
 let s=v.split(';')[0].trim();if(!s)return null;if(!/^[a-z]+:\/\//i.test(s))s='https://'+s;
 let u;try{u=new URL(s);}catch{return null;}
 if(!['http:','https:'].includes(u.protocol)||u.username||(u.port&&!['80','443'].includes(u.port)))return null;
 const host=u.hostname.toLowerCase().replace(/\.$/,'');
 if(!host.includes('.')||isIP(host)||/\.(local|internal|localhost|lan|home)$/.test(host)||BLOCKED.test(host))return null;
 return{host:host.replace(/^www\./,''),fullHost:host,path:u.pathname};
}
export function siteFromEmail(email){
 const d=/^[^@\s]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/i.exec(String(email??'').trim())?.[1]?.toLowerCase();
 return d&&!FREEMAIL.test(d)&&!/(^|\.)(gmail|hotmail|yahoo|outlook|icloud)\./.test(d)?ownSite(d):null;
}
const SUFFIX2=new Set(['co','fi','ac','go','or','sa','ed','com','net','org','gob','edu']);
/** «chorotega.una.ac.cr» → «una», «farmaciachavarria.com» → «farmaciachavarria». */
export function domainLabel(host){
 const p=host.split('.');
 const i=p.length>=3&&SUFFIX2.has(p[p.length-2])?p.length-3:p.length-2;
 return (p[Math.max(0,i)]??'').replace(/-/g,'');
}
export const registrable=host=>{const p=host.split('.');return p.slice(p.length>=3&&SUFFIX2.has(p[p.length-2])?-3:-2).join('.');};
const GENERIC=new Set(('el la los las de del y e en the of and a al por para con mi tu su un una restaurante restaurant soda bar cafe cafeteria coffee shop hotel hostel hostal cabinas cabinas lodge villas villa apartamentos apartments resort inn suites posada casa house beach playa tienda almacen supermercado super mini market farmacia pharmacy clinica clinic centro center salon barberia barber spa taller auto autos repuestos ferreteria panaderia bakery pizza pizzeria sushi grill marisqueria carniceria libreria optica opticas veterinaria vet gym gimnasio escuela colegio universidad instituto academia banco oficina agencia sucursal empresa grupo corporacion sociedad anonima sa srl ltda costa rica cr tico tica san santa santo jose alajuela cartago heredia guanacaste puntarenas limon nacional central municipal comunal iglesia parque tours tour travel rent car services servicio servicios food comida cocina kitchen estetica belleza beauty dental dentist medico medical laboratorio consultorio distribuidora importadora').split(' '));
export const distinctive=name=>fold(name).split(' ').filter(t=>t.length>=3&&!GENERIC.has(t));
/** Does the domain itself name the business? («Farmacia Chavarría» ↔ farmaciachavarria.com). */
export function domainMatchesName(name,host){
 const label=domainLabel(host);if(label.length<3)return false;
 const words=fold(name).split(' ').filter(Boolean),joined=words.join('');
 const d=distinctive(name);
 if(joined===label||(label.length>=6&&joined.includes(label))||(joined.length>=6&&label.includes(joined)))return true;
 if(d.some(t=>t.length>=5&&label.includes(t)))return true;
 if(d.length&&d.join('').length>=4&&label.includes(d.join('')))return true;
 if(d.some(t=>t.length>=3&&(label===t||label===t+'cr'||label===t+'costarica')))return true;
 const acr=words.filter(w=>!['de','del','la','el','y','los','las'].includes(w)).map(w=>w[0]).join('');
 return acr.length>=3&&(label===acr||label===acr+'cr');
}
/** Does the page call itself like the business? All its distinctive words (≥ 2, or one long one) in <title>/og:site_name. */
export function titleMatchesName(name,title){
 const d=distinctive(name),t=' '+fold(title)+' ';
 if(!d.length||(d.length===1&&d[0].length<6))return false;
 return d.every(w=>t.includes(' '+w+' '));
}
const attr=(tag,n)=>{const m=new RegExp('(?:^|\\s)'+n+'\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s"\'>]+))','i').exec(tag);return m?(m[1]??m[2]??m[3]??'').replace(/&amp;/g,'&').trim():null;};
export function pageTitle(html){
 const t=/<title[^>]*>([^<]{0,300})/i.exec(html)?.[1]??'';
 const s=[...html.matchAll(/<meta\s[^>]*>/gi)].map(m=>m[0]).find(m=>/og:site_name/i.test(m));
 return `${t} ${s?attr(s,'content')??'':''}`.replace(/&#?\w+;/g,' ').trim();
}
/** Images the page itself calls «logo». Only for the curated chain sites, whose result a person looks at. */
export function headerLogos(html,base){
 const out=[];
 for(const m of html.matchAll(/<img\s[^>]*>/gi)){
  const t=m[0];if(!/logo/i.test(`${attr(t,'class')} ${attr(t,'id')} ${attr(t,'alt')} ${attr(t,'src')}`))continue;
  try{const u=new URL(attr(t,'data-src')||attr(t,'src'),base);if(u.protocol==='https:'&&!/\.svg(\?|$)/i.test(u.href))out.push({url:u.href,method:'header-logo'});}catch{/* not a URL */}
  if(out.length>=3)break;
 }
 return out;
}
/** The theme's own header logo, for a business's website: an <img> with a theme's «this is our logo» class, or one whose
 *  alt/file says «logo» AND names the business (never a bare «logo»: those are often partners or card brands). SVG too. */
export function ownLogos(html,base,name){
 const out=[],words=distinctive(name??'').filter(w=>w.length>=4);let first=true;
 for(const m of html.matchAll(/<img\s[^>]*>/gi)){
  const t=m[0],src=attr(t,'data-lazy-src')||attr(t,'data-src')||attr(t,'src');if(!src||src.startsWith('data:'))continue;
  // The FIRST image of the page marked «logo» (its class/id, or the link or box right around it), usually the header's;
  // later ones are often partners, sponsors or card brands.
  const before=html.slice(Math.max(0,m.index-200),m.index),wrap=/<(a|div|span|figure)\s[^>]*(class|id)\s*=\s*["'][^"']*\b(logo|navbar-brand|brand)\b[^"']*["'][^>]*>\s*(<picture[^>]*>\s*(<source[^>]*>\s*)*)?$/i.test(before);
  const marked=wrap||/(^|[\s_-])logo([\s_-]|$)/i.test(`${attr(t,'class')??''} ${attr(t,'id')??''}`);
  const own=/(^|\s)(custom-logo|site-logo|header__logo[\w-]*|logo__img|normal-logo|default-logo|header-logo)(\s|$)/i.test(attr(t,'class')??'')||(marked&&first);
  if(marked)first=false;
  const said=fold(`${attr(t,'alt')} ${src.split('?')[0].split('/').pop()}`);
  if(!own&&!(said.includes('logo')&&words.some(w=>said.replace(/ /g,'').includes(w))))continue;
  try{const u=new URL(src.replace(/&amp;/g,'&'),base);if(u.protocol==='https:'&&!out.some(o=>o.url===u.href))out.push({url:u.href,method:'header-logo'});}catch{/* not a URL */}
  if(out.length>=3)break;
 }
 return out;
}
/** Logo candidates of a home page, best first: apple-touch-icon, JSON-LD logo, icons declared ≥ 96, then the default path. */
export function logoCandidates(html,base){
 const abs=v=>{try{const u=new URL(v,base);if(u.protocol==='http:')u.protocol='https:';return u.protocol==='https:'?u.href:null;}catch{return null;}};
 const links=[...html.matchAll(/<link\s[^>]*>/gi)].map(m=>m[0]).map(t=>({rel:(attr(t,'rel')??'').toLowerCase(),href:attr(t,'href'),size:Math.max(0,...(attr(t,'sizes')??'').split(/\s+/).map(s=>parseInt(s,10)||0))})).filter(l=>l.href);
 const out=[];
 const push=(href,method)=>{const u=href&&abs(href);if(u&&!/\.svg(\?|$)/i.test(u)&&!out.some(o=>o.url===u))out.push({url:u,method});};
 for(const l of links.filter(l=>/apple-touch-icon/.test(l.rel)).sort((a,b)=>b.size-a.size).slice(0,2))push(l.href,'apple-touch-icon');
 for(const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)){
  let j;try{j=JSON.parse(m[1]);}catch{continue;}
  const stack=[j];let n=0;
  while(stack.length&&n++<200){
   const x=stack.pop();if(!x||typeof x!=='object')continue;
   if(Array.isArray(x)){stack.push(...x);continue;}
   const type=String(x['@type']??'');
   if(/Organization|Business|Restaurant|Hotel|Store|Bank|Pharmacy|Corporation|School|University/i.test(type)&&x.logo){const l=Array.isArray(x.logo)?x.logo[0]:x.logo;push(typeof l==='string'?l:l?.url??l?.contentUrl,'declared-logo');}
   for(const v of Object.values(x))if(v&&typeof v==='object')stack.push(v);
  }
 }
 for(const l of links.filter(l=>/(^|\s)(shortcut )?icon(\s|$)/.test(l.rel)&&(l.size===0||l.size>=MIN_PX)).sort((a,b)=>b.size-a.size).slice(0,2))push(l.href,'icon');
 push('/apple-touch-icon.png','apple-touch-icon');
 return out.slice(0,5);
}
/** Sixth round (2026-12-11): what the first pass skips. The web app manifest (its icons ≥ 192 px are read later),
 *  SVG icons declared by the page, an SVG logo in JSON-LD, then /favicon.svg. Never mask-icon (one colour, pinned tab). */
export function extraCandidates(html,base){
 const abs=v=>{try{const u=new URL(v,base);if(u.protocol==='http:')u.protocol='https:';return u.protocol==='https:'?u.href:null;}catch{return null;}};
 const out=[],push=(href,method)=>{const u=href&&abs(href);if(u&&!out.some(o=>o.url===u))out.push({url:u,method});};
 const links=[...html.matchAll(/<link\s[^>]*>/gi)].map(m=>m[0]).map(t=>({rel:(attr(t,'rel')??'').toLowerCase(),href:attr(t,'href'),type:(attr(t,'type')??'').toLowerCase()})).filter(l=>l.href);
 for(const l of links.filter(l=>/(^|\s)manifest(\s|$)/.test(l.rel)).slice(0,1))push(l.href,'manifest');
 for(const l of links.filter(l=>/(^|\s)icon(\s|$)/.test(l.rel)&&!/mask-icon/.test(l.rel)&&(l.type==='image/svg+xml'||/\.svg(\?|$)/i.test(l.href))).slice(0,1))push(l.href,'svg-icon');
 for(const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)){
  let j;try{j=JSON.parse(m[1]);}catch{continue;}
  const stack=[j];let n=0;
  while(stack.length&&n++<200){
   const x=stack.pop();if(!x||typeof x!=='object')continue;
   if(Array.isArray(x)){stack.push(...x);continue;}
   if(/Organization|Business|Restaurant|Hotel|Store|Bank|Pharmacy|Corporation|School|University/i.test(String(x['@type']??''))&&x.logo){const l=Array.isArray(x.logo)?x.logo[0]:x.logo,u=typeof l==='string'?l:l?.url??l?.contentUrl;if(/\.svg(\?|$)/i.test(u??''))push(u,'declared-logo-svg');}
   for(const v of Object.values(x))if(v&&typeof v==='object')stack.push(v);
  }
 }
 push('/favicon.svg','svg-icon');
 return out.slice(0,4);
}
/** Icons of a web app manifest, largest first, ≥ 192 px (or SVG «any»); never monochrome ones. */
export function manifestIcons(json,base){
 const icons=Array.isArray(json?.icons)?json.icons:[];
 return icons.filter(i=>typeof i?.src==='string'&&!/monochrome/i.test(i.purpose??''))
  .map(i=>({src:i.src,size:Math.max(0,...String(i.sizes??'').split(/\s+/).map(s=>/any/i.test(s)?9999:parseInt(s,10)||0))}))
  .filter(i=>i.size>=192||/\.svg(\?|$)/i.test(i.src)).sort((a,b)=>b.size-a.size).slice(0,2)
  .map(i=>{try{const u=new URL(i.src,base);if(u.protocol==='http:')u.protocol='https:';return u.protocol==='https:'?{url:u.href,method:'manifest-icon'}:null;}catch{return null;}}).filter(Boolean);
}
/** One page of the same site whose link text is «Nosotros», «Acerca de», «Quiénes somos», «About» or «Contacto». */
export function aboutLink(html,base){
 const host=new URL(base).hostname.replace(/^www\./,'');
 for(const m of html.matchAll(/<a\s([^>]*)>([\s\S]{0,200}?)<\/a>/gi)){
  const text=fold(m[2].replace(/<[^>]*>/g,' '));
  if(!/^(nosotros|sobre nosotros|acerca de( nosotros)?|quienes somos|about( us)?|contacto|contactenos|contact( us)?)$/.test(text))continue;
  const href=attr(m[1],'href');if(!href||href.startsWith('#'))continue;
  try{const u=new URL(href,base);if(u.protocol==='http:')u.protocol='https:';if(u.protocol==='https:'&&u.hostname.replace(/^www\./,'')===host&&u.href!==base)return u.href;}catch{/* not a URL */}
 }
 return null;
}

// ── Safe network ───────────────────────────────────────────────────────────────────────────────────────────
const PRIVATE=new BlockList();
for(const [a,p] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3]])PRIVATE.addSubnet(a,p,'ipv4');
const V6_GLOBAL=new BlockList();V6_GLOBAL.addSubnet('2000::',3,'ipv6');
export const publicAddress=(a,f)=>f===6?V6_GLOBAL.check(a,'ipv6')&&!a.toLowerCase().startsWith('2002:'):!PRIVATE.check(a,'ipv4');
function safeLookup(host,opts,cb){
 dnsLookup(host,{all:true,family:4},(err,list)=>{
  if(err)return cb(err);
  if(!list.length||list.some(x=>!publicAddress(x.address,x.family)))return cb(new Error('private address'));
  if(opts?.all)cb(null,list);else cb(null,list[0].address,list[0].family);
 });
}
let slot=0;
/** One global limiter: at most 2 request starts per second, however many sites are in flight. */
async function turn(ms=500){const now=Date.now(),at=Math.max(now,slot);slot=at+ms;if(at>now)await new Promise(r=>setTimeout(r,at-now));}
function once(url,max,accept){
 return new Promise((resolve,reject)=>{
  const req=request(url,{method:'GET',maxHeaderSize:65536,lookup:safeLookup,headers:{'User-Agent':USER_AGENT,Accept:accept,'Accept-Encoding':'gzip, deflate, br','Accept-Language':'es-CR,es;q=0.9,en;q=0.5'},agent:false},res=>{
   const chunks=[];let n=0;
   res.on('data',c=>{n+=c.length;if(n>max){req.destroy(new Error('too big'));return;}chunks.push(c);});
   res.on('end',()=>{
    let body=Buffer.concat(chunks);const enc=res.headers['content-encoding'],o={maxOutputLength:max*3};
    try{if(enc==='gzip')body=gunzipSync(body,o);else if(enc==='deflate')body=inflateSync(body,o);else if(enc==='br')body=brotliDecompressSync(body,o);}catch(e){return reject(e);}
    resolve({status:res.statusCode,headers:res.headers,body});
   });
   res.on('error',reject);
  });
  const timer=setTimeout(()=>req.destroy(new Error('timeout')),TIMEOUT);
  req.on('close',()=>clearTimeout(timer));req.on('error',reject);req.end();
 });
}
async function safeGet(url,{max,accept}){
 let u=new URL(url);
 for(let hop=0;hop<5;hop++){
  if(u.protocol!=='https:'||(u.port&&u.port!=='443')||isIP(u.hostname)||u.hostname.startsWith('[')||u.username)throw new Error('url not allowed');
  await turn();
  const r=await once(u,max,accept);
  if(r.status>=300&&r.status<400&&r.headers.location){u=new URL(r.headers.location,u);if(u.protocol==='http:')u.protocol='https:';if(BLOCKED.test(u.hostname))throw new Error('redirect to blocked host');continue;}
  if(r.status!==200)throw new Error('HTTP '+r.status);
  return{...r,url:u.href};
 }
 throw new Error('too many redirects');
}

// ── Images ─────────────────────────────────────────────────────────────────────────────────────────────────
export function imageType(b){
 if(b.length<24)return null;
 if(b.toString('ascii',0,4)==='GIF8')return 'gif';
 if(b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'png';
 if(b[0]===0xff&&b[1]===0xd8&&b[2]===0xff)return 'jpeg';
 if(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')return 'webp';
 if(b.readUInt32LE(0)===0x00010000)return 'ico';
 return null;
}
/** Largest PNG stored inside an .ico (bitmap entries are skipped, never decoded). */
export function pngFromIco(b){
 let best=null;const n=Math.min(b.readUInt16LE(4),32);
 for(let i=0;i<n;i++){
  const e=6+i*16;if(e+16>b.length)break;
  const len=b.readUInt32LE(e+8),off=b.readUInt32LE(e+12);if(off+len>b.length)continue;
  const part=b.subarray(off,off+len);
  if(imageType(part)==='png'&&(!best||part.length>best.length))best=part;
 }
 return best;
}
let sharp;
export const isSvg=b=>/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(b.toString('utf8',0,2000).replace(/^\uFEFF/,''));
/** SVG and GIF (first frame) become a PNG before the same checks; other formats pass through. */
async function raster(bytes,bg){
 if(isSvg(bytes)){
  const m=await sharp(bytes).metadata(),long=Math.max(m.width??0,m.height??0)||300;
  bytes=await sharp(bytes,{density:Math.min(2400,Math.max(72,Math.round(72*600/long)))}).resize(600,600,{fit:'inside'}).png().toBuffer();
 }else if(imageType(bytes)==='gif')bytes=await sharp(bytes).png().toBuffer();
 // A white logo drawn for a dark header: put its own header colour behind it.
 if(bg)bytes=await sharp(bytes).flatten({background:bg}).extend({top:24,bottom:24,left:24,right:24,background:bg}).png().toBuffer();
 return bytes;
}
/** One image picked by hand on the chain's own website (logo-chains.mjs `image`). */
async function fromImage(url,{bg,page,cache}){
 const r=await safeGet(url,{max:MAX_IMAGE,accept:'image/svg+xml,image/png,image/jpeg,image/webp,image/*;q=0.5'});
 const n=await normalizeLogo(await raster(r.body,bg),{chain:true});
 if(n.reason)return{reason:n.reason};
 writeFileSync(join(cache,'img',n.sha256+'.png'),n.png);
 return{sha256:n.sha256,look:n.look,imageUrl:url.slice(0,600),sourceUrl:(page??new URL(url).origin+'/').slice(0,500),method:'chain-image'};
}
/** Validated, normalized logo: 256 px PNG on white, contained (never cropped). {reason} when it is not usable. */
export async function normalizeLogo(bytes,{chain=false}={}){
 let type=imageType(bytes);
 if(type==='ico'){bytes=pngFromIco(bytes);type=bytes?'png':null;}
 if(!type)return{reason:'type'};
 const img=sharp(bytes,{limitInputPixels:30_000_000,failOn:'error'});
 const m=await img.metadata();
 if(m.format!==type&&!(type==='jpeg'&&m.format==='jpeg'))return{reason:'type'};
 const long=Math.max(m.width,m.height),short=Math.min(m.width,m.height);
 if(long<MIN_PX||short<(chain?24:40))return{reason:'small'};
 if(long/short>(chain?9:4.5))return{reason:'banner'};
 const flat=await img.rotate().flatten({background:'#ffffff'}).toColourspace('srgb').resize(512,512,{fit:'inside',withoutEnlargement:true}).raw().toBuffer({resolveWithObject:true});
 const {data,info}=flat,ch=info.channels,total=info.width*info.height;
 const hist=new Map();let ink=0;
 for(let i=0;i<data.length;i+=ch){
  const r=data[i],g=data[i+1],b=data[i+2];
  if(Math.min(r,g,b)<232)ink++;
  const k=((r>>4)<<8)|((g>>4)<<4)|(b>>4);hist.set(k,(hist.get(k)??0)+1);
 }
 if(ink/total<0.025)return{reason:'blank'}; // empty, or a white logo meant for a dark background
 const top=[...hist.values()].sort((a,b)=>b-a);
 if(top[0]/total>0.995)return{reason:'blank'};
 // Photos have no dominant colours; logos do. («Logos only».)
 const dominant=top.slice(0,8).reduce((a,b)=>a+b,0)/total;
 if(!chain&&dominant<0.5)return{reason:'photo'};
 const corner=(x,y)=>{const i=(y*info.width+x)*ch;return[data[i],data[i+1],data[i+2]];};
 const corners=[corner(0,0),corner(info.width-1,0),corner(0,info.height-1),corner(info.width-1,info.height-1)];
 const whiteBg=corners.every(c=>Math.min(...c)>=244);
 const square=Math.abs(info.width-info.height)/long<0.1||info.width/info.height>0.92&&info.width/info.height<1.08;
 let base=sharp(data,{raw:{width:info.width,height:info.height,channels:ch}});
 if(whiteBg){try{base=sharp(await base.trim({background:'#ffffff',threshold:12}).png().toBuffer());}catch{base=sharp(data,{raw:{width:info.width,height:info.height,channels:ch}});}}
 // A full-bleed square icon fills the tile; anything else gets a white margin so rounded corners never cut it.
 const inner=!whiteBg&&square?SIZE:Math.round(SIZE*0.84);
 const fitted=await base.resize(inner,inner,{fit:'contain',background:'#ffffff'}).png().toBuffer();
 const pad=SIZE-inner,png=await sharp(fitted).extend({top:pad>>1,bottom:pad-(pad>>1),left:pad>>1,right:pad-(pad>>1),background:'#ffffff'}).flatten({background:'#ffffff'}).png({compressionLevel:9,palette:true,quality:90}).toBuffer();
 const tiny=await sharp(png).resize(16,16,{fit:'fill'}).greyscale().raw().toBuffer();
 return{png,sha256:createHash('sha256').update(png).digest('hex'),look:[...tiny].map(v=>v>>5).join('')};
}

// ── Sources ────────────────────────────────────────────────────────────────────────────────────────────────
/** Logo of a home page: {sha256, look, imageUrl, sourceUrl, method, title} or {reason}. */
async function fromWebsite(site,{chain,cache,name,extra=true}){
 let page=null,err=null;
 for(const h of [...new Set([site.fullHost??site.host,'www.'+site.host,site.host])]){
  try{page=await safeGet(`https://${h}/`,{max:MAX_HTML,accept:'text/html'});break;}catch(e){err=e;if(/HTTP (401|403|429)|too big/.test(e.message))break;}
 }
 if(!page)return{reason:'unreachable',error:String(err?.message??err).slice(0,80)};
 if(/(^|\.)perfdrive\.com$/.test(new URL(page.url).hostname))return{reason:'bot wall'};
 if(!/text\/html|application\/xhtml/i.test(page.headers['content-type']??''))return{reason:'not html'};
 const html=page.body.toString('utf8'),title=pageTitle(html).slice(0,200),final=new URL(page.url).hostname.replace(/^www\./,'');
 if(/domain (is )?for sale|parked|this domain|dominio en venta|account suspended|cuenta suspendida|coming soon|index of \//i.test(title))return{reason:'parked',title};
 let reason='no logo';
 for(const c of [...logoCandidates(html,page.url),...ownLogos(html,page.url,name),...(chain?headerLogos(html,page.url):[])]){
  if(/(wp-includes|w-logo-blue|wp-admin|parastorage\.com|\/wix|squarespace.*default|godaddy|shopify.*default|default[-_]?(favicon|icon|logo))/i.test(c.url))continue;
  if(BLOCKED.test(new URL(c.url).hostname))continue;
  try{
   const r=await safeGet(c.url,{max:MAX_IMAGE,accept:'image/png,image/jpeg,image/webp,image/*;q=0.5'});
   const n=await normalizeLogo(c.method==='header-logo'&&(isSvg(r.body)||imageType(r.body)==='gif')?await raster(r.body):r.body,{chain});
   if(n.reason){reason=n.reason;continue;}
   writeFileSync(join(cache,'img',n.sha256+'.png'),n.png);
   return{sha256:n.sha256,look:n.look,imageUrl:c.url.slice(0,600),sourceUrl:page.url.slice(0,500),method:c.method,title,final};
  }catch(e){reason='image '+String(e.message).slice(0,60);}
 }
 if(!extra)return{reason,title,final};
 // Sixth round: manifest icons, SVG icons and logos, then the same checks on one «Nosotros»/«Contacto» page.
 const tryList=async(list,pageUrl,via)=>{
  for(const c of list){
   if(BLOCKED.test(new URL(c.url).hostname))continue;
   try{
    if(c.method==='manifest'){
     const mf=await safeGet(c.url,{max:200_000,accept:'application/manifest+json,application/json'});let j;try{j=JSON.parse(mf.body.toString('utf8'));}catch{continue;}
     const got=await tryList(manifestIcons(j,mf.url),pageUrl,via);if(got)return got;continue;
    }
    const r=await safeGet(c.url,{max:MAX_IMAGE,accept:'image/svg+xml,image/png,image/jpeg,image/webp,image/*;q=0.5'});
    if(/svg/.test(c.method)&&!isSvg(r.body))continue;
    const n=await normalizeLogo(isSvg(r.body)||imageType(r.body)==='gif'?await raster(r.body):r.body,{chain});
    if(n.reason){reason=n.reason;continue;}
    writeFileSync(join(cache,'img',n.sha256+'.png'),n.png);
    return{sha256:n.sha256,look:n.look,imageUrl:c.url.slice(0,600),sourceUrl:pageUrl.slice(0,500),method:via?`${via}:${c.method}`:c.method,title,final};
   }catch(e){reason='image '+String(e.message).slice(0,60);}
  }
  return null;
 };
 const got=await tryList(extraCandidates(html,page.url),page.url,'');if(got)return got;
 const sub=aboutLink(html,page.url);
 if(sub){
  try{
   const sp=await safeGet(sub,{max:MAX_HTML,accept:'text/html'});
   if(new URL(sp.url).hostname.replace(/^www\./,'')===final&&/text\/html/i.test(sp.headers['content-type']??'')){
    const sh=sp.body.toString('utf8');
    const seen=new Set(logoCandidates(html,page.url).map(c=>c.url));
    const list=[...logoCandidates(sh,sp.url),...ownLogos(sh,sp.url,name)].filter(c=>!seen.has(c.url)&&!/apple-touch-icon\.png$/.test(c.url));
    const got2=await tryList([...list,...extraCandidates(sh,sp.url).filter(c=>c.method!=='svg-icon'||!c.url.endsWith('/favicon.svg'))],sp.url,'subpage');if(got2)return got2;
   }
  }catch(e){reason='subpage '+String(e.message).slice(0,60);}
 }
 return{reason,title,final};
}
const WM_GAP=3000;let wmLast=0;
async function wikimedia(url,binary){
 for(let attempt=0;;attempt++){
  const wait=wmLast+WM_GAP-Date.now();if(wait>0)await new Promise(r=>setTimeout(r,wait));wmLast=Date.now();
  const res=await fetch(url,{headers:{'User-Agent':USER_AGENT},signal:AbortSignal.timeout(30000)});
  if(res.status===429||res.status>=500){if(attempt>=5)throw new Error('HTTP '+res.status);const ra=Number(res.headers.get('retry-after'));await new Promise(r=>setTimeout(r,(ra>0?ra:30*(attempt+1))*1000));continue;}
  if(!res.ok)throw new Error('HTTP '+res.status);
  return binary?Buffer.from(await res.arrayBuffer()):res.json();
 }
}
/** {Q…: ['File name',…]} from Wikidata P154 (logo image), then P8972 (small logo or icon); current ones only. */
async function wikidataLogos(qids){
 const out=new Map();
 for(let i=0;i<qids.length;i+=40){
  const q=new URLSearchParams({action:'wbgetentities',ids:qids.slice(i,i+40).join('|'),props:'claims',format:'json'});
  const j=await wikimedia('https://www.wikidata.org/w/api.php?'+q);
  for(const [id,e] of Object.entries(j.entities??{})){
   const files=['P154','P8972'].flatMap(prop=>{
    const c=(e.claims?.[prop]??[]).filter(x=>x.rank!=='deprecated'&&x.mainsnak?.datavalue&&!x.qualifiers?.P582);
    const pick=c.find(x=>x.rank==='preferred')??c.at(-1);return pick?[pick.mainsnak.datavalue.value]:[];
   });
   if(files.length)out.set(id,files);
  }
 }
 return out;
}
async function fromCommons(file,{cache}){
 const q=new URLSearchParams({action:'query',titles:'File:'+file,prop:'imageinfo',iiprop:'url|mime',iiurlwidth:'500',format:'json',formatversion:'2'});
 const info=(await wikimedia('https://commons.wikimedia.org/w/api.php?'+q)).query?.pages?.[0]?.imageinfo?.[0];
 if(!info)return{reason:'not on commons'};
 const url=info.thumburl||info.url;if(!/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(url))return{reason:'host'};
 const n=await normalizeLogo(await wikimedia(url,true),{chain:true});
 if(n.reason)return{reason:n.reason};
 writeFileSync(join(cache,'img',n.sha256+'.png'),n.png);
 return{sha256:n.sha256,look:n.look,imageUrl:url.slice(0,600),sourceUrl:info.descriptionurl.slice(0,500),method:'wikidata-p154',file};
}

// ── Plan ───────────────────────────────────────────────────────────────────────────────────────────────────
const nameKey=n=>fold(n);
/** Which logo source each place would use: chain by brand:wikidata or exact name, else its own website.
 *  `research` (logo-research.json): {sites:{slug:url}, commons:{slug:'File name'}} found by hand, per place. */
export function planPlaces(places,research={}){
 const byName=new Map();for(const c of CHAINS)for(const n of c.names)byName.set(n,c);
 const byQid=new Map(CHAINS.filter(c=>c.qid).map(c=>[c.qid,c]));
 // A brand:wikidata outside the curated list: learn the exact names its tagged branches use, per section.
 const learned=new Map(),tagged=new Map();
 for(const p of places){
  const q=p.tags?.['brand:wikidata'];if(!/^Q\d{1,12}$/.test(q??'')||byQid.has(q)||QID_DENY.has(q))continue;
  const brand=fold(p.tags.brand??''),name=nameKey(p.name);
  // The tag must agree with the sign: a branch named otherwise is probably mistagged.
  if(!brand||!(name.replace(/ /g,'').includes(brand.replace(/ /g,''))||brand.replace(/ /g,'').includes(name.replace(/ /g,''))))continue;
  tagged.set(p.id,q);if(name===brand&&name.length>=4){const k=name+'|'+p.vertical_id;learned.set(k,(learned.get(k)??new Map()).set(q,(learned.get(k)?.get(q)??0)+1));}
 }
 const plan=[];
 for(const p of places){
  const name=nameKey(p.name),q=p.tags?.['brand:wikidata'];
  const file=research.commons?.[p.slug];
  if(file){plan.push({p,key:'file:'+file,file,via:'research'});continue;}
  // `operator`: an institution's offices join only when OSM names no other operator (an EBAIS run by a cooperative does not).
  // `not`: names that never join, even when they start like the chain («delegacion de policia de transito»).
 const fits=c=>c.v.includes(p.vertical_id)&&!(c.operator&&p.tags?.operator&&!c.operator.test(fold(p.tags.operator)))&&!c.not?.test(name);
  let chain=byName.get(name);if(chain&&!fits(chain))chain=null;
  if(!chain&&q&&byQid.has(q)&&fits(byQid.get(q)))chain=byQid.get(q);
  // «Gollo Liberia»: the longest chain name the place's name starts with («colono agropecuario» before «el colono»).
  // `prefixes`: name starts of an institution's offices («ebais», «supervision escolar»), any length.
  let branch=false;
  if(!chain){let best=0;for(const c of CHAINS){if(!fits(c))continue;for(const n of [...(PREFIX.has(c.id)?c.names.filter(n=>n.length>=4):[]),...(c.prefixes??[])])if(n.length>best&&name.startsWith(n+' ')){best=n.length;chain=c;branch=true;}}}
  // `byOperator`: any place of the section whose OSM operator is the institution (CCSS hospitals and clinics).
  if(!chain&&p.tags?.operator){const o=fold(p.tags.operator);chain=CHAINS.find(c=>c.byOperator?.includes(p.vertical_id)&&c.operator.test(o))??null;if(chain)branch=true;}
  if(chain){plan.push({p,key:'chain:'+chain.id,chain,via:branch||byName.get(name)===chain?'name':'brand'});continue;}
  let qid=tagged.get(p.id);
  if(!qid){const m=learned.get(name+'|'+p.vertical_id);if(m&&m.size===1&&[...m.values()][0]>=2)qid=[...m.keys()][0];}
  if(qid){plan.push({p,key:'qid:'+qid,qid,via:tagged.has(p.id)?'brand':'name'});continue;}
  const sites=[[p.website,'website'],[p.tags?.['contact:website'],'osm'],[p.tags?.website,'osm'],[p.tags?.url,'osm'],[p.email??p.tags?.email??p.tags?.['contact:email'],'email']];
  // A website found by research (web search or Wikidata, name and location checked) wins over the e-mail domain.
  if(research.sites?.[p.slug])sites.unshift([research.sites[p.slug],'research']);
  for(const [v,from] of sites){
   const s=from==='email'?siteFromEmail(v):ownSite(v);if(!s)continue;
   plan.push({p,key:'site:'+s.host,site:s,from});break;
  }
 }
 return plan;
}

// ── Database, gently ───────────────────────────────────────────────────────────────────────────────────────
// 2026-12-10: the small test database was overloaded and the site went down. One request at a time, ≥ 1.1 s apart,
// keyset pages of 500 by primary key, and a long pause after anything slower than 5 s or failed; five in a row stop.
const DB_GAP=1100,DB_SLOW=5000,DB_REST=60_000;let dbLast=0,dbBad=0;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export async function gently(run,label){
 for(;;){
  const wait=dbLast+DB_GAP-Date.now();if(wait>0)await sleep(wait);
  const t0=Date.now();let r,failed=null;
  try{r=await run();if(r?.error)failed=r.error;}catch(e){failed=e;}
  const took=Date.now()-t0;dbLast=Date.now();
  if(!failed){
   if(took>DB_SLOW){console.log(`  base lenta (${took} ms en ${label}): pausa de 60 s`);await sleep(DB_REST);if(++dbBad>=5)throw new Error('Base de datos lenta: detenido. Relance más tarde (es idempotente).');}else dbBad=0;
   return r;
  }
  if(++dbBad>=5)throw failed;
  if(/ERR_HTTP2|session has been destroyed|GOAWAY/i.test(`${failed.message} ${failed.details??''} ${failed.cause?.code??''}`))throw new Error('La conexión HTTP/2 se cerró. Relance el mismo comando: continúa donde iba.');
  console.log(`  error en ${label} (${String(failed.message??failed).slice(0,120)}): pausa de 60 s`);await sleep(DB_REST);
 }
}

// ── Main ───────────────────────────────────────────────────────────────────────────────────────────────────
async function main(){
 const args=process.argv.slice(2),flag=n=>args.includes(n),val=n=>{const i=args.indexOf(n);return i>=0?args[i+1]:null;};
 let url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY??process.env.SERVICE_ROLE_KEY;
 if(val('--env-file')){
  const env=readFileSync(val('--env-file'),'utf8'),get=n=>env.match(new RegExp('^(?:export\\s+)?'+n+'=["\']?([^"\'\\r\\n]+)','m'))?.[1];
  url=get('NEXT_PUBLIC_SUPABASE_URL')??get('SUPABASE_URL');key=get('SUPABASE_SERVICE_ROLE_KEY')??get('SERVICE_ROLE_KEY');
 }
 if(!url||!key){console.error('Falta NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (o --env-file).');process.exit(2);}
 const host=new URL(url).hostname;
 if(!['127.0.0.1','localhost'].includes(host)&&!flag('--remote-ok')){console.error(`Base de datos no local (${host}): use --remote-ok solo con autorización del dueño.`);process.exit(2);}
 console.log('Base de datos:',host);
 const {createClient}=await import('@supabase/supabase-js');
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(u,o)=>fetch(u,{...o,signal:AbortSignal.timeout(15000)})}});
 /** Keyset pages by `id` (never offsets). */
 const byId=async(build,label)=>{const out=[];let last='00000000-0000-0000-0000-000000000000';for(;;){const r=await gently(()=>build().gt('id',last).order('id').limit(500),label);out.push(...r.data);if(r.data.length<500)return out;last=r.data.at(-1).id;}};
 if(flag('--remove'))return remove({db,val,flag,byId});

 sharp=(await import('sharp')).default;
 const cache=val('--cache')??join(tmpdir(),'ccr-logos');mkdirSync(join(cache,'img'),{recursive:true});
 // The list of places is read once and kept in the cache folder; delete snapshot.json to read it again.
 const snapshot=join(cache,'snapshot.json');
 let places,refs;
 if(existsSync(snapshot))({places,refs}=JSON.parse(readFileSync(snapshot,'utf8')));
 else{
  places=await byId(()=>db.from('dir_places').select('id,slug,name,vertical_id,website,email,verification_level').eq('status','published'),'negocios');
  refs=[];let b='00000000-0000-0000-0000-000000000000',n=-1;
  for(;;){
   const r=await gently(()=>db.from('dir_import_rows').select('batch_id,row_no,source_ref,place_id').eq('status','accepted').or(`batch_id.gt.${b},and(batch_id.eq.${b},row_no.gt.${n})`).order('batch_id').order('row_no').limit(500),'referencias');
   refs.push(...r.data);if(r.data.length<500)break;({batch_id:b,row_no:n}=r.data.at(-1));
  }
  writeFileSync(snapshot,JSON.stringify({places,refs}));
 }
 const osm=JSON.parse(await readFile(val('--osm')??join(homedir(),'dl/osm-data/out-v2/osm-pois.json'),'utf8')).elements??[];
 const tags=new Map(osm.map(e=>[`${e.type}/${e.id}`,e.tags??{}])),placeById=new Map(places.map(p=>[p.id,p]));
 for(const r of refs){const p=placeById.get(r.place_id),t=tags.get(r.source_ref);if(p&&t)p.tags={...p.tags,...t};}
 const only=val('--only');
 const research=JSON.parse(readFileSync(new URL('./logo-research.json',import.meta.url),'utf8'));
 let plan=planPlaces(places,research);
 if(only==='chains')plan=plan.filter(x=>x.chain||x.qid||x.file);if(only==='websites')plan=plan.filter(x=>x.site);
 const isChain=x=>!!(x.chain||x.qid||x.file);
 console.log(`Publicados: ${places.length} · candidatos de cadena: ${plan.filter(isChain).length} · con sitio propio: ${plan.filter(x=>x.site).length}`);

 // 1. Fetch one logo per source key (cached in <cache>/results.jsonl: re-runs only fetch what is missing).
 const file=join(cache,'results.jsonl'),results=new Map();
 if(existsSync(file))for(const l of readFileSync(file,'utf8').split('\n').filter(Boolean)){const j=JSON.parse(l);results.set(j.key,j);}
 const keys=new Map();for(const x of plan)if(!keys.has(x.key))keys.set(x.key,x);
 // `--retry`: websites that answered but gave no usable logo are fetched again with the sixth-round extractors
 // (never unreachable, blocked, parked or bot-check sites: those are skipped and listed, not worked around).
 const retry=flag('--retry')?new Set([...results.values()].filter(r=>r.key.startsWith('site:')&&!r.sha256&&/^(no logo|small|type|banner|blank|photo|image )/.test(r.reason)&&!r.retried).map(r=>r.key)):new Set();
 for(const k of (val('--refetch')??'').split(',').filter(Boolean))retry.add(k); // `--refetch chain:a,qid:Q1`: fetch these keys again
 const todo=[...keys.values()].filter(x=>(!results.has(x.key)||retry.has(x.key))&&!(flag('--cached')));
 const save=(k,r)=>{const j={key:k,...r};results.set(k,j);appendFileSync(file,JSON.stringify(j)+'\n');};
 const chainTodo=todo.filter(isChain);
 console.log(`Fuentes: ${keys.size} · por descargar: ${todo.length} (${chainTodo.length} cadenas)`);
 // Chains (Wikimedia, slow) and websites run side by side; websites share one limiter.
 const chains=async()=>{if(chainTodo.length){
  const p154=await wikidataLogos([...new Set(chainTodo.map(x=>x.chain?.qid??x.qid).filter(Boolean))]);
  for(const x of chainTodo){
   const q=x.chain?.qid??x.qid;let r={reason:'no P154'};
   const own=x.file??x.chain?.file;
   if(x.chain?.image){try{r=await fromImage(x.chain.image,{bg:x.chain.bg,cache});}catch(e){r={reason:'image '+e.message};}save(x.key,{...r,qid:q??null,chain:x.chain.id});console.log(' ',x.key,r.sha256?r.method:r.reason);continue;}
   for(const name of own?[own]:x.chain?.ownSiteOnly?[]:p154.get(q)??[]){try{r=await fromCommons(name,{cache});}catch(e){r={reason:'commons '+e.message};}if(r.sha256)break;}
   if(!r.sha256&&x.chain?.site){const w=await fromWebsite({host:x.chain.site},{chain:true,cache});if(w.sha256)r=w;else r={reason:`${r.reason}; site ${w.reason}`};}
   save(x.key,{...r,qid:q??null,chain:x.chain?.id??null});console.log(' ',x.key,r.sha256?r.method:r.reason);
  }
 }};
 const siteTodo=todo.filter(x=>x.site);let done=0,i=0;
 const websites=()=>Promise.all(Array.from({length:12},async()=>{
  while(i<siteTodo.length){
   const x=siteTodo[i++];let r;
   try{r=await fromWebsite(x.site,{chain:false,cache,name:x.p.name});}catch(e){r={reason:'error '+String(e.message).slice(0,80)};}
   save(x.key,retry.has(x.key)?{...r,retried:true}:r);if(++done%100===0)console.log(`  sitios ${done}/${siteTodo.length}`);
  }
 }));
 await Promise.all([chains(),websites()]);

 // 2. Quality gates.
 const rejects=JSON.parse(readFileSync(new URL('./logo-rejects.json',import.meta.url),'utf8'));
 const rejected=r=>rejects.keys[r.key]||rejects.sha256[r.sha256];
 // The same picture on unrelated websites is a theme / site-builder default, not a logo.
 const looks=new Map();
 for(const r of results.values())if(r.sha256&&r.key.startsWith('site:')){const s=looks.get(r.look)??new Set();s.add(domainLabel(r.key.slice(5)));looks.set(r.look,s);}
 const why={},accepted=[];
 const no=k=>{why[k]=(why[k]??0)+1;};
 for(const x of plan){
  const r=results.get(x.key);
  if(!r?.sha256){no(r?r.reason.replace(/(unreachable|image|error|commons).*/,'$1'):'not fetched');continue;}
  if(rejected(r)||rejects.slugs?.[x.p.slug]){no('rejected by eye');continue;}
  if(SPAM_TITLE.test(r.title??'')){no('spam site');continue;}
  if(x.site){
   if((looks.get(r.look)?.size??0)>=3){no('default icon shared by sites');continue;}
   // The website must be about THIS business (not its mall, hotel, franchise holder or a directory).
   const byDomain=domainMatchesName(x.p.name,x.site.host)||(r.final&&domainMatchesName(x.p.name,r.final));
   const root=x.site.path.replace(/\/(es|en|inicio|home|index\.(html?|php))?\/?$/i,'')==='';
   // For a researched site one distinctive word in the title is enough: the search already matched name and location.
   const byResearch=x.from==='research'&&distinctive(x.p.name).some(w=>w.length>=4&&fold(r.title??'').includes(w));
   // `research.ok`: a person matched this place with its site and looked at the logo (logo-research.json).
   if(!byDomain&&!byResearch&&!research.ok?.[x.p.slug]&&!(root&&titleMatchesName(x.p.name,r.title??''))){no('name does not match the site');continue;}
  }
  if(!['imported','unverified'].includes(x.p.verification_level)){no('claimed: the owner decides');continue;}
  accepted.push({...x,r});
 }
 const chainN=accepted.filter(isChain),siteN=accepted.filter(x=>x.site);
 console.log('Descartes:',JSON.stringify(why));
 console.log(`Logos aceptados: ${accepted.length} negocios (${(100*accepted.length/places.length).toFixed(1)} % de ${places.length}) · cadenas ${chainN.length} negocios / ${new Set(chainN.map(x=>x.r.sha256)).size} logos · sitios propios ${siteN.length} negocios / ${new Set(siteN.map(x=>x.r.sha256)).size} logos`);
 writeFileSync(join(cache,'accepted.json'),JSON.stringify(accepted.map(x=>({id:x.p.id,slug:x.p.slug,name:x.p.name,key:x.key,from:x.from??x.via,sha256:x.r.sha256,imageUrl:x.r.imageUrl,method:x.r.method})),null,1));
 await sheets(cache,accepted);
 if(!flag('--apply')){console.log('Dry run: no se escribió nada. Hojas de revisión en',cache,'· use --apply.');return;}

 // 3. Apply: chains first, in small steps (one write per second at most). Row ids derive from the place, so a re-run
 //    inserts nothing twice and never revives a removed logo.
 const made=await db.storage.createBucket(BUCKET,{public:true,fileSizeLimit:524288,allowedMimeTypes:['image/png']});
 if(made.error&&!/exist/i.test(made.error.message))throw made.error;
 const {derivedUuid}=await import('../../src/lib/directory/photo-pipeline.ts');
 // Places already sent in an earlier run with this cache are skipped, so a re-run barely touches the database.
 const sentFile=join(cache,`sent-${host.split('.')[0]}.txt`),sent=new Set(existsSync(sentFile)?readFileSync(sentFile,'utf8').split('\n'):[]);
 const ordered=[...chainN,...siteN].filter(x=>!sent.has(x.p.id)),uploaded=new Map(),doneFile=join(cache,`uploaded-${host.split('.')[0]}.txt`);
 const already=new Set(existsSync(doneFile)?readFileSync(doneFile,'utf8').split('\n'):[]);
 let inserted=0;
 for(let n=0;n<ordered.length;n+=100){
  const rows=[];
  for(const x of ordered.slice(n,n+100)){
   const sha=x.r.sha256,path=sha+'.png';
   if(!uploaded.has(sha)){
    if(!already.has(sha)){
     await gently(async()=>{const up=await db.storage.from(BUCKET).upload(path,readFileSync(join(cache,'img',path)),{contentType:'image/png',upsert:true,cacheControl:'86400'});return up;},'archivo');
     appendFileSync(doneFile,sha+'\n');
    }
    uploaded.set(sha,db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl);
   }
   rows.push({id:await derivedUuid('dir-place-logo',x.p.id,'import'),place_id:x.p.id,kind:'logo',url:uploaded.get(sha),source_id:'contratacr',sort:100,status:'active',origin:'seed',
    attribution:{source:SOURCE,method:x.r.method,sourceUrl:x.r.sourceUrl,imageUrl:x.r.imageUrl,key:x.key,qid:x.r.qid??null,sha256:sha}});
  }
  const r=await gently(()=>db.from('dir_place_media').upsert(rows,{onConflict:'id',ignoreDuplicates:true}).select('id'),'filas');
  inserted+=r.data.length;
  appendFileSync(sentFile,ordered.slice(n,n+100).map(x=>x.p.id+'\n').join(''));
  if((n/100)%5===0)console.log(`  ${Math.min(n+100,ordered.length)}/${ordered.length} negocios · ${uploaded.size} archivos`);
 }
 console.log(`Insertados: ${inserted} (archivos: ${uploaded.size}) · ya estaban: ${ordered.length-inserted}`);
}

/** Contact sheets of every distinct accepted logo, so a person can look at all of them before --apply. */
async function sheets(cache,accepted){
 const seen=new Map();for(const x of accepted){const e=seen.get(x.r.sha256)??{key:x.key,name:x.p.name,n:0};e.n++;seen.set(x.r.sha256,e);}
 const list=[...seen].sort((a,b)=>Number(a[1].key.startsWith('site:'))-Number(b[1].key.startsWith('site:'))||a[1].key.localeCompare(b[1].key));
 const COLS=8,ROWS=6,W=170,H=196,esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
 for(let s=0;s*COLS*ROWS<list.length;s++){
  const part=list.slice(s*COLS*ROWS,(s+1)*COLS*ROWS),layers=[];
  for(const [i,[sha,e]] of part.entries()){
   const left=(i%COLS)*W,top=Math.floor(i/COLS)*H;
   layers.push({input:await sharp(join(cache,'img',sha+'.png')).resize(140,140).extend({top:1,bottom:1,left:1,right:1,background:'#888888'}).png().toBuffer(),left:left+14,top:top+6});
   const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="44" font-family="Helvetica" font-size="11" fill="#000"><text x="4" y="13" font-weight="bold">${s*COLS*ROWS+i}. ${esc(e.name.slice(0,22))} (${e.n})</text><text x="4" y="28">${esc(e.key.slice(0,28))}</text></svg>`;
   layers.push({input:Buffer.from(svg),left,top:top+150});
  }
  await sharp({create:{width:COLS*W,height:Math.ceil(part.length/COLS)*H,channels:3,background:'#e9edf2'}}).composite(layers).png().toFile(join(cache,`sheet-${String(s).padStart(2,'0')}.png`));
 }
 writeFileSync(join(cache,'sheet-index.json'),JSON.stringify(list.map(([sha256,e],n)=>({n,sha256,...e}))));
}

/** Takedown: marks imported logo rows 'removed' (a later run never brings them back) and deletes unused files. */
async function remove({db,val,flag,byId}){
 const slug=val('--slug'),domain=val('--domain')?.replace(/^www\./,''),qid=val('--qid'),chain=val('--chain'),sha=val('--sha');
 if(!slug&&!domain&&!qid&&!chain&&!sha&&!flag('--all')){console.error('Indique --slug, --domain, --qid, --chain, --sha o --all.');process.exit(2);}
 const columns='id,place_id,status,attribution';
 let rows;
 if(slug){
  const p=await gently(()=>db.from('dir_places').select('id').eq('slug',slug).maybeSingle(),'negocio');
  if(!p.data){console.error('No existe ese negocio.');process.exit(2);}
  rows=(await gently(()=>db.from('dir_place_media').select(columns).eq('place_id',p.data.id).eq('kind','logo'),'logos')).data.filter(r=>r.attribution?.source===SOURCE);
 }else rows=await byId(()=>db.from('dir_place_media').select(columns).eq('kind','logo').eq('attribution->>source',SOURCE),'logos');
 const everything=rows;
 if(domain)rows=rows.filter(r=>{const a=r.attribution;return a.key==='site:'+domain||[a.sourceUrl,a.imageUrl].some(u=>{try{return new URL(u).hostname.replace(/^www\./,'')===domain;}catch{return false;}});});
 if(qid)rows=rows.filter(r=>r.attribution.qid===qid);
 if(chain)rows=rows.filter(r=>r.attribution.key==='chain:'+chain);
 if(sha)rows=rows.filter(r=>r.attribution.sha256===sha);
 rows=rows.filter(r=>r.status!=='removed');
 for(let n=0;n<rows.length;n+=100)await gently(()=>db.from('dir_place_media').update({status:'removed'}).in('id',rows.slice(n,n+100).map(x=>x.id)),'quitar');
 // The file is deleted when no other business still uses it (a chain's shared file stays while a branch shows it).
 const gone=new Set(rows.map(r=>r.id)),dead=[];
 for(const sha of new Set(rows.map(r=>r.attribution.sha256))){
  const others=slug
   ?(await gently(()=>db.from('dir_place_media').select('id').eq('kind','logo').eq('status','active').eq('attribution->>sha256',sha).limit(1),'uso del archivo')).data.length>0
   :everything.some(r=>r.status==='active'&&!gone.has(r.id)&&r.attribution.sha256===sha);
  if(!others)dead.push(sha+'.png');
 }
 for(let n=0;n<dead.length;n+=50)await gently(()=>db.storage.from(BUCKET).remove(dead.slice(n,n+50)),'borrar archivos');
 console.log(`Logos quitados: ${rows.length} · archivos borrados: ${dead.length}`);
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href)await main();

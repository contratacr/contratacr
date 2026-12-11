import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ownSite,siteFromEmail,domainMatchesName,titleMatchesName,logoCandidates,extraCandidates,manifestIcons,aboutLink,publicAddress,imageType,planPlaces} from './logos.mjs';
import {monogramInitials} from '../../src/lib/directory/monogram.ts';

test('only the business\'s own website counts',()=>{
 assert.equal(ownSite('http://www.farmaciachavarria.com/tienda').host,'farmaciachavarria.com');
 for(const v of ['https://facebook.com/x','instagram.com/x','https://www.tripadvisor.co/x','https://x.wixsite.com/y','https://127.0.0.1/','https://printer.local/','ftp://x.com','https://x.com:8080/'])assert.equal(ownSite(v),null,v);
 assert.equal(siteFromEmail('info@gmail.com'),null);
 assert.equal(siteFromEmail('info@hotelbelmar.net').host,'hotelbelmar.net');
});
test('private and local addresses are refused',()=>{
 for(const a of ['10.0.0.1','127.0.0.1','192.168.1.1','169.254.169.254','172.20.0.1','100.64.0.1','0.0.0.0'])assert.equal(publicAddress(a,4),false,a);
 assert.equal(publicAddress('::1',6),false);assert.equal(publicAddress('fd00::1',6),false);assert.equal(publicAddress('104.18.1.1',4),true);
});
test('the website has to be about this business',()=>{
 assert.ok(domainMatchesName('Farmacia Chavarría','farmaciachavarria.com'));
 assert.ok(domainMatchesName('Hotel Belmar','hotelbelmar.net'));
 assert.ok(!domainMatchesName('Restaurante El Mirador','sinac.go.cr'));
 assert.ok(!domainMatchesName('Soda La Parada','multiplaza.com'));
 assert.ok(titleMatchesName('Cabinas Las Olas','Las Olas | Santa Teresa')===false,'one short word is not enough');
 assert.ok(titleMatchesName('Hotel Tropical Paradise','Tropical Paradise · Inicio'));
});
test('logo candidates: declared icons only, never og:image or SVG',()=>{
 const html=`<link rel="icon" href="/a.svg"><link rel="apple-touch-icon" sizes="180x180" href="/touch.png"><meta property="og:image" content="/photo.jpg">
 <script type="application/ld+json">{"@type":"Organization","logo":{"url":"https://x.cr/logo.png"}}</script><link rel="icon" sizes="32x32" href="/small.png">`;
 const urls=logoCandidates(html,'https://x.cr/').map(c=>c.url);
 assert.deepEqual(urls,['https://x.cr/touch.png','https://x.cr/logo.png','https://x.cr/apple-touch-icon.png']);
 assert.equal(imageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')),null);
});
test('chains join by exact name and section only',()=>{
 const place=(name,vertical_id)=>({id:name+vertical_id,name,vertical_id,tags:{}});
 const keys=planPlaces([place('Palí','grocery'),place('Pali Pizza','restaurant'),place('Delta','fuel'),place('Delta','retail')]).map(x=>x.p.id+'>'+x.key);
 assert.deepEqual(keys,['Palígrocery>chain:pali','Deltafuel>chain:delta']);
});
test('monogram initials skip generic words',()=>{
 assert.equal(monogramInitials('Soda La Perla'),'P');
 assert.equal(monogramInitials('Restaurante El Fogón de Leña'),'FL');
 assert.equal(monogramInitials('Hotel Ángel Azul'),'ÁA');
 assert.equal(monogramInitials("Papa John's"),'PJ');
 assert.equal(monogramInitials('La Soda'),'S');
 assert.equal(monogramInitials('24/7'),'27');
});

test('sixth round: manifest, SVG icons and one «Nosotros» page',()=>{
 const html='<link rel="manifest" href="/site.webmanifest"><link rel="mask-icon" href="/pin.svg"><link rel="icon" type="image/svg+xml" href="/i.svg"><script type="application/ld+json">{"@type":"Organization","logo":"https://x.cr/logo.svg"}</script>';
 assert.deepEqual(extraCandidates(html,'https://x.cr/').map(c=>c.method+' '+c.url),['manifest https://x.cr/site.webmanifest','svg-icon https://x.cr/i.svg','declared-logo-svg https://x.cr/logo.svg','svg-icon https://x.cr/favicon.svg']);
 const icons=manifestIcons({icons:[{src:'a.png',sizes:'144x144'},{src:'b.png',sizes:'512x512'},{src:'m.png',sizes:'512x512',purpose:'monochrome'},{src:'c.png',sizes:'192x192'}]},'https://x.cr/m/');
 assert.deepEqual(icons.map(i=>i.url),['https://x.cr/m/b.png','https://x.cr/m/c.png']);
 assert.equal(aboutLink('<a href="https://otro.com/nosotros">Nosotros</a><a href="/quienes-somos"><span>Quiénes somos</span></a>','https://www.x.cr/'),'https://www.x.cr/quienes-somos');
 assert.equal(aboutLink('<a href="#c">Contacto</a><a href="/blog">Blog</a>','https://x.cr/'),null);
});

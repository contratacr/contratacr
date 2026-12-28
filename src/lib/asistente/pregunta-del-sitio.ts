/**
 * With the model first (round 102), «¿Ustedes tienen app para iPhone?» and «¿Los profesionales están verificados?» were answered «no tengo información», and how
 * to offer a work here had no button. The site knows them: these questions go to its own answers and not to the model. Pure.
 */
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const APP=/\b(?:tienen|tiene|hay|existe|bajo|descarg\w*|instal\w*|do you have|is there|download|install)\b.{0,24}\b(?:app|aplicacion)\b(?! (?:de|para) (?!iphone|android|celular|telefono|ustedes|contratacr))/;
const VERIFICADOS=/\b(?:profesionales|negocios|personas|gente|proveedores|professionals|pros|providers|people|workers)\b.{0,30}\b(?:verificad[oa]s|(?:los|las) (?:verifican|revisan|investigan)|verified|vetted|background checked)\b|\b(?:los|las) (?:revisan|verifican|investigan)\b.{0,20}\b(?:ustedes|antes)\b|\b(?:verifican|revisan|investigan|do you (?:verify|vet)) (?:a )?(?:los |las |the )?(?:profesionales|negocios|proveedores|professionals|pros|providers)\b/;
const OFRECE=/\b(?:ofrecer|anunciar|publicar|offer|advertise|list) (?:mis?|nuestros|my|our) (?:servicios?|trabajos?|negocio|services?|business|work)\b|\b(?:registr\w*|inscrib\w*|sign up|register) (?:\w+ )?(?:como|as) (?:un |una |a )?(?:profesional|professional|pro)\b/;
export const preguntaDelSitio=(texto:string):boolean=>{const t=llano(texto);return t.split(' ').length<=18&&!/\b(?:carta|curriculum|mensaje|anuncio|letter|resume|message|ad)\b/.test(t)&&(APP.test(t)||VERIFICADOS.test(t)||OFRECE.test(t));};

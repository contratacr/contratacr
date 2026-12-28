import {brandedEmailDocument,sendBrevoEmail} from '@/lib/email/send';
import type {Letter} from './base';

// The e-mails of the accounts, with the words of supabase/email-templates. They go out by the same service as today (Resend) if its key is in ACCOUNTS_KEYS; without it, by the
// one of the rest of the site. Resend is preferred: the other one keeps a copy of what it sends, and the codes are inside.
const TEXT:Record<Letter,{subject:string;title:string;body:string;button?:string;foot:string}>={
 signup:{subject:'Su código de confirmación - ContrataCR',title:'Confirme su correo',body:'Ingrese este código en la pantalla de registro para activar su cuenta.',foot:'Si no creó esta cuenta, puede ignorar este correo.'},
 magiclink:{subject:'Su código de acceso - ContrataCR',title:'Su código de ContrataCR',body:'Escriba este código en ContrataCR para confirmar que es usted. Es de un solo uso y caduca pronto.',foot:'Si no solicitó este código, puede ignorar este correo.'},
 recovery:{subject:'Restablezca su contraseña - ContrataCR',title:'Restablezca su contraseña',body:'Recibimos una solicitud para restablecer la contraseña de su cuenta. Use este botón para crear una nueva.',button:'Crear nueva contraseña',foot:'Si no solicitó este cambio, ignore el correo y su contraseña seguirá igual.'},
 email_change:{subject:'Confirme su nuevo correo - ContrataCR',title:'Confirme su nuevo correo',body:'Solicitó cambiar el correo de su cuenta de {from} a {next}. Para terminar, confirme el cambio desde los dos correos.',button:'Confirmar cambio',foot:'Si no solicitó este cambio, ignore este correo y su cuenta seguirá igual.'},
};
const safe=(s:string)=>s.replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
export function letterHtml(l:{kind:Letter;code:string;link:string;from?:string;next?:string},site:string):{subject:string;html:string}{
 const t=TEXT[l.kind],url=new URL('/auth/callback',site),p=(s:string,size=15,color='#374151')=>`<p style="font-size:${size}px;line-height:1.65;color:${color};margin:0 0 22px">${s}</p>`;
 url.searchParams.set('token_hash',l.link);url.searchParams.set('type',l.kind);if(l.kind==='recovery')url.searchParams.set('next','/es/reset-password');
 const body=t.body.replace('{from}',`<strong>${safe(l.from??'')}</strong>`).replace('{next}',`<strong>${safe(l.next??'')}</strong>`);
 const act=t.button?`<div style="text-align:center;margin:0 0 22px"><a href="${safe(url.href)}" style="display:inline-block;padding:14px 28px;background:#009fd9;border-radius:12px;color:#fff;font-size:15px;font-weight:700;text-decoration:none">${t.button}</a></div>`
  :`<div class="ccr-email-code" style="text-align:center;font-size:36px;line-height:1.2;font-weight:700;letter-spacing:8px;color:#009fd9;margin:0 0 22px">${l.code}</div>`;
 return {subject:t.subject,html:brandedEmailDocument({title:t.title,origin:site,bodyHtml:`<h1 style="font-size:21px;line-height:1.25;margin:0 0 10px">${t.title}</h1>${p(body)}${act}${p(t.foot,13,'#6b7280')}`})};
}
export async function sendLetter(l:{kind:Letter;to:string;code:string;link:string;from?:string;next?:string},site:string,resend:string|undefined,fetcher:typeof fetch=fetch):Promise<boolean>{
 const {subject,html}=letterHtml(l,site);
 if(!resend)return (await sendBrevoEmail({to:l.to,subject,html})).ok;
 const r=await fetcher('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(6_000),headers:{Authorization:`Bearer ${resend}`,'Content-Type':'application/json'},body:JSON.stringify({from:'ContrataCR <soporte@contratacr.com>',to:[l.to],subject,html})});
 if(!r.ok)console.error('[cuentas] letter',r.status);
 return r.ok;
}

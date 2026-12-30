'use client';
import {Input} from '@/components/ui/input';
import {Desplegable} from '@/components/ui/desplegable';
import {useLocale} from 'next-intl';
import {PRO_EINVOICE_VISIBLE} from '@/lib/pro/einvoice-switch';
import {useProInternalTester} from './coming-soon-gate';
import type {InvoiceIssuer} from '@/lib/pro/invoice-preparation';
export function InvoiceIssuerFields({value,onChange}:{value:InvoiceIssuer;onChange:(value:InvoiceIssuer)=>void}){
 const en=useLocale()==='en',tester=useProInternalTester(),t=(es:string,eng:string)=>en?eng:es;
 function text(key:keyof InvoiceIssuer,label:string,maxLength:number,type='text'){return <label className="block text-sm font-medium text-[#374151]">{label}<span className="mt-1 block font-normal"><Input data-issuer-field={key} autoCorrect="off" autoCapitalize="none" spellCheck={false} aria-label={label} value={value[key]} type={type} maxLength={maxLength} onChange={e=>onChange({...value,[key]:e.target.value})}/></span></label>;}
 return <div className="space-y-3">
 {text('issuerName',t('Nombre o razón social de su negocio','Issuer legal name'),160)}
 <label className="block text-sm font-medium text-[#374151]">{t('Tipo de identificación de su negocio','Issuer identification type')}<span className="mt-1 block font-normal"><Desplegable aria-label={t('Tipo de identificación de su negocio','Issuer identification type')} value={value.issuerIdType} onChange={e=>onChange({...value,issuerIdType:e.target.value as InvoiceIssuer['issuerIdType']})}><option value="">{t('Por definir','To be defined')}</option><option value="individual">{t('Persona física','Individual')}</option><option value="company">{t('Persona jurídica','Company')}</option><option value="dimex">DIMEX</option><option value="nite">NITE</option><option value="foreign">{t('Identificación extranjera','Foreign identification')}</option></Desplegable></span></label>
 {text('issuerId',t('Identificación de su negocio','Issuer identification'),40)}
 {text('issuerEmail',t('Correo de su negocio','Issuer email'),254,'email')}{text('issuerPhone',t('Teléfono de su negocio (opcional)','Issuer phone (optional)'),30,'tel')}
 {text('issuerAddress',t('Dirección de su negocio','Issuer address'),500)}{/* Only electronic invoicing asks for it: without it, it shows where one is already saved. */}{(PRO_EINVOICE_VISIBLE||tester||!!value.issuerActivity)&&text('issuerActivity',t('Código de actividad económica','Economic activity code'),12)}
 </div>;
}

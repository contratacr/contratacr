'use client';
import {PRO_EINVOICE_VISIBLE} from '@/lib/pro/einvoice-switch';
import type {ReactNode} from 'react';
import {useLocale} from 'next-intl';
import {useAuth} from '@/hooks/use-auth';

/**
 * Factura electrónica «Próximamente» (owner 2026-12-10): until ContrataCR's own company (S.R.L.) is set up and Hacienda's
 * test environment accepts a document, businesses see this notice instead of the e-invoice screens (only with `PRO_EINVOICE_ENABLED` on; off, a neutral line). Regular invoices
 * (draft, PDF, send, payments) keep working. Internal test accounts (@contratacr.test, e.g. e2e.pro) still see the real
 * screens so the pipeline can be tested.
 */
export function EinvoiceGate({children}:{children:ReactNode}){
 const en=useLocale()==='en',{user}=useAuth();
 const email=user?.email?.toLowerCase()??'';
 if(email.endsWith('@contratacr.test')&&email!=='demo-pro@contratacr.test')return <>{children}</>;
 // Off (`PRO_EINVOICE_ENABLED`): an old address says what does work here, without naming e-invoicing.
 if(!PRO_EINVOICE_VISIBLE)return <p data-einvoice-off className="py-2 text-[15px] leading-6 text-[#52627a]">{en?'Prepare what you charge and record the payments you receive in "Invoices".':'Prepare lo que cobra y anote los pagos que recibe en "Cobros".'}</p>;
 return <section data-einvoice-coming-soon className="space-y-2 py-2">
  <h2 className="text-[17px] font-extrabold text-[#162543]">{en?'Electronic invoicing · Coming soon':'Factura electrónica · Próximamente'}</h2>
  <p className="text-[15px] leading-6 text-[#52627a]">{en?'Soon you will send your invoices to Hacienda from here. Meanwhile you can create, print and send regular invoices and record payments.':'Pronto podrá enviar sus facturas a Hacienda desde aquí. Mientras tanto puede preparar, imprimir y enviar cobros y registrar pagos.'}</p>
 </section>;
}

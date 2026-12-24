import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {PaymentLinkPortal} from '@/components/pro/payment-link-portal';
import {PRO_ENABLED} from '@/lib/pro/enabled';

// Round 6A: public hosted page of a payment link (/pagar#enlace=…). Local development only.
export async function generateMetadata({params}:{params:Promise<{locale:string}>}):Promise<Metadata>{
 const {locale}=await params;
 const t=await getTranslations({locale,namespace:'pageTitles'});
 return {title:`${t('onlinePayment')} · ContrataCR`,robots:{index:false,follow:false},referrer:'no-referrer'};
}
export default function PaymentLinkPage(){
 if(!PRO_ENABLED)notFound();
 return <PaymentLinkPortal/>;
}

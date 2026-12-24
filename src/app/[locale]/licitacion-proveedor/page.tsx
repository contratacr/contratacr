import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {BidVendorPortal} from '@/components/pro/bid-vendor-portal';
import {PRO_ENABLED} from '@/lib/pro/enabled';

// Row 53: public vendor page of a bid invitation. Local development only.
export async function generateMetadata({params}:{params:Promise<{locale:string}>}):Promise<Metadata>{
 const {locale}=await params;
 const t=await getTranslations({locale,namespace:'pageTitles'});
 return {title:`${t('bidInvitation')} · ContrataCR`,robots:{index:false,follow:false},referrer:'no-referrer'};
}
export default function BidVendorPortalPage(){
 if(!PRO_ENABLED)notFound();
 return <BidVendorPortal/>;
}

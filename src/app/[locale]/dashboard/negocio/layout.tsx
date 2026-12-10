import type {ReactNode} from 'react';
import {DIR_ENABLED} from '@/lib/directory/feature-flags';
import {BusinessShell} from '@/components/directory/business-shell';

// Phone back arrow for every «Mi negocio» page. With the directory flag off the pages are 404 and nothing is added.
export default async function BusinessLayout({children,params}:{children:ReactNode;params:Promise<{locale:string}>}){
 if(!DIR_ENABLED)return <>{children}</>;
 const {locale}=await params;
 return <BusinessShell en={locale==='en'}>{children}</BusinessShell>;
}

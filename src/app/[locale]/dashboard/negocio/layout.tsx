import type {Metadata} from 'next';
import { getTranslations } from "next-intl/server";
import type {ReactNode} from 'react';
import {DIR_ENABLED} from '@/lib/directory/feature-flags';
import {BusinessShell} from '@/components/directory/business-shell';

export async function generateMetadata({params}:{params:Promise<{locale:string}>}):Promise<Metadata>{
 const {locale}=await params;
 const t = await getTranslations({ locale, namespace: "pageTitles" });
 return {title: `${t("business")} | ContrataCR`,robots:{index:false,follow:false}};
}

// Phone back arrow for every «Mi negocio» page. With the directory flag off the pages are 404 and nothing is added.
export default async function BusinessLayout({children,params}:{children:ReactNode;params:Promise<{locale:string}>}){
 if(!DIR_ENABLED)return <>{children}</>;
 const {locale}=await params;
 return <BusinessShell en={locale==='en'}>{children}</BusinessShell>;
}

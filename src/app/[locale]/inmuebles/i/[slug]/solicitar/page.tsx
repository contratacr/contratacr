import type {Metadata} from 'next';
import {ListingRequestPage} from '@/components/directory/listing-request-page';

// Multivertical V5 (2026-11-28): request form of a listing (listing-request-page.tsx). noindex.
export const dynamic='force-dynamic';
export const metadata:Metadata={robots:{index:false,follow:false}};
export default async function Route({params,searchParams}:{params:Promise<{locale:string;slug:string}>;searchParams:Promise<{accion?:string}>}){
 const {locale,slug}=await params,{accion}=await searchParams;
 return <ListingRequestPage vertical="inmuebles" locale={locale} slug={slug} accion={typeof accion==='string'?accion:undefined}/>;
}

'use client';
import {useContext} from 'react';
import {PanelListSkeleton} from '@/components/ui/content-loading';
import {PanelBodyReady} from '@/components/ui/section-skeletons';
import {JobOpening} from './job-opening';
import {openJobOf,useProSearchParams} from './use-pro-search-params';

/**
 * The loading shape of a business section while its code arrives (owner 2026-12-12: «los esqueletos no coinciden con
 * lo que hay en la opción»). It has the rows the section opens with — its search row, its filter tabs, its list — so
 * the section's own skeleton (or its content) takes over without a change of shape.
 */
export function proSectionLoadingShape(tab:string,params:{get:(key:string)=>string|null}){
 // «Mi negocio» and a group: rows with an icon circle, as many as the screen lists.
 if(tab==='pro_tools')return {rows:params.get('grupo')?6:8,compacto:false};
 if(['pro_leads','pro_clients','pro_inventory','pro_expenses','pro_files','pro_projects'].includes(tab))return {withSearch:true};
 if(tab==='pro_estimates'||tab==='pro_tasks')return {withSearch:true,withTabs:true};
 if(tab==='pro_billing'||tab==='pro_notifications')return {withTabs:true};
 if(tab==='pro_company'&&params.get('empresa')==='ayuda')return {withSearch:true,withTabs:true};
 if(tab==='pro_company'&&params.get('empresa')==='proveedores')return {withSearch:true};
 return {};
}

export function ProSectionLoading(){
 const params=useProSearchParams(),ready=useContext(PanelBodyReady);
 if(openJobOf(params))return <JobOpening/>;
 if(ready)return ready;
 return <PanelListSkeleton compacto rows={3} {...proSectionLoadingShape(params.get('tab')??'',params)}/>;
}

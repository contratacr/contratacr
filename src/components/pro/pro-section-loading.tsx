'use client';
import {useContext} from 'react';
import {PanelListSkeleton} from '@/components/ui/content-loading';
import {PanelBodyReady} from '@/components/ui/section-skeletons';
import {EsqueletoDeSeccion,type Parte} from './esqueleto-de-seccion';
import {JobOpening} from './job-opening';
import {openJobOf,useProSearchParams} from './use-pro-search-params';

/**
 * The loading shape of a business section while its code arrives (owner 2026-12-12: «los esqueletos no coinciden con
 * lo que hay en la opción»): its button, its filter tabs, its search and its list, in the order the section has them, so
 * its own controls and its own list skeleton take their place without a jump.
 */
const FORMAS:Record<string,Parte[]>={
 pro_leads:['boton','buscar-y-filtrar','filas'],
 pro_projects:['boton','buscar-y-filtrar','filas'],
 pro_clients:['boton','pestanas','buscar','filas'],
 pro_inventory:['boton','pestanas','buscar','filas'],
 pro_agenda:['boton','pestanas','filas'],
 quotes:['boton','pestanas','buscar','filas'],
 pro_estimates:['boton','pestanas','buscar','filas'],
 pro_tasks:['boton','pestanas','buscar-y-filtrar','filas'],
 pro_hours:['pestanas',48,'filas'],
 pro_billing:['boton','pestanas','buscar',72,'filas'],
 pro_payments:['pestanas','buscar-y-filtrar','filas'],
 pro_expenses:['boton','buscar','filas'],
 pro_files:['boton','botones','pestanas','buscar-y-filtrar','filas'],
 pro_notifications:['pestanas',44,'filas'],
 pro_reports:['campos','cifras','tarjetas'],
 pro_editions:[176,'filas'],
};
/** The screens of «Negocio», «Marketing» and «Configuración» that share one tab, by their view. */
const FORMAS_DE_VISTA:Record<string,Parte[]>={
 proveedores:[40,'boton','pestanas','buscar-y-filtrar','filas'],
 ayuda:['buscar','buscar','filas'],
 formacion:['buscar','buscar','filas'],
 perfil:['tarjetas'],
 soporte:['tarjetas'],
 reuniones:['tarjetas'],
 formulario:[20,'tarjetas'],
 categorias:[40,'tarjetas'],
 catalogos:[40,'tarjetas'],
};
export function proSectionLoadingShape(tab:string,params:{get:(key:string)=>string|null}):Parte[]{
 if(tab!=='pro_company')return FORMAS[tab]??['filas'];
 const view=params.get('empresa');
 return view&&FORMAS_DE_VISTA[view]||[40,'filas'];
}

export function ProSectionLoading(){
 const params=useProSearchParams(),ready=useContext(PanelBodyReady),tab=params.get('tab')??'';
 if(openJobOf(params))return <JobOpening/>;
 if(ready)return ready;
 // A group of the menu: rows with an icon circle, as many as the screen lists.
 if(tab==='pro_tools')return <PanelListSkeleton rows={params.get('grupo')?6:8}/>;
 return <EsqueletoDeSeccion partes={proSectionLoadingShape(tab,params)}/>;
}

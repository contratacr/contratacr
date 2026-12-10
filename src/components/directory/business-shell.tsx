'use client';
import type {ReactNode} from 'react';
import {useSelectedLayoutSegment} from 'next/navigation';
import {DirectoryShell} from '@/components/directory/directory-shell';
import {SectionHeaderTitle} from '@/components/mobile/section-header-title';

// Phone bar of the «Mi negocio» pages (/dashboard/negocio/*): «← <screen>» (server-painted through DirectoryShell, then
// published by SectionHeaderTitle). The hub goes back to the account panel, each tool to the hub.
const TITLES:Record<string,[string,string]>={
 estadisticas:['Estadísticas','Statistics'],resenas:['Reseñas','Reviews'],mensajes:['Mensajes','Messages'],fotos:['Fotos','Photos'],
 ofertas:['Promociones','Promotions'],perfil:['Contacto, horario y descripción','Contact, hours and description'],menu:['Menú','Menu'],
 reservas:['Reservas de mesa','Table reservations'],lugar:['Eventos y "Pedir"','Events and "Order"'],
};
export function BusinessShell({en,children}:{en:boolean;children:ReactNode}){
 const segment=useSelectedLayoutSegment(),pair=segment?TITLES[segment]:undefined;
 const title=pair?(en?pair[1]:pair[0]):(en?'My business':'Mi negocio');
 return <DirectoryShell section={{title}}>
  <SectionHeaderTitle title={title} fallbackHref={pair?'/dashboard/negocio':'/dashboard/profesional'} tambienEnLaWeb/>
  {children}
 </DirectoryShell>;
}

import type {ReactNode} from 'react';
import {ChevronRight,Globe,Star} from 'lucide-react';
import {cn} from '@/lib/utils';
import {horaJunta} from '@/lib/clock-time';
import {GoogleMapsIcon,WazeIcon} from '@/components/ui/nav-app-icons';
import { ROW_ICON } from "@/lib/visuals/row-icon";

/**
 * THE phone layout of a profile (owner 2026-12-10, «tiene que ser exactamente igual que en los negocios»). The
 * professional profile (profile-client.tsx, directory on) and the business page (place-page.tsx) are both built from
 * these pieces, so they cannot drift apart. Same order on both (Yelp / Google Maps pattern):
 *   1. header: photo, name + verified · rating · category · zone · open status
 *   2. quick actions: equal-width icon + label buttons, only what exists and is not in the bottom bar, never sideways
 *   3. tabs (SpyTabs): Información · … · Fotos · Reseñas
 *   4. «Información»: description and facts → Ubicación → Horario → Contacto (website and social networks as rows)
 * Sections are flat on white, split by a soft grey band; rows are split by a thin line.
 * No hooks here: the business page renders it on the server, the professional profile on the client.
 */

/** Identity block: flat (no card) on every width; computers follow the phone, bigger (owner 2026-12-11). */
export const PROFILE_HEADER_FLAT='rounded-none border-0 bg-transparent !px-0 pb-0 shadow-none lg:!py-0';
/** Same spacing above the identity block with and without the cover photo. */
export const profileHeaderSpacing=(cover:boolean)=>cover?'max-lg:mb-1 max-lg:pt-1':'max-lg:mb-1 max-lg:pt-0';
/** Name size on phones, one step bigger than the account panel's heading. */
export const PROFILE_NAME_PHONE='max-lg:text-[22px] max-lg:leading-tight max-lg:tracking-tight lg:text-[32px] lg:font-extrabold lg:leading-tight lg:tracking-tight';

/** «★ 4.8 · 12 reseñas · ₡₡» (or «Sin reseñas todavía»). `children` is the rating link/button. */
export function ProfileRatingLine({children,priceLevel,priceLabel,className,...data}:{children?:ReactNode;priceLevel?:string|null;priceLabel?:string;className?:string}&Record<`data-${string}`,string|number|undefined>){
 return <p className={cn('mt-1.5 flex flex-wrap items-center gap-x-1.5 text-[13.5px] text-[#68778d]',className)} {...data}>
  {children}
  {priceLevel&&<>{children?<span aria-hidden="true">·</span>:null}<span data-place-price-level className="font-bold text-[#162543]" aria-label={priceLabel}>{priceLevel}</span></>}
 </p>;
}
/** Orange star, bold average, «N reseñas»; goes inside the page's own link or button. */
export function ProfileRatingValue({average,label}:{average:string;label:string}){
 return <><Star aria-hidden="true" className="h-4 w-4 shrink-0 fill-[#ff9b32] text-[#ff9b32]"/>
  <span className="text-[14.5px] font-bold text-[#162543]">{average}</span>
  <span className="whitespace-nowrap">{label}</span></>;
}
/** «Electricidad · Alajuela». The separator stays with the word before it, so a wrapped line never starts with «·». */
export function ProfileMetaLine({items,className,...data}:{items:ReactNode[];className?:string}&Record<`data-${string}`,string|boolean|undefined>){
 const shown=items.filter(Boolean);
 if(!shown.length)return null;
 return <p className={cn('mt-1 flex flex-wrap items-center gap-x-1 text-[13.5px] leading-snug text-[#526277]',className)} {...data}>
  {shown.map((x,i)=><span key={i} className="min-w-0 [overflow-wrap:anywhere]">{x}{i<shown.length-1&&<span aria-hidden="true"> ·</span>}</span>)}
 </p>;
}
/** «● Abierto ahora · cierra a las 17:00 · Ver horario»: the same line for a business and a professional. */
export function ProfileStatusLine({open,label,detail,hoursHref,hoursLabel,className,...data}:{open:boolean;label:string;detail?:string|null;hoursHref?:string;hoursLabel?:string;className?:string}&Record<`data-${string}`,string|undefined>){
 return <p className={cn('mt-1 text-[13.5px] font-semibold leading-snug',className)} {...data}>
  <span className={cn('inline-flex items-center gap-1.5 font-bold',open?'text-[#047857]':'text-[#b91c1c]')}><span aria-hidden="true" className={cn('h-2 w-2 shrink-0 rounded-full',open?'bg-[#10b981]':'bg-[#ef4444]')}/>{label}</span>
  {detail&&<span className="font-medium text-[#526277]"> · {horaJunta(detail)}</span>}
  {hoursHref&&hoursLabel&&<>{' '}<a href={hoursHref} className="ml-1 whitespace-nowrap font-semibold text-[#007fae] underline-offset-2 hover:underline">{hoursLabel}</a></>}
 </p>;
}

/**
 * One tile of the quick-actions row: icon over label, 64 px tall. It styles whatever element carries it (a link, a
 * button or the app's own contact buttons), so every action looks the same.
 */
export const QUICK_ACTION='flex !h-auto min-h-16 !w-full min-w-0 flex-col items-center justify-center !gap-1.5 !rounded-2xl !border-0 !bg-[#eef6fb] !px-1 !py-2.5 text-center !text-[12.5px] !font-bold !leading-tight !text-[#162543] !shadow-none transition-colors hover:!bg-[#e0eff8] active:!bg-[#d5eaf6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9] [&>span]:max-w-full [&>svg]:!h-[22px] [&>svg]:!w-[22px] [&>svg]:shrink-0 [&>svg]:!text-[#007fae]';
/** Equal-width columns for however many actions exist; never scrolls sideways. Phones and tablets only. It never repeats
 *  an action of the bottom bar. */
export function ProfileQuickActions({children,className,...data}:{children:ReactNode;className?:string}&Record<`data-${string}`,string|boolean|undefined>){
 return <div data-profile-quick-actions className={cn('grid w-full auto-cols-fr grid-flow-col gap-2 empty:hidden lg:hidden [&>*]:min-w-0',className)} {...data}>{children}</div>;
}

/** The sections under the tabs: flat, split by the grey band on phones and a hairline on computers. */
export const PROFILE_SECTIONS='pt-6 [&>*]:py-8 [&>*:first-child]:pt-0 [&>*+*]:border-t [&>*+*]:border-[#e5e9ee] max-lg:[&>*+*]:border-t-8 max-lg:[&>*+*]:border-[#f2f4f7] max-sm:[&>*]:-mx-4 max-sm:[&>*]:px-4 sm:max-lg:[&>*]:-mx-6 sm:max-lg:[&>*]:px-6 [&_h2]:text-xl [&_h2]:font-extrabold [&_h2]:tracking-tight [&_h2]:text-[#162543] lg:[&_h2]:text-[22px] [&_h2+*]:!mt-4';
/** The blocks inside «Información» (description, Ubicación, Horario, Contacto…): the same band between them. */
export const PROFILE_BLOCKS='flex flex-col gap-8 [&>*:empty]:hidden lg:[&>*+*]:border-t lg:[&>*+*]:border-[#e5e9ee] lg:[&>*+*]:pt-8 max-lg:[&>*+*]:border-t-8 max-lg:[&>*+*]:border-[#f2f4f7] max-lg:[&>*+*]:pt-8 max-sm:[&>*]:-mx-4 max-sm:[&>*]:px-4 sm:max-lg:[&>*]:-mx-6 sm:max-lg:[&>*]:px-6';
/** «Similares cerca», after the last section, with the same band. */
export const PROFILE_SIMILAR_BAND='mt-8 border-t-8 border-[#f2f4f7] pt-8 max-sm:-mx-4 max-sm:px-4 sm:max-lg:-mx-6 sm:max-lg:px-6 lg:border-t lg:border-[#e5e9ee]';
export const PROFILE_H2='text-xl font-extrabold tracking-tight text-[#162543]';
/** Justified (owner 2026-12-10), with hyphens; left-aligned on phones, where a narrow justified column opened wide word gaps. */
export const PROFILE_TEXT='max-w-2xl hyphens-auto whitespace-pre-line text-left sm:text-justify text-[15px] leading-7 text-[#334155] [overflow-wrap:anywhere]';

/** Rows split by a thin line. */
export const INFO_LIST='divide-y divide-[#eef2f6]';
export const INFO_ROW='flex min-h-14 w-full items-center gap-3.5 py-3 text-left';
/** Icon · small grey label over the value; a chevron when the row opens something. */
export function InfoRowBody({icon,label,value,link=false}:{icon:ReactNode;label:string;value?:ReactNode;link?:boolean}){
 return <>
  <span aria-hidden="true" className={ROW_ICON}>{icon}</span>
  <span className="flex min-w-0 flex-1 flex-col">
   {value?<><span className="text-[12.5px] leading-snug text-[#68778d]">{label}</span><span className="text-[15px] font-semibold leading-snug text-[#162543] [overflow-wrap:anywhere]">{value}</span></>
    :<span className="text-[15px] font-semibold leading-snug text-[#162543]">{label}</span>}
  </span>
  {link&&<ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-[#b6c2d0]"/>}
 </>;
}
export const shortUrl=(u:string)=>u.replace(/^https?:\/\/(www\.)?/,'').replace(/[?#].*$/,'').replace(/\/$/,'');
export type ContactRow={key:string;label:string;href:string;value?:string;icon?:ReactNode;onClick?:()=>void;attrs?:Record<`data-${string}`,string>;ariaLabel?:string;rel?:string};
/** Website and social networks, one row each (never a sideways chip row in the header). `lead` goes first (phone number). */
export function ContactRows({rows,lead,className,rowClassName}:{rows:ContactRow[];lead?:ReactNode;className?:string;rowClassName?:string}){
 return <ul className={cn(INFO_LIST,className)}>
  {lead}
  {rows.map(r=><li key={r.key}><a className={cn(INFO_ROW,rowClassName)} href={r.href} target="_blank" rel={r.rel??'noopener noreferrer'} aria-label={r.ariaLabel} onClick={r.onClick} {...r.attrs}>
   <InfoRowBody icon={r.icon??<Globe/>} label={r.label} value={r.value} link/></a></li>)}
 </ul>;
}
/** Opening hours: day on the left, time on the right; today in bold with its mark. */
export function HoursRows({rows,todayLabel}:{rows:{key:string;day:string;hours:ReactNode;today?:boolean;closed?:boolean}[];todayLabel:string}){
 return <dl className={INFO_LIST}>
  {rows.map(r=><div key={r.key} className={cn('flex min-h-[52px] items-center justify-between gap-4 py-3 text-[14.5px]',r.today?'font-bold text-[#162543]':'text-[#334155]')} data-place-today={r.today||undefined}>
   <dt className="min-w-0">{r.day}{r.today&&<span className="ml-2 inline-flex rounded-full bg-[#009FD9] px-2 py-0.5 align-[1px] text-[10.5px] font-extrabold uppercase tracking-wide text-white">{todayLabel}</span>}</dt>
   <dd className={cn('text-right tabular-nums',r.closed&&'text-slate-500')}>{r.hours}</dd>
  </div>)}
 </dl>;
}
/** Google Maps and Waze, two buttons of the same size (owner 2026-11-27); «Google Maps» becomes «Maps» below 360 px. */
const MAP_APP='inline-flex h-11 w-full min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#d7e1ea] bg-white px-3 text-[14px] font-semibold text-[#162543] transition-colors hover:border-[#b9c8d6] hover:bg-[#f6f9fb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
export function MapAppButtons({google,waze,en}:{google:string;waze:string;en:boolean}){
 return <div data-place-directions aria-label={en?'Open in a maps app':'Abrir en una aplicación de mapas'} role="group" className="grid grid-cols-2 gap-2">
  <a className={MAP_APP} href={google} data-directions-app="google" rel="noopener noreferrer" target="_blank"><GoogleMapsIcon className="h-4 w-4 shrink-0"/><span><span className="max-[359px]:hidden">Google </span>Maps</span></a>
  <a className={MAP_APP} href={waze} data-directions-app="waze" rel="noopener noreferrer" target="_blank"><WazeIcon className="h-4 w-4 shrink-0"/>Waze</a>
 </div>;
}

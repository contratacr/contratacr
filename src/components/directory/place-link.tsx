'use client';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import type {ReactNode} from 'react';
import {TIPOS_NAVEGAR} from '@/lib/motion/tipos-de-transicion';

/**
 * Link to a place page from a result card (owner 2026-12-09, «abrir un negocio tarda demasiado»): an in-app navigation
 * (only the page itself travels, not the whole document; the tapped card is tinted meanwhile, tap-feedback.tsx), with the full
 * page prefetched the moment the finger touches the card (or the pointer rests on it), so the tap usually lands on data
 * already on its way. No prefetch on render: a list of 20 cards must not fire 20 page renders.
 */
export function PlaceLink({href,className,children,tabIndex,ariaHidden,rowName}:{href:string;className?:string;children?:ReactNode;tabIndex?:number;ariaHidden?:boolean;rowName?:boolean}){
 const router=useRouter();
 const warm=()=>router.prefetch(href,{kind:'full'} as Parameters<typeof router.prefetch>[1]);
 return <Link href={href} prefetch={false} transitionTypes={TIPOS_NAVEGAR} className={className} tabIndex={tabIndex} aria-hidden={ariaHidden||undefined} data-row-name={rowName||undefined}
  onTouchStart={warm} onMouseEnter={warm} onFocus={warm}>{children}</Link>;
}

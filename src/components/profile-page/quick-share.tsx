'use client';
import {Share2} from 'lucide-react';
import {useCompartir} from '@/components/ui/boton-compartir';
import {QUICK_ACTION} from './profile-layout';

/** «Compartir» tile of the quick actions on a business page: the same share flow as the «…» menu. */
export function QuickShare({path,title,en}:{path:string;title:string;en:boolean}){
 const {compartir,avisoNodo}=useCompartir();
 return <><button type="button" data-quick-share className={QUICK_ACTION} onClick={()=>void compartir(path,title)}><Share2 aria-hidden="true"/><span>{en?'Share':'Compartir'}</span></button>{avisoNodo}</>;
}

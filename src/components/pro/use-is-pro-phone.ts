'use client';
import {useSyncExternalStore} from 'react';

const QUERY='(max-width: 1023px)';
const subscribe=(change:()=>void)=>{const media=window.matchMedia(QUERY);media.addEventListener('change',change);return()=>media.removeEventListener('change',change);};
/** Below `lg`, where Pro has its own bottom bar and a one-row header. */
export function useIsProPhone(){return useSyncExternalStore(subscribe,()=>window.matchMedia(QUERY).matches,()=>false);}

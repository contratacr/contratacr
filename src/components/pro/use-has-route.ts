'use client';
import {createContext,useCallback,useContext} from 'react';
import {placeOf} from '@/lib/pro/core/routes';
/** Whether the business on screen is in its own object (docs/infra/negocio-en-objetos.md, section 7). The server says it with the page. */
export const EnSuObjeto=createContext(false);
/** False for a business in its object whose route of /api/pro is not connected there yet: the server would refuse it, so its button is not shown. */
export const hasRoute=(there:boolean,route:string)=>!there||placeOf('/api/pro/'+route)!=='waits';
export function useHasRoute(){const there=useContext(EnSuObjeto);return useCallback((route:string)=>hasRoute(there,route),[there]);}

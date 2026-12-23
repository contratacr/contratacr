import {fold} from '@/lib/asistente/flujos/leer';
import {herramientaDeFlujo} from '@/lib/asistente/flujos/motor';
import type {Flujo} from '@/lib/asistente/flujos/tipos';
import crear_solicitud from '@/lib/asistente/flujos/crear_solicitud';
import hacer_cotizacion from '@/lib/asistente/flujos/documentos/cotizacion';
import hacer_cv from '@/lib/asistente/flujos/documentos/cv';
import hacer_carta from '@/lib/asistente/flujos/documentos/carta';

/** Every guided flow, one line each. The first whose `empieza` matches the message starts. */
export const FLUJOS:readonly Flujo[]=[hacer_cotizacion,hacer_cv,hacer_carta,crear_solicitud];

export {herramientaDeFlujo};
export const getFlujo=(id:string)=>FLUJOS.find(f=>f.id===id)??null;
export const flujoDePantalla=(pantalla:string|null)=>pantalla?FLUJOS.find(f=>f.pantalla===pantalla)??null:null;
export function flujoDe(texto:string):Flujo|null{const t=fold(texto);return FLUJOS.find(f=>f.empieza.test(t))??null;}

import {fold} from '@/lib/asistente/flujos/leer';
import {herramientaDeFlujo} from '@/lib/asistente/flujos/motor';
import type {Flujo} from '@/lib/asistente/flujos/tipos';
import crear_solicitud from '@/lib/asistente/flujos/crear_solicitud';
import hacer_cotizacion from '@/lib/asistente/flujos/documentos/cotizacion';
import hacer_cv from '@/lib/asistente/flujos/documentos/cv';
import hacer_carta from '@/lib/asistente/flujos/documentos/carta';
import pedir_cotizacion from '@/lib/asistente/flujos/pedir_cotizacion';
import {agregar_servicio,cambiar_precio} from '@/lib/asistente/flujos/cuenta/servicios';
import cambiar_horario from '@/lib/asistente/flujos/cuenta/horario';
import cambiar_zonas from '@/lib/asistente/flujos/cuenta/zonas';
import caso_soporte from '@/lib/asistente/flujos/cuenta/soporte';
import enviar_propuesta from '@/lib/asistente/flujos/cuenta/propuesta';
import favorito from '@/lib/asistente/flujos/cuenta/favorito';
import {GUIADOS} from '@/lib/asistente/flujos/guiados';
import postularme from '@/lib/asistente/flujos/postularme';
import publicar_empleo from '@/lib/asistente/flujos/publicar_empleo';
import publicar_promocion from '@/lib/asistente/flujos/publicar_promocion';

/** Every guided flow, one line each. The first whose `empieza` matches the message starts. */
export const FLUJOS:readonly Flujo[]=[crear_solicitud,pedir_cotizacion,publicar_empleo,publicar_promocion,postularme,hacer_cotizacion,hacer_cv,hacer_carta,
 enviar_propuesta,cambiar_precio,cambiar_horario,cambiar_zonas,agregar_servicio,favorito,caso_soporte,...GUIADOS];

export {herramientaDeFlujo};
export const getFlujo=(id:string)=>FLUJOS.find(f=>f.id===id)??null;
export const flujoDePantalla=(pantalla:string|null)=>pantalla?FLUJOS.find(f=>f.pantalla===pantalla)??null:null;
export function flujoDe(texto:string):Flujo|null{const t=fold(texto);return FLUJOS.find(f=>f.empieza.test(t))??null;}

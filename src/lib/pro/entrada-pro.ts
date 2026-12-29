import 'server-only';
import {cache} from 'react';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import {requirePro} from './server-access';
/**
 * Whether this request may enter «Mi negocio», for the frame shared by every page under /dashboard/pro (layout.tsx). It asks requirePro, so
 * there is one rule; a «no» (which requirePro answers with a redirect) is null here, and never lets anyone in: without it the frame
 * is not drawn and each page keeps its own check, its own redirect and its own rules («Equipo» also opens without Pro).
 * It only looks: a page that opens without Pro must not start the free membership, which begins at the home or at a project as before.
 * Asked once per request (React cache): the frame and the page share the answer.
 */
export const entradaPro=cache(async(locale:string)=>requirePro({returnTo:prefijoDeIdioma(locale)+'/dashboard/pro',locale,sinEstrenar:true}).catch(()=>null));

import {todasMisFichas} from '../fuera';
import type {Area,Fila,Tabla} from '../tipos';
import {empleos as jobs,misEmpleadores,postulaciones,sinBorradores} from './tablas';

/** The jobs with their applications already taken out: several of them at once, and the engine does not read again what it has written. */
const solos:Tabla={...jobs,relaciones:jobs.relaciones!.filter(r=>r.uno)};
export const empleos:Area={
 nombre:'empleos',tablas:[jobs,postulaciones],funciones:{},
 // Its profiles, also one that was taken down, and its employer profile.
 antesDeOlvidar:async(x,persona)=>{const q={rol:'authenticated' as const,persona};return {fichas:await todasMisFichas(x,q),contrata:await misEmpleadores(x,q)};},
 // As the cascades: its jobs with who applied and what somebody was writing for them, what it sent, and its name in what it approved.
 olvida:async(c,persona,antes)=>{
  const {fichas,contrata}=antes as {fichas:string[];contrata:string[]},ids=(l:readonly unknown[])=>JSON.stringify(l),en='in(select value from json_each(?1))';
  const suyos=await c.filas(jobs,{sql:`t.employer_id ${en} or t.employer_profile_id in(select value from json_each(?2))`,valores:[ids(fichas),ids(contrata)]}),aprobados=await c.filas(jobs,{approved_by:persona}),deElla=new Set(suyos.map(j=>j.id));
  for(const f of await c.filas(postulaciones,{sql:`t.job_id ${en} or t.applicant_id=?2`,valores:[ids([...deElla]),persona]}))await c.borra(postulaciones,f);
  await sinBorradores(c,suyos);for(const j of suyos)await c.borra(solos,j as Fila);
  c.marcas.add('moderacion');for(const j of aprobados)if(!deElla.has(j.id))await c.cambia(jobs,j,{approved_by:null});
 },
};

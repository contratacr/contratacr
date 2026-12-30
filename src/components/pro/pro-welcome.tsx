'use client';
import {useState} from 'react';
import {useLocale} from 'next-intl';
import {CalendarDays,FileSignature,Inbox,UserRound,Users} from 'lucide-react';
import {useAuth} from '@/hooks/use-auth';
import {createClient} from '@/lib/supabase/client';
import {saveProSimpleMode} from '@/lib/pro/simple-mode-client';
import {Button} from '@/components/ui/button';
import {Modal} from '@/components/ui/modal';
import {PasosDelFormulario} from '@/components/ui/pasos-en-cabecera';
import {OpcionDeInicio} from '@/components/ui/opcion-de-inicio';
import {TITULO_PASO} from '@/components/ui/formulario-por-pasos';
import {useCompanyTeam} from './company-team';
import {PRO_START,startInPro,type ProStart} from './pro-start';

/**
 * The first time in «Administrar mi negocio» (owner 2026-12-28): two questions, one per screen, each with «Omitir», once per
 * account (kept in the account's own metadata, so it follows the person to any device). The last one opens the form of
 * what they want to do first.
 */
export function ProWelcome(){
 const {user}=useAuth();
 // Not for who already answered, nor for the public demonstration (one account shared by everybody).
 if(!user||user.user_metadata?.pro_welcomed||user.email==='demo-pro@contratacr.test')return null;
 return <Questions key={user.id}/>;
}
function Questions(){
 // A collaborator of another business does not choose how that business looks.
 const {team,loading,error}=useCompanyTeam(),en=useLocale()==='en',t=(es:string,english:string)=>en?english:es;
 const [step,setStep]=useState(1),[done,setDone]=useState(false);
 if(done||loading||error||team?.workspace)return null;
 function finish(then?:ProStart){
  setDone(true);
  // If it cannot be saved, it is asked again another day; nothing else depends on it.
  void createClient().auth.updateUser({data:{pro_welcomed:true}});
  if(then)startInPro(then);
 }
 function chooseTeam(alone:boolean){void saveProSimpleMode(alone);setStep(2);}
 const title=t('Para empezar','Getting started');
 return <Modal title={title} ariaLabel={title} closeLabel={t('Cerrar','Close')} mobilePresentation="fullscreen" historial={false} onClose={()=>finish()} onBack={step===2?()=>setStep(1):undefined} footer={<Button type="button" variant="secondary" data-welcome-skip className="w-full sm:w-auto" onClick={()=>step===1?setStep(2):finish()}>{t('Omitir','Skip')}</Button>}><PasosDelFormulario paso={step} total={2}/>
  <div data-pro-welcome={step} className="space-y-4">
   <h3 className={TITULO_PASO}>{step===1?t('¿Trabaja solo o con más personas?','Do you work alone or with others?'):t('¿Qué quiere hacer primero?','What do you want to do first?')}</h3>
   <div className="space-y-2.5">{step===1?<>
    <OpcionDeInicio testid="welcome-alone" icono={UserRound} titulo={t('Trabajo solo','I work alone')} texto={t('Ve lo de todos los días y el resto queda en "Más".','You see the daily things; the rest is under "More".')} onClick={()=>chooseTeam(true)}/>
    <OpcionDeInicio testid="welcome-team" icono={Users} titulo={t('Somos varias personas','There are several of us')} texto={t('Ve todas las secciones, incluido su equipo.','You see every section, including your team.')} onClick={()=>chooseTeam(false)}/>
   </>:PRO_START.map(start=><OpcionDeInicio key={start} testid={'welcome-'+start} icono={start==='lead'?Inbox:start==='quote'?FileSignature:CalendarDays} titulo={start==='lead'?t('Anotar una solicitud','Note a lead'):start==='quote'?t('Hacer una cotización','Make a quote'):t('Agendar una cita','Book an appointment')} texto={start==='lead'?t('Alguien le pidió un trabajo.','Someone asked you for a project.'):start==='quote'?t('Ponga precios y compártala.','Set prices and share it.'):t('Ponga día y hora.','Set the day and time.')} onClick={()=>finish(start)}/>)}
   </div>
  </div>
 </Modal>;
}

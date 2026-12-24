import {tarjetaSocial} from '@/lib/seo/imagen-social';
import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {alternativasDeIdioma} from '@/lib/seo/alternates';
import {DirectoryShell} from '@/components/directory/directory-shell';
import {SectionHeaderTitle} from '@/components/mobile/section-header-title';
import {DIR_ENABLED} from '@/lib/directory/feature-flags';

// Yelp parity Y11: public rules of the reviews of businesses (directory on only). Keep in sync with the rules the code
// enforces: dir_review_submit (half stars 0.5-5, 1-300 characters, no links or @handles, one per person and place,
// editable, guests only after contacting the place), managers cannot review their own place, review flags and the staff
// queue (migrations 274, 277, 535), owner replies (one public reply, edit history) and private messages (581).
type Block={id:string;title:[string,string];body:[string,string][]};
const BLOCKS:Block[]=[
 {id:'quien',title:['Quién puede reseñar','Who can write a review'],body:[
  ['Cualquier persona que haya sido cliente: que haya visitado o contratado al negocio o al profesional. No hace falta crear una cuenta: quien no tiene una confirma su correo con un código de 6 números que le enviamos, y la reseña se publica en ese momento.','Anyone who was a customer: who visited or hired the business or the professional. You do not need to create an account: without one, you confirm your email with a 6-digit code we send you, and the review is published right then.'],
  ['La reseña muestra su nombre y la inicial de su primer apellido, por ejemplo "María R.". Nunca mostramos el apellido completo ni el correo.','The review shows your first name and the initial of your first last name, for example "María R.". We never show the full last name or the email.'],
  ['Una reseña por persona y negocio. Puede editarla cuando quiera; la ficha muestra que fue editada.','One review per person and business. You can edit it at any time; the page shows that it was edited.'],
  ['El dueño o los administradores de un negocio no pueden reseñar su propio negocio.','The owner or managers of a business cannot review their own business.'],
 ]},
 {id:'contenido',title:['Qué debe tener una reseña','What a review must contain'],body:[
  ['Su experiencia real: la atención, el servicio, el lugar, los tiempos y los precios que pagó. Una calificación de media estrella a 5 estrellas y un comentario de hasta 300 caracteres.','Your real experience: the attention, the service, the place, the waiting times and the prices you paid. A rating from half a star to 5 stars and a comment of up to 300 characters.'],
  ['No se permiten enlaces, usuarios de redes sociales, datos personales de otras personas, insultos, amenazas ni publicidad.','Links, social media handles, other people\'s personal data, insults, threats and advertising are not allowed.'],
  ['En ópticas, veterinarias y bancos la reseña solo trata sobre la atención y el servicio, no sobre diagnósticos, tratamientos, tasas ni productos financieros.','At opticians, vets and banks the review is only about attention and service, not about diagnoses, treatments, rates or financial products.'],
 ]},
 {id:'negocio',title:['Qué puede hacer el negocio','What the business can do'],body:[
  ['Responder en público una vez a cada reseña y corregir su respuesta; cada versión queda guardada.','Reply in public once to each review and correct the reply; every version is kept.'],
  ['Escribir en privado a quien reseñó con cuenta, una sola vez hasta que la persona responda. No puede pedir que cambie o borre su reseña, ni ofrecer nada a cambio.','Write privately to an account reviewer, only once until the person answers. It cannot ask them to change or delete the review, nor offer anything in exchange.'],
  ['No puede borrar ni ocultar reseñas. Si una incumple estas reglas, puede reportarla.','It cannot delete or hide reviews. If one breaks these rules, it can report it.'],
  ['Pagar o reclamar la ficha no cambia las reseñas ni el orden de los resultados.','Paying or claiming the page does not change the reviews or the order of results.'],
 ]},
 {id:'reportar',title:['Reportes y revisión','Reports and review'],body:[
  ['Cualquier persona puede reportar una reseña con "Reportar reseña". La reseña sigue visible mientras el equipo de ContrataCR la revisa.','Anyone can report a review with "Report review". The review stays visible while the ContrataCR team reviews it.'],
  ['El equipo retira las reseñas que incumplen estas reglas y anota cada decisión. Nunca retiramos una reseña solo porque sea negativa.','The team removes reviews that break these rules and records each decision. We never remove a review just because it is negative.'],
 ]},
];
export async function generateMetadata({params}:{params:Promise<{locale:string}>}):Promise<Metadata>{
 const {locale}=await params,en=locale==='en';
 const title=en?'Review guidelines':'Pautas de las reseñas';
 const description=en?'Who can review a business on ContrataCR, what a review must contain, what the business can do and how reports are handled.':'Quién puede reseñar un negocio en ContrataCR, qué debe tener una reseña, qué puede hacer el negocio y cómo se revisan los reportes.';
 return {title:`${title} | ContrataCR`,description,alternates:alternativasDeIdioma(locale,'/pautas-de-resenas'),...tarjetaSocial(locale,title,description)};
}
export default async function ReviewGuidelinesPage({params}:{params:Promise<{locale:string}>}){
 if(!DIR_ENABLED)notFound();
 const {locale}=await params,en=locale==='en',i=en?1:0;
 const title=en?'Review guidelines':'Pautas de las reseñas';
 return <DirectoryShell footer="full" section={{title}}><SectionHeaderTitle title={title} fallbackHref="/" tambienEnLaWeb/><main id="contenido" data-review-guidelines className="mx-auto max-w-3xl space-y-8 px-4 py-8 text-[#162543] sm:py-12">
  <header className="space-y-3">
   <h1 className="text-3xl font-extrabold leading-tight sm:text-4xl">{en?'Review guidelines':'Pautas de las reseñas'}</h1>
   <p className="text-lg text-slate-700">{en?'Reviews help people choose. These rules keep them real and fair, for customers and for businesses.':'Las reseñas ayudan a elegir. Estas reglas las mantienen reales y justas, para clientes y para negocios.'}</p>
  </header>
  {BLOCKS.map(b=><section key={b.id} aria-labelledby={`guide-${b.id}`} data-guideline-section={b.id} className="space-y-2">
   <h2 id={`guide-${b.id}`} className="text-xl font-bold">{b.title[i]}</h2>
   {b.body.map((p,n)=><p key={n} className="text-base leading-7 text-slate-800">{p[i]}</p>)}
  </section>)}
 </main></DirectoryShell>;
}

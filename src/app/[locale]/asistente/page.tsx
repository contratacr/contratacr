import type {Metadata} from 'next';
import {rutaDeImagenDeSeccion,tarjetaSocial} from '@/lib/seo/imagen-social';
import {getTranslations} from 'next-intl/server';
import {notFound} from 'next/navigation';
import {AssistantScreen} from '@/components/directory/assistant-screen';
import {DIR_ENABLED} from '@/lib/directory/feature-flags';

// Directory app mode (DIR_ENABLED, test only): the "Asistente" tab. The public assistant is free and has no login wall.
export const dynamic='force-dynamic';

export async function generateMetadata({params}:{params:Promise<{locale:string}>}):Promise<Metadata>{
 const {locale}=await params;
 const names:Record<string,string>={es:'Asistente',en:'Assistant'};
 const title=names[locale]??names.es,description=(await getTranslations({locale,namespace:'tarjetaSocial'}))('asistente');
 return {title:`${title} | ContrataCR`,description,robots:{index:false,follow:false},...tarjetaSocial(locale,title,description,rutaDeImagenDeSeccion('asistente'))};
}

export default function AssistantRoute(){
 if(!DIR_ENABLED)notFound();
 return <AssistantScreen/>;
}

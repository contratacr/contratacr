import {unsavedChanges} from '@/lib/directory/unsaved-changes';
import {unsavedChangeText} from '@/lib/directory/unsaved-changes-text';
import type {RefusedPart} from '@/lib/data-d1/tables';
import {UnsavedChangeNotice} from './unsaved-change-notice';

/** On top of a screen of Mi negocio: what whoever opens it did there and was not saved in the end. It stays until they close it. */
export async function UnsavedChanges({actor,parts,locale}:{actor:string;parts:readonly RefusedPart[];locale:string}){
 const changes=await unsavedChanges(actor,parts);
 return changes.map(c=><UnsavedChangeNotice key={`${c.part} ${c.placeId}`} locale={locale} expectedActor={actor} part={c.part} placeId={c.placeId} at={c.at} text={unsavedChangeText(c,locale==='en')}/>);
}

import 'server-only';
import {areaRead} from '@/lib/data-d1';

// The door to the vehicles and properties that are public now, copied in Cloudflare D1 (docs/infra/anuncios-d1.md). The queries are in
// listings-copy.ts, loaded only when the copy is on. Only what anyone may see: what is not there (a draft, one under review, a code that
// does not exist, or one published a moment ago) is asked to the database, which decides.
type Args=Record<string,unknown>;
export type ListingVertical='vehiculos'|'inmuebles';
export type ListingPhotoFiles={path_1600:string;path_800:string;path_320:string};
const copy=<T>(work:(m:typeof import('./listings-copy'))=>Promise<T|null>):Promise<T|null>|null=>areaRead('anuncios')?import('./listings-copy').then(work).catch(()=>null):null;

/** `db` for reading the page of a listing (dir_listing_public): the same `db` while the copy is off. */
export function readListings<T extends {rpc(name:string,args?:Args):unknown}>(db:T):Pick<T,'rpc'>{
 if(!areaRead('anuncios'))return db;
 const rpc=async(name:string,args:Args={})=>{
  const data=name==='dir_listing_public'?await copy(m=>m.listingPage(args.p_code)):null;
  return data?{data,error:null}:await (db.rpc(name,args) as PromiseLike<unknown>);
 };
 return {rpc} as unknown as Pick<T,'rpc'>;
}
/** The newest listings of a business and how many it has, as public_vehicle_listings or public_property_listings, or null: ask the database. */
export const listingsOfPlaceFromCopy=async(vertical:ListingVertical,slug:string,limit:number):Promise<{data:Record<string,unknown>[];count:number;error:null}|null>=>copy(m=>m.listingsOfPlace(vertical,slug,limit));
/** The makes with at least one public vehicle, unordered, or null: ask the database. */
export const vehicleMakesFromCopy=async():Promise<{slug:string;name:string}[]|null>=>copy(m=>m.vehicleMakes());
/** Where the files of a photo are, only if its listing is public now; null: ask the database. */
export const listingPhotoFromCopy=async(id:string):Promise<ListingPhotoFiles|null>=>copy(m=>m.photoFiles(id));

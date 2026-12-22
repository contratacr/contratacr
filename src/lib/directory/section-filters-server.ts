import 'server-only';
import { cleanCache } from '@/lib/edge-cache/clean-cache';
import {publicRpc} from '@/lib/edge-cache/public-rpc';
import {SECTION_LAST_GOOD} from './read-deadline';
import {createAdminClient} from '@/lib/supabase/admin';
import type {SectionFilterStats} from './section-filters';

// LOCAL PRO ONLY (2026-11-27): chip data of a place section (dir_section_filter_stats, migration 546; + priceLevel in 599), cached 10 minutes
// per section so the section page does not count the whole section on every visit. null on any problem: the page then
// shows only the filters that need no list (and hides «Abierto ahora», which needs the hours coverage).
// 2026-12-22: the edge cache and its last good answer (public-rpc.ts) instead of the data cache of one build, and the long
// bound of the directory readers: it now runs beside the section search, on the same cold database.
async function cached(section:string):Promise<SectionFilterStats|null>{
 const {data,error}=await publicRpc<SectionFilterStats>('dir_section_filter_stats',{p_vertical:section},{freshSeconds:600,...SECTION_LAST_GOOD});
 // Thrown (not returned) so a failure is never cached.
 if(error){console.error('[directorio] filter stats failed',error.code);throw new Error('dir_section_filter_stats');}
 return data;
}

export async function loadSectionFilterStats(section:string):Promise<SectionFilterStats|null>{
 try{return await cached(section);}catch{return null;}
}

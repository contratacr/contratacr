import { unstable_cache } from "next/cache";
import { cleanCacheWith } from "./clean-cache-core";

/** unstable_cache that never keeps a value computed while Supabase was failing in this request (clean-cache-core.ts). */
export const cleanCache = cleanCacheWith(unstable_cache as Parameters<typeof cleanCacheWith>[0]);

import {z} from 'zod';

/** The address of a place and the saved lists, apart from schemas.ts and place-features.ts: the assistant reads them without carrying every other schema. */
export const placeSlugSchema=z.string().regex(/^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])$/,'Use minúsculas, números y guiones (3 a 80).');
const uuid=z.string().uuid(),noLinks=(v:string)=>!/(https?:\/\/|www\.)/i.test(v);
export const savedListMutationSchema=z.object({actionId:uuid,action:z.enum(['create','rename','delete','share_on','share_off','add','remove']),listId:uuid,
 revision:z.number().int().min(0).optional(),name:z.string().trim().min(1).max(80).refine(noLinks).optional(),slug:z.string().regex(/^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])$/).optional()}).strict()
 .refine(v=>(v.action==='create')===(v.revision===undefined)&&(['create','rename'].includes(v.action))===(v.name!==undefined)&&(['add','remove'].includes(v.action))===(v.slug!==undefined),{message:'invalid'});

import {readInventory,writeInventory} from '@/lib/directory/inventory-route';

// The address of before (aux Worker), for the screens that were already open: the site now asks /api/negocio/anuncios. Same code, same answers.
// Without the encrypted base, which this Worker does not have; and what Next passes after the request is not `first`.
export const GET=(req:Request)=>readInventory(req);
export const POST=(req:Request)=>writeInventory(req);

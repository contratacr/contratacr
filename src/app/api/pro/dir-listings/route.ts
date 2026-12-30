import {readInventory,writeInventory} from '@/lib/directory/inventory-route';

// The address of before (aux Worker), for the screens that were already open: the site now asks /api/negocio/anuncios. Same code, same answers.
export const GET=readInventory;
export const POST=writeInventory;

import {writeListingPhotos} from '@/lib/directory/listing-photos-route';

// Only for the screens that were already open: the others use /api/negocio/anuncios?fotos=1 (src/lib/directory/listing-photos-route.ts).
export const POST=(req:Request)=>writeListingPhotos(req);

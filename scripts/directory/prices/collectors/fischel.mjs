// Farmacia Fischel collector (public product pages; parser shared with La Bomba in pharma-html.mjs).
import { collectPharma } from './pharma-html.mjs';
export const collectFischel = (basket, opts) => collectPharma('fischel', basket, opts);

// Farmacia La Bomba collector (public product pages; parser shared with Fischel in pharma-html.mjs).
import { collectPharma } from './pharma-html.mjs';
export const collectLaBomba = (basket, opts) => collectPharma('labomba', basket, opts);

// Set when a review without an account was not published yet (resena-sin-cuenta.ts). The page reads it, and it only says that there is something to ask about this place; what was written is given only
// to the device that has the other cookie, which the page cannot read.
export const guestReviewMark=(slug:string)=>`ccr_dir_espera_${slug.replace(/-/g,'_').slice(0,60)}`;

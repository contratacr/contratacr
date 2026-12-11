import {z} from 'zod';
import {validateDirectMessage} from '@/lib/moderation/messages';

// Yelp parity Y20/Y21/Y33 (migration 581): conversations between people and claimed businesses, quote requests to
// several businesses chosen by the person, and the private message of a business to the author of a review.
// In-app only: the SQL writes the notices with push_suppressed=true; nothing is sent by e-mail, SMS or push.
const uuid=z.string().uuid();
const body=z.string().trim().min(1).max(2000);
export const placeMessageSendSchema=z.object({actionId:uuid,kind:z.enum(['message','quote']),subject:z.string().trim().min(1).max(120).optional(),
 body,alsoSlugs:z.array(z.string().min(1).max(160)).max(4).optional()}).strict()
 .refine(v=>v.kind==='message'?!v.alsoSlugs?.length:!!v.subject,{message:'invalid'});
export const placeMessageReplySchema=z.object({actionId:uuid,threadId:uuid,body}).strict();
export const reviewerMessageSchema=z.object({actionId:uuid,reviewId:uuid,body}).strict();
/** Offensive language or threats are refused before the database (same list as the direct chat). */
export const messageTextOk=(...texts:(string|undefined)[])=>texts.every(t=>t===undefined||validateDirectMessage(t).ok);
export const MESSAGE_REFUSED={es:'El mensaje contiene lenguaje ofensivo o amenazas. Edítelo para enviarlo.',en:'The message contains offensive language or threats. Edit it to send it.'};

export type PlaceThreadSummary={threadId:string;kind:'message'|'quote'|'review';subject:string|null;placeSlug:string;placeName:string;customerName:string|null;
 lastMessageAt:string;requestGroup:string|null;unread:boolean;last:{sender:'customer'|'business';body:string}|null};
export type PlaceThread={threadId:string;kind:'message'|'quote'|'review';subject:string|null;side:'customer'|'business';placeSlug:string;placeName:string;
 customerName:string|null;review:{rating:number;comment:string}|null;messages:{id:string;sender:'customer'|'business';body:string;at:string}[]};
/** A row of the single inbox (/mensajes, owner 2026-12-11): a conversation with a business, from either side. */
export type PlaceInboxThread=PlaceThreadSummary&{side:'customer'|'business';placeVertical:string;placeLogo:string|null};
export type QuoteCandidate={slug:string;name:string;area:string|null;distanceKm:number|null};

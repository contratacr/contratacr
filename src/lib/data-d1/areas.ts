// The areas and their switches (docs/infra/areas-d1.md). Apart from tables.ts because every route that reads an area carries it.
export type Area='catalogo'|'eventos'|'correo'|'auditoria'|'resenas';
/** `sync` copies, `read` lets the pages use the copy; both must be 1 to read. `compareDays`: how often every row is compared.
 * `own`: visitors write it, so its reads look at the mark of `writeArea` (index.ts); only for pages that are never prerendered. */
export const AREAS:Record<Area,{sync:string;read:string;tables:string[];compareDays:number;own?:true}>={
 catalogo:{sync:'CATALOG_D1_SYNC',read:'CATALOG_D1_READ',compareDays:1,tables:['provincias','cantones','categories','category_groups','category_suggestions','service_suggestion_requests','insurers']},
 eventos:{sync:'EVENTS_D1_SYNC',read:'EVENTS_D1_READ',compareDays:1,tables:['client_errors']},
 correo:{sync:'EMAIL_D1_SYNC',read:'EMAIL_D1_READ',compareDays:1,tables:['email_bajas']},
 // The largest table of the database: once a week.
 auditoria:{sync:'AUDIT_D1_SYNC',read:'AUDIT_D1_READ',compareDays:7,tables:['user_action_audit']},
 resenas:{sync:'REVIEWS_D1_SYNC',read:'REVIEWS_D1_READ',compareDays:1,own:true,tables:['dir_verticals','dir_places','dir_place_managers','dir_reviews','dir_review_helpful_votes','dir_review_reply_history','review_reactions']},
};
export const AREA_NAMES=Object.keys(AREAS) as Area[];

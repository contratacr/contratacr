// The areas and their switches (docs/infra/areas-d1.md). Apart from tables.ts because every route that reads an area carries it.
export type Area='catalogo'|'eventos'|'correo'|'auditoria';
/** `sync` copies, `read` lets the pages use the copy; both must be 1 to read. `compareDays`: how often every row is compared. */
export const AREAS:Record<Area,{sync:string;read:string;tables:string[];compareDays:number}>={
 catalogo:{sync:'CATALOG_D1_SYNC',read:'CATALOG_D1_READ',compareDays:1,tables:['provincias','cantones','categories','category_groups','category_suggestions','service_suggestion_requests','insurers']},
 eventos:{sync:'EVENTS_D1_SYNC',read:'EVENTS_D1_READ',compareDays:1,tables:['client_errors']},
 correo:{sync:'EMAIL_D1_SYNC',read:'EMAIL_D1_READ',compareDays:1,tables:['email_bajas']},
 // The largest table of the database: once a week.
 auditoria:{sync:'AUDIT_D1_SYNC',read:'AUDIT_D1_READ',compareDays:7,tables:['user_action_audit']},
};
export const AREA_NAMES=Object.keys(AREAS) as Area[];

// What the copies of docs/infra/areas-d1.md hold: areas, tables, columns. The same lists are in cloudflare/d1/datos/migrations
// and docs/infra/por-aplicar/808_area_copies.sql (reviews: 809_review_copies.sql, resenas-d1.md); tests/direct-chat/areas-d1.test.mjs and
// resenas-d1.test.mjs fail if they differ.
//  id: identifier or time, ordered as it is written · text: ordered by the language rules of the database · num · bool · json

export type ColumnKind='id'|'text'|'num'|'bool'|'json';
export type Area='catalogo'|'eventos'|'correo'|'auditoria'|'resenas';
type Columns=Record<string,ColumnKind>;
const columns=(spec:string):Columns=>Object.fromEntries(spec.trim().split(/\s+/).map(x=>x.split(':') as [string,ColumnKind]));

export const TABLES:Record<string,Columns>={
 provincias:columns('id:text name:text'),
 cantones:columns('id:text name:text provincia_id:text'),
 categories:columns('id:text name:text is_active:bool es_salud:bool supports_videoconsulta:bool name_en:text group_id:text is_hidden:bool'),
 category_groups:columns('id:text label:text label_en:text icon_key:text sort_order:num is_hidden:bool created_at:id updated_at:id'),
 category_suggestions:columns('id:text label:text suggested_name:text approved:bool status:text suggested_by:id created_at:id reviewed_at:id review_reason:text resolved_category_id:text'),
 service_suggestion_requests:columns('suggestion_id:text profile_id:id dismissed:bool created_at:id clarification_ticket_id:id'),
 insurers:columns('id:text label:text approved:bool status:text suggested_by:id suggested_name:text created_at:id reviewed_at:id'),
 client_errors:columns('id:id user_id:id pathname:text message:text stack:text origen:text user_agent:text native:bool app_environment:text created_at:id'),
 email_bajas:columns('correo:text motivo:text dado_de_baja_en:id'),
 user_action_audit:columns(`id:id created_at:id actor_user_id:id actor_role:text action:text entity_table:text entity_id:text entity_owner_user_id:id request_method:text request_path:text
  request_host:text request_ip:text user_agent:text referer:text app_environment:text supabase_project_ref:text source:text before_data:json after_data:json metadata:json`),
 // The reviews of the directory. Not whole: the device and the contact of a guest, and the contact data of a place, stay in the source.
 dir_reviews:columns(`id:id place_id:id author_id:id author_name_snapshot:text rating:num comment:text moderation_status:text moderation_reason:text owner_reply:text owner_reply_at:id owner_reply_status:text
  owner_reply_revision:num revision:num created_at:id updated_at:id`),
 dir_review_helpful_votes:columns('review_id:id voter_id:id active:bool'),
 dir_review_reply_history:columns('id:num review_id:id revision:num at:id'),
 review_reactions:columns('review_kind:text review_id:id user_id:id reaction:text'),
 dir_place_managers:columns('id:id place_id:id user_id:id status:text'),
 dir_places:columns('id:id slug:text name:text vertical_id:text status:text verification_level:text rating_avg:num rating_count:num'),
 dir_verticals:columns('id:text active:bool requires_license:bool'),
};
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

/** A row of the copy as the API of the source answers it. */
export function decodeRow(table:string,row:Record<string,unknown>,only?:readonly string[]):Record<string,unknown>{
 const spec=TABLES[table]!;
 return Object.fromEntries((only??Object.keys(spec)).map(c=>{
  const v=row[c]??null;
  return [c,v===null?null:spec[c]==='bool'?v===1:spec[c]==='json'?JSON.parse(v as string):v];
 }));
}

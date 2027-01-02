// Which area each table and function belongs to (docs/infra/puerta-de-datos.md). The only part of the engine that the site always carries: small, without imports. A test compares it with registro.ts.
// Whatever is not here goes to Supabase without asking anything.
export type Clase='lee'|'escribe';
export const AREAS:Record<string,{tablas:readonly string[];funciones:Readonly<Record<string,Clase>>}>={
 listas:{tablas:['dir_saved_lists','dir_saved_list_items','dir_saved_list_changes'],funciones:{dir_saved_list_mutate:'escribe',dir_saved_lists_mine:'lee',dir_saved_list_public:'lee'}},
 curriculum:{tablas:['cv_documents','professional_cv_files','job_application_drafts'],funciones:{set_public_cv_document:'escribe'}},
 seguimientos:{tablas:['whatsapp_contact_followups','trabajos_reportados'],funciones:{}},
 moderacion:{tablas:['moderation_marks'],funciones:{moderation_begin:'escribe',moderation_finish:'escribe'}},
 empleos:{tablas:['job_posts','job_applications'],funciones:{}},
 promociones:{tablas:['professional_offers'],funciones:{}},
 solicitudes:{tablas:['projects','proposals','request_whatsapp_backup'],funciones:{request_choose:'escribe'}},
 rondas:{tablas:['publication_rules','publication_round_log'],funciones:{publication_rule_set:'escribe'}},
 registros:{tablas:['client_errors','user_action_audit'],funciones:{}},
 favoritos:{tablas:['saved_items','saved_professionals'],funciones:{}},
 instagram:{tablas:['instagram_connections','instagram_media_imports'],funciones:{}},
 costos:{tablas:['admin_cost_services','admin_cost_entries'],funciones:{}},
 horario:{tablas:['pro_appointment_schedules','pro_appointment_schedule_actions'],funciones:{pro_appointment_schedule_record:'escribe'}},
 precios:{tablas:['price_item_groups','price_items','price_catalog','price_offers_current','price_observations','price_actions','price_moderation_events','price_import_batches','price_import_rows','service_price_observations'],funciones:{price_item_upsert:'escribe',price_catalog_upsert:'escribe',price_observation_record:'escribe',price_official_set_record:'escribe',price_official_import_record:'escribe',price_observation_moderate:'escribe',dir_admin_price_moderate:'escribe',price_feed_load:'escribe'}},
 buzon:{tablas:['dir_place_threads','dir_place_thread_messages'],funciones:{dir_place_message_send:'escribe',dir_place_message_reply:'escribe',dir_place_message_to_reviewer:'escribe',dir_place_thread_read:'escribe',dir_place_threads_list:'lee'}},
 preguntas:{tablas:['dir_questions','dir_answers','dir_qa_flags','dir_place_checkins'],funciones:{dir_place_checkin:'escribe',dir_place_checkin_state:'lee',dir_question_ask:'escribe',dir_answer_post:'escribe',dir_qa_flag_create:'escribe',dir_admin_qa_moderate:'escribe',dir_place_questions_public:'lee',dir_admin_qa_queue:'lee'}},
 atributos:{tablas:['dir_place_attribute_answers'],funciones:{dir_place_attribute_answer:'escribe',dir_place_attribute_state:'lee'}},
 resenas:{tablas:['dir_reviews','dir_review_flags','dir_review_helpful_votes','dir_review_reply_history'],funciones:{dir_review_submit:'escribe',dir_review_moderate:'escribe',dir_admin_review_moderate:'escribe',dir_review_reply:'escribe',dir_review_reply_write:'escribe',dir_review_flag_create:'escribe',dir_review_helpful_vote:'escribe',
  dir_place_reviews_public:'lee',dir_place_reviews_sorted:'lee',dir_review_mine:'lee',dir_review_admin_list:'lee',dir_review_reply_targets:'lee',dir_admin_review_queue:'lee'}},
 resenas_pro:{tablas:['reviews','review_photos','review_helpful_votes'],funciones:{review_helpful_vote:'escribe',review_photo_add:'escribe',review_photo_remove:'escribe',review_photo_decide:'escribe',
  review_helpful_state:'lee',review_photos_public:'lee',review_photos_own:'lee',review_photo_object:'lee',account_deletion_review_photos:'lee'}},
 reacciones:{tablas:['review_reactions'],funciones:{review_react:'escribe',review_reaction_counts:'lee'}},
 vitrina:{tablas:['dir_place_offers','dir_place_about','dir_events','dir_event_history'],funciones:{dir_owner_offer_write:'escribe',dir_owner_place_about_write:'escribe',dir_event_mutate:'escribe',dir_admin_event_moderate:'escribe',
  dir_owner_offers_read:'lee',dir_owner_place_about_read:'lee',dir_events_owner_list:'lee',dir_place_about_public:'lee',dir_place_offers_public:'lee',dir_place_events_public:'lee',dir_events_public:'lee',dir_admin_event_queue:'lee'}},
 reservas:{tablas:['dir_reservation_settings','dir_reservation_settings_history','dir_reservations','dir_reservation_events','dir_reservation_notices'],funciones:{dir_reservation_request:'escribe',dir_waitlist_join:'escribe',dir_reservation_customer_cancel:'escribe',dir_reservation_decide:'escribe',dir_reservation_settings_mutate:'escribe',
  dir_reservation_availability:'lee',dir_reservation_public_config:'lee',dir_reservation_by_access:'lee',dir_reservation_mine:'lee',dir_reservation_owner_read:'lee'}},
 anuncios:{tablas:['dir_listings','dir_listing_vehicle','dir_listing_property','dir_listing_media','dir_listing_history','dir_listing_actions','dir_listing_flags','dir_listing_requests','dir_listing_saves','dir_listing_sellers','dir_listing_limits','dir_listing_financing','dir_listing_activity_daily','dir_listing_activity_seen'],funciones:{dir_listing_mutate:'escribe',dir_listing_assign_agent:'escribe',dir_listing_media_mutate:'escribe',dir_listing_moderate:'escribe',dir_listing_financing_set:'escribe',dir_listing_expire_due:'escribe',dir_listing_fx_refresh:'escribe',dir_listing_activity_record:'escribe',dir_listing_request_create:'escribe',dir_listing_request_set_status:'escribe',dir_listing_save_set:'escribe',dir_listing_report_create:'escribe',dir_account_close_listings:'escribe',dir_listing_owner_list:'lee',dir_listing_owner_metrics:'lee',dir_listing_request_owner_list:'lee',dir_listing_saved_mine:'lee',dir_listing_public:'lee',dir_listing_review_queue:'lee'}},
 negocios:{tablas:['dir_places','dir_place_hours','dir_place_history','dir_place_managers','dir_place_media','dir_place_media_flags','dir_claim_uploads','dir_place_claims','dir_place_claim_events','dir_place_phone_checks','dir_place_permits','dir_import_batches','dir_import_rows','dir_import_extra_batches','dir_import_extra_rows'],funciones:{dir_report_create:'escribe',dir_report_resolve:'escribe',dir_admin_report_resolve:'escribe',dir_claim_open:'escribe',dir_claim_open_reviewed:'escribe',dir_claim_send_code:'escribe',dir_claim_verify_code:'escribe',dir_claim_withdraw:'escribe',dir_claim_review:'escribe',dir_admin_claim_decide:'escribe',dir_claim_expire_due:'escribe',dir_claim_read:'lee',dir_claim_options:'lee',dir_claim_queue:'lee',dir_account_draft_places:'lee',
  dir_place_mutate:'escribe',dir_import_stage:'escribe',dir_import_commit:'escribe',dir_import_extras_stage:'escribe',dir_import_extras_commit:'escribe',dir_owner_phone_send_code:'escribe',dir_owner_phone_verify:'escribe',dir_admin_pharmacy_verify:'escribe',dir_place_owner_create:'escribe',dir_place_self_signup:'escribe',dir_admin_place_create:'escribe',dir_owner_place_update:'escribe',dir_owner_place_attributes_write:'escribe',dir_place_manager_mutate:'escribe',dir_claim_place_set:'escribe',dir_claim_upload_record:'escribe',dir_import_reclassify:'escribe',dir_place_photo_add:'escribe',dir_place_photo_remove:'escribe',dir_place_photo_flag_create:'escribe',dir_admin_photo_moderate:'escribe',
  dir_place_photos_public:'lee',dir_place_photo_object:'lee',dir_admin_photo_queue:'lee'}},
};
/** Lists, searches and counts of the whole directory: with the area in D1 the engine would read every business for each one, so Supabase answers them over the mirror, a few seconds behind and with its indexes.
 * A read that says which ones it wants (by any of these columns) is answered where they are written. So is one by `attribution`: the scripts ask that way whether a file is still in use before deleting it, and
 * what was written a moment ago must be seen. */
const NOMBRAN:Readonly<Record<string,readonly string[]>>={dir_places:['id','slug'],dir_place_media:['id','place_id','uploader_id']};
/** Shared with what Supabase writes by itself: only the rows of the site are saved here, so every read is answered over the mirror, that has them all. */
export const SOLO_ESCRITURA:readonly string[]=['user_action_audit'];
/** Areas where only what writes is here: their tables are read by functions and embeds that stay in Supabase, so every read of them is answered there, over the mirror. */
const SE_LEEN_ALLA:readonly string[]=AREAS.precios!.tablas;
export function delEspejo(ruta:string,metodo:string,consulta:URLSearchParams):boolean{
 if(SOLO_ESCRITURA.includes(ruta)||SE_LEEN_ALLA.includes(ruta))return /^(GET|HEAD)$/i.test(metodo);
 const columnas=Object.hasOwn(NOMBRAN,ruta)?NOMBRAN[ruta]!:null;
 return !!columnas&&/^(GET|HEAD)$/i.test(metodo)&&!columnas.some(c=>/^(eq|in)\./.test(consulta.get(c)??''))&&![...consulta.keys()].some(c=>c.startsWith('attribution->'));
}
/** What follows `/rest/v1/`: its area and whether it writes. Null: Supabase. */
export function areaDe(ruta:string,metodo:string):{area:string;escribe:boolean}|null{
 const f=/^rpc\/(\w+)$/.exec(ruta)?.[1];
 for(const [area,{tablas,funciones}] of Object.entries(AREAS)){
  if(f){if(Object.hasOwn(funciones,f))return {area,escribe:funciones[f]==='escribe'};}
  else if(tablas.includes(ruta))return {area,escribe:!/^(GET|HEAD)$/i.test(metodo)};
 }
 return null;
}

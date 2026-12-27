// What the copies of docs/infra/areas-d1.md hold: areas, tables, columns. The same lists are in cloudflare/d1/datos/migrations
// and supabase/migrations/808_area_copies.sql (reviews: 809_review_copies.sql, resenas-d1.md; saved lists:
// 810_saved_copies.sql, guardados-d1.md; the page of a place: 812_place_copies.sql, ficha-d1.md; the data of a business:
// 813_business_copies.sql, negocio-d1.md; the queues of the team: 814_queue_contact_copies.sql, colas-d1.md and
// contactos-d1.md; claims: 816_claim_copies.sql, reclamos-d1.md; listings: 818_listing_copies.sql, anuncios-d1.md; boards: 820_board_copies.sql, tableros-d1.md); the tests areas-d1, resenas-d1, guardados-d1, ficha-d1, negocio-d1, colas-d1, contactos-d1,
// reclamos-d1, anuncios-d1, tableros-d1, avisos-d1 (823_notice_copies.sql, avisos-d1.md), chat-d1 (824_chat_copies.sql, chat-d1.md), solicitudes-d1 (826_request_copies.sql, solicitudes-d1.md), empleos-d1 (828_job_copies.sql, empleos-d1.md), precios-d1 (829_price_copies.sql, precios-d1.md), favoritos-d1 (831_favorite_copies.sql, favoritos-d1.md), seguimientos-d1 (832_contact_followup_copies.sql, seguimientos-d1.md), votos-d1 (833_professional_review_vote_copies.sql, votos-d1.md), and cuenta-d1 (834_account_copies.sql, cuenta-d1.md) of tests/direct-chat fail if they differ.
//  date: a day, filtered and ordered as it is written · id: identifier or time, ordered as it is written · text: ordered by the language rules of the database · num · bool · json

export type ColumnKind='id'|'date'|'text'|'num'|'bool'|'json';
import {AREAS,type Area} from './areas';
export {AREAS,AREA_NAMES,type Area} from './areas';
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
 dir_place_managers:columns('id:id place_id:id user_id:id status:text role:text'),
 dir_places:columns('id:id slug:text name:text vertical_id:text status:text verification_level:text rating_avg:num rating_count:num locality:text admin_area_1:text admin_area_2:text claim_status:text currency:text lat:num lng:num'),
 dir_verticals:columns('id:text active:bool requires_license:bool name_es:text name_en:text path_es:text path_en:text'),
 // What people save. The log of changes, and the seller and the exact place of a listing, stay in the source.
 dir_saved_lists:columns('id:id owner_id:id name:text status:text share_token:text revision:num created_at:id'),
 dir_saved_list_items:columns('list_id:id place_id:id added_at:id removed_at:id'),
 dir_listing_saves:columns('listing_id:id profile_id:id created_at:id'),
 dir_listings:columns('id:id public_code:text vertical:text status:text moderation_status:text title:text price_minor:num currency:text expires_at:id'),
 // The rest of the page of a place. Who moderated and why, who edited, and the fingerprint of a photo stay in the source.
 dir_place_media:columns('id:id place_id:id kind:text url:text origin:text uploader_id:id status:text category:text caption:text sort:num photo_store:text path_1600:text path_800:text path_320:text attribution:json created_at:id alt_es:text alt_en:text'),
 dir_brands:columns('id:id slug:text name:text website:text description_es:text description_en:text status:text merged_into:id claim_status:text'),
 dir_place_brands:columns('place_id:id brand_id:id'),
 dir_reservation_settings:columns('place_id:id enabled:bool waitlist_enabled:bool party_max:num horizon_days:num min_notice_minutes:num slots:json'),
 dir_events:columns('id:id place_id:id title:text starts_at:id ends_at:id price_text:text description:text status:text moderation_status:text revision:num created_at:id updated_at:id moderation_reason:text'),
 dir_place_offers:columns('id:id place_id:id title:text terms:text starts_on:id ends_on:id on_checkin:bool status:text created_at:id'),
 dir_place_about:columns('place_id:id about:text revision:num'),
 dir_place_order_links:columns('place_id:id channel:text value:text'),
 dir_place_facts:columns('place_id:id revision:num updated_at:id hours:json attributes:json'),
 dir_place_replies:columns('review_id:id place_id:id reply:text reply_at:id reply_status:text revision:num edited_at:id'),
 pro_menu_settings:columns('place_id:id prices_include_iva:bool prices_include_service:bool service_charge:bool iva_bps:num service_bps:num updated_at:id revision:num menu_version:num'),
 pro_menu_sections:columns('id:id place_id:id name_es:text name_en:text description_es:text description_en:text sort:num status:text created_at:id revision:num'),
 pro_menu_items:columns(`id:id section_id:id name_es:text name_en:text description_es:text description_en:text price_minor:num dietary:json availability:text available_from:id available_until:id
  photo_url:text photo_alt_es:text photo_alt_en:text sort:num status:text created_at:id revision:num origin:text`),
 // The data of a business. dir_place_details is a view of the source (813): what dir_places lacks here, with its hours and the source of
 // each field. Its history and receipts, and the notes of the sources, stay in the source.
 dir_place_details:columns(`id:id name_normalized:text country_code:text admin_area_3:text address_line:text location_precision:text phone:text website:text email:text attributes:json revision:num
  updated_at:id hours:json sources:json`),
 dir_place_attribute_answers:columns('place_id:id key:text user_id:id answer:text'),
 dir_data_sources:columns('id:text name:text kind:text license:text attribution:text url:text public_attribution:bool'),
 // Who asked, answered or reported, and what a report says, stay in the source.
 dir_questions:columns('id:id place_id:id author_name_snapshot:text body:text status:text created_at:id'),
 dir_answers:columns('id:id question_id:id author_name_snapshot:text is_owner:bool body:text status:text created_at:id'),
 dir_place_checkins:columns('id:id place_id:id user_id:id day:id verified:bool created_at:id'),
 dir_reports:columns('id:id status:text created_at:id'),
 dir_review_flags:columns('id:id review_id:id status:text'),
 // The queues of the team: views of the source (814), except the log. A report is only here while it is open. The account or device of
 // whoever reported, and the states of a place before and after a decision, stay in the source.
 dir_open_reports:columns('id:id place_id:id kind:text message:text contact_email:text signed_in:bool created_at:id'),
 dir_open_review_flags:columns('id:id review_id:id reason:text message:text created_at:id'),
 dir_open_photo_flags:columns('id:id media_id:id reason:text message:text created_at:id'),
 dir_open_qa_flags:columns('id:id target_kind:text target_id:id reason:text message:text created_at:id'),
 dir_review_decisions:columns('id:id moderated_at:id'),
 dir_question_details:columns('id:id author_id:id moderation_reason:text'),
 dir_answer_details:columns('id:id author_id:id moderation_reason:text'),
 dir_event_details:columns('id:id moderation_reason:text reviewed:bool revision:num updated_at:id'),
 dir_photo_details:columns('id:id review_id:id width:num height:num revision:num'),
 dir_brand_details:columns('id:id wikidata:text revision:num name_normalized:text'),
 dir_place_brand_sources:columns('place_id:id source:text'),
 dir_place_requests:columns('actor_id:id action_id:id place_id:id created_at:id place_created_at:id'),
 dir_moderation_log:columns('id:num kind:text decision:text reason:text target_id:id place_id:id actor_id:id at:id'),
 // Reservations and conversations: views of the source (814). The device of a guest, the fingerprint of a private link and every message but
 // the last of each conversation stay in the source.
 dir_reservation_book:columns('id:id place_id:id kind:text reference:text day:id slot_time:id party_size:num name:text phone:text email:text note:text customer_id:id has_link:bool status:text revision:num created_at:id'),
 dir_reservation_revisions:columns('place_id:id revision:num'),
 dir_place_inbox:columns('id:id place_id:id customer_id:id kind:text subject:text request_group:id last_message_at:id customer_name:text customer_unread:bool business_unread:bool last_sender:text last_body:text'),
 // Claims: views of the source (816). Which business, who and how, only while the claim waits; its documents, notes, e-mail and codes, never.
 dir_claim_states:columns('id:id created_at:id place_id:id claimant_id:id method:text status:text'),
 dir_brand_claims_waiting:columns('id:id created_at:id'),
 dir_brand_managers:columns('id:id brand_id:id user_id:id status:text'),
 dir_claimed_brands:columns('id:id wikidata:text revision:num'),
 // Vehicles and properties: views of the source (818), only while they are public. `page` is the answer of dir_listing_public.
 dir_listing_pages:columns('id:id code:text vertical:text place_slug:text make_slug:text make_name:text published_at:id expires_at:id financing_until:id page:json'),
 dir_listing_photo_files:columns('id:id listing_id:id path_1600:text path_800:text path_320:text'),
 // The boards: views of the source (820), only while each publication is on its board. `page` is the row as the pages read it.
 board_jobs:columns('id:id owner_id:id created_at:id ends_on:text page:json'),
 board_offers:columns('id:id owner_id:id created_at:id ends_on:text page:json'),
 board_requests:columns('id:id owner_id:id created_at:id page:json'),
 interaction_events:columns('id:id created_at:id event_type:text professional_id:id viewer_user_id:id visitor_hash:text source:text locale:text category_id:text metadata:json legacy_source:text'),
 app_journey_events:columns('event_id:id action:text target:text section:text value:num viewer_user_id:id visitor_hash:text runtime:text created_at:id'),
 growth_conversion_events:columns('event_id:text is_baseline:bool action:text audience:text actor_hash:text attribution:json status:text attempts:num next_attempt_at:id locked_at:id sent_at:id delivery_mode:text created_at:id'),
 email_deliveries:columns('id:id event_key:text recipient:text purpose:text level:text user_id:id professional_id:id verification_sequence:num campaign:text status:text attempts:num available_at:id expires_at:id created_at:id lease_until:id reserved_day:date provider_id:text accepted_at:id delivered_at:id bounced_at:id opened_at:id clicked_at:id last_error:text'),
 email_delivery_suppressions:columns('recipient:text reason:text created_at:id'),
 email_cuota_diaria:columns('dia:date nivel:text enviados:num actualizado_en:id'),
 admin_campaign_sends:columns('id:id campana:text email:text enviado_en:id entregado_en:id abierto_en:id click_en:id rebote_en:id status:text profile_id:id'),
 admin_cost_services:columns('service_id:text monthly_usd:num annual_usd:num since:date usage_note:text usage_updated_at:id notes:text updated_at:id'),
 admin_cost_entries:columns('id:id kind:text service_id:text vendor:text description:text amount:num currency:text spent_on:date quantity:num notes:text created_by:id created_at:id'),
 // Private: the text of a notice may carry part of a message. Whose they are is decided by the route (lib/notifications/copia.ts).
 notifications:columns('id:id user_id:id type:text title:text message:text data:json read:bool created_at:id'),
 // Private: a view of the source (845). Never the name, the number or the reason.
 account_states:columns('id:id role:text is_disabled:bool'),
 session_accounts:columns('id:id role:text is_disabled:bool blocked:bool enrolled:bool onboarded:bool'),
 session_rows:columns('id:id user_id:id'),
 bar_accounts:columns('id:id avatar_url:text professional_id:id business_name:text verification_status:text whole:bool'),
 app_reach:columns('id:id seen_on:date'),
 app_phone_accounts:columns('id:id'),
 chat_people:columns('id:id full_name:text avatar_url:text professional_id:id slug:text business_name:text public_business_name_only:bool whatsapp:text seen_on:date whole:bool'),
 sanctioned_accounts:columns('id:id until:id banned:bool'),
 held_content:columns('kind:text id:id'),
 held_files:columns('id:text'),
 own_row_stamps:columns('id:id rev:text'),
 // Private: direct messages. Who may read them is decided by the route (lib/direct-chat/copia.ts). voice_key and the paths in
 // attachment_urls only name a file; no file is copied.
 direct_conversations:columns(`id:id client_id:id professional_id:id professional_profile_id:id booking_id:id project_id:id proposal_id:id subject:text status:text last_message:text last_message_at:id
  last_sender_id:id client_unread_count:num professional_unread_count:num created_at:id updated_at:id client_archived_at:id professional_archived_at:id client_deleted_at:id professional_deleted_at:id contexts:json blocked_by:id`),
 direct_messages:columns(`id:id conversation_id:id sender_id:id body:text attachment_urls:json read_at:id created_at:id edited_at:id deleted_at:id hidden_for:json delivered_at:id reply_to_id:id card:json
  message_type:text voice_key:text voice_duration_ms:num`),
 user_blocks:columns('blocker_id:id blocked_id:id reason:text created_at:id'),
 // Private: what clients asked for and the proposals to it. Who may read each one is decided by its reader (lib/projects/copia.ts). The phone and
 // e-mail of the client, the person the request is for and the budget stay in the source.
 projects:columns(`id:id client_id:id category_id:text title:text description:text provincia_id:text canton_id:text photo_urls:json status:text created_at:id updated_at:id work_done_at:id
  completed_at:id accepted_professional_id:id archived_by_client:bool allow_direct_contact:bool contact_mode:text guided_answers:json target_professional_id:id client_name_snapshot:text`),
 proposals:columns('id:id project_id:id professional_id:id price:num price_max:num needs_visit:bool start_when:text message:text status:text created_at:id withdrawn_at:id'),
 // Private: the jobs of each employer in any state and who applied. Who may read them is decided by their reader (lib/jobs/copia.ts). The number of a
 // job, and the résumé, letters, files, e-mail and phone of an application, stay in the source; `cv_source` and `letter_source` only say that there is one.
 job_posts:columns(`id:id employer_id:id employer_profile_id:id service_category_id:text duration_label:text experience_level:text title:text description:text responsibilities:json requirements:json benefits:json
  employment_type:text workplace_type:text provincia_id:text canton_id:text location_label:text salary_min:num salary_max:num salary_period:text currency:text show_salary:bool openings:num application_deadline:date
  status:text created_at:id updated_at:id screening_questions:json approved_at:id review_note:text`),
 job_applications:columns('id:id job_id:id applicant_id:id status:text created_at:id note:text answers:json cv_source:text letter_source:text conversation_id:id'),
 // Prices: the products, and two views of the source (829). `price_published` only has what is published; the queue is for the team, and its
 // `reporter_mark` does not say who reported. Who decided, notes and evidence stay in the source.
 price_items:columns('id:id slug:text kind:text name:text presentation:text gtin:text official_code:text unit_base:text unit_qty:num rx_required:bool active:bool'),
 price_published:columns('id:id item_id:id place_id:id price:num currency:text source_kind:text source_id:text source_ref:text observed_at:id valid_from:id valid_to:id stale_after:id confidence:text has_evidence:bool'),
 price_report_queue:columns('id:id item_id:id place_id:id price:num currency:text observed_at:id stale_after:id status:text confidence:text created_at:id has_evidence:bool reporter_mark:text'),
 // The comparator (919). `price_replaced` is a view: prices that another one replaced, only for the lowest of each day.
 price_catalog:columns('item_id:id brand:text category:text search_norm:text'),
 price_stores:columns('id:text name:text vertical_id:text active:bool'),
 price_offers_current:columns('item_id:id store_id:text place_key:id price:num regular_price:num source_url:text observed_at:id stale_after:id'),
 price_replaced:columns('id:id item_id:id place_id:id price:num valid_from:id valid_to:id stale_after:id replaced_at:id'),
 // Private: views of the source (831). `snapshot` is the card as it was saved; `whole` false: it was too long and is not here.
 saved_item_rows:columns('id:id user_id:id item_type:text item_id:id created_at:id snapshot:json whole:bool'),
 saved_professional_rows:columns('id:id client_id:id professional_id:id created_at:id snapshot:json whole:bool'),
 // Private: a view of the source (832). `visitor_hash`: only while no account has the contact; the names, only while the question is open.
 contact_followup_rows:columns('id:id professional_id:id client_id:id visitor_hash:text professional_name:text service_name:text contact_method:text status:text contacted_at:id follow_up_at:id'),
 // Private: views of the source (833). Who wrote and who voted are only to say what is of the person who asks.
 pro_review_states:columns('id:id professional_id:id client_id:id owner_id:id published:bool held:bool'),
 pro_review_votes:columns('review_id:id voter_id:id'),
 // Private: views of the source (834). `has_client_id`: the client's identity number is in the source. `identity_review`: the case is one, and its
 // text is not here. `has_files`: the message has files, which are not here either.
 own_offer_rows:columns('id:id professional_id:id title:text created_at:id'),
 quote_rows:columns(`id:id professional_id:id client_id:id client_name:text client_phone:text client_email:text quote_number:num project_id:id proposal_id:id title:text items:json tax_mode:text
  subtotal:num tax_amount:num total:num notes:text valid_until:date status:text accepted_at:id declined_at:id created_at:id updated_at:id has_client_id:bool`),
 support_case_rows:columns('id:id user_id:id subject:text topic:text message:text status:text case_number:num user_confirmed:bool created_at:id last_reply_at:id last_reply_role:text identity_review:bool'),
 support_message_rows:columns('id:id ticket_id:id sender_role:text sender_name:text body:text created_at:id has_files:bool'),
 // How they are, never what they say (925).
 quote_states:columns('id:id professional_id:id maker_id:id client_id:id project_id:id status:text valid_until:date accepted_at:id declined_at:id updated_at:id pro:bool'),
 case_states:columns('id:id user_id:id status:text user_confirmed:bool last_reply_at:id last_reply_role:text'),
 // Public addresses only: views of the source (835). The earlier profile kept with a link, never.
 profile_address_rows:columns('slug:text professional_id:id address:text tail:text'),
 moved_profile_rows:columns('professional_id:id place_id:id legacy_slug:text'),
};
/** Columns that the source began to give later (909, 911, 912): until it does, the copy goes on without them, and in D1 they are null. */
export const LATER_COLUMNS:Record<string,readonly string[]>={pro_menu_settings:['revision','menu_version'],pro_menu_sections:['revision'],pro_menu_items:['revision','origin'],dir_events:['revision','created_at','updated_at','moderation_reason'],dir_place_about:['revision']};
/** The areas that D1 may save first (first.ts): the function that repeats it in Supabase, and what makes a row of each table unique
 * for the person who owns it (the first column). D1 has the same unique index (migration 0024).
 * `keys`: the primary key in Supabase, when it is not `id`. `shared`: Supabase also writes rows that the area reads, so D1 decides, and answers, only while its copy is complete and recent.
 * `take`: how many go in one call. `born`: Supabase is told which rows it has never had.
 * `within`: the column of a table that names a row of another, which Supabase needs first. Those areas write by actions (`Act`, first.ts). */
export type Led={apply:string;tables:Record<string,readonly string[]>;keys?:Record<string,readonly string[]>;shared?:true;take?:number;born?:true;within?:Record<string,readonly [column:string,of:string]>;/** Of a row `t`: a piece of SQL whose answer, a JSON text, goes to Supabase with it as `carried`. For what the copy must not have. */carry?:Record<string,string>;/** Tables behind the `scope` of the area in D1: it leads the others also while Supabase has no function for these. */later?:readonly string[];/** Of these tables, what Supabase refuses stays noted for whoever wrote it (`refused_votes`, migration 0045): where the review, or the list, is in the key of the note. */owed?:Record<string,number>;
 /** Whoever did what Supabase refuses hears it in the screen (`part`) where it was done (`refused_changes`, migration 0051). `empty`: the column that, without a text, takes the row away. */told?:Record<string,{part:RefusedPart|'community'|'quotes'|'cases';empty?:string;/** Supabase may already have it as true. */already?:string}>};
export type RefusedPart='menu'|'offers'|'events'|'about'|'replies'|'hours'|'attributes'|'answers';
/** Who changed it, and what they did. */
const MENU_CHANGE="select json_object('id',x.id,'actor',x.input->>'$.actor','action',x.input->>'$.action') from first_actions x where x.area=p.area and x.owner=p.owner and x.n=p.n";
/** Every change that a note carries, in order. */
const EACH_CHANGE="select json_group_array(json_object('turn',i.key,'actor',x.input->>'$.actor','change',json(x.input->'$.change'))) from json_each(p.acts) i join first_actions x on x.area=p.area and x.owner=p.owner and x.id=i.value";
/** The same, with the hour that whoever did it was given. */
const TIMED_CHANGE=EACH_CHANGE.replace("'change',","'at',x.result->>'$.at','change',");
/** The same, and in what language, for whoever writes with their own name: the database puts it. */
const PAGE_CHANGE=EACH_CHANGE.replace("json(x.input->'$.change')","json(x.input->'$.change'),'en',json(x.input->'$.en')");
export const LED:Partial<Record<Area,Led>>={
 favoritos:{apply:'favorites_apply',tables:{saved_item_rows:['user_id','item_type','item_id'],saved_professional_rows:['client_id','professional_id']}},
 // Only a new contact, or the same one again. An answer, a review and the change to an account are decided in Supabase.
 seguimientos:{apply:'area_apply',shared:true,tables:{contact_followup_rows:['id']}},
 // One row for each person who votes or reacts: the counts are never stored. What is of places is copied by `resenas`. A review, new or corrected
 // (lib/reviews/resena-primero.ts): of a place it is the row itself; of a professional, D1 only has its state, and its text goes from what the person did (`first_actions`, a day).
 votos:{apply:'area_apply',shared:true,tables:{pro_review_votes:['voter_id','review_id'],review_reactions:['user_id','review_kind','review_id','reaction'],dir_review_helpful_votes:['voter_id','review_id'],dir_reviews:['author_id','place_id'],pro_review_states:['client_id','professional_id']},
  keys:{pro_review_votes:['review_id','voter_id'],review_reactions:['review_kind','review_id','user_id','reaction'],dir_review_helpful_votes:['review_id','voter_id']},
  carry:{pro_review_states:"select x.input from first_actions x where x.area=p.area and x.owner=p.owner and x.n=p.n"},later:['dir_review_helpful_votes','dir_reviews','pro_review_states'],owed:{pro_review_votes:2,dir_review_helpful_votes:2,review_reactions:3}},
 // The notices of the people D1 is first for (lib/notifications/primero-d1.ts). The hour is in the key: a chat with another message is another notice (806).
 // `carried`: whose the push of a notice is, when D1 said it (docs/infra/push-directo.md). It travels in the mark of the note, so without its migration nothing changes.
 avisos:{apply:'area_apply',shared:true,take:50,born:true,tables:{notifications:['user_id','id','created_at']},
  carry:{notifications:"case when p.n like 'push:%' then json_object('push',substr(p.n,6)) when p.n like 'quiet:%' then json_object('quiet',json('true')) end"}},
 // Only sending or correcting a proposal, choosing one (lib/projects/propuesta-primero.ts), closing or archiving a request (cerrar-primero.ts), and correcting it (editar-primero.ts). Its queue is by request, not by person: whoever closes one or chooses
 // waits for all of its proposals.
 solicitudes:{apply:'area_apply',shared:true,tables:{projects:['id'],proposals:['project_id','professional_id']},
  // What the person did, and the revision they saw (`cerrar:<id>:<revision>`): Supabase takes only that from the row.
  carry:{projects:"select json_object('act',substr(x.id,1,instr(x.id,':')-1),'seen',substr(x.id,instr(x.id,':')+38)) from first_actions x where x.area=p.area and x.owner=p.owner and x.n=p.n"}},
 // Only applying (lib/jobs/postular-primero.ts), and pausing or closing a job (cerrar-primero.ts). Its queue is by job: whoever closes one waits for its applications. The documents are named apart, never copied.
 empleos:{apply:'area_apply',shared:true,tables:{job_posts:['id'],job_applications:['job_id','applicant_id']},carry:{job_applications:"select json_object('papers',json_extract(x.data,'$.papers')) from application_tells x where x.job_id=t.job_id and x.applicant_id=t.applicant_id"}},
 // The lists of businesses that are not shared. Sharing, and saving a vehicle or a property, are written in Supabase (docs/infra/guardados-d1.md, section 7).
 guardados:{apply:'area_apply',shared:true,tables:{dir_saved_lists:['id'],dir_saved_list_items:['list_id','place_id']},within:{dir_saved_list_items:['list_id','dir_saved_lists']},owed:{dir_saved_lists:1,dir_saved_list_items:1}},
 // What whoever manages a business writes in Mi negocio: its menu (lib/directory/d1/menu-first.ts), and each other part with its own switch in D1 (place-first.ts). Its queue is by business.
 // Supabase asks again whether that person may.
 ficha:{apply:'area_apply',shared:true,take:50,tables:{pro_menu_settings:['place_id'],pro_menu_sections:['id'],pro_menu_items:['id'],dir_place_offers:['id'],dir_events:['id'],dir_place_about:['place_id']},later:['dir_place_offers','dir_events','dir_place_about'],within:{pro_menu_items:['section_id','pro_menu_sections']},
  told:{pro_menu_settings:{part:'menu'},pro_menu_sections:{part:'menu'},pro_menu_items:{part:'menu'},dir_place_offers:{part:'offers'},dir_events:{part:'events'},dir_place_about:{part:'about',empty:'about'}},
  carry:{pro_menu_settings:MENU_CHANGE,pro_menu_sections:MENU_CHANGE,pro_menu_items:MENU_CHANGE,dir_place_offers:MENU_CHANGE,dir_place_about:MENU_CHANGE,
   dir_events:"select json_object('id',x.id,'actor',x.input->>'$.actor','change',x.input->'$.change') from first_actions x where x.area=p.area and x.owner=p.owner and x.n=p.n"}},
 // The public answer of a business to a review (lib/directory/d1/replies-first.ts), in a row and a queue of its own: the review itself belongs to whoever wrote it (`votos`). Supabase keeps
 // every version, so it is told each change that the note carries, in order.
 respuestas:{apply:'area_apply',shared:true,take:50,tables:{dir_place_replies:['review_id']},told:{dir_place_replies:{part:'replies'}},
  carry:{dir_place_replies:EACH_CHANGE}},
 // The hours and the services of a business (lib/directory/d1/facts-first.ts). They share their revision, so they travel together, in order; what was done says of which of the two it was.
 horarios:{apply:'area_apply',shared:true,take:50,tables:{dir_place_facts:['place_id']},told:{dir_place_facts:{part:'hours'}},carry:{dir_place_facts:EACH_CHANGE}},
 // The answer of a business to a question of its page (lib/directory/d1/answers-first.ts), and what anybody with an account leaves there (community-first.ts): questions, first, since answers need them,
 // answers and visits. A text is never corrected: one change for each. `part` in what a person did says that it was not the business.
 preguntas:{apply:'area_apply',shared:true,take:50,tables:{dir_questions:['id'],dir_answers:['id'],dir_place_checkins:['place_id','user_id','day']},later:['dir_questions','dir_place_checkins'],
  told:{dir_questions:{part:'community'},dir_answers:{part:'answers'},dir_place_checkins:{part:'community',already:'verified'}},carry:{dir_questions:PAGE_CHANGE,dir_answers:PAGE_CHANGE}},
 // How a quote or a support case is (lib/account/estados-primero.ts). Its queue is by quote or case. A quote without a status was deleted here, and leaves when Supabase has it.
 estados:{apply:'area_apply',shared:true,take:50,tables:{quote_states:['id'],case_states:['id']},told:{quote_states:{part:'quotes',empty:'status'},case_states:{part:'cases'}},carry:{quote_states:TIMED_CHANGE,case_states:TIMED_CHANGE}},
};
/** What Supabase decides on its own: it does not say whether a change arrived. */
const ITS_OWN=new Set(['revision','menu_version','created_at','updated_at','moderation_status','moderation_reason','reply_at','edited_at','reply_status','author_name_snapshot']);
const plain=(v:unknown):unknown=>Array.isArray(v)?v.map(plain):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:1).map(([k,x])=>[k,plain(x)])):v??null;
/** Whether both rows, as the API of the source answers them, say the same. */
export const sameContent=(table:string,a:Record<string,unknown>,b:Record<string,unknown>)=>Object.keys(TABLES[table]!).filter(c=>c in b&&!ITS_OWN.has(c)).every(c=>{
 const [x,y]=[a[c],b[c]].map(v=>JSON.stringify(plain(v)));
 return x===y||(TABLES[table]![c]==='id'&&typeof a[c]==='string'&&typeof b[c]==='string'&&Date.parse(a[c])===Date.parse(b[c]));
});
export const areaOf=(table:string)=>(Object.keys(AREAS) as Area[]).find(a=>AREAS[a].tables.includes(table))!;
/** The area whose switch and queue decide the writes of a table; not always the one that copies it. */
export const ledBy=(table:string)=>(Object.keys(LED) as Area[]).find(a=>Object.hasOwn(LED[a]!.tables,table));
/** A row of the copy as the API of the source answers it. */
export function decodeRow(table:string,row:Record<string,unknown>,only?:readonly string[]):Record<string,unknown>{
 const spec=TABLES[table]!;
 return Object.fromEntries((only??Object.keys(spec)).map(c=>{
  const v=row[c]??null;
  return [c,v===null?null:spec[c]==='bool'?v===1:spec[c]==='json'?JSON.parse(v as string):v];
 }));
}
